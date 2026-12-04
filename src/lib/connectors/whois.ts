import { SearchLens, SearchRecord } from '@/types/search';
import { relayWhois } from '@/lib/relay';
import {
  cleanDateString,
  composeAbortSignal,
  ConnectorRunContext,
  resolveTimeoutMs,
  truncateText,
} from './http';

// Raw port-43 WHOIS through the local relay (browsers can't open TCP sockets).
// Registries label fields differently, so each field lists the common spellings.
const FIELDS: Array<[key: string, label: string, pattern: RegExp]> = [
  ['registrar', 'Registrar', /^\s*(?:Registrar|registrar|Sponsoring Registrar):[ \t]*(\S.*)$/m],
  ['created', 'Created', /^\s*(?:Creation Date|Created(?: On| Date)?|created|Registered(?: on)?|Registration Time):[ \t]*(\S.*)$/im],
  ['updated', 'Updated', /^\s*(?:Updated Date|Last Updated(?: On)?|Last Modified|changed|last-update):[ \t]*(\S.*)$/im],
  ['expires', 'Expires', /^\s*(?:Registry Expiry Date|Registrar Registration Expiration Date|Expir\w*(?: Date| On)?|paid-till|Expiration Time):[ \t]*(\S.*)$/im],
  ['registrant', 'Registrant', /^\s*(?:Registrant Organi[sz]ation|Registrant Name|Registrant|org-name):[ \t]*(\S.*)$/im],
];

function allMatches(text: string, pattern: RegExp): string[] {
  return Array.from(
    new Set(Array.from(text.matchAll(pattern), (m) => m[1].trim().toLowerCase())),
  );
}

export async function searchWhois(
  domainRaw: string,
  lens: SearchLens,
  ctx?: ConnectorRunContext,
): Promise<{ records: SearchRecord[]; skippedReason?: string }> {
  const domain = domainRaw.trim().toLowerCase().replace(/^www\./, '');
  const { signal, cleanup } = composeAbortSignal(
    resolveTimeoutMs(6000, ctx, 9000),
    ctx?.signal,
  );
  try {
    const { servers, text } = await relayWhois(domain, signal);
    if (!text.trim() || /no match|not found|no data found|no entries found/i.test(text.slice(0, 400))) {
      return { records: [], skippedReason: `No WHOIS record for ${domain}` };
    }

    const fields: Record<string, string> = {};
    for (const [key, , pattern] of FIELDS) {
      const value = pattern.exec(text)?.[1]?.trim();
      if (value && !/redacted|privacy|not disclosed/i.test(value)) {
        fields[key] = truncateText(value, 120);
      }
    }
    const nameServers = allMatches(text, /^\s*(?:Name Server|nserver|Nameservers?):[ \t]*(\S+)/gim).slice(0, 6);
    const statuses = allMatches(text, /^\s*(?:Domain Status|Status|state):[ \t]*(\S+)/gim).slice(0, 4);

    const parts = [
      ...FIELDS.filter(([key]) => fields[key]).map(([key, label]) => `${label}: ${fields[key]}`),
      nameServers.length ? `Name servers: ${nameServers.join(', ')}` : '',
      statuses.length ? `Status: ${statuses.join(', ')}` : '',
    ].filter(Boolean);

    return {
      records: [
        {
          id: `whois:${domain}`,
          title: `WHOIS: ${domain}`,
          url: `https://lookup.icann.org/en/lookup?name=${encodeURIComponent(domain)}`,
          sourceId: 'whois',
          sourceName: 'WHOIS (local relay)',
          tier: 'primary',
          lens,
          date: cleanDateString(fields.created),
          snippet: truncateText(
            parts.join(' · ') || 'Registry answered without the usual fields (often redacted).',
            400,
          ),
          authors: [],
          tags: ['WHOIS', 'Registration'],
          rawEntities: [fields.registrar, fields.registrant].filter(
            (v): v is string => Boolean(v),
          ),
          metadata: {
            whoisServers: servers.join(' → '),
            ...fields,
            ...(nameServers.length ? { nameServers: nameServers.join(', ') } : {}),
          },
        },
      ],
    };
  } finally {
    cleanup();
  }
}
