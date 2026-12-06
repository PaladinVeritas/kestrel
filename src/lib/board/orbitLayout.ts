import type {
  BoardEdge,
  BoardLayoutData,
  BoardNode,
  BoardPlacedLead,
  BoardZone,
  SearchRecord,
  SourceId,
  SourceTier,
  TierPodQuietSource,
  TierPodSource,
  TrailStep,
  WorthPullingChip,
} from '@/types/search';
import { normalizeEntityKey, recordIdentifiers } from '@/lib/connections';
import { truncateText } from '@/lib/connectors/http';
import { SIGNAL, TIER } from '@/lib/palette';
import { TIER_META } from '@/lib/sourcesMeta';
import { resolveSpawnNodeId } from './mergeHops';

const HEADER_H = 56;
const INQ_W = 248;
const POD_W_MIN = 244;
const POD_W_MULTI_MIN = 256;
const POD_W_MAX = 292;
const MIN_ORBIT_R = 210;
const ORBIT_R_STEP = 8;
const MAX_ORBIT_R = 960;
const POD_PAIR_PAD = 28;
const ZONE_PAD = 24;
const HOP_GAP = 96;
const LEAD_W = 240;
const LEAD_H = 94;

export const POD_CLEARANCE_PAD = 32;
export const LEAD_SIZE = { width: LEAD_W, height: LEAD_H };
export const leadNodeId = (stepId: string, recordId: string) => `rec:${stepId}:${recordId}`;
export const tierPodNodeId = (stepId: string, tier: SourceTier) => `src:${stepId}:tier:${tier}`;
/** dataTransfer type for dragging a lead from its source list onto the board. */
export const LEAD_DRAG_TYPE = 'application/x-kestrel-lead';

export const CANONICAL_TIERS: readonly SourceTier[] = [
  'primary',
  'archive',
  'scholarship',
  'community',
  'open_web',
];

function canonicalAngles(count: number): number[] {
  if (count <= 0) return [];
  if (count === 1) return [-Math.PI / 2]; // 12 o'clock
  if (count === 2) return [Math.PI, 0]; // 9 & 3 o'clock
  if (count === 3) {
    // Balanced triangle starting at 12 o'clock
    return [-Math.PI / 2, -Math.PI / 2 + (2 * Math.PI) / 3, -Math.PI / 2 + (4 * Math.PI) / 3];
  }
  if (count === 4) {
    // Four diagonal quadrants (clear of vertical/horizontal centerlines)
    return [(-3 * Math.PI) / 4, -Math.PI / 4, Math.PI / 4, (3 * Math.PI) / 4];
  }
  // 5+: regular polygon starting at 12 o'clock
  return Array.from({ length: count }, (_, i) => -Math.PI / 2 + (i * 2 * Math.PI) / count);
}

interface TierPodSpec {
  tier: SourceTier;
  podSources: TierPodSource[];
  podQuietSources: TierPodQuietSource[];
  totalCount: number;
  width: number;
  height: number;
  angle: number;
}

function estimatePillWidth(s: TierPodSource): number {
  const nameW = s.sourceName.length * 6.6;
  const cntW = String(s.count).length * 6.5 + 14;
  const pipW = s.placedCount > 0 ? 12 : 0;
  return Math.ceil(22 + nameW + 6 + cntW + pipW);
}

function estimatePodWidth(
  tier: SourceTier,
  totalCount: number,
  podSources: TierPodSource[],
): number {
  const longestPill = podSources.reduce((max, s) => Math.max(max, estimatePillWidth(s)), 0);
  const label = TIER_META[tier].label;
  const countText = `${totalCount} lead${totalCount === 1 ? '' : 's'}`;
  const headerNeed = Math.ceil(label.length * 7.8 + countText.length * 6.5 + 72);
  const floor = podSources.length >= 3 ? POD_W_MULTI_MIN : POD_W_MIN;
  return Math.min(POD_W_MAX, Math.max(floor, longestPill + 28, headerNeed));
}

function estimatePodHeight(
  podWidth: number,
  podSources: TierPodSource[],
  hasQuietFooter: boolean,
): number {
  const innerW = Math.max(120, podWidth - 26);
  const gap = 6;
  let rows = 1;
  let lineW = 0;
  for (const s of podSources) {
    const pw = Math.min(innerW, estimatePillWidth(s));
    if (lineW > 0 && lineW + gap + pw > innerW) {
      rows += 1;
      lineW = pw;
    } else {
      lineW = lineW > 0 ? lineW + gap + pw : pw;
    }
  }
  const chrome = 22; // py-2.5 + border
  const header = 32; // tier title row + bottom border + margin
  const pillH = 26;
  const pillsH = rows * pillH + Math.max(0, rows - 1) * gap;
  const quietH = hasQuietFooter ? 32 : 0;
  return chrome + header + pillsH + quietH + 4;
}

