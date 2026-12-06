import {
  detectOsintTarget,
  extractRealNameAliasFromTitle,
  foldDiacritics,
} from '@/lib/osintDetect';
import {
  BridgeEntity,
  BridgeEntityKind,
  CaseFile,
  ConnectionEdge,
  ConnectionReason,
  ConnectionGraph,
  RabbitHole,
  SearchRecord,
  SourceId,
  SourceTier,
} from '@/types/search';

const STOP_ENTITIES = new Set([
  'the',
  'and',
  'for',
  'with',
  'from',
  'that',
  'this',
  'about',
  'into',
  'united states',
  'united kingdom',
  'new york',
  'los angeles',
  'san francisco',
  'washington',
  'washington dc',
  'university press',
  'oxford university',
  'cambridge university',
  'internet archive',
  'library of congress',
  'document cloud',
  'documentcloud',
  'wikisource',
  'openalex',
  'propublica',
  'muckrock',
  'sec edgar',
  'primary text',
  'tax exempt org',
  'tax-exempt org',
  'archived',
  'snapshot',
  'text/html',
  'application/pdf',
  'pdf',
  'english',
  'history',
  'religion',
  'philosophy',
  'science',
  'research',
  'journal',
  'article',
  'articles',
  'book',
  'books',
  'chapter',
  'volume',
  'vol',
  'edition',
  'series',
  'study',
  'studies',
  'report',
  'reports',
  'document',
  'documents',
  'archive',
  'archives',
  'records',
  'record',
  'collection',
  'collections',
  'manuscript',
  'manuscripts',
  'digital',
  'public',
  'national',
  'american',
  'international',
  'general',
  'general works',
  'social sciences',
  'humanities',
  'political science',
  'psychology',
  'open access',
  'full text',
  'in text',
  'unknown',
  'anonymous',
  'various',
  'et al',
  'foia',
  'completed',
  'rejected',
  'processing',
  'acknowledged',
  'federal',
  'state',
  'local',
  'form 10-k',
  'form 8-k',
  'form 10-q',
  'instagram.com',
  'facebook.com',
  'tiktok.com',
  'x.com',
  'twitter.com',
  'youtube.com',
  'linkedin.com',
  'reddit.com',
]);

