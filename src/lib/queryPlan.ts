import { detectOsintTarget } from '@/lib/osintDetect';
import { parseQueryOperators } from '@/lib/queryOperators';
import { QueryPlan, SearchLens } from '@/types/search';

const PROMPT_FILLER_REGEX =
  /^(tell me about|what is|what are|who funded|who was|who were|connections between|connection between|history of|research|investigate|find|search for|origins of|are there)\s+/i;

/**
 * The query every text API receives: the prompt as typed, minus only Kestrel's
 * own syntax (site:/-x operators, a person: prefix, leading filler, trailing
 * punctuation). Quotes are kept so each API does phrase matching itself.
 */
function passThroughQuery(prompt: string): string {
  const ops = parseQueryOperators(prompt);
  const cleaned = (ops.cleanedPrompt || prompt.trim())
    .replace(/^(?:person|people):\s*/i, '')
    .replace(PROMPT_FILLER_REGEX, '')
    .replace(/[?!.]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned || prompt.trim();
}

/**
 * Pure deterministic query planner shared by both browser direct connectors and
 * server routes without importing server-only AI/cache modules.
 */
export function buildDeterministicQueryPlan(
  prompt: string,
  lens: SearchLens,
): QueryPlan {
  const target = detectOsintTarget(prompt, { lens });
  const coreQuery = passThroughQuery(prompt);
  if (target) {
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
      primaryQuery: coreQuery,
      angles,
      usedAi: false,
    };
  }

  const angles: string[] = [
    `Core terms: ${coreQuery}`,
    lens === 'primary'
      ? 'Primary focus: FOIA, IRS 990, SEC & court records'
      : lens === 'osint'
        ? 'OSINT & community sweep: public registries, corporate LEIs, power maps & forums'
        : 'Esoteric, community & archival sweep: forums, rare texts & scholarship',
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
