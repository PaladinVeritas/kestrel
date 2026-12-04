import { SearchLens, SearchRecord, SourceTier } from '@/types/search';
import {
  cleanDateString,
  composeAbortSignal,
  ConnectorRunContext,
  resolveTimeoutMs,
  stripHtml,
  truncateText,
} from '@/lib/connectors/http';
import { relayFetch } from '@/lib/relay';
import { sanitizeExternalUrl, validateSafeOutboundUrl } from '@/lib/security';

// User-defined archive sources (JSON APIs or RSS/Atom feeds). They run only
// through the local relay: never via our server (that would make it an open
// proxy), and not from the page (the CSP allows only known hosts).

export const CUSTOM_SOURCES_STORAGE_KEY = 'darksearch_custom_sources_v1';
export const MAX_CUSTOM_SOURCES = 10;
const MAX_ITEMS_PER_SOURCE = 15;

export type CustomSourceMode = Exclude<SearchLens, 'all'>;

export interface CustomSource {
  id: string;
  name: string;
  /** Must contain {query}. */
  urlTemplate: string;
  format: 'json' | 'feed';
  /** JSON only: dot path to the result list ('' for a top-level array). */
  itemsPath?: string;
  /** JSON only: dot paths, or templates like https://x/details/{identifier}. */
  fields?: { title: string; url: string; snippet?: string; date?: string };
  /** Specialist modes it answers; General always runs it. */
  modes: CustomSourceMode[];
  tier: SourceTier;
  /** Route through the relay's SOCKS proxy (forced for .onion hosts). */
  viaSocks: boolean;
  enabled: boolean;
}

export const CUSTOM_SOURCE_TIERS: SourceTier[] = ['archive', 'primary', 'scholarship', 'community', 'open_web'];
export const CUSTOM_SOURCE_MODES: CustomSourceMode[] = ['osint', 'primary', 'deep'];

const sampleUrl = (def: Pick<CustomSource, 'urlTemplate'>) => def.urlTemplate.split('{query}').join('test');

export function isOnionSource(def: Pick<CustomSource, 'urlTemplate'>): boolean {
  try {
    return new URL(sampleUrl(def)).hostname.endsWith('.onion');
  } catch {
    return false;
  }
}

/** .onion hosts always go through Tor, whatever the checkbox says. */
export function usesTor(def: Pick<CustomSource, 'urlTemplate' | 'viaSocks'>): boolean {
  return def.viaSocks || isOnionSource(def);
}

/** Returns a user-facing problem, or null when the definition is usable. */
export function validateCustomSource(def: CustomSource): string | null {
  if (!def.name.trim() || def.name.trim().length > 40) return 'Give it a name (40 characters max).';
  if (!def.urlTemplate.includes('{query}')) return 'The URL must contain {query} where the search words go.';
  // The relay refuses these too; catching them here gives the reason in the form.
  const check = validateSafeOutboundUrl(sampleUrl(def));
  if (!check.ok) return `${check.reason}.`;
  if (def.format !== 'json' && def.format !== 'feed') return 'Pick JSON or RSS/Atom.';
  if (def.format === 'json' && (!def.fields?.title.trim() || !def.fields?.url.trim())) {
    return 'JSON sources need the title and link fields.';
  }
  if (!CUSTOM_SOURCE_TIERS.includes(def.tier)) return 'Pick a tier.';
  if (!def.modes.every((m) => CUSTOM_SOURCE_MODES.includes(m))) return 'Unknown mode.';
  return null;
}

export function loadCustomSources(): CustomSource[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(CUSTOM_SOURCES_STORAGE_KEY) || '[]');
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (d): d is CustomSource =>
          Boolean(d) &&
          typeof d === 'object' &&
          typeof d.id === 'string' &&
          typeof d.name === 'string' &&
          typeof d.urlTemplate === 'string' &&
          Array.isArray(d.modes) &&
          validateCustomSource(d as CustomSource) === null,
      )
      .slice(0, MAX_CUSTOM_SOURCES);
  } catch {
    return [];
  }
}

export function saveCustomSources(list: CustomSource[]): void {
  try {
    localStorage.setItem(CUSTOM_SOURCES_STORAGE_KEY, JSON.stringify(list.slice(0, MAX_CUSTOM_SOURCES)));
  } catch {
    // Storage full or blocked: the list still works for this session.
  }
}

function getPath(obj: unknown, path: string): unknown {
  if (!path.trim()) return obj;
  return path.split('.').reduce<unknown>((cur, key) => {
    if (cur == null || typeof cur !== 'object') return undefined;
    return (cur as Record<string, unknown>)[key];
  }, obj);
}

function scalarText(value: unknown): string {
  if (typeof value === 'string') return value;
  if (typeof value === 'number') return String(value);
  if (Array.isArray(value)) return scalarText(value.find((v) => typeof v === 'string' || typeof v === 'number'));
  return '';
}

/** A field spec is a dot path, or a template with {path} placeholders. */
function fieldText(item: unknown, spec: string | undefined, urlEncode = false): string {
  if (!spec?.trim()) return '';
  if (!spec.includes('{')) return scalarText(getPath(item, spec.trim()));
  return spec.replace(/\{([^}]+)\}/g, (_, path: string) => {
    const text = scalarText(getPath(item, path.trim()));
    return urlEncode ? encodeURIComponent(text) : text;
  });
}

interface RawItem {
  title: string;
  url: string;
  snippet: string;
  date: string;
}

