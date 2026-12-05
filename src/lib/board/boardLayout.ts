import {
  BoardDensityMode,
  BoardEdge,
  BoardLayoutData,
  BoardLayoutMode,
  BoardNode,
  BoardZone,
  BridgeEntity,
  ConnectionReason,
  SearchRecord,
  SourceId,
  SourceTier,
  TrailStep,
} from '@/types/search';
import { truncateText } from '@/lib/connectors/http';
import { normalizeEntityKey } from '@/lib/connections';
import { normalizeUrlForDedup } from '@/lib/recordMerge';
import { INK, SIGNAL, TIER } from '@/lib/palette';
import { resolveSpawnNodeId, type StepView } from './mergeHops';
import { buildMatrixLayout } from './matrixLayout';
import { buildTimelineLayout } from './timelineLayout';

interface BoardLayoutOptions {
  density?: BoardDensityMode;
  expandedSources?: Set<string>;
}

const TIER_COLOR: Record<SourceTier, string> = TIER;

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

interface ThreadLink {
  from: string;
  to: string;
  reasons: ConnectionReason[];
  strength: number;
}

/** Graphs saved before typed links carry only the shared entity names. */
function stepLinks(step: TrailStep): ThreadLink[] {
  return step.response.graph.edges.map((e) => ({
    from: e.from,
    to: e.to,
    reasons:
      e.reasons ?? e.sharedEntities.map((value) => ({ kind: 'entity' as const, value })),
    strength: e.strength ?? e.weight,
  }));
}

interface Thread {
  reason: ConnectionReason;
  /** Records that share the thread's reference. */
  members: SearchRecord[];
  /** Records placed here only because a partner is here. */
  attached: SearchRecord[];
}

const reasonKey = (r: ConnectionReason) => `${r.kind}:${r.value}`;

/**
 * Greedy: the reference tying the most unplaced records (weighted by how
 * strong a link it is) becomes the next thread, until none ties two.
 * A linked record left over joins its strongest partner's thread.
 */
function groupIntoThreads(
  visible: SearchRecord[],
  links: ThreadLink[],
  entities: BridgeEntity[],
): { threads: Thread[]; unlinked: SearchRecord[]; threadOf: Map<string, Thread> } {
  const corroborated = new Set(
    entities.filter((e) => e.sourceCount >= 2).map((e) => e.name),
  );
  const refs = new Map<string, { reason: ConnectionReason; ids: Set<string>; weight: number }>();
  for (const link of links) {
    for (const reason of link.reasons) {
      const key = reasonKey(reason);
      let ref = refs.get(key);
      if (!ref) {
        const weight =
          reason.kind !== 'entity' ? 3 : corroborated.has(reason.value) ? 2 : 1;
        ref = { reason, ids: new Set(), weight };
        refs.set(key, ref);
      }
      ref.ids.add(link.from);
      ref.ids.add(link.to);
    }
  }

  const threadOf = new Map<string, Thread>();
  const threads: Thread[] = [];
  for (;;) {
    let best: { reason: ConnectionReason; ids: Set<string> } | null = null;
    let bestScore = 0;
    for (const ref of refs.values()) {
      let free = 0;
      for (const id of ref.ids) if (!threadOf.has(id)) free += 1;
      if (free < 2) continue;
      if (free * ref.weight > bestScore) {
        best = ref;
        bestScore = free * ref.weight;
      }
    }
    if (!best) break;
    const ids = best.ids;
    const thread: Thread = {
      reason: best.reason,
      members: visible.filter((r) => ids.has(r.id) && !threadOf.has(r.id)),
      attached: [],
    };
    for (const r of thread.members) threadOf.set(r.id, thread);
    threads.push(thread);
  }

  const unlinked: SearchRecord[] = [];
  for (const rec of visible) {
    if (threadOf.has(rec.id)) continue;
    const partnerThread = links
      .filter((l) => l.from === rec.id || l.to === rec.id)
      .sort((a, b) => b.strength - a.strength)
      .map((l) => threadOf.get(l.from === rec.id ? l.to : l.from))
      .find((t): t is Thread => Boolean(t));
    if (partnerThread) {
      partnerThread.attached.push(rec);
      threadOf.set(rec.id, partnerThread);
    } else {
      unlinked.push(rec);
    }
  }
  return { threads, unlinked, threadOf };
}