export function normalizeEntityKey(raw: string): string {
  return foldDiacritics(raw)
    .replace(/['’]s\b/gi, '')
    .replace(/[^\w\s.-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function isUsefulCandidate(raw: string, normalizedPrompt: string): boolean {
  const norm = normalizeEntityKey(raw);
  if (!norm || norm.length < 3 || norm.length > 64) return false;
  if (STOP_ENTITIES.has(norm)) return false;
  if (/^\d+$/.test(norm) && !/^(1[4-9]\d{2}|20[0-2]\d)$/.test(norm)) return false;
  if (/^\d+p$|^\d+\s*(pages|words|citations)$/i.test(norm)) return false;
  if (/^(ntee|cik|ein|form)\b/i.test(norm)) return false;
  if (norm === normalizedPrompt && normalizedPrompt.split(' ').length > 2) {
    return false;
  }
  return true;
}

/** True when a and b differ by at most one edit, counting an adjacent swap as one. */
function withinOneEdit(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i += 1;
  if (i === a.length && i === b.length) return true;
  return (
    a.slice(i + 1) === b.slice(i + 1) || // substitution
    a.slice(i + 1) === b.slice(i) || // deletion
    a.slice(i) === b.slice(i + 1) || // insertion
    (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2))
  );
}

/** A prompt word, or a misspelling of one (length 4+, one edit away). */
function isPromptToken(token: string, promptTokens: Set<string>): boolean {
  if (promptTokens.has(token)) return true;
  if (token.length < 4) return false;
  for (const p of promptTokens) {
    if (p.length >= 4 && withinOneEdit(token, p)) return true;
  }
  return false;
}

function inferEntityKind(
  name: string,
  fromAuthorOrOrg: boolean,
): BridgeEntityKind {
  if (/^(1[4-9]\d{2}|20[0-2]\d)$/.test(name.trim())) {
    return 'date';
  }
  if (
    fromAuthorOrOrg ||
    /\b(Inc|Corp|LLC|Foundation|Society|Institute|Order|Agency|Committee|University|Church|Council|Trust|Fund|Project|Operation)\b/.test(
      name,
    )
  ) {
    return 'person_or_org';
  }
  if (/^[A-Z][a-z]+(?:\s+[A-Z][a-z]+){1,2}$/.test(name.trim())) {
    return 'person_or_org';
  }
  return 'concept';
}

// Capitalized only because they open a sentence or headline.
const LEADING_FILLER = new Set([
  'The', 'A', 'An', 'In', 'On', 'At', 'This', 'That', 'These', 'Those',
  'When', 'After', 'Before', 'How', 'Why', 'What', 'Who', 'Breaking',
  'Watch', 'Exclusive',
]);

const ACRONYM_STOP = new Set([
  'THE', 'AND', 'FOR', 'PDF', 'FOIA', 'URL', 'HTML', 'HTTP', 'HTTPS', 'SEC',
  'IRS', 'NEW', 'NEWS', 'LIVE', 'VIDEO', 'WATCH', 'UPDATE', 'BREAKING',
  'OFFICIAL', 'THIS', 'THAT', 'WITH', 'FROM', 'WHAT', 'WHO', 'WHY', 'HOW',
  'NOT', 'BUT', 'ALL', 'ARE', 'WAS', 'HAS', 'YOU', 'HIS', 'HER', 'OUR',
  'TOP', 'RSS', 'API', 'FAQ',
]);

const NAME_CONNECTORS = new Set(['of', 'the', 'for', 'de', 'von', 'van', 'al']);

/** A headline in capitals makes every word look like an acronym. */
function isShouted(text: string): boolean {
  let letters = 0;
  let upper = 0;
  for (const ch of text) {
    if (ch >= 'A' && ch <= 'Z') {
      letters += 1;
      upper += 1;
    } else if (ch >= 'a' && ch <= 'z') {
      letters += 1;
    }
  }
  return letters >= 12 && upper / letters > 0.6;
}

function extractTextCandidates(text: string): string[] {
  const found: string[] = [];
  if (!text) return found;

  // Multi-word capitalized phrases (e.g. "John Dee", "Stanford Research Institute")
  // Excludes "and" bridging and requires ending on a capitalized word so phrases like "John Dee and the" never fuse.
  const phraseRegex =
    /\b([A-Z][a-zA-Z'’-]{1,20}(?:(?:\s+(?:of|the|for|de|von|van|al))?\s+[A-Z][a-zA-Z'’-]{1,20}){1,3})\b/g;
  for (const match of text.matchAll(phraseRegex)) {
    let words = match[1].trim().split(/\s+/);
    while (words.length > 0 && LEADING_FILLER.has(words[0])) words = words.slice(1);
    if (words.length < 2 || NAME_CONNECTORS.has(words[0].toLowerCase())) continue;
    const phrase = words.join(' ');
    if (phrase.length <= 58) found.push(phrase);
  }

  // Notable acronyms (CIA, FBI, SRI, OTO, NSA, DARPA, MKULTRA)
  if (!isShouted(text)) {
    const acronymRegex = /\b([A-Z]{3,10})\b/g;
    for (const match of text.matchAll(acronymRegex)) {
      if (!ACRONYM_STOP.has(match[1])) found.push(match[1]);
    }
  }

  // Meaningful historical years
  const yearRegex = /\b(1[4-9]\d{2}|20[0-2]\d)\b/g;
  for (const match of text.matchAll(yearRegex)) {
    found.push(match[1]);
  }

  return found;
}

interface EntityAccumulator {
  displayName: string;
  normalized: string;
  kind: BridgeEntityKind;
  recordIds: Set<string>;
  sourceIds: Set<SourceId>;
  tiers: Set<SourceTier>;
  structuredHits: number;
  /** Records where the name appears as subject matter, not only as that record's author or publisher. */
  contentRecordIds: Set<string>;
  /** Surnames and acronyms folded into this name. */
  aliases: Set<string>;
}

const initialsOf = (normalized: string) =>
  normalized
    .split(' ')
    .filter((w) => !NAME_CONNECTORS.has(w))
    .map((w) => w[0])
    .join('');

/**
 * Folds a lone surname into the one full name ending in it ("Dee" into
 * "John Dee") and an acronym into the one name with its initials ("CIA" into
 * "Central Intelligence Agency"). Ambiguous matches are left apart.
 */
function foldAliases(accMap: Map<string, EntityAccumulator>) {
  const multi = Array.from(accMap.values()).filter(
    (a) => a.kind !== 'date' && a.normalized.includes(' '),
  );
  for (const single of Array.from(accMap.values())) {
    if (single.kind === 'date' || single.normalized.includes(' ')) continue;
    const isAcronym = /^[A-Z]{3,10}$/.test(single.displayName);
    if (!isAcronym && single.normalized.length < 4) continue;
    const matches = multi.filter((m) =>
      isAcronym
        ? initialsOf(m.normalized) === single.normalized
        : m.kind === 'person_or_org' && m.normalized.endsWith(` ${single.normalized}`),
    );
    if (matches.length !== 1) continue;
    const target = matches[0];
    for (const id of single.recordIds) target.recordIds.add(id);
    for (const id of single.sourceIds) target.sourceIds.add(id);
    for (const t of single.tiers) target.tiers.add(t);
    for (const id of single.contentRecordIds) target.contentRecordIds.add(id);
    target.structuredHits += single.structuredHits;
    target.aliases.add(single.displayName);
    accMap.delete(single.normalized);
  }
}

// Platforms and hubs: mentioning them says nothing about the subject.
const GENERIC_HOSTS = new Set([
  'instagram.com', 'facebook.com', 'tiktok.com', 'x.com', 'twitter.com',
  'youtube.com', 'youtu.be', 'linkedin.com', 'reddit.com', 'google.com',
  'wikipedia.org', 'archive.org', 'web.archive.org', 'github.com',
  'medium.com', 'substack.com', 'bit.ly', 't.co', 'example.com',
]);

function parseUrl(raw: string): URL | null {
  try {
    return new URL(raw.includes('://') ? raw : `https://${raw}`);
  } catch {
    return null;
  }
}

function hostOf(raw: string): string | null {
  const host = parseUrl(raw)?.hostname.toLowerCase();
  return host ? (host.startsWith('www.') ? host.slice(4) : host) : null;
}

const isGenericHost = (host: string) =>
  GENERIC_HOSTS.has(host) ||
  Array.from(GENERIC_HOSTS).some((g) => host.endsWith(`.${g}`));

/**
 * Identifiers the connectors already return as structured fields. A shared
 * one ties records together regardless of wording. Free text is not scanned.
 */
export function recordIdentifiers(record: SearchRecord): Map<string, string> {
  const ids = new Map<string, string>(); // key -> display
  const meta = record.metadata ?? {};
  for (const key of ['ein', 'lei', 'qid', 'orcid', 'cik'] as const) {
    if (meta[key] === undefined) continue;
    let val = String(meta[key]).trim();
    // EDGAR pads CIKs with zeros; other sources may not.
    if (key === 'cik' && Number(val) > 0) val = String(Number(val));
    if (val) ids.set(`${key}:${val.toLowerCase()}`, `${key.toUpperCase()} ${val}`);
  }

  const url = parseUrl(record.url);
  if (url && (url.hostname === 'doi.org' || url.hostname === 'dx.doi.org')) {
    const doi = decodeURIComponent(url.pathname.slice(1)).toLowerCase();
    if (doi.startsWith('10.')) ids.set(`doi:${doi}`, `DOI ${doi}`);
  }

  const handles: string[] = [];
  for (const key of ['handle', 'channelHandle'] as const) {
    if (typeof meta[key] === 'string') handles.push(meta[key] as string);
  }
  if (typeof meta.discoveredHandles === 'string') {
    handles.push(...meta.discoveredHandles.split(','));
  }
  for (const raw of handles) {
    const h = raw.trim().replace(/^@/, '').toLowerCase();
    if (h.length >= 3 && h.length <= 48 && !h.includes(' ')) {
      ids.set(`handle:${h}`, `@${h}`);
    }
  }

  for (const key of ['officialSite', 'domain'] as const) {
    if (typeof meta[key] !== 'string') continue;
    const host = hostOf(meta[key] as string);
    if (host && !isGenericHost(host)) ids.set(`site:${host}`, host);
  }
  return ids;
}

interface PairLink {
  from: string;
  to: string;
  reasons: ConnectionReason[];
  sharedEntities: string[];
  strength: number;
}

const LINKS_PER_RECORD = 4;
const MAX_LINKS = 160;
// An identifier on more records than this is boilerplate, not a link.
const MAX_IDENTIFIER_FANOUT = 12;

export function buildConnectionGraph(
  records: SearchRecord[],
  originalPrompt: string,
  cases: CaseFile[] = [],
): ConnectionGraph {
  const normalizedPrompt = normalizeEntityKey(originalPrompt);

  // Index entities already saved across user's Case Files for cross-investigation callbacks
  const caseEntityMap = new Map<string, Set<string>>();
  for (const c of cases) {
    for (const item of c.items) {
      const key = normalizeEntityKey(item.title);
      if (key) {
        if (!caseEntityMap.has(key)) caseEntityMap.set(key, new Set());
        caseEntityMap.get(key)!.add(c.name);
      }
    }
  }

  const accMap = new Map<string, EntityAccumulator>();

  const registerCandidate = (
    raw: string,
    record: SearchRecord,
    structured: boolean,
    fromAuthorOrOrg: boolean,
    attribution: Set<string>,
  ) => {
    if (!isUsefulCandidate(raw, normalizedPrompt)) return;
    const cleanDisplay = raw.trim().replace(/['’]s$/i, '');
    const norm = normalizeEntityKey(cleanDisplay);
    let acc = accMap.get(norm);
    if (!acc) {
      acc = {
        displayName: cleanDisplay,
        normalized: norm,
        kind: inferEntityKind(cleanDisplay, fromAuthorOrOrg),
        recordIds: new Set(),
        sourceIds: new Set(),
        tiers: new Set(),
        structuredHits: 0,
        contentRecordIds: new Set(),
        aliases: new Set(),
      };
      accMap.set(norm, acc);
    } else if (
      cleanDisplay.length > acc.displayName.length &&
      /[A-Z]/.test(cleanDisplay) &&
      !/^[A-Z\s]+$/.test(cleanDisplay)
    ) {
      // Prefer mixed-case display name
      acc.displayName = cleanDisplay;
    }

    acc.recordIds.add(record.id);
    acc.sourceIds.add(record.sourceId);
    acc.tiers.add(record.tier);
    if (structured) acc.structuredHits += 1;
    if (!attribution.has(norm)) acc.contentRecordIds.add(record.id);
  };

  for (const record of records) {
    // Publishers and usernames also leak into tags, entities and titles
    // ("… - AP News"), so match them by name, not by field.
    const attribution = new Set(record.authors.map(normalizeEntityKey));
    for (const author of record.authors) {
      registerCandidate(author, record, true, true, attribution);
    }
    for (const ent of record.rawEntities) {
      registerCandidate(ent, record, true, false, attribution);
    }
    for (const tag of record.tags) {
      registerCandidate(tag, record, true, false, attribution);
    }
    for (const candidate of extractTextCandidates(
      `${record.title}. ${record.snippet}`,
    )) {
      registerCandidate(candidate, record, false, false, attribution);
    }
  }
  foldAliases(accMap);

  const promptTokens = new Set(
    normalizedPrompt.split(/\s+/).filter((t) => t.length >= 3),
  );
  // Source and platform names leak in via tags and titles ("Google News",
  // "Mastodon Profile") but say nothing about the subject.
  const sourceNames = new Set(records.map((r) => normalizeEntityKey(r.sourceName)));
  const recordsPerSource = new Map<SourceId, number>();
  for (const r of records) {
    recordsPerSource.set(r.sourceId, (recordsPerSource.get(r.sourceId) ?? 0) + 1);
  }
  // Every recent post carries the current year in its text, so recent years
  // connect nothing.
  const recentYearFloor = new Date().getFullYear() - 1;

  const scored: BridgeEntity[] = [];
  for (const acc of accMap.values()) {
    const matchedCases = caseEntityMap.get(acc.normalized);
    const inCaseFile = Boolean(matchedCases && matchedCases.size > 0);
    const recordCount = acc.recordIds.size;
    const sourceCount = acc.sourceIds.size;
    const tierCount = acc.tiers.size;

    // Require at least 2 records unless it matches a saved Case File entity
    if (recordCount < 2 && !inCaseFile) continue;

    // The prompt, its own words and their spelling variants ("Jeffrey" for
    // "Jeffery") are the inquiry, not a bridge, even when pinned in a case:
    // every record would link to it.
    if (
      acc.normalized === normalizedPrompt ||
      acc.normalized.split(' ').every((t) => isPromptToken(t, promptTokens))
    ) {
      continue;
    }

    if (sourceNames.has(acc.normalized)) continue;

    // One outlet or one username across a single source's records is who
    // posted them, not a link between them. Cross-source authors still count.
    if (sourceCount === 1 && acc.contentRecordIds.size === 0 && !inCaseFile) {
      continue;
    }

    if (acc.kind === 'date') {
      if (sourceCount < 2 || Number(acc.normalized) >= recentYearFloor) continue;
    }

    // Single-source boilerplate: the same phrase on most of one source's records.
    if (sourceCount === 1 && !inCaseFile) {
      const [onlySource] = acc.sourceIds;
      const total = recordsPerSource.get(onlySource) ?? 0;
      if (recordCount >= 3 && recordCount / total >= 0.6) continue;
    }

    let score = recordCount * 1.5;
    if (sourceCount >= 2) score += sourceCount * 4.2;
    if (tierCount >= 2) score += tierCount * 3.0;
    if (acc.structuredHits > 0) score += 1.5;
    if (acc.kind === 'person_or_org') score += 2.0;
    if (acc.kind === 'date') score -= 1.0; // Years are useful context, slightly lower rank than people/orgs
    if (inCaseFile) score += 8.0;

    scored.push({
      id: `ent:${acc.normalized}`,
      name: acc.displayName,
      normalized: acc.normalized,
      kind: acc.kind,
      recordIds: Array.from(acc.recordIds),
      sourceIds: Array.from(acc.sourceIds),
      sourceCount,
      score: Math.round(score * 10) / 10,
      ...(acc.aliases.size > 0 ? { aliases: Array.from(acc.aliases) } : {}),
      ...(inCaseFile
        ? { inCaseFile: true, caseNames: Array.from(matchedCases!) }
        : {}),
    });
  }

  scored.sort((a, b) => {
    if (b.sourceCount !== a.sourceCount) return b.sourceCount - a.sourceCount;
    return b.score - a.score;
  });

  const topEntities = scored.slice(0, 16);

  return {
    entities: topEntities,
    edges: buildRecordLinks(records, topEntities, normalizedPrompt, promptTokens),
  };
}

/** True when `host` occurs in `text` as a whole host name, not inside a longer one. */
function containsHost(text: string, host: string): boolean {
  let from = 0;
  for (;;) {
    const at = text.indexOf(host, from);
    if (at < 0) return false;
    const before = at > 0 ? text[at - 1] : ' ';
    const after = text[at + host.length] ?? ' ';
    const isNameChar = (c: string) =>
      (c >= 'a' && c <= 'z') || (c >= '0' && c <= '9') || c === '-';
    if (!isNameChar(before) && before !== '.' && !isNameChar(after)) return true;
    from = at + 1;
  }
}

/**
 * Record-to-record links, each with the reasons it exists:
 * a shared structured identifier, a citation (one record names the other's
 * site or quotes its title), or a shared bridge entity.
 */
function buildRecordLinks(
  records: SearchRecord[],
  entities: BridgeEntity[],
  normalizedPrompt: string,
  promptTokens: Set<string>,
): ConnectionEdge[] {
  const pairs = new Map<string, PairLink>();
  const add = (x: string, y: string, reason: ConnectionReason, strength: number) => {
    if (x === y) return;
    const [from, to] = x < y ? [x, y] : [y, x];
    const key = `${from}__${to}`;
    let link = pairs.get(key);
    if (!link) {
      link = { from, to, reasons: [], sharedEntities: [], strength: 0 };
      pairs.set(key, link);
    }
    if (link.reasons.some((r) => r.kind === reason.kind && r.value === reason.value)) return;
    link.reasons.push(reason);
    link.strength += strength;
    if (reason.kind === 'entity') link.sharedEntities.push(reason.value);
  };
  // The inquiry's own handle or domain is on every record of a target sweep.
  const isPromptValue = (v: string) =>
    normalizedPrompt.includes(v) || isPromptToken(v, promptTokens);

  // Shared identifiers
  const byIdentifier = new Map<string, { display: string; ids: string[] }>();
  for (const r of records) {
    for (const [key, display] of recordIdentifiers(r)) {
      if (isPromptValue(key.slice(key.indexOf(':') + 1))) continue;
      const entry = byIdentifier.get(key) ?? { display, ids: [] };
      entry.ids.push(r.id);
      byIdentifier.set(key, entry);
    }
  }
  for (const { display, ids } of byIdentifier.values()) {
    if (ids.length < 2 || ids.length > MAX_IDENTIFIER_FANOUT) continue;
    for (let i = 0; i < ids.length; i += 1) {
      for (let j = i + 1; j < ids.length; j += 1) {
        add(ids[i], ids[j], { kind: 'identifier', value: display }, 3);
      }
    }
  }

  // Citations: B names A's own site, or quotes A's full title.
  const hostedBy = new Map<string, string[]>();
  for (const r of records) {
    const host = hostOf(r.url);
    if (!host || isGenericHost(host) || isPromptValue(host)) continue;
    hostedBy.set(host, [...(hostedBy.get(host) ?? []), r.id]);
  }
  const texts = records.map((r) => `${r.title} ${r.snippet}`.toLowerCase());
  records.forEach((b, bi) => {
    const sites = new Set(
      Array.from(recordIdentifiers(b).keys())
        .filter((k) => k.startsWith('site:'))
        .map((k) => k.slice(5)),
    );
    for (const [host, ids] of hostedBy) {
      // A host serving several records is a platform here, not a citation target.
      if (ids.length > 3 || ids.includes(b.id)) continue;
      if (sites.has(host) || containsHost(texts[bi], host)) {
        for (const a of ids) add(a, b.id, { kind: 'citation', value: host }, 3);
      }
    }
    records.forEach((a, ai) => {
      if (ai === bi) return;
      const title = a.title.toLowerCase().trim();
      if (title.length >= 24 && title.split(' ').length >= 4 && texts[bi].includes(title)) {
        add(a.id, b.id, { kind: 'citation', value: `“${a.title}”` }, 3);
      }
    });
  });

  // Shared bridge entities
  for (const entity of entities) {
    const rids = entity.recordIds;
    for (let i = 0; i < rids.length; i += 1) {
      for (let j = i + 1; j < rids.length; j += 1) {
        add(rids[i], rids[j], { kind: 'entity', value: entity.name }, entity.sourceCount >= 2 ? 2 : 1);
      }
    }
  }

  // Keep each record's strongest links rather than a global top-N, so a busy
  // hub doesn't crowd every other record off the board.
  const kept: ConnectionEdge[] = [];
  const degree = new Map<string, number>();
  const sorted = Array.from(pairs.values()).sort((a, b) => b.strength - a.strength);
  for (const link of sorted) {
    if (kept.length >= MAX_LINKS) break;
    const df = degree.get(link.from) ?? 0;
    const dt = degree.get(link.to) ?? 0;
    if (df >= LINKS_PER_RECORD && dt >= LINKS_PER_RECORD) continue;
    degree.set(link.from, df + 1);
    degree.set(link.to, dt + 1);
    kept.push({
      from: link.from,
      to: link.to,
      weight: link.sharedEntities.length,
      sharedEntities: link.sharedEntities,
      reasons: link.reasons,
      strength: link.strength,
    });
  }
  return kept;
}

export function generateDeterministicRabbitHoles(
  originalPrompt: string,
  graph: ConnectionGraph,
  records: SearchRecord[],
): RabbitHole[] {
  const holes: RabbitHole[] = [];
  const normPrompt = normalizeEntityKey(originalPrompt);
  const osintTarget = detectOsintTarget(originalPrompt, { lens: 'osint' });

  // Surface a 1-click real-name pivot when handle lookup discovers a real display name
  if (osintTarget?.kind === 'handle') {
    const aliasFreq = new Map<
      string,
      { display: string; count: number; maxScore: number }
    >();
    for (const r of records) {
      const fromMeta =
        typeof r.metadata?.discoveredName === 'string'
          ? r.metadata.discoveredName.trim()
          : '';
      const rawAlias =
        fromMeta || extractRealNameAliasFromTitle(r.title, osintTarget.value) || '';
      if (!rawAlias) continue;
      const key = foldDiacritics(rawAlias).toLowerCase();
      if (!key || key === osintTarget.value.toLowerCase()) continue;
      const existing = aliasFreq.get(key);
      const score = r.relevanceScore ?? 0;
      if (!existing) {
        aliasFreq.set(key, { display: rawAlias, count: 1, maxScore: score });
      } else {
        existing.count += 1;
        if (score > existing.maxScore) existing.maxScore = score;
        // Prefer richer native diacritic spelling when lengths match
        if (rawAlias !== foldDiacritics(rawAlias)) {
          existing.display = rawAlias;
        }
      }
    }

    const bestAlias = Array.from(aliasFreq.values()).sort(
      (a, b) => b.count * 20 + b.maxScore - (a.count * 20 + a.maxScore),
    )[0];

    if (bestAlias) {
      holes.push({
        title: `Pivot to real name: "${bestAlias.display}"`,
        query: bestAlias.display,
        reason: `Discovered real-name alias linked to @${osintTarget.value} — branch to sweep Facebook, regional press, LinkedIn & portfolios.`,
        recommendedLens: 'osint',
      });
    }
  }

  // Surface 1-click @handle pivots discovered during non-handle sweeps
  if (osintTarget?.kind !== 'handle') {
    const promptWordSource = osintTarget?.value || originalPrompt;
    const personWordSet = new Set(
      foldDiacritics(promptWordSource)
        .replace(/"/g, ' ')
        .toLowerCase()
        .split(/\s+/)
        .filter((w) => w.length >= 2),
    );
    const handleFreq = new Map<
      string,
      { display: string; sourceName: string; count: number; maxScore: number }
    >();

    const registerDiscoveredHandle = (rawHandle: string, r: SearchRecord) => {
      const cleanH = rawHandle.trim().replace(/^@/, '');
      if (!cleanH || cleanH.length < 3 || cleanH.length > 48) return;
      if (!/^[a-zA-Z0-9._-]+$/.test(cleanH)) return;
      const foldedLower = foldDiacritics(cleanH).toLowerCase();
      if (personWordSet.has(foldedLower)) return;

      const existing = handleFreq.get(foldedLower);
      const score = r.relevanceScore ?? 0;
      if (!existing) {
        handleFreq.set(foldedLower, {
          display: cleanH,
          sourceName: r.sourceName,
          count: 1,
          maxScore: score,
        });
      } else {
        existing.count += 1;
        if (score > existing.maxScore) {
          existing.maxScore = score;
          existing.sourceName = r.sourceName;
        }
      }
    };

    for (const r of records) {
      const dh = r.metadata?.discoveredHandles;
      if (typeof dh === 'string') {
        for (const item of dh.split(',')) {
          if (item.trim()) registerDiscoveredHandle(item, r);
        }
      }
      if (typeof r.metadata?.channelHandle === 'string') {
        registerDiscoveredHandle(r.metadata.channelHandle, r);
      }
      if (typeof r.metadata?.handle === 'string') {
        registerDiscoveredHandle(r.metadata.handle, r);
      }
    }

    const topHandles = Array.from(handleFreq.values())
      .sort((a, b) => b.count * 20 + b.maxScore - (a.count * 20 + a.maxScore))
      .slice(0, 2);

    for (const h of topHandles) {
      holes.push({
        title: `Pivot to discovered handle: "@${h.display}"`,
        query: `@${h.display}`,
        reason: `Discovered linked handle via ${h.sourceName} — sweep all 15 social & developer platforms for @${h.display}.`,
        recommendedLens: 'osint',
      });
    }
  }

  const interestingEntities = graph.entities
    .filter(
      (e) =>
        e.kind !== 'date' &&
        e.normalized !== normPrompt &&
        !normPrompt.includes(e.normalized),
    )
    .slice(0, 4);

  for (const entity of interestingEntities) {
    const matchedRecords = records.filter((r) => entity.recordIds.includes(r.id));
    const hasPrimary = matchedRecords.some((r) => r.tier === 'primary');
    const hasCommunity = matchedRecords.some((r) => r.tier === 'community');
    const hasArchive = matchedRecords.some((r) => r.tier === 'archive');

    const recommendedLens =
      hasCommunity && hasPrimary
        ? 'osint'
        : hasPrimary && !hasArchive
          ? 'primary'
          : hasCommunity
            ? 'osint'
            : hasArchive
              ? 'deep'
              : 'all';

    holes.push({
      title: `Trace "${entity.name}"`,
      query: entity.name,
      reason:
        entity.sourceCount >= 2
          ? `Bridges ${entity.sourceCount} independent sources across ${entity.recordIds.length} records.`
          : `Recurring thread across ${entity.recordIds.length} retrieved records.`,
      recommendedLens,
    });
  }

  if (holes.length < 3 && graph.entities.length > 0) {
    const first = graph.entities[0];
    holes.push({
      title: `Cross-check ${first.name} in FOIA & Financial Filings`,
      query: `${first.name} FOIA OR foundation OR grant`,
      reason:
        'Test whether historical or esoteric references intersect with government releases or IRS 990s.',
      recommendedLens: 'primary',
    });
  }

  if (holes.length < 4) {
    holes.push({
      title: 'Probe Archived & Deleted Web References',
      query: originalPrompt,
      reason:
        'Re-run under Deleted & Deep lens to check global press (GDELT) and Wayback Machine patterns.',
      recommendedLens: 'deep',
    });
  }

  const dedupedHoles: RabbitHole[] = [];
  const seenHoleKeys = new Set<string>();
  for (const h of holes) {
    const key = h.query.trim().replace(/^@/, '').toLowerCase();
    if (!key || seenHoleKeys.has(key)) continue;
    seenHoleKeys.add(key);
    dedupedHoles.push(h);
  }

  return dedupedHoles.slice(0, 5);
}
