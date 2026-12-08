import type {
  BoardEdge,
  BoardLayoutData,
  BoardNode,
  BoardPlacedLead,
  BoardZone,
  ConstellationDepth,
  PodDirection,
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
import { SIGNAL_DARK, TIER_DARK } from '@/lib/palette';
import { TIER_META } from '@/lib/sourcesMeta';
import { resolveSpawnNodeId } from './mergeHops';

const HEADER_H = 62;
const INQ_W = 248;
const MED_SIZE = 46;
const SRC_SIZE = 36;
const STAR_SIZE = 32;
const MIN_STAR_CHORD = 114;
const ZONE_PAD = 64;
const HOP_GAP = 108;

export const POD_CLEARANCE_PAD = 32;
export const LEAD_SIZE = { width: STAR_SIZE, height: STAR_SIZE };
export const leadNodeId = (stepId: string, recordId: string) => `rec:${stepId}:${recordId}`;
export const tierPodNodeId = (stepId: string, tier: SourceTier) => `src:${stepId}:tier:${tier}`;
export const sourceLeafNodeId = (stepId: string, tier: SourceTier, sourceId: SourceId) =>
  `leaf:${stepId}:${tier}:${sourceId}`;
export const tierCollapseKey = (stepId: string, tier: SourceTier) => `${stepId}:${tier}`;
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
    return [-Math.PI / 2, -Math.PI / 2 + (2 * Math.PI) / 3, -Math.PI / 2 + (4 * Math.PI) / 3];
  }
  if (count === 4) {
    return [(-3 * Math.PI) / 4, -Math.PI / 4, Math.PI / 4, (3 * Math.PI) / 4];
  }
  return Array.from({ length: count }, (_, i) => -Math.PI / 2 + (i * 2 * Math.PI) / count);
}

interface TierPodSpec {
  tier: SourceTier;
  podSources: TierPodSource[];
  podQuietSources: TierPodQuietSource[];
  totalCount: number;
  angle: number;
  dir: PodDirection;
  collapsed: boolean;
}

type Rect = { x: number; y: number; width: number; height: number };

function estimateInquiryHeight(label: string, chips: WorthPullingChip[]): number {
  const queryLines = label.trim().length > 26 ? 2 : 1;
  const baseH = queryLines === 2 ? 114 : 98;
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
  return baseH + 34 + rows * 22 + Math.max(0, rows - 1) * gap;
}

interface TierPodsResult {
  pods: TierPodSpec[];
  emptyTiers: SourceTier[];
  hittingSourceCount: number;
}

function getPodLaneDirection(cos: number, sin: number): PodDirection {
  if (cos > 0.35) return 'right';
  if (cos < -0.35) return 'left';
  if (sin < -0.75) return 'top';
  return 'bottom';
}

function directionFromAngle(angle: number): PodDirection {
  return getPodLaneDirection(Math.cos(angle), Math.sin(angle));
}

function tierPods(
  step: TrailStep,
  placedForStep: BoardPlacedLead[],
  collapsedTiers?: ReadonlySet<string>,
): TierPodsResult {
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

  const hittingSpecs: Omit<TierPodSpec, 'angle' | 'dir'>[] = [];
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
    hittingSpecs.push({
      tier,
      podSources,
      podQuietSources,
      totalCount,
      collapsed: Boolean(collapsedTiers?.has(tierCollapseKey(step.id, tier))),
    });
  }

  const angles = canonicalAngles(hittingSpecs.length);
  const pods: TierPodSpec[] = hittingSpecs.map((spec, idx) => {
    const angle = angles[idx] ?? 0;
    return {
      ...spec,
      angle,
      dir: getPodLaneDirection(Math.cos(angle), Math.sin(angle)),
    };
  });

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

  const out: WorthPullingChip[] = [];
  for (let i = 0; out.length < 3 && (i < entities.length || i < identifiers.length); i += 1) {
    if (entities[i]) out.push(entities[i]);
    if (identifiers[i] && out.length < 3) out.push(identifiers[i]);
  }
  return out;
}

interface RelSourcePlacement {
  src: TierPodSource;
  angle: number;
  rect: Rect;
}

interface RelLeadPlacement {
  rec: SearchRecord;
  index: number;
  angle: number;
  rect: Rect;
  fromSourceId?: SourceId;
}