/**
 * The bridge entity heading a thread. Identifier and citation threads get a
 * stand-in entity so the head card can be focused, pinned and branched from.
 */
function threadEntity(
  thread: Thread,
  entities: BridgeEntity[],
  visible: SearchRecord[],
): BridgeEntity {
  if (thread.reason.kind === 'entity') {
    const found = entities.find((e) => e.name === thread.reason.value);
    if (found) return found;
  }
  const value = thread.reason.value;
  // Quoted titles are stored in curly quotes.
  const name = value.startsWith('“') ? value.slice(1, -1) : value;
  const sourceIds = Array.from(new Set(thread.members.map((r) => r.sourceId)));
  return {
    id: `ref:${normalizeEntityKey(`${thread.reason.kind} ${name}`)}`,
    name,
    normalized: normalizeEntityKey(name),
    kind: 'concept',
    recordIds: thread.members.map((r) => r.id).filter((id) => visible.some((r) => r.id === id)),
    sourceIds,
    sourceCount: sourceIds.length,
    score: 0,
  };
}

function threadKindLabel(reason: ConnectionReason, entity: BridgeEntity): string {
  if (reason.kind === 'identifier') return 'shared ID';
  if (reason.kind === 'citation') {
    return reason.value.startsWith('“') ? 'quoted title' : 'cited site';
  }
  return `${entity.sourceCount} src`;
}