function estimateInquiryHeight(label: string, chips: WorthPullingChip[]): number {
  const queryLines = label.trim().length > 26 ? 2 : 1;
  const baseH = queryLines === 2 ? 112 : 96;
  if (chips.length === 0) return baseH;

  const innerW = INQ_W - 30;
  const gap = 4;
  let rows = 1;
  let lineW = 0;
  for (const c of chips) {
    const cw = Math.min(innerW, Math.ceil(c.label.length * 6.1 + 18));
    if (lineW > 0 && lineW + gap + cw > innerW) {
      rows += 1;
      lineW = cw;
    } else {
      lineW = lineW > 0 ? lineW + gap + cw : cw;
    }
  }
  // Hairline + padding (17) + micro-label (16) + chip rows
  return baseH + 34 + rows * 22 + Math.max(0, rows - 1) * gap;
}

interface TierPodsResult {
  pods: TierPodSpec[];
  emptyTiers: SourceTier[];
  hittingSourceCount: number;
}

function tierPods(step: TrailStep, placedForStep: BoardPlacedLead[]): TierPodsResult {
  const placedCountBySource = new Map<SourceId, number>();
  if (placedForStep.length > 0) {
    const recordById = new Map(step.response.records.map((r) => [r.id, r]));
    for (const lead of placedForStep) {
      const rec = recordById.get(lead.recordId);
      if (rec) {
        placedCountBySource.set(rec.sourceId, (placedCountBySource.get(rec.sourceId) ?? 0) + 1);
      }
    }
  }

  const hitsByTier = new Map<SourceTier, Map<SourceId, TierPodSource>>();
  const seenHitSources = new Set<SourceId>();
  for (const r of step.response.records) {
    seenHitSources.add(r.sourceId);
    let tierMap = hitsByTier.get(r.tier);
    if (!tierMap) {
      tierMap = new Map<SourceId, TierPodSource>();
      hitsByTier.set(r.tier, tierMap);
    }
    const existing = tierMap.get(r.sourceId);
    if (existing) {
      existing.count += 1;
    } else {
      tierMap.set(r.sourceId, {
        sourceId: r.sourceId,
        sourceName: r.sourceName,
        count: 1,
        placedCount: placedCountBySource.get(r.sourceId) ?? 0,
      });
    }
  }

  const quietByTier = new Map<SourceTier, TierPodQuietSource[]>();
  for (const s of step.response.sourceStatuses) {
    if (s.status === 'skipped' || seenHitSources.has(s.sourceId)) continue;
    const reason: TierPodQuietSource['reason'] =
      s.status === 'error' ? 'error' : s.status === 'ok' && s.count > 0 ? 'filtered' : 'empty';
    const list = quietByTier.get(s.tier) ?? [];
    list.push({
      sourceId: s.sourceId,
      sourceName: s.sourceName,
      reason,
    });
    quietByTier.set(s.tier, list);
  }

  const hittingSpecs: Omit<TierPodSpec, 'angle'>[] = [];
  const emptyTiers: SourceTier[] = [];
  for (const tier of CANONICAL_TIERS) {
    const tierMap = hitsByTier.get(tier);
    if (!tierMap || tierMap.size === 0) {
      if ((quietByTier.get(tier)?.length ?? 0) > 0) {
        emptyTiers.push(tier);
      }
      continue;
    }
    const podSources = Array.from(tierMap.values()).sort(
      (a, b) => b.count - a.count || a.sourceName.localeCompare(b.sourceName),
    );
    const podQuietSources = quietByTier.get(tier) ?? [];
    const totalCount = podSources.reduce((sum, s) => sum + s.count, 0);
    const width = estimatePodWidth(tier, totalCount, podSources);
    const height = estimatePodHeight(width, podSources, podQuietSources.length > 0);
    hittingSpecs.push({
      tier,
      podSources,
      podQuietSources,
      totalCount,
      width,
      height,
    });
  }

  const angles = canonicalAngles(hittingSpecs.length);
  const pods: TierPodSpec[] = hittingSpecs.map((spec, idx) => ({
    ...spec,
    angle: angles[idx] ?? 0,
  }));

  return {
    pods,
    emptyTiers,
    hittingSourceCount: seenHitSources.size,
  };
}

