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

function normalizeEntityKey(raw: string): string {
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

function extractTextCandidates(text: string): string[] {
  const found: string[] = [];
  if (!text) return found;

  // Multi-word capitalized phrases (e.g. "John Dee", "Stanford Research Institute")
  // Excludes "and" bridging and requires ending on a capitalized word so phrases like "John Dee and the" never fuse.
  const phraseRegex =
    /\b([A-Z][a-zA-Z'’-]{1,20}(?:(?:\s+(?:of|the|for|de|von|van|al))?\s+[A-Z][a-zA-Z'’-]{1,20}){1,3})\b/g;
  for (const match of text.matchAll(phraseRegex)) {
    const phrase = match[1].trim();
    if (phrase.split(/\s+/).length >= 2 && phrase.length <= 58) {
      found.push(phrase);
    }
  }

  // Notable acronyms (CIA, FBI, SRI, OTO, NSA, DARPA, MKULTRA)
  const acronymRegex = /\b([A-Z]{3,10})\b/g;
  for (const match of text.matchAll(acronymRegex)) {
    const acr = match[1];
    if (
      acr !== 'THE' &&
      acr !== 'AND' &&
      acr !== 'FOR' &&
      acr !== 'PDF' &&
      acr !== 'FOIA' &&
      acr !== 'URL' &&
      acr !== 'HTML' &&
      acr !== 'HTTP' &&
      acr !== 'HTTPS' &&
      acr !== 'SEC' &&
      acr !== 'IRS'
    ) {
      found.push(acr);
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
}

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
  };

  for (const record of records) {
    for (const author of record.authors) {
      registerCandidate(author, record, true, true);
    }
    for (const ent of record.rawEntities) {
      registerCandidate(ent, record, true, false);
    }
    for (const tag of record.tags) {
      registerCandidate(tag, record, true, false);
    }
    for (const candidate of extractTextCandidates(
      `${record.title}. ${record.snippet}`,
    )) {
      registerCandidate(candidate, record, false, false);
    }
  }

  const promptTokens = new Set(
    normalizedPrompt.split(/\s+/).filter((t) => t.length >= 3),
  );

  const scored: BridgeEntity[] = [];
  for (const acc of accMap.values()) {
    const matchedCases = caseEntityMap.get(acc.normalized);
    const inCaseFile = Boolean(matchedCases && matchedCases.size > 0);
    const recordCount = acc.recordIds.size;
    const sourceCount = acc.sourceIds.size;
    const tierCount = acc.tiers.size;

    // Require at least 2 records unless it matches a saved Case File entity
    if (recordCount < 2 && !inCaseFile) continue;

    // Avoid trivial single-word prompt echoes unless they bridge multiple sources
    const isSinglePromptToken =
      !acc.normalized.includes(' ') && promptTokens.has(acc.normalized);
    if (isSinglePromptToken && sourceCount < 2) continue;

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

  // Build record-to-record co-occurrence edges via shared bridge entities
  const edgeMap = new Map<
    string,
    { from: string; to: string; sharedEntities: string[] }
  >();

  for (const entity of topEntities) {
    const rids = entity.recordIds;
    for (let i = 0; i < rids.length; i += 1) {
      for (let j = i + 1; j < rids.length; j += 1) {
        const [a, b] = rids[i] < rids[j] ? [rids[i], rids[j]] : [rids[j], rids[i]];
        const key = `${a}__${b}`;
        let edge = edgeMap.get(key);
        if (!edge) {
          edge = { from: a, to: b, sharedEntities: [] };
          edgeMap.set(key, edge);
        }
        if (!edge.sharedEntities.includes(entity.name)) {
          edge.sharedEntities.push(entity.name);
        }
      }
    }
  }

  const edges: ConnectionEdge[] = Array.from(edgeMap.values())
    .map((e) => ({
      from: e.from,
      to: e.to,
      weight: e.sharedEntities.length,
      sharedEntities: e.sharedEntities,
    }))
    .sort((a, b) => b.weight - a.weight)
    .slice(0, 45);

  return {
    entities: topEntities,
    edges,
  };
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