function parseJsonItems(def: CustomSource, text: string): RawItem[] {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('The response is not JSON');
  }
  const items = getPath(data, def.itemsPath ?? '');
  if (!Array.isArray(items)) {
    throw new Error(`"${def.itemsPath || '(top level)'}" is not a list in the response`);
  }
  const f = def.fields ?? { title: '', url: '' };
  return items.map((item) => ({
    title: fieldText(item, f.title),
    url: fieldText(item, f.url, true),
    snippet: fieldText(item, f.snippet),
    date: fieldText(item, f.date),
  }));
}

function parseFeedItems(text: string): RawItem[] {
  const doc = new DOMParser().parseFromString(text, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length) {
    throw new Error('The response is not an RSS or Atom feed');
  }
  const first = (el: Element, names: string[]) => {
    for (const name of names) {
      const found = el.getElementsByTagName(name)[0]?.textContent?.trim();
      if (found) return found;
    }
    return '';
  };
  return Array.from(doc.querySelectorAll('item, entry')).map((el) => {
    // Atom puts the link in href; RSS puts it in the element text.
    const links = Array.from(el.getElementsByTagName('link'));
    const atomLink = links.find(
      (l) => l.getAttribute('href') && (!l.getAttribute('rel') || l.getAttribute('rel') === 'alternate'),
    );
    return {
      title: first(el, ['title']),
      url: atomLink?.getAttribute('href') || links[0]?.textContent?.trim() || '',
      snippet: first(el, ['description', 'summary', 'content']),
      date: first(el, ['pubDate', 'published', 'updated', 'dc:date']),
    };
  });
}

function normalizeDate(raw: string): string | undefined {
  if (!raw) return undefined;
  if (/^\d{4}-\d{2}-\d{2}/.test(raw)) return cleanDateString(raw);
  const parsed = new Date(raw);
  return Number.isNaN(parsed.getTime())
    ? cleanDateString(raw)
    : parsed.toISOString().slice(0, 10);
}

/** Untrusted text in, plain clamped text out; rows without a usable link are dropped. */
function toRecords(def: CustomSource, items: RawItem[], lens: SearchLens): SearchRecord[] {
  const out: SearchRecord[] = [];
  const seen = new Set<string>();
  for (const item of items) {
    const url = sanitizeExternalUrl(item.url);
    if (!url || seen.has(url)) continue;
    seen.add(url);
    out.push({
      id: `custom:${def.id}:${url}`,
      title: truncateText(stripHtml(item.title) || url, 200),
      url,
      sourceId: 'custom',
      sourceName: def.name,
      tier: def.tier,
      lens,
      date: normalizeDate(item.date),
      snippet: truncateText(stripHtml(item.snippet), 400),
      authors: [],
      tags: [def.name, 'Custom source'],
      rawEntities: [],
      metadata: { customSource: def.name },
    });
    if (out.length >= MAX_ITEMS_PER_SOURCE) break;
  }
  return out;
}

export async function runCustomSource(
  def: CustomSource,
  query: string,
  lens: SearchLens,
  ctx?: ConnectorRunContext,
): Promise<SearchRecord[]> {
  const url = def.urlTemplate.split('{query}').join(encodeURIComponent(query));
  const viaTor = usesTor(def);
  // Clearnet: just under the sweep's early exit (3.8 s / 7 s), since all
  // definitions share one task and one slow feed must not hold back the rest.
  // Tor needs circuit + TLS setup (~4.5 s measured), so it gets up to just
  // under the hard budget (5.5 s / 9.8 s) instead.
  const { signal, cleanup } = composeAbortSignal(
    viaTor ? resolveTimeoutMs(5000, ctx, 9300) : resolveTimeoutMs(3400, ctx, 6500),
    ctx?.signal,
  );
  try {
    const res = await relayFetch(
      url,
      {
        signal,
        headers: {
          accept:
            def.format === 'feed'
              ? 'application/rss+xml, application/atom+xml, application/xml;q=0.9, */*;q=0.5'
              : 'application/json',
        },
      },
      viaTor,
    );
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const text = await res.text();
    const items = def.format === 'feed' ? parseFeedItems(text) : parseJsonItems(def, text);
    return toRecords(def, items, lens);
  } catch (err) {
    if (signal.aborted && !ctx?.signal?.aborted) throw new Error('Timed out');
    throw err;
  } finally {
    cleanup();
  }
}

/** The single 'custom' sweep task: every enabled definition for this mode, in parallel. */
export async function searchCustomSources(
  defs: CustomSource[],
  query: string,
  lens: SearchLens,
  ctx: ConnectorRunContext,
  relayHasSocks: boolean,
): Promise<{ records: SearchRecord[]; skippedReason?: string; note?: string }> {
  const active = defs.filter((d) => d.enabled && (lens === 'all' || d.modes.includes(lens)));
  if (active.length === 0) {
    return { records: [], skippedReason: 'None of your custom sources is set for this mode' };
  }
  const results = await Promise.allSettled(
    active.map((d) =>
      usesTor(d) && !relayHasSocks
        ? Promise.reject(new Error('relay started without --socks'))
        : runCustomSource(d, query, lens, ctx),
    ),
  );
  const records: SearchRecord[] = [];
  const failures: string[] = [];
  results.forEach((r, i) => {
    if (r.status === 'fulfilled') records.push(...r.value);
    else failures.push(`${active[i].name}: ${r.reason instanceof Error ? r.reason.message : 'failed'}`);
  });
  if (failures.length === active.length) throw new Error(failures.join('; '));
  return { records, ...(failures.length ? { note: `Failed: ${failures.join('; ')}` } : {}) };
}