/**
 * Up to three names or structured identifiers corroborated by 2+ sources:
 * suggestions to look at, not links.
 */
function worthPulling(step: TrailStep): WorthPullingChip[] {
  const entities: WorthPullingChip[] = step.response.graph.entities
    .filter((e) => e.sourceCount >= 2)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
    .map((e) => ({
      id: `entity:${e.id}`,
      kind: 'entity',
      entityId: e.id,
      label: truncateText(e.name, 22),
      title: `${e.name}: in ${e.recordIds.length} leads from ${e.sourceCount} sources`,
    }));

  const prompt = normalizeEntityKey(step.response.queryPlan.originalPrompt || step.prompt);
  const byKey = new Map<string, { display: string; recordIds: string[]; sources: Set<SourceId> }>();
  for (const r of step.response.records) {
    for (const [key, display] of recordIdentifiers(r)) {
      if (prompt.includes(key.slice(key.indexOf(':') + 1))) continue;
      const entry = byKey.get(key) ?? { display, recordIds: [], sources: new Set<SourceId>() };
      entry.recordIds.push(r.id);
      entry.sources.add(r.sourceId);
      byKey.set(key, entry);
    }
  }
  const identifiers: WorthPullingChip[] = Array.from(byKey)
    .filter(([, e]) => e.recordIds.length >= 2 && e.sources.size >= 2)
    .sort((a, b) => b[1].sources.size - a[1].sources.size || b[1].recordIds.length - a[1].recordIds.length)
    .map(([key, e]) => ({
      id: `identifier:${key}`,
      kind: 'identifier',
      recordIds: e.recordIds,
      label: truncateText(e.display, 22),
      title: `${e.display}: on ${e.recordIds.length} leads from ${e.sources.size} sources`,
    }));

  // Interleave so a shared identifier is not crowded out by three names.
  const out: WorthPullingChip[] = [];
  for (let i = 0; out.length < 3 && (i < entities.length || i < identifiers.length); i += 1) {
    if (entities[i]) out.push(entities[i]);
    if (identifiers[i] && out.length < 3) out.push(identifiers[i]);
  }
  return out;
}

type Rect = { x: number; y: number; width: number; height: number };

function rectsClear(a: Rect, b: Rect, pad: number): boolean {
  return (
    a.x + a.width + pad <= b.x ||
    b.x + b.width + pad <= a.x ||
    a.y + a.height + pad <= b.y ||
    b.y + b.height + pad <= a.y
  );
}

/**
 * Finds the smallest orbital radius R >= MIN_ORBIT_R such that every Tier Pod
 * clears the centered Inquiry Hub by >= POD_CLEARANCE_PAD (32px) and every
 * pair of pods clears each other by >= POD_PAIR_PAD (28px).
 */
function solveOrbitRadius(
  hubWidth: number,
  hubHeight: number,
  pods: TierPodSpec[],
): { r: number; relRects: Rect[] } {
  if (pods.length === 0) {
    return { r: Math.max(148, Math.round(Math.max(hubWidth, hubHeight) / 2 + 48)), relRects: [] };
  }

  const hubRect: Rect = {
    x: -hubWidth / 2,
    y: -hubHeight / 2,
    width: hubWidth,
    height: hubHeight,
  };

  for (let r = MIN_ORBIT_R; r <= MAX_ORBIT_R; r += ORBIT_R_STEP) {
    const relRects: Rect[] = pods.map((pod) => ({
      x: Math.round(r * Math.cos(pod.angle) - pod.width / 2),
      y: Math.round(r * Math.sin(pod.angle) - pod.height / 2),
      width: pod.width,
      height: pod.height,
    }));

    const hubClear = relRects.every((pr) => rectsClear(hubRect, pr, POD_CLEARANCE_PAD));
    if (!hubClear) continue;

    let pairsClear = true;
    for (let i = 0; i < relRects.length && pairsClear; i += 1) {
      for (let j = i + 1; j < relRects.length; j += 1) {
        if (!rectsClear(relRects[i], relRects[j], POD_PAIR_PAD)) {
          pairsClear = false;
          break;
        }
      }
    }
    if (pairsClear) {
      return { r, relRects };
    }
  }

  const fallbackR = MAX_ORBIT_R;
  return {
    r: fallbackR,
    relRects: pods.map((pod) => ({
      x: Math.round(fallbackR * Math.cos(pod.angle) - pod.width / 2),
      y: Math.round(fallbackR * Math.sin(pod.angle) - pod.height / 2),
      width: pod.width,
      height: pod.height,
    })),
  };
}