/**
 * Pure 3-Ring Radial Wedge Constellation layout:
 * - Ring 0: Sculpted Obsidian Inquiry Core at (0, 0)
 * - Ring 1: 46x46 Circular Tier Icon Medallions at R1
 * - Ring 2: 36x36 Circular Source Icon Nodes at R2 strictly inside each tier's angular wedge
 * - Ring 3+: 32x32 Circular Lead Star Nodes on concentric outer arcs strictly inside each tier's wedge
 */
export function buildOrbitLayout(
  trail: TrailStep[],
  placed: Record<string, BoardPlacedLead> = {},
  collapsedTiers?: ReadonlySet<string>,
  depth: ConstellationDepth = 'stars',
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

  const overlapsZone = (x: number, y: number, w: number, h: number) =>
    zones.some(
      (z) => z.x < x + w + 24 && z.x + z.width > x - 24 && z.y < y + h + 24 && z.y + z.height > y - 24,
    );

  trail.forEach((step, clusterIndex) => {
    const placedForStep = placedByStep.get(step.id) ?? [];
    const { pods, emptyTiers, hittingSourceCount } = tierPods(step, placedForStep, collapsedTiers);
    const chips = worthPulling(step);
    const inqLabel = step.response.queryPlan.coreQuery || step.label;
    const inqH = estimateInquiryHeight(inqLabel, chips);

    const k = pods.length;
    const sectorSpan = k <= 1 ? Math.PI : (Math.PI * 2) / k;
    const usableWedge =
      k <= 1
        ? Math.PI * 0.62
        : k === 2
          ? Math.PI * 0.65
          : k === 3
            ? sectorSpan * 0.72
            : k === 4
              ? sectorSpan * 0.78
              : sectorSpan * 0.80;
    const leadWedge = Math.min(Math.PI * 0.75, sectorSpan * 0.84);

    const R1 = Math.max(194, Math.ceil(Math.hypot(INQ_W / 2, inqH / 2) + MED_SIZE / 2 + 44));
    const maxSources = Math.max(1, ...pods.map((p) => p.podSources.length));
    const R2 = Math.max(
      R1 + 140,
      Math.ceil((Math.max(1, maxSources - 1) * 98) / Math.max(0.5, usableWedge)),
    );

    const recordIndexById = new Map<string, number>();
    step.response.records.forEach((rec, idx) => recordIndexById.set(rec.id, idx));

    const leadsByTier = new Map<SourceTier, { rec: SearchRecord; index: number }[]>();
    const orphanLeads: { rec: SearchRecord; index: number }[] = [];
    const podTierSet = new Set(pods.map((p) => p.tier));

    for (const lead of placedForStep) {
      const index = recordIndexById.get(lead.recordId);
      if (index === undefined) continue;
      const rec = step.response.records[index];
      if (podTierSet.has(rec.tier)) {
        const arr = leadsByTier.get(rec.tier);
        if (arr) arr.push({ rec, index });
        else leadsByTier.set(rec.tier, [{ rec, index }]);
      } else {
        orphanLeads.push({ rec, index });
      }
    }

    // Precompute all relative node positions centered at (0, 0)
    const relClusters: Array<{
      pod: TierPodSpec;
      effectiveCollapsed: boolean;
      medRect: Rect;
      sources: RelSourcePlacement[];
      leads: RelLeadPlacement[];
    }> = [];

    let hasAnyVisibleSources = false;
    let hasAnyVisibleLeads = false;

    for (const pod of pods) {
      const mx = Math.round(R1 * Math.cos(pod.angle));
      const my = Math.round(R1 * Math.sin(pod.angle));
      const medRect: Rect = {
        x: Math.round(mx - MED_SIZE / 2),
        y: Math.round(my - MED_SIZE / 2),
        width: MED_SIZE,
        height: MED_SIZE,
      };

      const effectiveCollapsed = depth === 'icons' || pod.collapsed;
      const relSources: RelSourcePlacement[] = [];
      const relLeads: RelLeadPlacement[] = [];

      if (!effectiveCollapsed) {
        hasAnyVisibleSources = true;
        const nSrc = pod.podSources.length;
        const srcSpan = nSrc > 1 ? Math.min(usableWedge, (nSrc - 1) * (104 / R2)) : 0;
        const angleBySourceId = new Map<SourceId, number>();

        pod.podSources.forEach((src, si) => {
          const frac = nSrc > 1 ? si / (nSrc - 1) - 0.5 : 0;
          const a = pod.angle + frac * srcSpan;
          const sx = Math.round(R2 * Math.cos(a));
          const sy = Math.round(R2 * Math.sin(a));
          angleBySourceId.set(src.sourceId, a);
          relSources.push({
            src,
            angle: a,
            rect: {
              x: Math.round(sx - SRC_SIZE / 2),
              y: Math.round(sy - SRC_SIZE / 2),
              width: SRC_SIZE,
              height: SRC_SIZE,
            },
          });
        });

        if (depth === 'stars') {
          const tierLeads = (leadsByTier.get(pod.tier) ?? []).slice().sort((a, b) => {
            const sa = angleBySourceId.get(a.rec.sourceId) ?? pod.angle;
            const sb = angleBySourceId.get(b.rec.sourceId) ?? pod.angle;
            return sa - sb || a.index - b.index;
          });

          if (tierLeads.length > 0) {
            hasAnyVisibleLeads = true;
            let cursor = 0;
            let ringIdx = 0;

            while (cursor < tierLeads.length) {
              const arcR = R2 + 132 + ringIdx * 116;
              const cap = Math.max(2, Math.floor((arcR * leadWedge) / MIN_STAR_CHORD) + 1);
              const remaining = tierLeads.length - cursor;
              const take =
                remaining <= cap
                  ? remaining
                  : Math.min(cap, Math.ceil(remaining / Math.ceil(remaining / cap)));
              const batch = tierLeads.slice(cursor, cursor + take);
              cursor += take;
              ringIdx += 1;

              const batchSpan =
                take > 1 ? Math.min(leadWedge, (take - 1) * (MIN_STAR_CHORD / arcR)) : 0;

              batch.forEach(({ rec, index }, bi) => {
                const parentAngle = angleBySourceId.get(rec.sourceId);
                let a: number;
                if (take === 1 && parentAngle !== undefined) {
                  a = parentAngle;
                } else {
                  const frac = take > 1 ? bi / (take - 1) - 0.5 : 0;
                  a = pod.angle + frac * batchSpan;
                }
                const lx = Math.round(arcR * Math.cos(a));
                const ly = Math.round(arcR * Math.sin(a));
                relLeads.push({
                  rec,
                  index,
                  angle: a,
                  fromSourceId: rec.sourceId,
                  rect: {
                    x: Math.round(lx - STAR_SIZE / 2),
                    y: Math.round(ly - STAR_SIZE / 2),
                    width: STAR_SIZE,
                    height: STAR_SIZE,
                  },
                });
              });
            }
          }
        }
      }

      relClusters.push({
        pod,
        effectiveCollapsed,
        medRect,
        sources: relSources,
        leads: relLeads,
      });
    }

    // Place orphan leads on a clean right-hand outer arc if depth === 'stars'
    const relOrphans: RelLeadPlacement[] = [];
    if (depth === 'stars' && orphanLeads.length > 0) {
      hasAnyVisibleLeads = true;
      const arcR = R2 + 132;
      const span = Math.min(Math.PI * 0.5, (orphanLeads.length - 1) * (MIN_STAR_CHORD / arcR));
      orphanLeads.forEach(({ rec, index }, i) => {
        const frac = orphanLeads.length > 1 ? i / (orphanLeads.length - 1) - 0.5 : 0;
        const a = frac * span;
        const lx = Math.round(arcR * Math.cos(a));
        const ly = Math.round(arcR * Math.sin(a));
        relOrphans.push({
          rec,
          index,
          angle: a,
          rect: {
            x: Math.round(lx - STAR_SIZE / 2),
            y: Math.round(ly - STAR_SIZE / 2),
            width: STAR_SIZE,
            height: STAR_SIZE,
          },
        });
      });
    }

    // Compute exact composite bounding box across Core, Ring 1, Ring 2, and Ring 3+
    let minRelX = Math.min(-R1, -INQ_W / 2);
    let maxRelX = Math.max(R1, INQ_W / 2);
    let minRelY = Math.min(-R1, -inqH / 2);
    let maxRelY = Math.max(R1, inqH / 2);

    for (const c of relClusters) {
      minRelX = Math.min(minRelX, c.medRect.x - 24);
      maxRelX = Math.max(maxRelX, c.medRect.x + c.medRect.width + 24);
      minRelY = Math.min(minRelY, c.medRect.y - 8);
      maxRelY = Math.max(maxRelY, c.medRect.y + c.medRect.height + 36);

      for (const s of c.sources) {
        minRelX = Math.min(minRelX, s.rect.x - 42);
        maxRelX = Math.max(maxRelX, s.rect.x + s.rect.width + 42);
        minRelY = Math.min(minRelY, s.rect.y - 8);
        maxRelY = Math.max(maxRelY, s.rect.y + s.rect.height + 32);
      }

      for (const l of c.leads) {
        minRelX = Math.min(minRelX, l.rect.x - 40);
        maxRelX = Math.max(maxRelX, l.rect.x + l.rect.width + 40);
        minRelY = Math.min(minRelY, l.rect.y - 8);
        maxRelY = Math.max(maxRelY, l.rect.y + l.rect.height + 36);
      }
    }

    for (const l of relOrphans) {
      minRelX = Math.min(minRelX, l.rect.x - 40);
      maxRelX = Math.max(maxRelX, l.rect.x + l.rect.width + 40);
      minRelY = Math.min(minRelY, l.rect.y - 8);
      maxRelY = Math.max(maxRelY, l.rect.y + l.rect.height + 36);
    }

    const halfSpanX = Math.max(-minRelX, maxRelX);
    const cx = Math.round(halfSpanX + ZONE_PAD);
    const cy = Math.round(HEADER_H - minRelY);
    const width = Math.round(halfSpanX * 2 + ZONE_PAD * 2);
    const height = Math.round(HEADER_H + (maxRelY - minRelY) + ZONE_PAD);

    let ox = 0;
    let oy = 0;
    const parentZone = step.parentStepId ? zoneByStepId.get(step.parentStepId) : undefined;
    if (!parentZone) {
      const roots = zones.filter((z) => z.y === 0);
      ox = roots.length > 0 ? Math.max(...roots.map((z) => z.x + z.width)) + HOP_GAP : 0;
      for (let i = 0; i < 60 && overlapsZone(ox, oy, width, height); i += 1) {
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
        if (!overlapsZone(ox, oy, width, height)) break;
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
        r: R1,
        r2: hasAnyVisibleSources ? R2 : undefined,
        r3: hasAnyVisibleLeads ? R2 + 132 : undefined,
        emptyTiersSummary,
      },
    };
    zones.push(zone);
    zoneByStepId.set(step.id, zone);

    // Ring 0: Inquiry Core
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
      color: SIGNAL_DARK,
      count: recordCount,
      clusterIndex,
      worthPulling: chips.length > 0 ? chips : undefined,
    };
    nodes.push(inqNode);
    nodeById.set(inqId, inqNode);

    // Emit Ring 1 (Tier Medallions), Ring 2 (Circular Source Orbs), and Ring 3+ (Circular Lead Stars)
    for (const c of relClusters) {
      const { pod, effectiveCollapsed, medRect, sources, leads } = c;
      const podId = tierPodNodeId(step.id, pod.tier);
      const tierColor = TIER_DARK[pod.tier];

      const podNode: BoardNode = {
        id: podId,
        stepId: step.id,
        type: 'source',
        label: TIER_META[pod.tier].label,
        sublabel: `${pod.totalCount} lead${pod.totalCount === 1 ? '' : 's'} · ${pod.podSources.length} source${pod.podSources.length === 1 ? '' : 's'}`,
        x: Math.round(ox + cx + medRect.x),
        y: Math.round(oy + cy + medRect.y),
        width: medRect.width,
        height: medRect.height,
        color: tierColor,
        tier: pod.tier,
        count: pod.totalCount,
        clusterIndex,
        podSources: pod.podSources,
        podQuietSources: pod.podQuietSources.length > 0 ? pod.podQuietSources : undefined,
        podDirection: pod.dir,
        podCollapsed: effectiveCollapsed,
      };
      nodes.push(podNode);
      nodeById.set(podId, podNode);

      edges.push({
        id: `e:${inqId}->${podId}`,
        fromId: inqId,
        toId: podId,
        kind: 'inquiry_source',
        color: tierColor,
        stepId: step.id,
        structural: true,
      });

      const leafIdBySource = new Map<SourceId, string>();
      for (const s of sources) {
        const leafId = sourceLeafNodeId(step.id, pod.tier, s.src.sourceId);
        const leafNode: BoardNode = {
          id: leafId,
          stepId: step.id,
          type: 'source_leaf',
          label: s.src.sourceName,
          sublabel: `${s.src.count} lead${s.src.count === 1 ? '' : 's'}`,
          x: Math.round(ox + cx + s.rect.x),
          y: Math.round(oy + cy + s.rect.y),
          width: s.rect.width,
          height: s.rect.height,
          color: tierColor,
          tier: pod.tier,
          sourceId: s.src.sourceId,
          count: s.src.count,
          placedCount: s.src.placedCount,
          parentPodId: podId,
          podDirection: directionFromAngle(s.angle),
          clusterIndex,
        };
        nodes.push(leafNode);
        nodeById.set(leafId, leafNode);
        leafIdBySource.set(s.src.sourceId, leafId);

        edges.push({
          id: `e:${podId}->${leafId}`,
          fromId: podId,
          toId: leafId,
          kind: 'tier_source',
          color: tierColor,
          stepId: step.id,
          structural: true,
        });
      }

      for (const l of leads) {
        const id = leadNodeId(step.id, l.rec.id);
        const fromId = (l.fromSourceId && leafIdBySource.get(l.fromSourceId)) ?? podId;
        const leadNode: BoardNode = {
          id,
          stepId: step.id,
          type: 'record',
          label: truncateText(l.rec.title, 46),
          sublabel: l.rec.sourceName,
          x: Math.round(ox + cx + l.rect.x),
          y: Math.round(oy + cy + l.rect.y),
          width: l.rect.width,
          height: l.rect.height,
          color: TIER_DARK[l.rec.tier],
          tier: l.rec.tier,
          sourceId: l.rec.sourceId,
          podDirection: directionFromAngle(l.angle),
          record: l.rec,
          recordIndex: l.index + 1,
          clusterIndex,
        };
        nodes.push(leadNode);
        nodeById.set(id, leadNode);
        edges.push({
          id: `e:${fromId}->${id}`,
          fromId,
          toId: id,
          kind: 'source_record',
          color: TIER_DARK[l.rec.tier],
          stepId: step.id,
          structural: true,
        });
      }
    }

    for (const l of relOrphans) {
      const id = leadNodeId(step.id, l.rec.id);
      const leadNode: BoardNode = {
        id,
        stepId: step.id,
        type: 'record',
        label: truncateText(l.rec.title, 46),
        sublabel: l.rec.sourceName,
        x: Math.round(ox + cx + l.rect.x),
        y: Math.round(oy + cy + l.rect.y),
        width: l.rect.width,
        height: l.rect.height,
        color: TIER_DARK[l.rec.tier],
        tier: l.rec.tier,
        sourceId: l.rec.sourceId,
        podDirection: directionFromAngle(l.angle),
        record: l.rec,
        recordIndex: l.index + 1,
        clusterIndex,
      };
      nodes.push(leadNode);
      nodeById.set(id, leadNode);
      edges.push({
        id: `e:${inqId}->${id}`,
        fromId: inqId,
        toId: id,
        kind: 'source_record',
        color: TIER_DARK[l.rec.tier],
        stepId: step.id,
        structural: true,
      });
    }

    if (step.parentStepId) {
      const fromId = resolveSpawnNodeId(step.spawnedFromNodeId, step.parentStepId, nodeById);
      if (fromId) {
        edges.push({
          id: `trail:${fromId}->${inqId}`,
          fromId,
          toId: inqId,
          kind: 'trail',
          color: SIGNAL_DARK,
          stepId: step.id,
          label: step.spawnedFromLabel,
        });
      }
    }
  });

  return { nodes, edges, zones };
}

