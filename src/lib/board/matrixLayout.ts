import type {
  BoardDensityMode,
  BoardEdge,
  BoardNode,
  BoardZone,
  TrailStep,
} from '@/types/search';
import { truncateText } from '@/lib/connectors/http';
import { SIGNAL, TIER } from '@/lib/palette';
import {
  appendHiddenEntityEdges,
  appendTrailEdges,
  cellColor,
  mergeHops,
  nameColor,
  type MergedRecord,
  type StepView,
} from './mergeHops';

const PAD = 24;
const ZONE_HEAD = 40;
const INQ_W = 268;
const INQ_H = 94;
const REC_W = 300;
const REC_H = 52;
const ROW_H = 60;
const COL_W = 34;
const NAME_W = 30;
const NAME_H = 150;
const GRID_GAP = 28;
const BAND_GAP = 40;

/**
 * Names across the top, one row per document, a dot where the document
 * mentions the name. Rows are banded by the hop that first found them.
 */
export function buildMatrixLayout(
  trail: TrailStep[],
  views: StepView[],
  density: BoardDensityMode,
): { nodes: BoardNode[]; edges: BoardEdge[]; zones: BoardZone[]; aliases: Record<string, string> } {
  const nodes: BoardNode[] = [];
  const edges: BoardEdge[] = [];
  const zones: BoardZone[] = [];
  const nodeById = new Map<string, BoardNode>();
  const add = (n: BoardNode) => {
    nodes.push(n);
    nodeById.set(n.id, n);
  };

  const { records, entities, aliases } = mergeHops(views);
  const columns = entities.slice(0, density === 'compact' ? 14 : 28);

  const gridX = PAD + REC_W + GRID_GAP;
  const colCenter = (i: number) => gridX + i * COL_W + COL_W / 2;
  const width = Math.max(gridX + columns.length * COL_W + PAD, PAD * 2 + INQ_W);

  columns.forEach((col, i) => {
    add({
      id: col.nodeId,
      stepId: col.stepId,
      type: 'entity',
      label: truncateText(col.entity.name, 28),
      sublabel: `${col.entity.sourceCount} src · ${col.recordNodeIds.length} on board`,
      x: Math.round(colCenter(i) - NAME_W / 2),
      y: 0,
      width: NAME_W,
      height: NAME_H,
      color: nameColor(col.entity),
      entity: col.entity,
      count: col.recordNodeIds.length,
      clusterIndex: col.clusterIndex,
      hopIndexes: col.hopIndexes,
    });
    appendHiddenEntityEdges(col, col.recordNodeIds, edges);
  });
  const columnsByRecord = new Map<string, number[]>();
  columns.forEach((col, i) => {
    for (const rid of col.recordNodeIds) {
      columnsByRecord.set(rid, [...(columnsByRecord.get(rid) ?? []), i]);
    }
  });

  let y = NAME_H + 16;
  for (const view of views) {
    const { step, clusterIndex } = view;
    const order = new Map(view.visible.map((r, i) => [r.id, i]));
    const rows: MergedRecord[] = records
      .filter((r) => r.stepId === step.id)
      .sort(
        (a, b) =>
          (columnsByRecord.get(b.nodeId)?.length ?? 0) -
            (columnsByRecord.get(a.nodeId)?.length ?? 0) ||
          (order.get(a.record.id) ?? 0) - (order.get(b.record.id) ?? 0),
      );
    const repeats = view.visible.length - rows.length;

    const rowsTop = ZONE_HEAD + INQ_H + 16;
    const height = rowsTop + rows.length * ROW_H + 16;
    const zone: BoardZone = {
      id: `zone:${step.id}`,
      stepId: step.id,
      title: `HOP #${String(clusterIndex + 1).padStart(2, '0')} · ${truncateText(
        step.response.queryPlan.coreQuery || step.label,
        36,
      )}`,
      subtitle: `${rows.length} new lead${rows.length === 1 ? '' : 's'}${
        repeats > 0 ? ` · ${repeats} already above` : ''
      }`,
      x: 0,
      y,
      width,
      height,
      clusterIndex,
      kind: 'hop',
      hiddenRecordCount: view.hiddenRecordCount,
      rows: [],
      cells: [],
      columns: columns.map((col, i) => ({ x: colCenter(i), entityId: col.nodeId })),
    };
    zones.push(zone);

    add({
      id: `inq:${step.id}`,
      stepId: step.id,
      type: 'inquiry',
      label: step.response.queryPlan.coreQuery || step.label,
      sublabel: `${step.lens} · ${view.records.length} leads`,
      x: PAD,
      y: y + ZONE_HEAD,
      width: INQ_W,
      height: INQ_H,
      color: SIGNAL,
      count: view.records.length,
      clusterIndex,
    });

    rows.forEach((row, r) => {
      const rowY = rowsTop + r * ROW_H;
      const rec = row.record;
      add({
        id: row.nodeId,
        stepId: row.stepId,
        type: 'record',
        label: truncateText(rec.title, 60),
        sublabel: rec.date ? `${rec.sourceName} · ${rec.date.slice(0, 10)}` : rec.sourceName,
        x: PAD,
        y: y + rowY + (ROW_H - REC_H) / 2,
        width: REC_W,
        height: REC_H,
        color: TIER[rec.tier],
        tier: rec.tier,
        sourceId: rec.sourceId,
        record: rec,
        recordIndex: row.recordIndex,
        clusterIndex: row.clusterIndex,
        hopIndexes: row.hopIndexes,
      });
      zone.rows!.push({ y: rowY, height: ROW_H, recordId: row.nodeId });
      for (const c of columnsByRecord.get(row.nodeId) ?? []) {
        zone.cells!.push({
          x: colCenter(c),
          y: rowY + ROW_H / 2,
          color: cellColor(columns[c].entity),
          entityId: columns[c].nodeId,
          recordId: row.nodeId,
        });
      }
    });

    y += height + BAND_GAP;
  }

  appendTrailEdges(trail, nodeById, edges, aliases);
  return { nodes, edges, zones, aliases };
}
