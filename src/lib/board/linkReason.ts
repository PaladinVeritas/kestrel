import { normalizeEntityKey } from '@/lib/connections';
import { foldDiacritics } from '@/lib/osintDetect';
import type { BridgeEntity, ConnectionReason, SearchRecord } from '@/types/search';

export type LinkVia = 'byline' | 'entity' | 'tag' | 'title' | 'snippet';

export interface LinkReason {
  via: LinkVia;
  excerpt: string;
  /** Highlight range inside `excerpt`; equal when nothing to highlight. */
  matchStart: number;
  matchEnd: number;
}

const SHORT: Record<LinkVia, string> = {
  byline: 'byline',
  entity: 'named entity',
  tag: 'tag',
  title: 'in title',
  snippet: 'in text',
};

export const shortReason = (via: LinkVia) => SHORT[via];

/** One-line label for a record-to-record link reason (Orbit hints). */
export function describeConnection(reason: ConnectionReason): string {
  if (reason.kind === 'identifier') return `same ${reason.value}`;
  if (reason.kind === 'citation') {
    // Quoted titles are stored in curly quotes; anything else is a cited host.
    return reason.value.startsWith('“') ? `quotes ${reason.value}` : `cites ${reason.value}`;
  }
  return `both name “${reason.value}”`;
}

const EXCERPT_RADIUS = 60;

// Finds the entity in raw text, tolerating case, diacritics and punctuation
// between words, and returns offsets into the original (unfolded) text.
function findInText(text: string, normalized: string): [number, number] | null {
  const words = normalized.split(' ').filter(Boolean);
  if (words.length === 0) return null;
  let folded = '';
  const origIndex: number[] = [];
  for (let i = 0; i < text.length; i += 1) {
    const f = foldDiacritics(text[i]).toLowerCase();
    for (let k = 0; k < f.length; k += 1) {
      folded += f[k];
      origIndex.push(i);
    }
  }
  const escaped = words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const re = new RegExp(`(?<![\\w])${escaped.join('[^\\w]+')}(?:['’]s)?(?![\\w])`);
  const m = re.exec(folded);
  if (!m) return null;
  const start = origIndex[m.index];
  const end = origIndex[m.index + m[0].length - 1] + 1;
  return [start, end];
}

function windowed(text: string, start: number, end: number): Omit<LinkReason, 'via'> {
  const from = Math.max(0, start - EXCERPT_RADIUS);
  const to = Math.min(text.length, end + EXCERPT_RADIUS);
  const prefix = from > 0 ? '…' : '';
  const suffix = to < text.length ? '…' : '';
  return {
    excerpt: `${prefix}${text.slice(from, to)}${suffix}`,
    matchStart: prefix.length + start - from,
    matchEnd: prefix.length + end - from,
  };
}

/** Why `buildConnectionGraph` tied this entity to this record, checked in the same field order. */
export function explainEntityLink(entity: BridgeEntity, record: SearchRecord): LinkReason {
  // A record may name only a folded alias ("Dee", "CIA").
  const names = [entity.normalized, ...(entity.aliases ?? []).map(normalizeEntityKey)];
  const structured: [LinkVia, string[]][] = [
    ['byline', record.authors],
    ['entity', record.rawEntities],
    ['tag', record.tags],
  ];
  for (const [via, values] of structured) {
    const hit = values.find((v) => names.includes(normalizeEntityKey(v)));
    if (hit) return { via, excerpt: hit, matchStart: 0, matchEnd: hit.length };
  }
  for (const via of ['title', 'snippet'] as const) {
    const text = record[via];
    for (const name of names) {
      const range = findInText(text, name);
      if (range) return { via, ...windowed(text, range[0], range[1]) };
    }
  }
  // Matched under a variant spelling the text search can't reproduce.
  const fallback = record.snippet || record.title;
  return { via: 'snippet', excerpt: fallback.slice(0, EXCERPT_RADIUS * 2), matchStart: 0, matchEnd: 0 };
}
