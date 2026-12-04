import { SearchRecord } from '@/types/search';
import { detectOsintTarget, foldDiacritics } from '@/lib/osintDetect';
import { parseQueryOperators } from '@/lib/queryOperators';
import { escapeRegExp } from '@/lib/connectors/http';

const STOPWORDS = new Set([
  'the',
  'and',
  'for',
  'with',
  'about',
  'what',
  'who',
  'are',
  'is',
  'was',
  'were',
  'in',
  'on',
  'of',
  'to',
  'a',
  'an',
  'by',
  'from',
  'that',
  'this',
  'these',
  'those',
  'into',
  'between',
  'or',
  'as',
  'at',
  'be',
  'do',
  'does',
  'did',
  'can',
  'how',
  'why',
  'where',
  'when',
]);

// Search-medium / provenance modifiers that boost precision when present,
// without dropping genuine subject records from scholarship/archives.
const INTENT_MODIFIERS = new Set([
  'foia',
  'file',
  'files',
  'document',
  'documents',
  'record',
  'records',
  'video',
  'videos',
  'youtube',
  'info',
  'data',
]);

const ARABIC_TO_ROMAN: Record<string, string> = {
  '1': 'i',
  '2': 'ii',
  '3': 'iii',
  '4': 'iv',
  '5': 'v',
  '6': 'vi',
  '7': 'vii',
  '8': 'viii',
  '9': 'ix',
  '10': 'x',
};

const ROMAN_TO_ARABIC: Record<string, string> = Object.fromEntries(
  Object.entries(ARABIC_TO_ROMAN).map(([a, r]) => [r, a]),
);

const BASE_EXPANSIONS: Record<string, string[]> = {
  gta: ['grand theft auto'],
  ww2: ['world war 2', 'world war ii', 'second world war'],
  wwii: ['world war 2', 'world war ii', 'second world war'],
  ww1: ['world war 1', 'world war i', 'first world war'],
  wwi: ['world war 1', 'world war i', 'first world war'],
};

const TERM_SYNONYMS: Record<string, string[]> = {
  occult: [
    'esoteric',
    'satanic',
    'ritual',
    'hermetic',
    'illuminati',
    'masonic',
    'freemason',
    'symbolism',
    'mystic',
    'gnostic',
  ],
  conspiracy: [
    'psyop',
    'coverup',
    'cover up',
    'agenda',
    'hidden',
    'secret',
  ],
  secrets: ['secret', 'hidden', 'classified', 'declassified', 'mystery'],
  mystery: ['mysteries', 'unexplained', 'secret', 'hidden', 'enigma'],
};

export function buildTopicalQuery(prompt: string): string {
  const c = parsePromptConstraints(prompt);
  const parts = [...c.anchored.map((a) => a.label), ...c.topicalTerms];
  return parts.length > 0 ? parts.join(' ') : prompt.trim();
}

export interface AnchoredCompound {
  label: string;
  bases: string[];
  targetArabic?: string;
  targetRoman?: string;
  aliases: string[];
}

export interface PromptConstraints {
  rawPrompt: string;
  normalizedPrompt: string;
  anchored: AnchoredCompound[];
  topicalTerms: string[];
  intentModifiers: string[];
  exactPhrases: string[];
  excludedTerms: string[];
  excludedDomains: string[];
  siteFilters: string[];
}

