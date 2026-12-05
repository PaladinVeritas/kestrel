import type {
  BoardDensityMode,
  BoardEdge,
  BoardNode,
  BoardZone,
  SearchRecord,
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

interface RecordTime {
  year: number;
  month: number | null;
  day: number | null;
  /** Guessed from the title, not the record's own date. */
  approx: boolean;
}

const MAX_YEAR = new Date().getFullYear() + 1;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const validYear = (y: number) => y >= 1000 && y <= MAX_YEAR;
const validMonth = (m: number) => m >= 1 && m <= 12;

function recordTime(rec: SearchRecord): RecordTime | null {
  const raw = rec.date?.trim();
  if (raw) {
    const iso = raw.match(/^(\d{4})(?:-(\d{1,2})(?:-(\d{1,2}))?)?/);
    if (iso && validYear(Number(iso[1]))) {
      const month = iso[2] && validMonth(Number(iso[2])) ? Number(iso[2]) : null;
      return {
        year: Number(iso[1]),
        month,
        day: month && iso[3] ? Number(iso[3]) : null,
        approx: false,
      };
    }
    const parsed = Date.parse(raw);
    if (!Number.isNaN(parsed)) {
      const d = new Date(parsed);
      if (validYear(d.getFullYear())) {
        return { year: d.getFullYear(), month: d.getMonth() + 1, day: d.getDate(), approx: false };
      }
    }
    const year = raw.match(/\b(1\d{3}|20\d{2})\b/);
    if (year && validYear(Number(year[1]))) {
      return { year: Number(year[1]), month: null, day: null, approx: false };
    }
  }
  // Snippets mention too many unrelated years to trust; a title year is a fair guess.
  const fromTitle = rec.title.match(/\b(1[5-9]\d{2}|20\d{2})\b/);
  if (fromTitle && validYear(Number(fromTitle[1]))) {
    return { year: Number(fromTitle[1]), month: null, day: null, approx: true };
  }
  return null;
}

const pad2 = (n: number) => String(n).padStart(2, '0');
function formatTime(t: RecordTime): string {
  if (t.approx) return `c. ${t.year}`;
  if (t.month && t.day) return `${t.year}-${pad2(t.month)}-${pad2(t.day)}`;
  if (t.month) return `${t.year}-${pad2(t.month)}`;
  return String(t.year);
}

const PAD = 16;
const ZONE_HEAD = 40;
const INQ_W = 268;
const INQ_H = 94;
const NAME_W = 180;
const NAME_H = 50;
const AXIS_X = NAME_W + 32;
const AXIS_H = 34;
const CARD_W = 210;
const CARD_H = 52;
const STACK_GAP = 8;
const SLOT_W = CARD_W + 16;
const EMPTY_W = 44;
const LANE_TOP = 18;
const LANE_BOTTOM = 12;
const LANE_MIN_H = NAME_H + 24;
const LANE_GAP = 10;
const TRAY_PER_COL = 8;

/**
 * A scaled time axis with one lane per recurring name. Each document sits
 * once, in the lane of its best-sourced name, with dots in the other lanes
 * it belongs to. Undated documents wait in a tray beside the axis.
 */
export function buildTimelineLayout(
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
  const times = new Map<string, RecordTime>();
  for (const r of records) {
    const t = recordTime(r.record);
    if (t) times.set(r.nodeId, t);
  }
  const dated = records.filter((r) => times.has(r.nodeId));
  const undated = records.filter((r) => !times.has(r.nodeId));

  views.forEach((view, i) => {
    add({
      id: `inq:${view.step.id}`,
      stepId: view.step.id,
      type: 'inquiry',
      label: view.step.response.queryPlan.coreQuery || view.step.label,
      sublabel: `Hop ${i + 1} · ${view.records.length} leads`,
      x: i * (INQ_W + 16),
      y: 0,
      width: INQ_W,
      height: INQ_H,
      color: SIGNAL,
      count: view.records.length,
      clusterIndex: view.clusterIndex,
    });
  });

  const recordNode = (row: MergedRecord, x: number, y: number) => {
    const rec = row.record;
    const t = times.get(row.nodeId);
    add({
      id: row.nodeId,
      stepId: row.stepId,
      type: 'record',
      label: truncateText(rec.title, 60),
      sublabel: t ? `${rec.sourceName} · ${formatTime(t)}` : rec.sourceName,
      x: Math.round(x),
      y: Math.round(y),
      width: CARD_W,
      height: CARD_H,
      color: TIER[rec.tier],
      tier: rec.tier,
      sourceId: rec.sourceId,
      record: rec,
      recordIndex: row.recordIndex,
      clusterIndex: row.clusterIndex,
      hopIndexes: row.hopIndexes,
    });
  };

  const axisY = INQ_H + 32;
  let axisEnd = 0;

  if (dated.length > 0) {
    const years = dated.map((r) => times.get(r.nodeId)!.year);
    const monthMode = Math.max(...years) - Math.min(...years) <= 3;
    const unitOf = (t: RecordTime) => (monthMode ? t.year * 12 + ((t.month ?? 1) - 1) : t.year);
    const unitLabel = (u: number) =>
      monthMode ? `${MONTHS[u % 12]} ${Math.floor(u / 12)}` : String(u);

    // Used units get a card-wide slot; short gaps stay readable as narrow
    // ticks, long ones collapse into one break so an outlier can't stretch the axis.
    const used = Array.from(new Set(dated.map((r) => unitOf(times.get(r.nodeId)!)))).sort(
      (a, b) => a - b,
    );
    const slotX = new Map<number, number>();
    const ticks: { x: number; text: string }[] = [];
    let x = AXIS_X;
    used.forEach((u, i) => {
      if (i > 0) {
        const gap = u - used[i - 1] - 1;
        if (gap > 2) {
          ticks.push({ x: x + 12, text: '⋯' });
          x += EMPTY_W;
        } else {
          for (let g = 1; g <= gap; g += 1) {
            ticks.push({ x, text: unitLabel(used[i - 1] + g) });
            x += EMPTY_W;
          }
        }
      }
      slotX.set(u, x);
      ticks.push({ x, text: unitLabel(u) });
      x += SLOT_W;
    });
    axisEnd = x;

    const lanes = entities
      .filter((e) => e.recordNodeIds.some((id) => times.has(id)))
      .slice(0, density === 'compact' ? 8 : 14);
    const lanesByRecord = new Map<string, number[]>();
    lanes.forEach((lane, i) => {
      for (const rid of lane.recordNodeIds) {
        lanesByRecord.set(rid, [...(lanesByRecord.get(rid) ?? []), i]);
      }
    });
    const OTHER = lanes.length;
    const laneCount = lanes.length + 1;

    // Lanes come pre-sorted by sources, so the first lane a record is in is its strongest name.
    const byLane: MergedRecord[][] = Array.from({ length: laneCount }, () => []);
    for (const r of dated) byLane[lanesByRecord.get(r.nodeId)?.[0] ?? OTHER].push(r);

    const width = axisEnd + PAD;
    zones.push({
      id: 'era:axis',
      title: '',
      x: 0,
      y: axisY,
      width,
      height: AXIS_H,
      kind: 'era',
      labels: ticks.map((t) => ({ x: t.x, y: 10, text: t.text })),
    });

    let laneY = axisY + AXIS_H + LANE_GAP;
    for (let l = 0; l < laneCount; l += 1) {
      const laneRecords = byLane[l].sort((a, b) => {
        const ta = times.get(a.nodeId)!;
        const tb = times.get(b.nodeId)!;
        return (
          ta.year - tb.year || (ta.month ?? 0) - (tb.month ?? 0) || (ta.day ?? 0) - (tb.day ?? 0)
        );
      });
      if (l === OTHER && laneRecords.length === 0) continue;

      const stack = new Map<number, number>();
      for (const r of laneRecords) {
        const u = unitOf(times.get(r.nodeId)!);
        stack.set(u, (stack.get(u) ?? 0) + 1);
      }
      const tallest = Math.max(1, ...stack.values());
      const height = Math.max(
        LANE_MIN_H,
        LANE_TOP + tallest * (CARD_H + STACK_GAP) - STACK_GAP + LANE_BOTTOM,
      );

      const lane = lanes[l];
      const zone: BoardZone = {
        id: `era:lane:${lane?.nodeId ?? 'other'}`,
        title: '',
        x: 0,
        y: laneY,
        width,
        height,
        kind: 'era',
        cells: [],
        labels: lane ? [] : [{ x: PAD, y: height / 2 - 6, text: 'Other leads' }],
      };
      zones.push(zone);

      if (lane) {
        add({
          id: lane.nodeId,
          stepId: lane.stepId,
          type: 'entity',
          label: truncateText(lane.entity.name, 22),
          sublabel: `${lane.entity.sourceCount} src · ${lane.recordNodeIds.length} rec`,
          x: 12,
          y: Math.round(laneY + (height - NAME_H) / 2),
          width: NAME_W,
          height: NAME_H,
          color: nameColor(lane.entity),
          entity: lane.entity,
          count: lane.recordNodeIds.length,
          clusterIndex: lane.clusterIndex,
          hopIndexes: lane.hopIndexes,
        });
        appendHiddenEntityEdges(lane, lane.recordNodeIds, edges);
      }

      const placed = new Map<number, number>();
      for (const r of laneRecords) {
        const u = unitOf(times.get(r.nodeId)!);
        const slot = placed.get(u) ?? 0;
        placed.set(u, slot + 1);
        recordNode(r, slotX.get(u)!, laneY + LANE_TOP + slot * (CARD_H + STACK_GAP));
      }
      // Dots along the lane's top edge: records filed under a stronger name that also mention this one.
      const dots = new Map<number, number>();
      for (const r of lane ? dated : []) {
        if (!(lanesByRecord.get(r.nodeId) ?? []).slice(1).includes(l)) continue;
        const u = unitOf(times.get(r.nodeId)!);
        const k = dots.get(u) ?? 0;
        dots.set(u, k + 1);
        zone.cells!.push({
          x: slotX.get(u)! + 8 + k * 10,
          y: 9,
          color: cellColor(lane!.entity),
          entityId: lane!.nodeId,
          recordId: r.nodeId,
        });
      }

      laneY += height + LANE_GAP;
    }
  }

  if (undated.length > 0) {
    const trayX = axisEnd > 0 ? axisEnd + 48 : 0;
    const cols = Math.ceil(undated.length / TRAY_PER_COL);
    const rows = Math.min(TRAY_PER_COL, undated.length);
    zones.push({
      id: 'era:undated',
      title: 'Undated',
      subtitle: `${undated.length} lead${undated.length === 1 ? '' : 's'}`,
      x: trayX,
      y: axisY,
      width: PAD * 2 + cols * CARD_W + (cols - 1) * 16,
      height: ZONE_HEAD + rows * (CARD_H + STACK_GAP) - STACK_GAP + PAD,
      kind: 'era',
    });
    undated.forEach((r, i) => {
      recordNode(
        r,
        trayX + PAD + Math.floor(i / TRAY_PER_COL) * (CARD_W + 16),
        axisY + ZONE_HEAD + (i % TRAY_PER_COL) * (CARD_H + STACK_GAP),
      );
    });
  }

  appendTrailEdges(trail, nodeById, edges, aliases);
  return { nodes, edges, zones, aliases };
}
