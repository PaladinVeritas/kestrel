export interface ParsedQueryOperators {
  raw: string;
  exactPhrases: string[];
  excludedTerms: string[];
  excludedDomains: string[];
  siteFilters: string[];
  cleanedPrompt: string;
  hasOperators: boolean;
}

/**
 * Pure isomorphic parser for power-user search syntax:
 * - "exact phrases"
 * - -excluded words or -excluded.domain.com or -site:domain.com (outside quotes)
 * - site:domain.com(/path) filters (outside quotes)
 */
export function parseQueryOperators(prompt: string): ParsedQueryOperators {
  const raw = prompt
    .replace(/[“”„«»]/g, '"')
    .replace(/[‘’]/g, "'")
    .trim();
  if (!raw) {
    return {
      raw: '',
      exactPhrases: [],
      excludedTerms: [],
      excludedDomains: [],
      siteFilters: [],
      cleanedPrompt: '',
      hasOperators: false,
    };
  }

  const exactPhrases: string[] = [];
  const excludedTerms: string[] = [];
  const excludedDomains: string[] = [];
  const siteFilters: string[] = [];

  for (const m of raw.matchAll(/"([^"]{2,80})"/g)) {
    const phrase = m[1].replace(/\s+/g, ' ').trim();
    if (phrase && !exactPhrases.includes(phrase)) {
      exactPhrases.push(phrase);
    }
  }

  // Only strip site:, -site:, and -exclusion operators outside quoted segments
  // so phrases like "US - China" or "foo -bar" stay verbatim.
  const segments = raw.split(/("[^"]*")/g);
  const processedSegments = segments.map((seg) => {
    if (seg.startsWith('"') && seg.endsWith('"') && seg.length >= 2) {
      return seg;
    }

    let w = ` ${seg} `;

    w = w.replace(
      /(?:^|\s)-site:([a-z0-9.-]+\.[a-z]{2,14})(?:\/[^\s,;:!?)"]*)?(?=$|[\s,;:!?)])/gi,
      (_full, rawHost: string) => {
        const host = rawHost.toLowerCase().replace(/^www\./, '');
        if (host && !excludedDomains.includes(host)) {
          excludedDomains.push(host);
        }
        return ' ';
      },
    );

    w = w.replace(
      /(?:^|\s)site:([a-z0-9.-]+\.[a-z]{2,14})(?:\/[^\s,;:!?)"]*)?(?=$|[\s,;:!?)])/gi,
      (_full, rawHost: string) => {
        const host = rawHost.toLowerCase().replace(/^www\./, '');
        if (host && !siteFilters.includes(host)) {
          siteFilters.push(host);
        }
        return ' ';
      },
    );

    w = w.replace(
      /(?:^|\s)-([\p{L}\p{N}][\p{L}\p{N}._-]{1,40})(?=$|\s|[,;:!?)])/giu,
      (_full, rawToken: string) => {
        const cleanTok = rawToken.toLowerCase().replace(/^[."']+|[."']+$/g, '');
        if (!cleanTok) return ' ';
        if (/^(?:[a-z0-9-]+\.)+[a-z]{2,14}$/i.test(cleanTok)) {
          const host = cleanTok.replace(/^www\./, '');
          if (!excludedDomains.includes(host)) {
            excludedDomains.push(host);
          }
        } else if (!excludedTerms.includes(cleanTok)) {
          excludedTerms.push(cleanTok);
        }
        return ' ';
      },
    );

    return w;
  });

  const cleanedPrompt = processedSegments
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();

  return {
    raw,
    exactPhrases,
    excludedTerms,
    excludedDomains,
    siteFilters,
    cleanedPrompt,
    hasOperators:
      exactPhrases.length > 0 ||
      excludedTerms.length > 0 ||
      excludedDomains.length > 0 ||
      siteFilters.length > 0,
  };
}
