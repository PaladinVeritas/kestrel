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

export interface PrecisionFilterResult {
  records: SearchRecord[];
  filteredOutCount: number;
  precisionNote?: string;
  /** Per kept record: query-word coverage (0..1) * 10, +1 for a title/URL hit. Higher is stronger. */
  matchKeys: Map<SearchRecord, number>;
}

// Phrase-with-slop: one swapped pair or one word in between still counts as adjacent.
const PROXIMITY_SLOP = 2;
const VOWEL_CASE_ENDINGS = ['a', 'e', 'i', 'o', 'u', 'om', 'em', 'im', 'am', 'oj', 'og', 'ov', 'ev'];
const CONSONANT_CASE_ENDINGS = ['a', 'u', 'e', 'i', 'om', 'em', 'ima', 'ovi'];

/**
 * Fixed list of accepted spellings for one normalized query word: plurals and
 * South Slavic case endings (Nikica→Nikice, Bačić→Bačića), never open-ended
 * wildcards, so zovko cannot match zovkovic.
 */
function buildTermForms(term: string): Set<string> {
  const forms = new Set([term, `${term}s`, `${term}es`]);
  if (term.length >= 5 && /[aeio]$/.test(term)) {
    const stem = term.slice(0, -1);
    for (const end of VOWEL_CASE_ENDINGS) forms.add(stem + end);
  } else if (term.length >= 4 && /[b-df-hj-np-tv-z]$/.test(term)) {
    for (const end of CONSONANT_CASE_ENDINGS) forms.add(term + end);
    // Fleeting a: the final -a- drops before an ending (Petar→Petra, Aleksandar→Aleksandra).
    if (term.length >= 5 && /[b-df-hj-np-tv-z]a[b-df-hj-np-tv-z]$/.test(term)) {
      const stem = term.slice(0, -2) + term.slice(-1);
      for (const end of CONSONANT_CASE_ENDINGS) forms.add(stem + end);
    }
  }
  return forms;
}

function tokensOf(text: string): string[] {
  return normalizeForMatch(text).split(' ').filter(Boolean);
}

/** Context-word match: existing loose match, or any accepted form (Neum→Neuma). */
function matchesContextTerm(normFull: string, compactFull: string, term: string): boolean {
  if (containsTerm(normFull, compactFull, term)) return true;
  const forms = buildTermForms(term);
  return normFull.split(' ').some((tok) => forms.has(tok));
}

// Fields are checked separately so words from two adjacent entity/tag entries
// never count as one phrase.
function textSegments(record: SearchRecord): string[][] {
  return [
    record.title,
    record.snippet,
    record.url,
    ...record.authors,
    ...record.tags,
    ...record.rawEntities,
  ]
    .map((part) => tokensOf(part ?? ''))
    .filter((toks) => toks.length > 0);
}

