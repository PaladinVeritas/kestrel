import { BoardNode } from '@/types/search';

/** Query + short label used when branching a new hop from a board card. */
export function deriveBranchQueryForNode(
  node: BoardNode,
  stepPrompt?: string,
): { query: string; label: string } {
  if (node.type === 'entity' && node.entity) {
    const name = node.entity.name.trim();
    return {
      query: name,
      label: name.length > 32 ? `${name.slice(0, 31)}…` : name,
    };
  }

  if (node.type === 'record' && node.record) {
    const raw = node.record.title.replace(/\s+/g, ' ').trim();
    // Trim common "Article Title | Publisher" or "Article Title — Site" trailing suffix
    const suffixSplit = raw.match(
      /^(.+?)\s+(?:\||—|–|•|·|-)\s+[^|—–•·-]{2,40}$/,
    );
    const leftSide = suffixSplit?.[1]?.trim() || '';
    const candidate =
      leftSide.split(/\s+/).length >= 2 ? leftSide : raw;
    // Server rejects prompts over 500 chars (MAX_PROMPT_LENGTH in /api/search).
    const query = candidate.slice(0, 500).trimEnd();
    const label =
      candidate.length > 32 ? `${candidate.slice(0, 31).trimEnd()}…` : candidate;
    return {
      query: query || raw.slice(0, 500),
      label: label || node.label,
    };
  }

  if (node.type === 'source' || node.type === 'source_leaf') {
    const base = stepPrompt?.trim();
    if (node.type === 'source' && node.podSources) {
      return {
        query: base || node.label,
        label: node.label,
      };
    }
    const query = base ? `${base} ${node.label}` : node.label;
    return {
      query,
      label: node.label,
    };
  }

  const fallbackQuery = stepPrompt?.trim() || node.label;
  return {
    query: fallbackQuery,
    label: node.label,
  };
}
