import { SearchLens, SearchRecord } from '@/types/search';
import { detectOsintTarget } from '@/lib/osintDetect';
import {
  cleanDateString,
  ConnectorRunContext,
  fetchJsonWithTimeout,
  resolveTimeoutMs,
  truncateText,
} from './http';

interface RdapEvent {
  eventAction?: string;
  eventDate?: string;
}

interface RdapNameserver {
  ldhName?: string;
}

interface RdapEntity {
  roles?: string[];
  vcardArray?: [string, Array<[string, Record<string, unknown>, string, unknown]>];
}

interface RdapDomainResponse {
  ldhName?: string;
  handle?: string;
  status?: string[];
  events?: RdapEvent[];
  nameservers?: RdapNameserver[];
  entities?: RdapEntity[];
}

interface GoogleDnsAnswer {
  name?: string;
  type?: number;
  TTL?: number;
  data?: string;
}

interface GoogleDnsResponse {
  Status?: number;
  Answer?: GoogleDnsAnswer[];
}

interface CertSpotterIssuance {
  id?: string;
  dns_names?: string[];
  not_before?: string;
  not_after?: string;
  revoked?: boolean;
}

function extractRegistrarName(entities?: RdapEntity[]): string {
  for (const ent of entities ?? []) {
    if (!ent.roles?.includes('registrar')) continue;
    const vcardItems = ent.vcardArray?.[1];
    if (!Array.isArray(vcardItems)) continue;
    const fnEntry = vcardItems.find((item) => item[0] === 'fn');
    if (fnEntry && typeof fnEntry[3] === 'string' && fnEntry[3].trim()) {
      return fnEntry[3].trim();
    }
  }
  return '';
}

async function resolveDnsType(
  domain: string,
  type: 'A' | 'MX' | 'TXT' | 'NS',
  ctx?: ConnectorRunContext,
): Promise<string[]> {
  const params = new URLSearchParams({ name: domain, type });
  const res = await fetchJsonWithTimeout<GoogleDnsResponse>(
    `https://dns.google/resolve?${params.toString()}`,
    {},
    resolveTimeoutMs(3500, ctx, 5500),
    ctx?.signal,
  );
  return (res.Answer ?? [])
    .map((a) => a.data?.trim().replace(/^"|"$/g, ''))
    .filter((v): v is string => Boolean(v));
}