/**
 * Returns a clean radial coordinate for newly placed leads (used for persistence
 * records; actual spatial coordinates are solved deterministically by `buildOrbitLayout`).
 */
export function defaultLeadPosition(
  layout: BoardLayoutData,
  stepId: string,
  sourceId: SourceId,
  tier?: SourceTier,
): { x: number; y: number } {
  const zone = layout.zones.find((z) => z.stepId === stepId && z.ring);
  const leaf = layout.nodes.find(
    (n) => n.stepId === stepId && n.type === 'source_leaf' && n.sourceId === sourceId,
  );
  const pod =
    leaf ??
    (tier ? layout.nodes.find((n) => n.id === tierPodNodeId(stepId, tier)) : undefined);

  if (!zone?.ring || !pod) {
    const inq = layout.nodes.find((n) => n.id === `inq:${stepId}`);
    return {
      x: Math.round((inq?.x ?? 0) + (inq?.width ?? 0) + 120),
      y: Math.round(inq?.y ?? 0),
    };
  }

  const rcx = zone.x + zone.ring.cx;
  const rcy = zone.y + zone.ring.cy;
  const pcx = pod.x + pod.width / 2;
  const pcy = pod.y + pod.height / 2;
  const angle = Math.atan2(pcy - rcy, pcx - rcx);
  const arcR = (zone.ring.r2 ?? zone.ring.r + 140) + 132;
  return {
    x: Math.round(rcx + arcR * Math.cos(angle) - STAR_SIZE / 2),
    y: Math.round(rcy + arcR * Math.sin(angle) - STAR_SIZE / 2),
  };
}