const LEAD_LANE_PAD = 16;
const LEAD_FLANK_OFFSET = 44;
const LEAD_COL_GAP_X = 24;
const LEAD_COL_GAP_Y = 18;
const LEAD_COL_LIMIT = 4;
const LEAD_TOP_OFFSET = 20;
const LEAD_BOTTOM_OFFSET = 36;
const LEAD_ROW_GAP_X = 18;
const LEAD_ROW_GAP_Y = 18;
const LEAD_ROW_LIMIT = 3;
const LEAD_MAX_STEP_OUT = 28;

type PodLaneDirection = 'right' | 'left' | 'top' | 'bottom';

function getPodLaneDirection(cos: number, sin: number): PodLaneDirection {
  if (cos > 0.35) return 'right';
  if (cos < -0.35) return 'left';
  if (sin < -0.75) return 'top';
  return 'bottom';
}

function headerPillBlocker(zoneX: number, zoneY: number, ringAbsX: number, zoneWidth: number): Rect {
  const pillW = Math.min(Math.round(zoneWidth * 0.92), 540);
  return {
    x: Math.round(ringAbsX - pillW / 2),
    y: zoneY + 4,
    width: pillW,
    height: 36,
  };
}

/**
 * Deterministic outward lane slot for lead `indexInPod` (0-based) within a pod
 * holding `totalInPod` placed leads, shifted `outwardSteps` further outward
 * along the pod's canonical lane direction to avoid collisions.
 */
function laneSlotRect(
  dir: PodLaneDirection,
  pod: Rect,
  zoneY: number,
  ringAbsX: number,
  indexInPod: number,
  totalInPod: number,
  outwardSteps = 0,
): Rect {
  if (dir === 'right' || dir === 'left') {
    const laneIdx = Math.floor(indexInPod / LEAD_COL_LIMIT);
    const posInLane = indexInPod % LEAD_COL_LIMIT;
    const countInLane = Math.min(LEAD_COL_LIMIT, Math.max(1, totalInPod - laneIdx * LEAD_COL_LIMIT));
    const colH = countInLane * LEAD_H + Math.max(0, countInLane - 1) * LEAD_COL_GAP_Y;
    const startY = Math.round(pod.y + pod.height / 2 - colH / 2);
    const step = (laneIdx + outwardSteps) * (LEAD_W + LEAD_COL_GAP_X);
    const x =
      dir === 'right'
        ? Math.round(pod.x + pod.width + LEAD_FLANK_OFFSET + step)
        : Math.round(pod.x - LEAD_W - LEAD_FLANK_OFFSET - step);
    const y = Math.round(startY + posInLane * (LEAD_H + LEAD_COL_GAP_Y));
    return { x, y, width: LEAD_W, height: LEAD_H };
  }

  const laneIdx = Math.floor(indexInPod / LEAD_ROW_LIMIT);
  const posInLane = indexInPod % LEAD_ROW_LIMIT;
  const countInLane = Math.min(LEAD_ROW_LIMIT, Math.max(1, totalInPod - laneIdx * LEAD_ROW_LIMIT));
  const rowW = countInLane * LEAD_W + Math.max(0, countInLane - 1) * LEAD_ROW_GAP_X;
  const centerX = dir === 'top' ? ringAbsX : pod.x + pod.width / 2;
  const startX = Math.round(centerX - rowW / 2);
  const stepY = (laneIdx + outwardSteps) * (LEAD_H + LEAD_ROW_GAP_Y);
  const x = Math.round(startX + posInLane * (LEAD_W + LEAD_ROW_GAP_X));
  const y =
    dir === 'top'
      ? Math.round(zoneY - LEAD_H - LEAD_TOP_OFFSET - stepY)
      : Math.round(pod.y + pod.height + LEAD_BOTTOM_OFFSET + stepY);
  return { x, y, width: LEAD_W, height: LEAD_H };
}

function slotClearOfBlockers(candidate: Rect, blockers: readonly Rect[], pad = LEAD_LANE_PAD): boolean {
  return blockers.every((b) => rectsClear(candidate, b, pad));
}

