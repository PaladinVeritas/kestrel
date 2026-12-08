import {
  BoardLayoutData,
  BoardNode,
  BoardPlacedLead,
  BoardZone,
  ConstellationDepth,
  TrailStep,
} from '@/types/search';
import { buildOrbitLayout } from './orbitLayout';

interface BoardLayoutOptions {
  placedLeads?: Record<string, BoardPlacedLead>;
  collapsedTiers?: ReadonlySet<string>;
  depth?: ConstellationDepth;
}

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

/** Orbit is the sole primary spatial layout for the Kestrel whiteboard. */
export function buildBoardLayout(
  trail: TrailStep[],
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
  const built = buildOrbitLayout(trail, placedLeads, options?.collapsedTiers, options?.depth);
  return { ...built, bounds: computeBounds(built.nodes, built.zones) };
}
