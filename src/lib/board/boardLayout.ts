import {
  BoardLayoutData,
  BoardLayoutMode,
  BoardLeadScope,
  BoardNode,
  BoardPlacedLead,
  BoardZone,
  TrailStep,
} from '@/types/search';
import { type StepView } from './mergeHops';
import { buildMatrixLayout } from './matrixLayout';
import { buildOrbitLayout, leadNodeId } from './orbitLayout';
import { buildTimelineLayout } from './timelineLayout';

interface BoardLayoutOptions {
  scope?: BoardLeadScope;
  placedLeads?: Record<string, BoardPlacedLead>;
}

/** Matrix and Timeline in "top" scope: enough to compare, few enough to render. */
export const TOP_LEADS_PER_HOP = 30;

function computeBounds(
  nodes: BoardNode[],
  zones: BoardZone[],
): { minX: number; minY: number; maxX: number; maxY: number } {
  if (nodes.length === 0 && zones.length === 0) {
    return { minX: -400, minY: -300, maxX: 400, maxY: 300 };
  }
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const z of zones) {
    minX = Math.min(minX, z.x);
    minY = Math.min(minY, z.y);
    maxX = Math.max(maxX, z.x + z.width);
    maxY = Math.max(maxY, z.y + z.height);
  }
  for (const n of nodes) {
    minX = Math.min(minX, n.x);
    minY = Math.min(minY, n.y);
    maxX = Math.max(maxX, n.x + n.width);
    maxY = Math.max(maxY, n.y + n.height);
  }

  return { minX, minY, maxX, maxY };
}

/** `'flow'` is the stored id of the Orbit view (it replaced Threads). */
export function buildBoardLayout(
  trail: TrailStep[],
  mode: BoardLayoutMode = 'flow',
  options?: BoardLayoutOptions,
): BoardLayoutData {
  if (trail.length === 0) {
    return {
      nodes: [],
      edges: [],
      zones: [],
      bounds: { minX: -400, minY: -300, maxX: 400, maxY: 300 },
    };
  }

  const placedLeads = options?.placedLeads ?? {};
  if (mode === 'flow') {
    const built = buildOrbitLayout(trail, placedLeads);
    return { ...built, bounds: computeBounds(built.nodes, built.zones) };
  }

  const scope: BoardLeadScope = options?.scope ?? 'placed';
  const views: StepView[] = trail.map((step, clusterIndex) => {
    const records = step.response.records;
    const visible =
      scope === 'placed'
        ? records.filter((r) => placedLeads[leadNodeId(step.id, r.id)])
        : records.slice(0, TOP_LEADS_PER_HOP);
    return {
      step,
      clusterIndex,
      records,
      visible,
      hiddenRecordCount: records.length - visible.length,
    };
  });

  const built = (mode === 'matrix' ? buildMatrixLayout : buildTimelineLayout)(
    trail,
    views,
    scope,
  );
  return { ...built, bounds: computeBounds(built.nodes, built.zones) };
}