function solvePodLaneSlot(
  dir: PodLaneDirection,
  pod: Rect,
  zoneY: number,
  ringAbsX: number,
  indexInPod: number,
  totalInPod: number,
  blockers: readonly Rect[],
): Rect {
  for (let outwardSteps = 0; outwardSteps <= LEAD_MAX_STEP_OUT; outwardSteps += 1) {
    const candidate = laneSlotRect(dir, pod, zoneY, ringAbsX, indexInPod, totalInPod, outwardSteps);
    if (slotClearOfBlockers(candidate, blockers)) {
      return candidate;
    }
  }
  return laneSlotRect(dir, pod, zoneY, ringAbsX, indexInPod, totalInPod, LEAD_MAX_STEP_OUT + 1);
}

/**
 * Orbit: each hop is a single adaptive ring with a Unified Inquiry Hub at the
 * center and 1–5 sculpted Tier Pods orbiting it without overlap. Placed leads
 * seat deterministically into outward lanes beside their owning Tier Pod;
 * follow-up hops grow outward along the ray from the card they were pulled from.
 */
export function buildOrbitLayout(
  trail: TrailStep[],
  placed: Record<string, BoardPlacedLead> = {},
): {
  nodes: BoardNode[];
  edges: BoardEdge[];
  zones: BoardZone[];
} {
  const placedByStep = new Map<string, BoardPlacedLead[]>();
  for (const key of Object.keys(placed)) {
    const lead = placed[key];
    if (!lead) continue;
    const list = placedByStep.get(lead.stepId);
    if (list) list.push(lead);
    else placedByStep.set(lead.stepId, [lead]);
  }

  const nodes: BoardNode[] = [];
  const edges: BoardEdge[] = [];
  const zones: BoardZone[] = [];
  const nodeById = new Map<string, BoardNode>();
  const zoneByStepId = new Map<string, BoardZone>();
  const childCount = new Map<string, number>();

  const overlaps = (x: number, y: number, w: number, h: number) =>
    [...zones, ...nodes.filter((n) => n.type === 'record')].some(
      (z) => z.x < x + w + 24 && z.x + z.width > x - 24 && z.y < y + h + 24 && z.y + z.height > y - 24,
    );

  trail.forEach((step, clusterIndex) => {
    const placedForStep = placedByStep.get(step.id) ?? [];
    const { pods, emptyTiers, hittingSourceCount } = tierPods(step, placedForStep);
    const chips = worthPulling(step);
    const inqLabel = step.response.queryPlan.coreQuery || step.label;
    const inqH = estimateInquiryHeight(inqLabel, chips);

    const { r, relRects } = solveOrbitRadius(INQ_W, inqH, pods);

    let minRelX = Math.min(-r, -INQ_W / 2);
    let maxRelX = Math.max(r, INQ_W / 2);
    let minRelY = Math.min(-r, -inqH / 2);
    let maxRelY = Math.max(r, inqH / 2);
    for (const pr of relRects) {
      minRelX = Math.min(minRelX, pr.x);
      maxRelX = Math.max(maxRelX, pr.x + pr.width);
      minRelY = Math.min(minRelY, pr.y);
      maxRelY = Math.max(maxRelY, pr.y + pr.height);
    }

    // Keep ring center horizontally centered in the zone so the hop header pill stays balanced.
    const halfSpanX = Math.max(-minRelX, maxRelX);
    const cx = Math.round(halfSpanX + ZONE_PAD);
    const cy = Math.round(HEADER_H - minRelY);
    const width = Math.round(halfSpanX * 2 + ZONE_PAD * 2);
    const height = Math.round(HEADER_H + (maxRelY - minRelY) + ZONE_PAD);

    const recordIndexById = new Map<string, number>();
    step.response.records.forEach((rec, idx) => recordIndexById.set(rec.id, idx));

    // Estimate outward lane footprint for this hop's placed leads so branched
    // hops leave enough room for their own lead lanes without crossing parent hops.
    const leadCountByTier = new Map<SourceTier, number>();
    for (const lead of placedForStep) {
      const idx = recordIndexById.get(lead.recordId);
      if (idx === undefined) continue;
      const tier = step.response.records[idx].tier;
      leadCountByTier.set(tier, (leadCountByTier.get(tier) ?? 0) + 1);
    }
    let extraLeft = 0;
    let extraRight = 0;
    let extraTop = 0;
    let extraBottom = 0;
    for (const pod of pods) {
      const m = leadCountByTier.get(pod.tier) ?? 0;
      if (m === 0) continue;
      const dir = getPodLaneDirection(Math.cos(pod.angle), Math.sin(pod.angle));
      if (dir === 'right') {
        const cols = Math.ceil(m / LEAD_COL_LIMIT);
        extraRight = Math.max(extraRight, LEAD_FLANK_OFFSET + cols * LEAD_W + (cols - 1) * LEAD_COL_GAP_X + LEAD_LANE_PAD);
      } else if (dir === 'left') {
        const cols = Math.ceil(m / LEAD_COL_LIMIT);
        extraLeft = Math.max(extraLeft, LEAD_FLANK_OFFSET + cols * LEAD_W + (cols - 1) * LEAD_COL_GAP_X + LEAD_LANE_PAD);
      } else if (dir === 'top') {
        const rows = Math.ceil(m / LEAD_ROW_LIMIT);
        extraTop = Math.max(extraTop, LEAD_TOP_OFFSET + rows * LEAD_H + (rows - 1) * LEAD_ROW_GAP_Y + LEAD_LANE_PAD);
      } else {
        const rows = Math.ceil(m / LEAD_ROW_LIMIT);
        extraBottom = Math.max(extraBottom, LEAD_BOTTOM_OFFSET + rows * LEAD_H + (rows - 1) * LEAD_ROW_GAP_Y + LEAD_LANE_PAD);
      }
    }

    let ox = 0;
    let oy = 0;
    const parentZone = step.parentStepId ? zoneByStepId.get(step.parentStepId) : undefined;
    if (!parentZone) {
      const roots = zones.filter((z) => z.y === 0);
      ox = roots.length > 0 ? Math.max(...roots.map((z) => z.x + z.width)) + HOP_GAP + extraLeft : 0;
      for (let i = 0; i < 60 && overlaps(ox - extraLeft, oy - extraTop, width + extraLeft + extraRight, height + extraTop + extraBottom); i += 1) {
        ox += HOP_GAP;
      }
    } else {
      const pcx = parentZone.ring
        ? parentZone.x + parentZone.ring.cx
        : parentZone.x + parentZone.width / 2;
      const pcy = parentZone.ring
        ? parentZone.y + parentZone.ring.cy
        : parentZone.y + parentZone.height / 2;
      const spawnId = resolveSpawnNodeId(step.spawnedFromNodeId, step.parentStepId, nodeById);
      const spawn = spawnId ? nodeById.get(spawnId) : undefined;
      let dx = spawn ? spawn.x + spawn.width / 2 - pcx : 0;
      let dy = spawn ? spawn.y + spawn.height / 2 - pcy : 0;
      if (Math.hypot(dx, dy) < 1) {
        // Pulled from the inquiry itself: fan siblings around the lower half.
        const sib = childCount.get(parentZone.id) ?? 0;
        const angle = Math.PI / 4 + sib * (Math.PI / 4);
        dx = Math.cos(angle);
        dy = Math.sin(angle);
      }
      childCount.set(parentZone.id, (childCount.get(parentZone.id) ?? 0) + 1);
      const len = Math.hypot(dx, dy);
      const ux = dx / len;
      const uy = dy / len;
      let dist =
        Math.max(parentZone.width, parentZone.height) / 2 +
        Math.max(width, height) / 2 +
        HOP_GAP;
      for (let i = 0; i < 60; i += 1) {
        ox = pcx + ux * dist - cx;
        oy = pcy + uy * dist - cy;
        if (!overlaps(ox - extraLeft, oy - extraTop, width + extraLeft + extraRight, height + extraTop + extraBottom)) break;
        dist += HOP_GAP;
      }
    }
    ox = Math.round(ox);
    oy = Math.round(oy);

    const recordCount = step.response.records.length;
    const emptyTiersSummary =
      emptyTiers.length > 0
        ? `0 hits in ${emptyTiers.map((t) => TIER_META[t].label).join(', ')}`
        : undefined;

    const subtitleParts = [
      `${recordCount} lead${recordCount === 1 ? '' : 's'}`,
      `${pods.length} tier${pods.length === 1 ? '' : 's'}`,
      `${hittingSourceCount} source${hittingSourceCount === 1 ? '' : 's'} hit`,
    ];
    if (emptyTiers.length > 0) {
      subtitleParts.push(`${emptyTiers.length} quiet tier${emptyTiers.length === 1 ? '' : 's'}`);
    }

    const zone: BoardZone = {
      id: `zone:${step.id}`,
      stepId: step.id,
      title: `HOP #${String(clusterIndex + 1).padStart(2, '0')} · ${truncateText(inqLabel, 36)}`,
      subtitle: subtitleParts.join(' · '),
      x: ox,
      y: oy,
      width,
      height,
      clusterIndex,
      kind: 'hop',
      ring: {
        cx,
        cy,
        r,
        emptyTiersSummary,
      },
    };
    const otherZones: Rect[] = zones.map((z) => z);
    zones.push(zone);
    zoneByStepId.set(step.id, zone);

    const inqId = `inq:${step.id}`;
    const inqNode: BoardNode = {
      id: inqId,
      stepId: step.id,
      type: 'inquiry',
      label: inqLabel,
      sublabel: `${step.lens} · ${recordCount} leads`,
      x: Math.round(ox + cx - INQ_W / 2),
      y: Math.round(oy + cy - inqH / 2),
      width: INQ_W,
      height: inqH,
      color: SIGNAL,
      count: recordCount,
      clusterIndex,
      worthPulling: chips.length > 0 ? chips : undefined,
    };
    nodes.push(inqNode);
    nodeById.set(inqId, inqNode);

    const podById = new Map<string, { spec: TierPodSpec; node: BoardNode }>();
    pods.forEach((pod, idx) => {
      const pr = relRects[idx];
      const podId = tierPodNodeId(step.id, pod.tier);
      const podNode: BoardNode = {
        id: podId,
        stepId: step.id,
        type: 'source',
        label: TIER_META[pod.tier].label,
        sublabel: `${pod.totalCount} lead${pod.totalCount === 1 ? '' : 's'} · ${pod.podSources.length} source${pod.podSources.length === 1 ? '' : 's'}`,
        x: Math.round(ox + cx + pr.x),
        y: Math.round(oy + cy + pr.y),
        width: pod.width,
        height: pod.height,
        color: TIER[pod.tier],
        tier: pod.tier,
        count: pod.totalCount,
        clusterIndex,
        podSources: pod.podSources,
        podQuietSources: pod.podQuietSources.length > 0 ? pod.podQuietSources : undefined,
      };
      nodes.push(podNode);
      nodeById.set(podId, podNode);
      podById.set(podId, { spec: pod, node: podNode });
      edges.push({
        id: `e:${inqId}->${podId}`,
        fromId: inqId,
        toId: podId,
        kind: 'inquiry_source',
        color: TIER[pod.tier],
        stepId: step.id,
        structural: true,
      });
    });

    // Group placed leads by owning Tier Pod, preserving Object.keys(placed) order.
    const leadsByPodId = new Map<string, { rec: SearchRecord; index: number }[]>();
    const orphanLeads: { rec: SearchRecord; index: number }[] = [];
    for (const lead of placedForStep) {
      const index = recordIndexById.get(lead.recordId);
      if (index === undefined) continue;
      const rec = step.response.records[index];
      const podId = tierPodNodeId(step.id, rec.tier);
      if (podById.has(podId)) {
        const arr = leadsByPodId.get(podId);
        if (arr) arr.push({ rec, index });
        else leadsByPodId.set(podId, [{ rec, index }]);
      } else {
        orphanLeads.push({ rec, index });
      }
    }

    const ringAbsX = ox + cx;
    const hopBlockers: Rect[] = [...otherZones, ...nodes];
    if (zone.title) {
      hopBlockers.push(headerPillBlocker(ox, oy, ringAbsX, width));
    }

    const pushSeatedLead = (rec: SearchRecord, index: number, slot: Rect, fromId: string) => {
      const id = leadNodeId(step.id, rec.id);
      const node: BoardNode = {
        id,
        stepId: step.id,
        type: 'record',
        label: truncateText(rec.title, 46),
        sublabel: rec.sourceName,
        x: slot.x,
        y: slot.y,
        width: LEAD_W,
        height: LEAD_H,
        color: TIER[rec.tier],
        tier: rec.tier,
        sourceId: rec.sourceId,
        record: rec,
        recordIndex: index + 1,
        clusterIndex,
      };
      nodes.push(node);
      nodeById.set(id, node);
      hopBlockers.push(node);
      edges.push({
        id: `e:${fromId}->${id}`,
        fromId,
        toId: id,
        kind: 'source_record',
        color: TIER[rec.tier],
        stepId: step.id,
        structural: true,
      });
    };

    for (const pod of pods) {
      const podId = tierPodNodeId(step.id, pod.tier);
      const group = leadsByPodId.get(podId);
      if (!group || group.length === 0) continue;
      const podEntry = podById.get(podId);
      if (!podEntry) continue;
      const dir = getPodLaneDirection(Math.cos(pod.angle), Math.sin(pod.angle));
      const totalInPod = group.length;
      group.forEach(({ rec, index }, indexInPod) => {
        const slot = solvePodLaneSlot(
          dir,
          podEntry.node,
          oy,
          ringAbsX,
          indexInPod,
          totalInPod,
          hopBlockers,
        );
        pushSeatedLead(rec, index, slot, podId);
      });
    }

    orphanLeads.forEach(({ rec, index }, i) => {
      const baseX = inqNode.x + inqNode.width + LEAD_FLANK_OFFSET;
      const baseY = inqNode.y + i * (LEAD_H + LEAD_COL_GAP_Y);
      let slot: Rect = { x: baseX, y: baseY, width: LEAD_W, height: LEAD_H };
      for (let stepOut = 0; stepOut <= LEAD_MAX_STEP_OUT; stepOut += 1) {
        const candidate: Rect = {
          x: baseX + stepOut * (LEAD_W + LEAD_COL_GAP_X),
          y: baseY,
          width: LEAD_W,
          height: LEAD_H,
        };
        if (slotClearOfBlockers(candidate, hopBlockers)) {
          slot = candidate;
          break;
        }
      }
      pushSeatedLead(rec, index, slot, inqId);
    });

    if (step.parentStepId) {
      const fromId = resolveSpawnNodeId(step.spawnedFromNodeId, step.parentStepId, nodeById);
      if (fromId) {
        edges.push({
          id: `trail:${fromId}->${inqId}`,
          fromId,
          toId: inqId,
          kind: 'trail',
          color: SIGNAL,
          stepId: step.id,
          label: step.spawnedFromLabel,
        });
      }
    }
  });

  return { nodes, edges, zones };
}