export async function searchDomainOsint(
  rawPrompt: string,
  lens: SearchLens,
  ctx?: ConnectorRunContext,
): Promise<{ records: SearchRecord[]; skippedReason?: string }> {
  const target = detectOsintTarget(rawPrompt);
  if (target?.kind !== 'domain') {
    return {
      records: [],
      skippedReason: 'No domain in query',
    };
  }

  const domain = target.value;
  const records: SearchRecord[] = [];

  const [rdapRes, dnsRes, ctRes] = await Promise.allSettled([
    fetchJsonWithTimeout<RdapDomainResponse>(
      `https://rdap.org/domain/${encodeURIComponent(domain)}`,
      {
        headers: {
          Accept: 'application/rdap+json, application/json',
        },
      },
      resolveTimeoutMs(4200, ctx, 6500),
      ctx?.signal,
    ),
    Promise.all([
      resolveDnsType(domain, 'A', ctx).catch(() => [] as string[]),
      resolveDnsType(domain, 'MX', ctx).catch(() => [] as string[]),
      resolveDnsType(domain, 'NS', ctx).catch(() => [] as string[]),
      resolveDnsType(domain, 'TXT', ctx).catch(() => [] as string[]),
    ]),
    fetchJsonWithTimeout<CertSpotterIssuance[]>(
      `https://api.certspotter.com/v1/issuances?domain=${encodeURIComponent(
        domain,
      )}&include_subdomains=true&expand=dns_names`,
      {},
      resolveTimeoutMs(4500, ctx, 7500),
      ctx?.signal,
    ),
  ]);

  if (rdapRes.status === 'fulfilled' && rdapRes.value) {
    const rdap = rdapRes.value;
    const registrar = extractRegistrarName(rdap.entities);
    const regEvent = rdap.events?.find((e) =>
      e.eventAction?.toLowerCase().includes('registration'),
    );
    const expEvent = rdap.events?.find((e) =>
      e.eventAction?.toLowerCase().includes('expiration'),
    );
    const nameservers = (rdap.nameservers ?? [])
      .map((ns) => ns.ldhName?.toLowerCase())
      .filter((v): v is string => Boolean(v));

    const snippetParts = [
      registrar ? `Registrar: ${registrar}` : null,
      rdap.status?.length
        ? `Status: ${rdap.status.slice(0, 3).join(', ')}`
        : null,
      regEvent?.eventDate
        ? `Registered: ${cleanDateString(regEvent.eventDate)}`
        : null,
      expEvent?.eventDate
        ? `Expires: ${cleanDateString(expEvent.eventDate)}`
        : null,
      nameservers.length
        ? `NS: ${nameservers.slice(0, 4).join(', ')}`
        : null,
    ].filter(Boolean);

    records.push({
      id: `osint:rdap:${domain}`,
      title: `RDAP Registration: ${domain}`,
      url: `https://lookup.icann.org/en/lookup?name=${encodeURIComponent(domain)}`,
      sourceId: 'domain_osint',
      sourceName: 'Domain Recon (RDAP/DNS/CT)',
      tier: 'primary',
      lens,
      date: cleanDateString(regEvent?.eventDate),
      snippet: truncateText(
        snippetParts.join(' · ') || 'Public ICANN RDAP domain registration record.',
        340,
      ),
      authors: registrar ? [registrar] : [],
      tags: [
        'RDAP',
        domain,
        ...(registrar ? [registrar] : []),
        ...nameservers.slice(0, 2),
      ],
      rawEntities: [
        domain,
        target.rootLabel,
        ...(registrar ? [registrar] : []),
        ...nameservers.slice(0, 3),
      ],
      metadata: {
        osintExact: 1,
        domain,
        probe: 'rdap',
      },
    });
  }

  if (dnsRes.status === 'fulfilled') {
    const [aRecs, mxRecs, nsRecs, txtRecs] = dnsRes.value;
    if (aRecs.length || mxRecs.length || nsRecs.length || txtRecs.length) {
      const snippetParts = [
        aRecs.length ? `A: ${aRecs.slice(0, 4).join(', ')}` : null,
        mxRecs.length ? `MX: ${mxRecs.slice(0, 3).join(', ')}` : null,
        nsRecs.length ? `NS: ${nsRecs.slice(0, 4).join(', ')}` : null,
        txtRecs.length
          ? `TXT: ${truncateText(txtRecs.slice(0, 2).join(' | '), 120)}`
          : null,
      ].filter(Boolean);

      records.push({
        id: `osint:dns:${domain}`,
        title: `DNS Infrastructure: ${domain}`,
        url: `https://dns.google/query?name=${encodeURIComponent(domain)}`,
        sourceId: 'domain_osint',
        sourceName: 'Domain Recon (RDAP/DNS/CT)',
        tier: 'primary',
        lens,
        snippet: truncateText(snippetParts.join(' · '), 340),
        authors: [],
        tags: [
          'DNS',
          domain,
          ...(aRecs.length ? [`${aRecs.length} A`] : []),
          ...(mxRecs.length ? [`${mxRecs.length} MX`] : []),
        ],
        rawEntities: [
          domain,
          target.rootLabel,
          ...aRecs.slice(0, 3),
          ...nsRecs.slice(0, 2),
        ],
        metadata: {
          osintExact: 1,
          domain,
          probe: 'dns',
        },
      });
    }
  }

  if (ctRes.status === 'fulfilled' && Array.isArray(ctRes.value)) {
    const hostSet = new Set<string>();
    let latestDate: string | undefined;

    for (const issuance of ctRes.value) {
      for (const host of issuance.dns_names ?? []) {
        const cleanHost = host.trim().toLowerCase();
        if (cleanHost) hostSet.add(cleanHost);
      }
      const d = cleanDateString(issuance.not_before);
      if (d && (!latestDate || d > latestDate)) {
        latestDate = d;
      }
    }

    const uniqueHosts = Array.from(hostSet).sort();
    if (uniqueHosts.length > 0) {
      records.push({
        id: `osint:ct:${domain}`,
        title: `Certificate Transparency (${uniqueHosts.length} hosts): ${domain}`,
        url: `https://crt.sh/?q=${encodeURIComponent(domain)}`,
        sourceId: 'domain_osint',
        sourceName: 'Domain Recon (RDAP/DNS/CT)',
        tier: 'primary',
        lens,
        date: latestDate,
        snippet: truncateText(
          `${ctRes.value.length} CT certificate issuances observed across ${
            uniqueHosts.length
          } DNS names: ${uniqueHosts.slice(0, 10).join(', ')}`,
          340,
        ),
        authors: [],
        tags: ['CertSpotter', 'CT Logs', domain],
        rawEntities: [domain, target.rootLabel, ...uniqueHosts.slice(0, 8)],
        metadata: {
          osintExact: 1,
          domain,
          probe: 'ct',
          hostsCount: uniqueHosts.length,
        },
      });
    }
  }

  return { records };
}