/** True when every term has an accepted form inside one window of (terms - 1 + slop) tokens. */
function withinProximity(
  segments: string[][],
  formsPerTerm: Set<string>[],
  slop = PROXIMITY_SLOP,
): boolean {
  const window = formsPerTerm.length - 1 + slop;
  for (const tokens of segments) {
    const positions = formsPerTerm.map((forms) =>
      tokens.flatMap((tok, i) => (forms.has(tok) ? [i] : [])),
    );
    if (positions.some((p) => p.length === 0)) continue;
    for (const start of positions.flat()) {
      if (positions.every((p) => p.some((i) => i >= start && i <= start + window))) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Pass-through scoring: every record the APIs returned is kept, except those the
 * user removed explicitly with site:, -site: or -term. Each kept record gets a
 * match key that orders it within its own source before rank fusion
 * (recordMerge.ts), so strong matches rise without weak ones being hidden.
 */
export function filterAndScoreRecords(
  records: SearchRecord[],
  prompt: string,
  lens?: string,
): PrecisionFilterResult {
  const osintTarget = detectOsintTarget(prompt, { lens });
  const constraints = parsePromptConstraints(prompt, lens);
  const matchKeys = new Map<SearchRecord, number>();

  const terms = constraints.topicalTerms;
  const termForms = terms.map(buildTermForms);
  const compactTerms = terms.join('');
  const totalUnits = constraints.anchored.length + terms.length;

  const allNameTokens =
    osintTarget?.kind === 'person'
      ? normalizeForMatch(osintTarget.value).split(' ').filter(Boolean)
      : [];
  const nameForms = allNameTokens
    .filter((tok, idx) => {
      const isMiddle = idx > 0 && idx < allNameTokens.length - 1;
      if (isMiddle && (tok.length === 1 || PERSON_NAME_PARTICLES.has(tok))) return false;
      return tok.length >= 2;
    })
    .map(buildTermForms);

  const extractHost = (rawUrl: string): string => {
    try {
      return new URL(rawUrl).hostname.toLowerCase().replace(/^www\./, '');
    } catch {
      return '';
    }
  };

  const kept: SearchRecord[] = [];
  let filteredOutCount = 0;

  for (const record of records) {
    const recordHost = extractHost(record.url);
    const rawBodyParts = [
      record.snippet,
      record.url,
      ...record.authors,
      ...record.tags,
      ...record.rawEntities,
    ].join(' ');
    const normTitle = normalizeForMatch(record.title);
    const normFull = `${normTitle} ${normalizeForMatch(rawBodyParts)}`.trim();
    const compactTitle = normTitle.replace(/\s+/g, '');
    const compactFull = normFull.replace(/\s+/g, '');

    // The only removals: operators the user typed.
    if (
      constraints.siteFilters.length > 0 &&
      !(
        recordHost &&
        constraints.siteFilters.some(
          (sf) => recordHost === sf || recordHost.endsWith(`.${sf}`),
        )
      )
    ) {
      filteredOutCount += 1;
      continue;
    }
    if (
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
          (normEx && containsWholePhrase(normFull, normEx)) || hostLabels.includes(ex)
        );
      });
      if (hitExcluded) {
        filteredOutCount += 1;
        continue;
      }
    }

    const reasons: string[] = [];
    const osintExactLevel = Number(record.metadata?.osintExact);
    if (osintExactLevel === 1) reasons.push('osint:verified-target');
    else if (osintExactLevel === 2) reasons.push('osint:username-candidate');

    // Coverage: share of query words/compounds found anywhere in the record.
    let matchedUnits = 0;
    for (const anchor of constraints.anchored) {
      if (anchor.aliases.some((al) => containsWholePhrase(normFull, al))) {
        matchedUnits += 1;
        reasons.push(`exact:${anchor.label}`);
      }
    }
    for (const term of terms) {
      if (matchesContextTerm(normFull, compactFull, term)) {
        matchedUnits += 1;
        reasons.push(`term:${term}`);
      }
    }
    const coverage =
      osintExactLevel === 1 || osintExactLevel === 2 || totalUnits === 0
        ? 1
        : matchedUnits / totalUnits;

    const segments = textSegments(record);
    const near =
      terms.length >= 2 &&
      ((compactTerms.length >= 6 && compactFull.includes(compactTerms)) ||
        withinProximity(segments, termForms));
    if (near) reasons.push('proximity');

    const inTitle =
      terms.length > 0 &&
      ((compactTerms.length >= 6 && compactTitle.includes(compactTerms)) ||
        termForms.every((forms) => tokensOf(record.title).some((t) => forms.has(t))));

    const phraseHit =
      constraints.exactPhrases.length > 0 &&
      constraints.exactPhrases.every((ph) => containsWholePhrase(normFull, ph));
    if (phraseHit) reasons.push('operator:exact-phrase');

    if (
      osintTarget?.kind === 'handle' &&
      containsExactHandle(`${record.title} ${rawBodyParts}`.toLowerCase(), osintTarget.value)
    ) {
      reasons.push('handle:exact');
    }
    if (nameForms.length >= 2 && withinProximity(segments, nameForms)) {
      reasons.push('person:full-name');
    }

    const scored: SearchRecord = { ...record, matchReasons: reasons };
    kept.push(scored);
    matchKeys.set(
      scored,
      coverage * 10 + (near ? 1 : 0) + (inTitle ? 1 : 0) + (phraseHit ? 1 : 0),
    );
  }

  return {
    records: kept,
    filteredOutCount,
    matchKeys,
    ...(kept.length === 0 && filteredOutCount > 0
      ? {
          precisionNote:
            'Every result was removed by your site:, -site: or -word filters.',
        }
      : {}),
  };
}