/**
 * Where the next placed lead for a Tier Pod goes: the next deterministic
 * outward lane slot for that pod, clearing all hop zones, pods, inquiry hubs,
 * the hop header pill, and already-seated leads.
 */
export function defaultLeadPosition(
  layout: BoardLayoutData,
  stepId: string,
  sourceId: SourceId,
  tier?: SourceTier,
): { x: number; y: number } {
  const otherZones = layout.zones.filter((z) => z.stepId !== stepId);
  const blockers: Rect[] = [...otherZones, ...layout.nodes];

  const zone = layout.zones.find((z) => z.stepId === stepId && z.ring);
  const pod =
    layout.nodes.find(
      (n) =>
        n.stepId === stepId &&
        n.type === 'source' &&
        (n.podSources?.some((s) => s.sourceId === sourceId) || n.sourceId === sourceId),
    ) ??
    (tier ? layout.nodes.find((n) => n.id === tierPodNodeId(stepId, tier)) : undefined);

  if (!zone?.ring || !pod) {
    const inq = layout.nodes.find((n) => n.id === `inq:${stepId}`);
    const x = (inq?.x ?? 0) + (inq?.width ?? 0) + LEAD_FLANK_OFFSET;
    const y0 = inq?.y ?? 0;
    for (let i = 0; i <= LEAD_MAX_STEP_OUT; i += 1) {
      const candidate: Rect = { x, y: y0 + i * (LEAD_H + LEAD_COL_GAP_Y), width: LEAD_W, height: LEAD_H };
      if (slotClearOfBlockers(candidate, blockers)) return { x: candidate.x, y: candidate.y };
    }
    return { x: Math.round(x), y: Math.round(y0) };
  }

  const ringAbsX = zone.x + zone.ring.cx;
  const ringAbsY = zone.y + zone.ring.cy;
  if (zone.title) {
    blockers.push(headerPillBlocker(zone.x, zone.y, ringAbsX, zone.width));
  }

  const podMidX = pod.x + pod.width / 2;
  const podMidY = pod.y + pod.height / 2;
  const dist = Math.hypot(podMidX - ringAbsX, podMidY - ringAbsY) || 1;
  const cos = (podMidX - ringAbsX) / dist;
  const sin = (podMidY - ringAbsY) / dist;
  const dir = getPodLaneDirection(cos, sin);

  const existingPodLeads = layout.nodes.filter(
    (n) =>
      n.stepId === stepId &&
      n.type === 'record' &&
      ((pod.tier && n.tier === pod.tier) ||
        (n.sourceId && pod.podSources?.some((s) => s.sourceId === n.sourceId))),
  );
  const indexInPod = existingPodLeads.length;
  const totalInPod = indexInPod + 1;

  const slot = solvePodLaneSlot(dir, pod, zone.y, ringAbsX, indexInPod, totalInPod, blockers);
  return { x: slot.x, y: slot.y };
}
