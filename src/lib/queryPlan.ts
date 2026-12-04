import { detectOsintTarget } from '@/lib/osintDetect';
import { parseQueryOperators } from '@/lib/queryOperators';
import { QueryPlan, SearchLens } from '@/types/search';

const PROMPT_FILLER_REGEX =
  /^(tell me about|what is|what are|who funded|who was|who were|connections between|connection between|history of|research|investigate|find|search for|origins of|are there)\s+/i;

/**
 * Pure deterministic query planner shared by both browser direct connectors and
 * server routes without importing server-only AI/cache modules.
 */
export function buildDeterministicQueryPlan(
  prompt: string,
  lens: SearchLens,
): QueryPlan {
  const ops = parseQueryOperators(prompt);
  const target = detectOsintTarget(prompt, { lens });
  if (target) {
    const coreQuery =
      target.kind === 'domain'
        ? target.rootLabel
        : target.kind === 'person'
          ? (ops.cleanedPrompt || prompt)
              .replace(/^(?:person|people):\s*/i, '')
              .replace(/"/g, '')
              .replace(/\s+/g, ' ')
              .trim()
          : target.value;
    const angles =
      target.kind === 'domain'
        ? [
            `Domain recon: ${target.value} (RDAP, DNS & CertSpotter CT)`,
            `Org & community threads matching "${target.rootLabel}"`,
          ]
        : target.kind === 'person'
          ? [
              `Person target: ${target.value}${
                target.asciiValue ? ` / ${target.asciiValue}` : ''
              }${
                target.contextTerms?.length
                  ? ` (${target.contextTerms.slice(0, 3).join(', ')})`
                  : ''
              }`,
              'Multi-pass web & social profile dorking (LinkedIn, Instagram, Facebook, portfolios) + regional press',
            ]
          : [
              `Handle pivot: @${target.value} (GitHub, Keybase proofs, HN & Reddit)`,
              'Cross-check public aliases across LittleSis, Wikidata & community threads',
            ];

    return {
      originalPrompt: prompt,
      coreQuery,
      esotericQuery: coreQuery,
      primaryQuery:
        target.kind === 'person'
          ? target.asciiValue || target.value
          : coreQuery,
      angles,
      usedAi: false,
    };
  }

  const rawBase = (ops.cleanedPrompt || prompt.trim())
    .replace(/[?!.]+$/g, '')
    .replace(PROMPT_FILLER_REGEX, '')
    .trim();

  const preserved = rawBase
    .split(/("[^"]*")/g)
    .map((segment) => {
      if (segment.startsWith('"') && segment.endsWith('"')) {
        return segment.slice(1, -1).trim();
      }
      const words = segment.trim().split(/\s+/).filter(Boolean);
      if (words.length <= 6) return segment;
      return segment.replace(
        /\b(and|with|the|between|into|from|for|of|in|on|to)\b/gi,
        ' ',
      );
    })
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();

  const coreQuery =
    preserved.length >= 2
      ? preserved
      : rawBase.replace(/"/g, '').trim() || prompt.trim();
  const angles: string[] = [
    `Core terms: ${coreQuery}`,
    lens === 'primary'
      ? 'Primary focus: FOIA, IRS 990, SEC & court records'
      : lens === 'osint'
        ? 'OSINT & community sweep: public registries, corporate LEIs, power maps & forums'
        : 'Esoteric, community & archival sweep: YouTube, forums, rare texts & scholarship',
  ];

  return {
    originalPrompt: prompt,
    coreQuery,
    esotericQuery: coreQuery,
    primaryQuery: coreQuery,
    angles,
    usedAi: false,
  };
}
