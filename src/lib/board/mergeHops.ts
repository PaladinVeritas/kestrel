import type {
  BoardEdge,
  BoardNode,
  BridgeEntity,
  SearchRecord,
  SourceId,
  TrailStep,
} from '@/types/search';
import { normalizeUrlForDedup } from '@/lib/recordMerge';
import { INK, SIGNAL } from '@/lib/palette';

/** One hop's records as the board shows them (caps and source toggles applied). */
export interface StepView {
  step: TrailStep;
  clusterIndex: number;
  records: SearchRecord[];
  visible: SearchRecord[];
  hiddenRecordCount: number;
}

export interface MergedRecord {
  nodeId: string;
  record: SearchRecord;
  stepId: string;
  clusterIndex: number;
  /** 1-based position in the first hop's results, as citations number it. */
  recordIndex: number;
  hopIndexes: number[];
}

export interface MergedEntity {
  nodeId: string;
  entity: BridgeEntity;
  stepId: string;
  clusterIndex: number;
  hopIndexes: number[];
  /** Node ids of the on-board records that mention this name. */
  recordNodeIds: string[];
}

export interface MergedHops {
  records: MergedRecord[];
  entities: MergedEntity[];
  aliases: Record<string, string>;
}

const recordKey = (step: TrailStep, rec: SearchRecord) =>
  normalizeUrlForDedup(rec.url) || `${step.id}:${rec.id}`;

/**
 * One card per document and one per name across all hops: the first hop that
 * found it owns the card, later hops' ids become aliases of it.
 */
export function mergeHops(views: StepView[]): MergedHops {
  const aliases: Record<string, string> = {};
  const recordsByKey = new Map<string, MergedRecord>();

  for (const view of views) {
    for (const rec of view.visible) {
      const key = recordKey(view.step, rec);
      const nodeId = `rec:${view.step.id}:${rec.id}`;
      const existing = recordsByKey.get(key);
      if (existing) {
        if (!existing.hopIndexes.includes(view.clusterIndex)) {
          existing.hopIndexes.push(view.clusterIndex);
        }
        if (existing.nodeId !== nodeId) aliases[nodeId] = existing.nodeId;
        continue;
      }
      recordsByKey.set(key, {
        nodeId,
        record: rec,
        stepId: view.step.id,
        clusterIndex: view.clusterIndex,
        recordIndex: view.records.findIndex((r) => r.id === rec.id) + 1,
        hopIndexes: [view.clusterIndex],
      });
    }
  }

  // Records a hop found but didn't show still resolve to the card another hop shows.
  const nodeIdByStepRecord = new Map<string, string>();
  for (const view of views) {
    for (const rec of view.records) {
      const raw = `rec:${view.step.id}:${rec.id}`;
      const merged = recordsByKey.get(recordKey(view.step, rec));
      if (!merged) continue;
      nodeIdByStepRecord.set(raw, merged.nodeId);
      if (merged.nodeId !== raw) {
        aliases[raw] = merged.nodeId;
        if (!merged.hopIndexes.includes(view.clusterIndex)) {
          merged.hopIndexes.push(view.clusterIndex);
        }
      }
    }
  }

  const entitiesByKey = new Map<
    string,
    MergedEntity & { recordIds: Set<string>; sourceIds: Set<SourceId>; onBoard: Set<string> }
  >();
  for (const view of views) {
    for (const ent of view.step.response.graph.entities) {
      // A date is the Timeline's axis, not a name to track.
      if (ent.kind === 'date' || !ent.normalized) continue;
      const nodeId = `ent:${view.step.id}:${ent.id}`;
      let merged = entitiesByKey.get(ent.normalized);
      if (!merged) {
        merged = {
          nodeId,
          entity: ent,
          stepId: view.step.id,
          clusterIndex: view.clusterIndex,
          hopIndexes: [],
          recordNodeIds: [],
          recordIds: new Set(),
          sourceIds: new Set(),
          onBoard: new Set(),
        };
        entitiesByKey.set(ent.normalized, merged);
      } else {
        aliases[nodeId] = merged.nodeId;
      }
      if (!merged.hopIndexes.includes(view.clusterIndex)) {
        merged.hopIndexes.push(view.clusterIndex);
      }
      for (const sid of ent.sourceIds) merged.sourceIds.add(sid);
      for (const rid of ent.recordIds) {
        merged.recordIds.add(rid);
        const recNodeId = nodeIdByStepRecord.get(`rec:${view.step.id}:${rid}`);
        if (recNodeId) merged.onBoard.add(recNodeId);
      }
    }
  }

  const entities: MergedEntity[] = [];
  for (const m of entitiesByKey.values()) {
    if (m.onBoard.size === 0) continue;
    const sourceIds = Array.from(m.sourceIds);
    entities.push({
      nodeId: m.nodeId,
      // Raw ids from every hop: consumers resolve them per hop through the aliases.
      entity: {
        ...m.entity,
        recordIds: Array.from(m.recordIds),
        sourceIds,
        sourceCount: sourceIds.length,
      },
      stepId: m.stepId,
      clusterIndex: m.clusterIndex,
      hopIndexes: m.hopIndexes.sort((a, b) => a - b),
      recordNodeIds: Array.from(m.onBoard),
    });
  }
  entities.sort(
    (a, b) =>
      b.entity.sourceCount - a.entity.sourceCount ||
      b.recordNodeIds.length - a.recordNodeIds.length,
  );

  const records = Array.from(recordsByKey.values());
  for (const r of records) r.hopIndexes.sort((a, b) => a - b);

  return { records, entities, aliases };
}

export function resolveSpawnNodeId(
  rawId: string | undefined,
  parentStepId: string | undefined,
  nodeById: Map<string, BoardNode>,
  aliases?: Record<string, string>,
): string | null {
  if (rawId) {
    const normalizedId = rawId.startsWith('hub:') ? `inq:${rawId.slice(4)}` : rawId;
    const resolved = aliases?.[normalizedId] ?? normalizedId;
    if (nodeById.has(resolved)) return resolved;
  }
  if (parentStepId && nodeById.has(`inq:${parentStepId}`)) {
    return `inq:${parentStepId}`;
  }
  return null;
}

export function appendTrailEdges(
  trail: TrailStep[],
  nodeById: Map<string, BoardNode>,
  edges: BoardEdge[],
  aliases?: Record<string, string>,
) {
  for (const step of trail) {
    if (!step.parentStepId) continue;
    const inqId = `inq:${step.id}`;
    const fromId = resolveSpawnNodeId(
      step.spawnedFromNodeId,
      step.parentStepId,
      nodeById,
      aliases,
    );
    if (!fromId || !nodeById.has(inqId)) continue;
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

/**
 * Name → record ties that drive focus and lineage. The layout shows them as
 * dots, so they are never drawn as lines.
 */
export function appendHiddenEntityEdges(
  entity: MergedEntity,
  recordNodeIds: Iterable<string>,
  edges: BoardEdge[],
) {
  const corroborated = entity.entity.sourceCount >= 2;
  for (const recNodeId of recordNodeIds) {
    edges.push({
      id: `e:${entity.nodeId}->${recNodeId}`,
      fromId: entity.nodeId,
      toId: recNodeId,
      kind: 'entity_record',
      color: corroborated ? SIGNAL : INK[500],
      stepId: entity.stepId,
      weak: !corroborated,
      hidden: true,
    });
  }
}

export const nameColor = (entity: BridgeEntity) =>
  entity.sourceCount >= 2 ? SIGNAL : INK[600];
export const cellColor = (entity: BridgeEntity) =>
  entity.sourceCount >= 2 ? SIGNAL : INK[500];