export function buildBoardLayout(
  trail: TrailStep[],
  mode: BoardLayoutMode = 'flow',
  collapsedSources?: Set<string>,
  options?: BoardLayoutOptions,
): BoardLayoutData {
  const nodes: BoardNode[] = [];
  const edges: BoardEdge[] = [];
  const zones: BoardZone[] = [];
  const nodeById = new Map<string, BoardNode>();
  const density: BoardDensityMode = options?.density ?? 'compact';
  const expandedSources = options?.expandedSources;

  if (trail.length === 0) {
    return {
      nodes,
      edges,
      zones,
      bounds: { minX: -400, minY: -300, maxX: 400, maxY: 300 },
    };
  }

  const entityNodesAcrossHops: Array<{ node: BoardNode; normalized: string }> =
    [];

  const extractStepCollections = (step: TrailStep) => {
    const records = step.response.records;
    const sourceMap = new Map<
      SourceId,
      { sourceName: string; tier: SourceTier; count: number }
    >();
    for (const r of records) {
      const existing = sourceMap.get(r.sourceId);
      if (existing) {
        existing.count += 1;
      } else {
        sourceMap.set(r.sourceId, {
          sourceName: r.sourceName,
          tier: r.tier,
          count: 1,
        });
      }
    }

    const maxSources = density === 'compact' ? 6 : 8;
    const baseRecordCap = density === 'compact' ? 8 : 16;

    const activeSources = Array.from(sourceMap.entries())
      .sort((a, b) => b[1].count - a[1].count)
      .slice(0, maxSources);
    const sourceRank = new Map(activeSources.map(([sid], idx) => [sid, idx]));

    // Threads: keep the top half by relevance, then fill with linked records
    // first, so threads aren't cut off by the cap.
    let selectedRecords: SearchRecord[] = records.slice(0, baseRecordCap);
    if (mode === 'flow') {
      const linked = new Set(
        step.response.graph.edges.flatMap((e) => [e.from, e.to]),
      );
      const head = records.slice(0, Math.ceil(baseRecordCap / 2));
      const rest = records.slice(head.length);
      selectedRecords = [
        ...head,
        ...rest.filter((r) => linked.has(r.id)),
        ...rest.filter((r) => !linked.has(r.id)),
      ].slice(0, baseRecordCap);
    }
    const seenIds = new Set(selectedRecords.map((r) => r.id));

    if (expandedSources && expandedSources.size > 0) {
      const extraPerSource = new Map<SourceId, number>();
      for (const rec of records.slice(baseRecordCap)) {
        if (seenIds.has(rec.id)) continue;
        const srcKey = `src:${step.id}:${rec.sourceId}`;
        if (!expandedSources.has(srcKey)) continue;
        const used = extraPerSource.get(rec.sourceId) ?? 0;
        if (used >= 6) continue;
        extraPerSource.set(rec.sourceId, used + 1);
        seenIds.add(rec.id);
        selectedRecords.push(rec);
      }
    }

    const visibleSatellites = selectedRecords
      .filter(
        (rec) => !collapsedSources?.has(`src:${step.id}:${rec.sourceId}`),
      )
      .sort(
        (a, b) =>
          (sourceRank.get(a.sourceId) ?? 99) -
          (sourceRank.get(b.sourceId) ?? 99),
      );

    const hiddenRecordCount = Math.max(0, records.length - visibleSatellites.length);

    return {
      records,
      sourceMap,
      visibleSatellites,
      hiddenRecordCount,
    };
  };

  if (mode === 'matrix' || mode === 'timeline') {
    const views: StepView[] = trail.map((step, clusterIndex) => {
      const c = extractStepCollections(step);
      return {
        step,
        clusterIndex,
        records: c.records,
        visible: c.visibleSatellites,
        hiddenRecordCount: c.hiddenRecordCount,
      };
    });
    const built = (mode === 'matrix' ? buildMatrixLayout : buildTimelineLayout)(
      trail,
      views,
      density,
    );
    return { ...built, bounds: computeBounds(built.nodes, built.zones) };
  }

  if (mode === 'flow') {
    // Threads: each column is one shared reference (a name, an identifier or
    // a citation) with the records it ties together stacked under it.
    // Records tied to nothing sit apart, grouped by source.
    const hopZonesByStepId = new Map<string, BoardZone>();
    const placedZones: BoardZone[] = [];
    const childCountByParent = new Map<string, number>();

    const PAD_X = 40;
    const HEADER_H = 44;
    const PAD_BOTTOM = 36;
    const INQ_W = 276;
    const INQ_H = 92;
    const INQ_TOP = HEADER_H + 20;
    const INQ_GAP = 64;
    const COL_W = 240;
    const HEAD_H = 50;
    const HEAD_GAP = 32;
    const REC_H = 94;
    const REC_GAP = 24;
    const THREAD_GAP = 96;
    const LOOSE_PER_COL = 5;
    const LOOSE_COL_GAP = 40;

    const stackH = (n: number) => (n > 0 ? n * REC_H + (n - 1) * REC_GAP : 0);

    trail.forEach((step, clusterIndex) => {
      const { records, sourceMap, visibleSatellites, hiddenRecordCount } =
        extractStepCollections(step);
      const visibleIds = new Set(visibleSatellites.map((r) => r.id));
      const links = stepLinks(step).filter(
        (l) => visibleIds.has(l.from) && visibleIds.has(l.to),
      );
      const entities = step.response.graph.entities;
      const { threads, unlinked, threadOf } = groupIntoThreads(
        visibleSatellites,
        links,
        entities,
      );

      const sourcesByCount = Array.from(sourceMap.entries()).sort(
        (a, b) => b[1].count - a[1].count,
      );
      const sourceOrder = new Map(sourcesByCount.map(([sid], i) => [sid, i]));
      const loose = [...unlinked].sort(
        (a, b) =>
          (sourceOrder.get(a.sourceId) ?? 99) - (sourceOrder.get(b.sourceId) ?? 99),
      );
      const looseCols = Math.ceil(loose.length / LOOSE_PER_COL);
      const looseW =
        looseCols > 0 ? looseCols * COL_W + (looseCols - 1) * LOOSE_COL_GAP : 0;

      const blockWidths = [
        ...threads.map(() => COL_W),
        ...(looseCols > 0 ? [looseW] : []),
      ];
      const rowW =
        blockWidths.reduce((a, b) => a + b, 0) +
        Math.max(0, blockWidths.length - 1) * THREAD_GAP;
      const bodyH = Math.max(
        0,
        ...threads.map(
          (t) => HEAD_H + HEAD_GAP + stackH(t.members.length + t.attached.length),
        ),
        looseCols > 0
          ? HEAD_H + HEAD_GAP + stackH(Math.min(LOOSE_PER_COL, loose.length))
          : 0,
      );
      const zoneWidth = Math.max(540, INQ_W + PAD_X * 2, rowW + PAD_X * 2);
      // Source toggle chips wrap under the zone header (BoardZones); estimate
      // their rows so the inquiry card clears them.
      let chipRows = sourcesByCount.length > 0 ? 1 : 0;
      let chipRowW = 0;
      for (const [, info] of sourcesByCount) {
        const w = (info.sourceName.length + String(info.count).length + 3) * 6.2 + 30;
        if (chipRowW > 0 && chipRowW + w > zoneWidth - 28) {
          chipRows += 1;
          chipRowW = 0;
        }
        chipRowW += w + 6;
      }
      const inqTop = INQ_TOP + chipRows * 26;
      const bodyTop = inqTop + INQ_H + INQ_GAP;
      const zoneHeight = Math.max(
        188,
        bodyH > 0 ? bodyTop + bodyH + PAD_BOTTOM : inqTop + INQ_H + PAD_BOTTOM,
      );

      const parentZone =
        step.parentStepId && hopZonesByStepId.has(step.parentStepId)
          ? hopZonesByStepId.get(step.parentStepId)!
          : null;

      let ox = 0;
      let oy = 0;
      if (!parentZone) {
        const rootZones = placedZones.filter((z) => z.y === 0);
        ox =
          rootZones.length > 0
            ? rootZones.reduce((max, z) => Math.max(max, z.x + z.width), 0) + 72
            : 0;
      } else {
        const sibIdx = childCountByParent.get(parentZone.id) ?? 0;
        childCountByParent.set(parentZone.id, sibIdx + 1);
        oy = parentZone.y + parentZone.height + 96;
        ox = parentZone.x + parentZone.width / 2 - zoneWidth / 2 + sibIdx * (zoneWidth + 72);
      }
      // Push right past any zone it would overlap. Roots need this too: a
      // child pushed right can sit under the next root's slot.
      for (let attempt = 0; attempt < 24; attempt += 1) {
        const overlap = placedZones.find(
          (z) =>
            z.x < ox + zoneWidth + 24 &&
            z.x + z.width > ox - 24 &&
            z.y < oy + zoneHeight + 24 &&
            z.y + z.height > oy - 24,
        );
        if (!overlap) break;
        ox = overlap.x + overlap.width + 72;
      }

      const zone: BoardZone = {
        id: `zone:${step.id}`,
        stepId: step.id,
        title: `HOP #${String(clusterIndex + 1).padStart(2, '0')} · ${truncateText(
          step.response.queryPlan.coreQuery || step.label,
          36,
        )}`,
        subtitle: `${
          hiddenRecordCount > 0
            ? `${visibleSatellites.length} of ${records.length}`
            : records.length
        } leads · ${threads.length} thread${threads.length === 1 ? '' : 's'}`,
        x: ox,
        y: oy,
        width: zoneWidth,
        height: zoneHeight,
        clusterIndex,
        kind: 'hop',
        hiddenRecordCount,
        sources: sourcesByCount.map(([sid, info]) => ({
          key: `src:${step.id}:${sid}`,
          name: info.sourceName,
          color: TIER_COLOR[info.tier],
          count: info.count,
        })),
        labels: [],
      };
      zones.push(zone);
      placedZones.push(zone);
      hopZonesByStepId.set(step.id, zone);

      const inqId = `inq:${step.id}`;
      const inqNode: BoardNode = {
        id: inqId,
        stepId: step.id,
        type: 'inquiry',
        label: step.response.queryPlan.coreQuery || step.label,
        sublabel: `${step.lens} · ${records.length} leads`,
        x: Math.round(ox + zoneWidth / 2 - INQ_W / 2),
        y: oy + inqTop,
        width: INQ_W,
        height: INQ_H,
        color: SIGNAL,
        count: records.length,
        clusterIndex,
      };
      nodes.push(inqNode);
      nodeById.set(inqId, inqNode);

      const placeRecord = (rec: SearchRecord, x: number, y: number) => {
        const rNodeId = `rec:${step.id}:${rec.id}`;
        const rNode: BoardNode = {
          id: rNodeId,
          stepId: step.id,
          type: 'record',
          label: truncateText(rec.title, 46),
          sublabel: rec.sourceName,
          x: Math.round(x),
          y: Math.round(y),
          width: COL_W,
          height: REC_H,
          color: TIER_COLOR[rec.tier],
          tier: rec.tier,
          sourceId: rec.sourceId,
          record: rec,
          recordIndex: records.findIndex((r) => r.id === rec.id) + 1,
          clusterIndex,
        };
        nodes.push(rNode);
        nodeById.set(rNodeId, rNode);
        return rNode;
      };

      let cursorX = ox + (zoneWidth - rowW) / 2;
      const blockTop = oy + bodyTop;

      for (const thread of threads) {
        const entity = threadEntity(thread, entities, visibleSatellites);
        const corroborated = thread.reason.kind !== 'entity' || entity.sourceCount >= 2;
        const color = corroborated ? SIGNAL : INK[600];
        const offBoard = entity.recordIds.filter((id) => !visibleIds.has(id)).length;
        const headId = `ent:${step.id}:${entity.id}`;
        const headNode: BoardNode = {
          id: headId,
          stepId: step.id,
          type: 'entity',
          label: truncateText(entity.name, 22),
          sublabel: `${threadKindLabel(thread.reason, entity)} · ${entity.recordIds.length} rec${
            offBoard > 0 ? ` · +${offBoard} off-board` : ''
          }`,
          x: Math.round(cursorX),
          y: blockTop,
          width: COL_W,
          height: HEAD_H,
          color,
          entity,
          count: entity.recordIds.length,
          clusterIndex,
        };
        nodes.push(headNode);
        nodeById.set(headId, headNode);
        entityNodesAcrossHops.push({ node: headNode, normalized: entity.normalized });

        edges.push({
          id: `e:${inqId}->${headId}`,
          fromId: inqId,
          toId: headId,
          kind: 'inquiry_source',
          color,
          stepId: step.id,
          structural: true,
        });

        let y = blockTop + HEAD_H + HEAD_GAP;
        for (const rec of thread.members) {
          const rNode = placeRecord(rec, cursorX, y);
          edges.push({
            id: `e:${headId}->${rNode.id}`,
            fromId: headId,
            toId: rNode.id,
            kind: 'entity_record',
            color,
            stepId: step.id,
            weak: !corroborated,
            reasons: [thread.reason],
            structural: true,
            spine: true,
          });
          y += REC_H + REC_GAP;
        }
        for (const rec of thread.attached) {
          placeRecord(rec, cursorX, y);
          y += REC_H + REC_GAP;
        }
        cursorX += COL_W + THREAD_GAP;
      }

      if (loose.length > 0) {
        zone.labels!.push({
          x: Math.round(cursorX - ox),
          y: bodyTop + HEAD_H / 2 - 8,
          text: `Unlinked leads · ${loose.length}`,
        });
        loose.forEach((rec, i) => {
          const col = Math.floor(i / LOOSE_PER_COL);
          const row = i % LOOSE_PER_COL;
          placeRecord(
            rec,
            cursorX + col * (COL_W + LOOSE_COL_GAP),
            blockTop + HEAD_H + HEAD_GAP + row * (REC_H + REC_GAP),
          );
        });
      }

      // Links the thread heads don't already show: across threads, and to
      // records that joined a thread through a partner.
      for (const link of links) {
        const tFrom = threadOf.get(link.from);
        const tTo = threadOf.get(link.to);
        const sameThread = Boolean(tFrom && tFrom === tTo);
        if (
          sameThread &&
          tFrom!.members.some((r) => r.id === link.from) &&
          tFrom!.members.some((r) => r.id === link.to) &&
          link.reasons.some((r) => reasonKey(r) === reasonKey(tFrom!.reason))
        ) {
          continue;
        }
        const fromId = `rec:${step.id}:${link.from}`;
        const toId = `rec:${step.id}:${link.to}`;
        edges.push({
          id: `rl:${fromId}__${toId}`,
          fromId,
          toId,
          kind: 'record_link',
          color: link.strength >= 3 ? SIGNAL : INK[500],
          stepId: step.id,
          weak: link.strength < 2,
          reasons: link.reasons,
          strength: link.strength,
          // A shared name is already on the thread head; identifiers and
          // citations are the trails worth seeing without a click.
          structural: sameThread || link.strength >= 3,
          spine: sameThread,
        });
      }

      if (step.parentStepId) {
        const parentSourceId = resolveSpawnNodeId(
          step.spawnedFromNodeId,
          step.parentStepId,
          nodeById,
        );
        if (parentSourceId) {
          edges.push({
            id: `trail:${parentSourceId}->${inqId}`,
            fromId: parentSourceId,
            toId: inqId,
            kind: 'trail',
            color: SIGNAL,
            stepId: step.id,
            label: step.spawnedFromLabel,
          });
        }
      }
    });
  }

  // Cross-Hop Matches: link matching Bridge Entities across distinct investigation hops
  const byNormalized = new Map<string, BoardNode[]>();
  for (const item of entityNodesAcrossHops) {
    if (!item.normalized) continue;
    if (!byNormalized.has(item.normalized)) {
      byNormalized.set(item.normalized, []);
    }
    byNormalized.get(item.normalized)!.push(item.node);
  }

  let crossHopCount = 0;
  const seenPairs = new Set<string>();
  for (const group of byNormalized.values()) {
    if (group.length < 2) continue;
    for (let i = 0; i < group.length; i += 1) {
      for (let j = i + 1; j < group.length; j += 1) {
        if (crossHopCount >= 18) break;
        const a = group[i];
        const b = group[j];
        if (a.stepId === b.stepId) continue;
        const key = a.id < b.id ? `${a.id}__${b.id}` : `${b.id}__${a.id}`;
        if (seenPairs.has(key)) continue;
        seenPairs.add(key);

        edges.push({
          id: `cross_hop:${key}`,
          fromId: a.id,
          toId: b.id,
          kind: 'cross_hop',
          color: SIGNAL,
          stepId: b.stepId,
          structural: true,
        });
        crossHopCount += 1;
      }
    }
  }

  // The same document surfacing in two hops is the plainest trail there is.
  const recordNodesByUrl = new Map<string, BoardNode[]>();
  for (const n of nodes) {
    if (n.type !== 'record' || !n.record) continue;
    const key = normalizeUrlForDedup(n.record.url);
    if (!key) continue;
    recordNodesByUrl.set(key, [...(recordNodesByUrl.get(key) ?? []), n]);
  }
  let sameRecordCount = 0;
  for (const group of recordNodesByUrl.values()) {
    for (let i = 0; i < group.length && sameRecordCount < 18; i += 1) {
      for (let j = i + 1; j < group.length && sameRecordCount < 18; j += 1) {
        const a = group[i];
        const b = group[j];
        if (a.stepId === b.stepId) continue;
        edges.push({
          id: `cross_hop:${a.id}__${b.id}`,
          fromId: a.id,
          toId: b.id,
          kind: 'cross_hop',
          color: SIGNAL,
          stepId: b.stepId,
          structural: true,
        });
        sameRecordCount += 1;
      }
    }
  }

  return {
    nodes,
    edges,
    zones,
    bounds: computeBounds(nodes, zones),
  };
}