function normalizeForMatch(text: string): string {
  return foldDiacritics(text)
    .toLowerCase()
    .replace(/\b([cf])\+\+/g, '$1plusplus')
    .replace(/\b([cf])#/g, '$1sharp')
    .replace(/(?:^|\s)\.net\b/g, ' dotnet')
    .replace(/['’]s\b/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const PERSON_NAME_PARTICLES = new Set([
  'de',
  'del',
  'da',
  'di',
  'dos',
  'das',
  'van',
  'von',
  'der',
  'den',
  'la',
  'le',
  'el',
  'al',
  'bin',
  'ibn',
]);

function containsExactHandle(rawText: string, handle: string): boolean {
  const foldedHandle = foldDiacritics(handle).trim().toLowerCase();
  if (!foldedHandle || !rawText) return false;
  const foldedText = foldDiacritics(rawText);
  const escaped = escapeRegExp(foldedHandle);
  if (
    new RegExp(`(?:^|[^a-z0-9])${escaped}(?:$|[^a-z0-9])`, 'i').test(
      foldedText,
    )
  ) {
    return true;
  }
  // Allow separator variants (petarbacic_photography <-> petarbacic.photography / - / glued)
  // while STILL rejecting space/colon splits ("ARTEMIS: 99%", "Gov. Schwarzenegger")
  if (/[._-]/.test(foldedHandle)) {
    const parts = foldedHandle.split(/[._-]+/).filter(Boolean);
    if (parts.length >= 2) {
      const variantPattern = parts.map(escapeRegExp).join('[._-]?');
      if (
        new RegExp(`(?:^|[^a-z0-9])${variantPattern}(?:$|[^a-z0-9])`, 'i').test(
          foldedText,
        )
      ) {
        return true;
      }
    }
  }
  return false;
}

function containsWholePhrase(normalizedText: string, phrase: string): boolean {
  if (!phrase) return false;
  const escaped = escapeRegExp(phrase);
  const re = new RegExp(`(?:^|\\s)${escaped}(?:$|\\s)`);
  return re.test(normalizedText);
}

function containsTerm(normalizedText: string, compactText: string, term: string): boolean {
  const escaped = escapeRegExp(term);
  if (term.length >= 5) {
    // Allow close morphological forms (e.g. occult -> occultism, esoteric -> esotericism)
    const stemRe = new RegExp(`(?:^|\\s)${escaped}[a-z]{0,5}(?:$|\\s)`);
    if (stemRe.test(normalizedText)) return true;

    // Bounded European/Slavic noun case-ending inflection matching (e.g. Nikica -> Nikice/Nikici, Zovko -> Zovka)
    if (term.length >= 5 && /[aeio]$/.test(term)) {
      const stem = term.slice(0, -1);
      if (stem.length >= 4) {
        const inflectedRe = new RegExp(
          `(?:^|\\s)${escapeRegExp(stem)}(?:[aeiou]|om|em|im|am|oj|og|ov|ev)(?:$|\\s)`,
        );
        if (inflectedRe.test(normalizedText)) return true;
      }
    }

    // Cross-suffix root matching (e.g. photography <-> photographer, journalism <-> journalist)
    if (term.length >= 6) {
      const root = term.replace(
        /(?:ists|ist|isms|ism|ies|y|ic|ical|ers|er|ors|or|ing|ative|ive|tion|sion|ment|ness|s)$/i,
        '',
      );
      if (root.length >= 5 && root !== term) {
        const rootRe = new RegExp(`(?:^|\\s)${escapeRegExp(root)}[a-z]{0,7}(?:$|\\s)`);
        if (rootRe.test(normalizedText)) return true;
      }
    }

    const compactTerm = term.replace(/\s+/g, '');
    if (compactTerm.length >= 5 && compactText.includes(compactTerm)) return true;
  } else {
    const exactRe = new RegExp(`(?:^|\\s)${escaped}(?:$|\\s)`);
    if (exactRe.test(normalizedText)) return true;
  }
  return false;
}

export function parsePromptConstraints(
  prompt: string,
  lens?: string,
): PromptConstraints {
  const operators = parseQueryOperators(prompt);
  const osintTarget = detectOsintTarget(prompt, { lens });

  // For handles, keep the handle protected as one unit so artemis_99 / u/artemis_12
  // is never split into separate words or version-number anchors.
  if (osintTarget?.kind === 'handle') {
    const contextRaw = (osintTarget.contextTerms ?? []).join(' ').trim();
    const normalizedCtx = contextRaw ? normalizeForMatch(contextRaw) : '';
    const ctxTokens = normalizedCtx
      ? normalizedCtx
          .split(' ')
          .filter((tok) => tok && !STOPWORDS.has(tok) && tok.length >= 2)
      : [];

    const topicalTerms: string[] = [osintTarget.value.toLowerCase()];
    const intentModifiers: string[] = [];
    for (const tok of ctxTokens) {
      if (INTENT_MODIFIERS.has(tok)) {
        if (!intentModifiers.includes(tok)) intentModifiers.push(tok);
      } else if (!topicalTerms.includes(tok)) {
        topicalTerms.push(tok);
      }
    }

    const lowerHandle = osintTarget.value.toLowerCase();
    const handleExactPhrases = operators.exactPhrases
      .map((ph) => normalizeForMatch(ph))
      .filter(
        (ph) =>
          ph.length >= 2 &&
          ph !== normalizeForMatch(lowerHandle) &&
          ph !== normalizeForMatch(`u ${lowerHandle}`),
      );

    return {
      rawPrompt: prompt,
      normalizedPrompt: [lowerHandle, normalizedCtx]
        .filter(Boolean)
        .join(' '),
      anchored: [],
      topicalTerms,
      intentModifiers,
      exactPhrases: handleExactPhrases,
      excludedTerms: operators.excludedTerms,
      excludedDomains: operators.excludedDomains,
      siteFilters: operators.siteFilters,
    };
  }

  let promptToParse = operators.cleanedPrompt || prompt;
  if (osintTarget?.kind === 'domain') {
    promptToParse = promptToParse
      .replace(osintTarget.rawMatch, ` ${osintTarget.rootLabel} `)
      .trim();
  } else if (osintTarget?.kind === 'person') {
    promptToParse = promptToParse.replace(/^(?:person|people):\s*/i, '').trim();
  }

  const normalizedPrompt = normalizeForMatch(promptToParse);
  const rawTokens = normalizedPrompt.split(' ').filter(Boolean);

  const tokens = rawTokens.filter((tok) => {
    if (STOPWORDS.has(tok)) return false;
    if (/^\d+$/.test(tok) || ROMAN_TO_ARABIC[tok]) return true;
    return tok.length >= 2;
  });

  const anchored: AnchoredCompound[] = [];
  const consumedIndices = new Set<number>();

  for (let i = 0; i < tokens.length - 1; i += 1) {
    const base = tokens[i];
    const next = tokens[i + 1];
    const isNum = /^([1-9]|1[0-9]|20|51|33|911)$/.test(next);
    const isRoman = Boolean(ROMAN_TO_ARABIC[next]);

    if ((isNum || isRoman) && !/^\d+$/.test(base) && !ROMAN_TO_ARABIC[base]) {
      const targetArabic = isNum ? next : ROMAN_TO_ARABIC[next];
      const targetRoman = isRoman ? next : ARABIC_TO_ROMAN[next];
      const bases = [base, ...(BASE_EXPANSIONS[base] ?? [])];

      const aliases: string[] = [];
      for (const b of bases) {
        if (targetArabic) {
          aliases.push(`${b} ${targetArabic}`);
          if (!b.includes(' ')) aliases.push(`${b}${targetArabic}`);
        }
        if (targetRoman) {
          aliases.push(`${b} ${targetRoman}`);
          if (!b.includes(' ')) aliases.push(`${b}${targetRoman}`);
        }
      }

      anchored.push({
        label: `${base} ${next}`,
        bases,
        targetArabic,
        targetRoman,
        aliases: Array.from(new Set(aliases)),
      });
      consumedIndices.add(i);
      consumedIndices.add(i + 1);
      i += 1;
    }
  }

  const topicalTerms: string[] = [];
  const intentModifiers: string[] = [];

  tokens.forEach((tok, idx) => {
    if (consumedIndices.has(idx)) return;
    if (INTENT_MODIFIERS.has(tok)) {
      if (!intentModifiers.includes(tok)) intentModifiers.push(tok);
    } else if (!topicalTerms.includes(tok)) {
      topicalTerms.push(tok);
    }
  });

  // If everything was classified as intent modifiers, promote them to topical terms
  if (anchored.length === 0 && topicalTerms.length === 0 && intentModifiers.length > 0) {
    topicalTerms.push(...intentModifiers.splice(0, intentModifiers.length));
  }

  const exactPhrases =
    osintTarget?.kind === 'person'
      ? []
      : operators.exactPhrases
          .map((ph) => normalizeForMatch(ph))
          .filter((ph) => ph.length >= 2);

  return {
    rawPrompt: prompt,
    normalizedPrompt,
    anchored,
    topicalTerms,
    intentModifiers,
    exactPhrases,
    excludedTerms: operators.excludedTerms,
    excludedDomains: operators.excludedDomains,
    siteFilters: operators.siteFilters,
  };
}

function hasAnchorVersionConflict(
  normalizedText: string,
  anchor: AnchoredCompound,
): boolean {
  const matchedTarget = anchor.aliases.some((alias) =>
    containsWholePhrase(normalizedText, alias),
  );
  if (matchedTarget) return false;

  for (const base of anchor.bases) {
    const escapedBase = escapeRegExp(base);
    const re = new RegExp(
      `(?:^|\\s)${escapedBase}\\s*([0-9]+|i|ii|iii|iv|v|vi|vii|viii|ix|x)(?:$|\\s)`,
      'g',
    );
    for (const match of normalizedText.matchAll(re)) {
      const foundVer = match[1];
      if (
        foundVer !== anchor.targetArabic &&
        foundVer !== anchor.targetRoman
      ) {
        return true;
      }
    }
  }
  return false;
}

export interface PrecisionFilterResult {
  records: SearchRecord[];
  filteredOutCount: number;
  precisionNote?: string;
}

export function filterAndScoreRecords(
  records: SearchRecord[],
  prompt: string,
  lens?: string,
): PrecisionFilterResult {
  const osintTarget = detectOsintTarget(prompt, { lens });

  const allFoldedNameTokens =
    osintTarget?.kind === 'person'
      ? normalizeForMatch(osintTarget.value).split(' ').filter(Boolean)
      : [];
  const optionalPersonTokens: string[] = [];
  const personNameTokens: string[] = [];
  allFoldedNameTokens.forEach((tok, idx) => {
    const isMiddle = idx > 0 && idx < allFoldedNameTokens.length - 1;
    if (isMiddle && (tok.length === 1 || PERSON_NAME_PARTICLES.has(tok))) {
      optionalPersonTokens.push(tok);
    } else if (tok.length >= 2) {
      personNameTokens.push(tok);
    }
  });
  const compactRequiredName = personNameTokens.join('');
  const compactFullWithOptional = allFoldedNameTokens.join('');
  const surnameToken =
    personNameTokens.length >= 2
      ? personNameTokens[personNameTokens.length - 1]
      : '';
  const orderedNamePhrase = personNameTokens.join(' ');
  const fullNamePhraseWithOptional = allFoldedNameTokens.join(' ');
  const reversedNamePhrase =
    personNameTokens.length === 2
      ? `${personNameTokens[1]} ${personNameTokens[0]}`
      : '';

  const constraints = parsePromptConstraints(prompt, lens);
  const totalTopicalUnits =
    constraints.anchored.length + constraints.topicalTerms.length;
  const hasPowerOperators =
    constraints.siteFilters.length > 0 ||
    constraints.excludedTerms.length > 0 ||
    constraints.excludedDomains.length > 0 ||
    constraints.exactPhrases.length > 0;

  if (totalTopicalUnits === 0 && !hasPowerOperators) {
    return { records, filteredOutCount: 0 };
  }

  const nameTokenSet = new Set(allFoldedNameTokens);
  const personContextTerms =
    osintTarget?.kind === 'person'
      ? constraints.topicalTerms.filter((t) => !nameTokenSet.has(t))
      : [];

  const strictMatches: SearchRecord[] = [];
  const conflictFreePartials: SearchRecord[] = [];
  let filteredOutCount = 0;

  const extractHost = (rawUrl: string): string => {
    try {
      return new URL(rawUrl).hostname.toLowerCase().replace(/^www\./, '');
    } catch {
      return '';
    }
  };

  for (const record of records) {
    const rawBodyParts = [
      record.snippet,
      record.url,
      ...record.authors,
      ...record.tags,
      ...record.rawEntities,
    ].join(' ');
    const rawTitleUrl = `${record.title} ${record.url}`.toLowerCase();
    const rawCombined = `${record.title} ${rawBodyParts}`.toLowerCase();
    const recordHost = extractHost(record.url);

    const normTitle = normalizeForMatch(record.title);
    const normBody = normalizeForMatch(rawBodyParts);
    const normFull = `${normTitle} ${normBody}`.trim();
    const compactTitle = normTitle.replace(/\s+/g, '');
    const compactFull = normFull.replace(/\s+/g, '');

    // 0. Power-user hard operator gates (site:, -excludedDomain, -excludedTerm)
    if (constraints.siteFilters.length > 0) {
      const matchedSite =
        Boolean(recordHost) &&
        constraints.siteFilters.some(
          (sf) => recordHost === sf || recordHost.endsWith(`.${sf}`),
        );
      if (!matchedSite) {
        filteredOutCount += 1;
        continue;
      }
    }

    if (
      constraints.excludedDomains.length > 0 &&
      recordHost &&
      constraints.excludedDomains.some(
        (ed) => recordHost === ed || recordHost.endsWith(`.${ed}`),
      )
    ) {
      filteredOutCount += 1;
      continue;
    }

    if (constraints.excludedTerms.length > 0) {
      const hostLabels = recordHost ? recordHost.split('.').slice(0, -1) : [];
      const hitExcluded = constraints.excludedTerms.some((ex) => {
        const normEx = normalizeForMatch(ex);
        return (
          (normEx && containsWholePhrase(normFull, normEx)) ||
          hostLabels.includes(ex)
        );
      });
      if (hitExcluded) {
        filteredOutCount += 1;
        continue;
      }
    }

    // Structured OSINT records directly matched by exact @handle, channel, linked social, or domain recon
    const osintExactLevel = Number(record.metadata?.osintExact);
    if (osintExactLevel === 1) {
      strictMatches.push({
        ...record,
        relevanceScore: Math.max(96, record.relevanceScore ?? 96),
        matchReasons: ['osint:verified-target', ...(record.matchReasons ?? [])],
      });
      continue;
    }
    if (osintExactLevel === 2) {
      strictMatches.push({
        ...record,
        relevanceScore: Math.max(84, record.relevanceScore ?? 84),
        matchReasons: ['osint:username-candidate', ...(record.matchReasons ?? [])],
      });
      continue;
    }

    const exactIndexMatch = record.metadata?.exactIndexMatch;
    const isExactIndexBacked =
      exactIndexMatch === 'youtube-channel' || exactIndexMatch === 'press';

    // Quoted exact-phrase gate for non-person queries (e.g. "Operation Paperclip", "Bank of America", u/handle "AMA")
    let phraseTitleHits = 0;
    let phraseBodyHits = 0;
    if (constraints.exactPhrases.length > 0 && !isExactIndexBacked) {
      let missingPhrase = false;
      for (const phrase of constraints.exactPhrases) {
        const compactPhrase = phrase.replace(/\s+/g, '');
        const inTitle =
          containsWholePhrase(normTitle, phrase) ||
          (compactPhrase.length >= 6 && compactTitle.includes(compactPhrase));
        const inBody =
          !inTitle &&
          (containsWholePhrase(normFull, phrase) ||
            (compactPhrase.length >= 6 && compactFull.includes(compactPhrase)));
        if (!inTitle && !inBody) {
          missingPhrase = true;
          break;
        }
        if (inTitle) phraseTitleHits += 1;
        else phraseBodyHits += 1;
      }
      if (missingPhrase) {
        filteredOutCount += 1;
        continue;
      }
    }

    // Hard precision gate for explicit handle targets
    if (osintTarget?.kind === 'handle') {
      const handleInTitleOrUrl = containsExactHandle(
        rawTitleUrl,
        osintTarget.value,
      );
      const handleMatched =
        handleInTitleOrUrl || containsExactHandle(rawCombined, osintTarget.value);
      if (!handleMatched) {
        const exactIndexMatch = record.metadata?.exactIndexMatch;
        if (exactIndexMatch === 'youtube-channel') {
          strictMatches.push({
            ...record,
            relevanceScore: 66,
            matchReasons: ['youtube:matched-channel'],
          });
          continue;
        }
        if (exactIndexMatch === 'press') {
          strictMatches.push({
            ...record,
            relevanceScore: 64,
            matchReasons: ['press:body-mention'],
          });
          continue;
        }
        filteredOutCount += 1;
        continue;
      }

      const handleCtxTerms = (osintTarget.contextTerms ?? [])
        .map((c) => normalizeForMatch(c))
        .filter((c) => c.length >= 2);
      const ctxMatches = handleCtxTerms.filter((c) =>
        containsTerm(normFull, compactFull, c),
      ).length;

      const handleScore = Math.min(
        94,
        (handleInTitleOrUrl ? 82 : 70) +
          ctxMatches * 6 +
          (record.tier === 'community' ? 4 : 0),
      );
      strictMatches.push({
        ...record,
        relevanceScore: handleScore,
        matchReasons: [
          'handle:exact',
          ...(handleInTitleOrUrl ? ['handle:title-url'] : []),
          ...(ctxMatches > 0 ? ['handle:context'] : []),
        ],
      });
      continue;
    }

    // Hard precision gate for person targets (never allow context-only matches into strictMatches)
    if (osintTarget?.kind === 'person' && personNameTokens.length >= 2) {
      const titleUrlNorm = `${normTitle} ${normalizeForMatch(record.url)}`.trim();
      const titleUrlCompact = titleUrlNorm.replace(/\s+/g, '');

      const matchesCompactFullName =
        (compactRequiredName.length >= 6 &&
          compactFull.includes(compactRequiredName)) ||
        (compactRequiredName.length >= 4 &&
          titleUrlCompact.includes(compactRequiredName)) ||
        (compactFullWithOptional.length >= 6 &&
          compactFull.includes(compactFullWithOptional)) ||
        (compactFullWithOptional.length >= 4 &&
          titleUrlCompact.includes(compactFullWithOptional));

      const allNameTokensMatched =
        personNameTokens.every((tok) => containsTerm(normFull, compactFull, tok)) ||
        matchesCompactFullName;

      const contextMatched = personContextTerms.filter((tok) =>
        containsTerm(normFull, compactFull, tok),
      ).length;

      if (allNameTokensMatched) {
        const allNameInTitleOrUrl =
          personNameTokens.every((tok) =>
            containsTerm(titleUrlNorm, titleUrlCompact, tok),
          ) ||
          (compactRequiredName.length >= 4 &&
            titleUrlCompact.includes(compactRequiredName)) ||
          (compactFullWithOptional.length >= 4 &&
            titleUrlCompact.includes(compactFullWithOptional));

        const adjacentNamePhrase =
          containsWholePhrase(normFull, orderedNamePhrase) ||
          Boolean(
            fullNamePhraseWithOptional &&
              containsWholePhrase(normFull, fullNamePhraseWithOptional),
          ) ||
          Boolean(
            reversedNamePhrase && containsWholePhrase(normFull, reversedNamePhrase),
          ) ||
          matchesCompactFullName;

        const exactTitlePhrase =
          containsWholePhrase(normTitle, orderedNamePhrase) ||
          Boolean(
            fullNamePhraseWithOptional &&
              containsWholePhrase(normTitle, fullNamePhraseWithOptional),
          );

        const optionalMiddleMatched =
          optionalPersonTokens.length > 0 &&
          optionalPersonTokens.every((tok) =>
            containsWholePhrase(normFull, tok),
          );

        let personScore = allNameInTitleOrUrl
          ? 84
          : adjacentNamePhrase
            ? 76
            : 68;
        personScore += Math.min(14, contextMatched * 7);
        if (record.tier === 'community' || Boolean(record.metadata?.platform)) {
          personScore += 4;
        }
        if (exactTitlePhrase) personScore += 3;
        if (optionalMiddleMatched) personScore += 3;

        strictMatches.push({
          ...record,
          relevanceScore: Math.min(100, Math.round(personScore)),
          matchReasons: [
            'person:full-name',
            ...(allNameInTitleOrUrl ? ['person:title-url'] : []),
            ...(contextMatched > 0 ? ['person:context'] : []),
          ],
        });
        continue;
      }

      const exactIndexMatch = record.metadata?.exactIndexMatch;
      if (exactIndexMatch === 'youtube-channel') {
        strictMatches.push({
          ...record,
          relevanceScore: 66,
          matchReasons: ['youtube:matched-channel'],
        });
        continue;
      }
      if (exactIndexMatch === 'press') {
        strictMatches.push({
          ...record,
          relevanceScore: Math.min(70, 60 + Math.min(8, contextMatched * 4)),
          matchReasons: ['press:body-mention'],
        });
        continue;
      }

      // Close surname + context leads only (never random single-word matches)
      const surnameMatched =
        Boolean(surnameToken) && containsTerm(normFull, compactFull, surnameToken);
      const surnameInTitle =
        Boolean(surnameToken) &&
        containsTerm(normTitle, compactTitle, surnameToken);

      if (surnameMatched && (contextMatched >= 1 || surnameInTitle)) {
        const partialScore = Math.min(
          64,
          45 + (surnameInTitle ? 10 : 0) + Math.min(10, contextMatched * 5),
        );
        conflictFreePartials.push({
          ...record,
          relevanceScore: partialScore,
          matchReasons: ['person:surname-lead'],
        });
      } else {
        filteredOutCount += 1;
      }
      continue;
    }

    // 1. Hard version conflict check (e.g. GTA 5 when searching GTA 6)
    let versionConflict = false;
    let anchoredMatched = 0;
    let anchoredInTitle = 0;
    const matchReasons: string[] = [];

    for (const anchor of constraints.anchored) {
      if (hasAnchorVersionConflict(normFull, anchor)) {
        versionConflict = true;
        break;
      }
      const inTitle = anchor.aliases.some((al) =>
        containsWholePhrase(normTitle, al),
      );
      const inFull =
        inTitle ||
        anchor.aliases.some((al) => containsWholePhrase(normFull, al));

      if (inFull) {
        anchoredMatched += 1;
        if (inTitle) anchoredInTitle += 1;
        matchReasons.push(`exact:${anchor.label}`);
      }
    }

    if (versionConflict) {
      filteredOutCount += 1;
      continue;
    }

    // Every anchored compound in the prompt MUST match strictly
    if (
      constraints.anchored.length > 0 &&
      anchoredMatched < constraints.anchored.length
    ) {
      filteredOutCount += 1;
      continue;
    }

    // 2. Match remaining topical terms (exact/stem full credit, thematic synonym partial credit)
    let termsMatched = 0;
    let termsInTitle = 0;
    let synonymMatches = 0;
    let synonymInTitle = 0;

    for (const term of constraints.topicalTerms) {
      const inTitle = containsTerm(normTitle, compactTitle, term);
      const inFull = inTitle || containsTerm(normFull, compactFull, term);
      if (inFull) {
        termsMatched += 1;
        if (inTitle) termsInTitle += 1;
        matchReasons.push(`term:${term}`);
        continue;
      }

      const syns = TERM_SYNONYMS[term];
      if (syns && syns.length > 0) {
        const synTitle = syns.some((s) => containsTerm(normTitle, compactTitle, s));
        const synFull =
          synTitle || syns.some((s) => containsTerm(normFull, compactFull, s));
        if (synFull) {
          termsMatched += 1;
          synonymMatches += 1;
          if (synTitle) synonymInTitle += 1;
          matchReasons.push(`thematic:${term}`);
        }
      }
    }

    // 3. Intent modifier boosts
    let modifierBoost = 0;
    for (const mod of constraints.intentModifiers) {
      if (containsTerm(normFull, compactFull, mod)) {
        modifierBoost += 8;
        matchReasons.push(`intent:${mod}`);
      } else if (
        mod === 'foia' &&
        (record.tier === 'primary' || record.sourceId === 'documentcloud')
      ) {
        modifierBoost += 6;
      } else if (mod === 'youtube' || mod === 'videos' || mod === 'video') {
        if (record.sourceId === 'youtube') modifierBoost += 8;
      }
    }

    const totalMatched = anchoredMatched + termsMatched;
    const minRequired =
      totalTopicalUnits === 0
        ? 0
        : totalTopicalUnits === 1
          ? 1
          : Math.max(2, Math.ceil(totalTopicalUnits * 0.6));

    // Consecutive bigram phrase proximity check
    let bigramInTitle = false;
    let bigramInBody = false;
    if (constraints.topicalTerms.length >= 2) {
      for (let i = 0; i < constraints.topicalTerms.length - 1; i += 1) {
        const pair = `${constraints.topicalTerms[i]} ${constraints.topicalTerms[i + 1]}`;
        if (containsWholePhrase(normTitle, pair)) {
          bigramInTitle = true;
          break;
        }
        if (containsWholePhrase(normFull, pair)) {
          bigramInBody = true;
        }
      }
    }

    // Score 0..100
    let score = 0;
    if (constraints.normalizedPrompt.length >= 4 && normTitle.includes(constraints.normalizedPrompt)) {
      score += 40;
    }
    score += phraseTitleHits * 22 + phraseBodyHits * 14;
    if (phraseTitleHits > 0 || phraseBodyHits > 0) {
      matchReasons.push('operator:exact-phrase');
    }
    if (bigramInTitle) {
      score += 10;
      matchReasons.push('phrase:adjacent-title');
    } else if (bigramInBody) {
      score += 6;
      matchReasons.push('phrase:adjacent');
    }
    score += anchoredInTitle * 32 + (anchoredMatched - anchoredInTitle) * 20;
    const exactTermsCount = termsMatched - synonymMatches;
    score += termsInTitle * 22 + Math.max(0, exactTermsCount - termsInTitle) * 14;
    score += synonymInTitle * 11 + Math.max(0, synonymMatches - synonymInTitle) * 7;
    if (totalTopicalUnits > 0 && totalMatched === totalTopicalUnits && synonymMatches === 0) {
      score += 18;
    } else if (totalTopicalUnits > 0 && totalMatched === totalTopicalUnits) {
      score += 8;
    }
    score += modifierBoost;
    if (
      record.tier === 'open_web' &&
      (record.snippet?.trim().length ?? 0) < 25 &&
      !record.date
    ) {
      score = Math.max(0, score - 6);
    }
    const clampedScore = Math.min(100, Math.round(score));

    const scoredRecord: SearchRecord = {
      ...record,
      relevanceScore: clampedScore,
      matchReasons,
    };

    if (totalMatched >= minRequired) {
      strictMatches.push(scoredRecord);
    } else if (exactIndexMatch === 'youtube-channel') {
      strictMatches.push({
        ...scoredRecord,
        relevanceScore: Math.max(clampedScore, 66),
        matchReasons: [...matchReasons, 'youtube:matched-channel'],
      });
    } else if (exactIndexMatch === 'press') {
      strictMatches.push({
        ...scoredRecord,
        relevanceScore: Math.max(clampedScore, 62),
        matchReasons: [...matchReasons, 'press:body-mention'],
      });
    } else if (totalMatched >= 1) {
      conflictFreePartials.push(scoredRecord);
    } else {
      filteredOutCount += 1;
    }
  }

  if (strictMatches.length > 0) {
    strictMatches.sort(
      (a, b) => (b.relevanceScore ?? 0) - (a.relevanceScore ?? 0),
    );
    return {
      records: strictMatches,
      filteredOutCount: filteredOutCount + conflictFreePartials.length,
    };
  }

  if (conflictFreePartials.length > 0) {
    conflictFreePartials.sort(
      (a, b) => (b.relevanceScore ?? 0) - (a.relevanceScore ?? 0),
    );
    if (osintTarget?.kind === 'person') {
      const capped = conflictFreePartials.slice(0, 8);
      return {
        records: capped,
        filteredOutCount:
          filteredOutCount + (conflictFreePartials.length - capped.length),
        precisionNote: `No exact full-name matches were retrieved for "${osintTarget.value}"; showing closest surname + context leads. Try Thorough mode or check the Deep Vault launchers.`,
      };
    }
    return {
      records: conflictFreePartials,
      filteredOutCount,
      precisionNote:
        'No records matched every prompt term strictly; showing closest conflict-free partial matches.',
    };
  }

  return {
    records: [],
    filteredOutCount,
    precisionNote:
      osintTarget?.kind === 'handle'
        ? `No exact matches found for handle "${osintTarget.value}" across active sources. Try Thorough mode or check the Deep Vault launchers.`
        : osintTarget?.kind === 'person'
          ? `No exact full-name matches found for "${osintTarget.value}" across active sources. Try Thorough mode or refine context terms.`
          : 'All retrieved records were filtered as off-topic or conflicting with your prompt qualifiers.',
  };
}
