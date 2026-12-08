import type {
  BoardPlacedLead,
  BridgeEntity,
  SearchRecord,
  SourceTier,
  TrailStep,
} from '@/types/search';
import { leadNodeId, tierPodNodeId } from './orbitLayout';
import { mergeHops, type MergedEntity, type StepView } from './mergeHops';

export interface RecordTime {
  year: number;
  month: number | null;
  day: number | null;
  /** Guessed from the title, not the record's own date metadata. */
  approx: boolean;
  /** Monotonic sortable key (YYYYMMDD integer). */
  sortKey: number;
}

export interface AddonLeadItem {
  /** Canonical Orbit node id (`rec:<stepId>:<recordId>`) of the first hop that found it. */
  nodeId: string;
  /** Orbit Tier Pod id (`src:<stepId>:tier:<tier>`) for locating unplaced leads. */
  podNodeId: string;
  stepId: string;
  stepLabel: string;
  clusterIndex: number;
  hopIndexes: number[];
  /** 1-based citation index in its owning hop. */
  recordIndex: number;
  record: SearchRecord;
  isPlaced: boolean;
  /** All placed Orbit node ids corresponding to this deduplicated document across hops. */
  placedNodeIds: string[];
  entities: BridgeEntity[];
  time: RecordTime | null;
}

export interface EraBucket {
  id: string;
  label: string;
  count: number;
  itemIds: string[];
  /** Orbit node ids (placed leads or their tier pods) matching this era for live spotlight. */
  orbitNodeIds: string[];
}

export interface AddonDataset {
  items: AddonLeadItem[];
  entities: MergedEntity[];
  placedCount: number;
  datedCount: number;
  undatedCount: number;
  /** Auto-scaled chronological buckets for the Timeline scrubber. */
  eraBuckets: EraBucket[];
  /** Earliest to latest formatted span, if dated items exist. */
  dateSpanLabel: string | null;
}

const MAX_YEAR = new Date().getFullYear() + 1;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const validYear = (y: number) => y >= 1000 && y <= MAX_YEAR;
const validMonth = (m: number) => m >= 1 && m <= 12;

function makeTime(year: number, month: number | null, day: number | null, approx: boolean): RecordTime {
  const m = month ?? 0;
  const d = day ?? 0;
  return {
    year,
    month,
    day,
    approx,
    sortKey: year * 10000 + m * 100 + d,
  };
}

export function parseRecordTime(rec: SearchRecord): RecordTime | null {
  const raw = rec.date?.trim();
  if (raw) {
    const iso = raw.match(/^(\d{4})(?:-(\d{1,2})(?:-(\d{1,2}))?)?/);
    if (iso && validYear(Number(iso[1]))) {
      const month = iso[2] && validMonth(Number(iso[2])) ? Number(iso[2]) : null;
      const day = month && iso[3] ? Math.min(31, Math.max(1, Number(iso[3]))) : null;
      return makeTime(Number(iso[1]), month, day, false);
    }
    const parsed = Date.parse(raw);
    if (!Number.isNaN(parsed)) {
      const d = new Date(parsed);
      if (validYear(d.getFullYear())) {
        return makeTime(d.getFullYear(), d.getMonth() + 1, d.getDate(), false);
      }
    }
    const year = raw.match(/\b(1\d{3}|20\d{2})\b/);
    if (year && validYear(Number(year[1]))) {
      return makeTime(Number(year[1]), null, null, false);
    }
  }
  const fromTitle = rec.title.match(/\b(1[5-9]\d{2}|20\d{2})\b/);
  if (fromTitle && validYear(Number(fromTitle[1]))) {
    return makeTime(Number(fromTitle[1]), null, null, true);
  }
  return null;
}

const pad2 = (n: number) => String(n).padStart(2, '0');

export function formatRecordTime(t: RecordTime): string {
  if (t.approx) return `c. ${t.year}`;
  if (t.month && t.day) return `${t.year}-${pad2(t.month)}-${pad2(t.day)}`;
  if (t.month) return `${t.year}-${pad2(t.month)}`;
  return String(t.year);
}

export function buildEraBuckets(items: AddonLeadItem[]): {
  buckets: EraBucket[];
  spanLabel: string | null;
} {
  const dated = items.filter((it): it is AddonLeadItem & { time: RecordTime } => it.time !== null);
  if (dated.length === 0) return { buckets: [], spanLabel: null };

  const years = dated.map((it) => it.time.year);
  const minY = Math.min(...years);
  const maxY = Math.max(...years);
  const distinctYears = new Set(years).size;

  const mode: 'month' | 'year' | 'decade' =
    maxY - minY <= 2 && dated.some((it) => it.time.month !== null)
      ? 'month'
      : distinctYears > 14
        ? 'decade'
        : 'year';

  const bucketMap = new Map<
    number,
    { id: string; label: string; itemIds: string[]; orbitNodeIds: Set<string> }
  >();

  for (const it of dated) {
    const t = it.time;
    let key: number;
    let id: string;
    let label: string;
    if (mode === 'month') {
      const m = (t.month ?? 1) - 1;
      key = t.year * 12 + m;
      id = `${t.year}-${pad2(m + 1)}`;
      label = `${MONTHS[m]} ${t.year}`;
    } else if (mode === 'decade') {
      const dec = Math.floor(t.year / 10) * 10;
      key = dec;
      id = `${dec}s`;
      label = `${dec}s`;
    } else {
      key = t.year;
      id = String(t.year);
      label = String(t.year);
    }

    let entry = bucketMap.get(key);
    if (!entry) {
      entry = { id, label, itemIds: [], orbitNodeIds: new Set() };
      bucketMap.set(key, entry);
    }
    entry.itemIds.push(it.nodeId);
    if (it.placedNodeIds.length > 0) {
      for (const pid of it.placedNodeIds) entry.orbitNodeIds.add(pid);
    } else {
      entry.orbitNodeIds.add(it.podNodeId);
    }
  }

  const buckets: EraBucket[] = Array.from(bucketMap.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([, entry]) => ({
      id: entry.id,
      label: entry.label,
      count: entry.itemIds.length,
      itemIds: entry.itemIds,
      orbitNodeIds: Array.from(entry.orbitNodeIds),
    }));

  const spanLabel =
    buckets.length >= 2
      ? `${buckets[0].label} — ${buckets[buckets.length - 1].label}`
      : buckets[0]?.label ?? null;

  return { buckets, spanLabel };
}

/**
 * Builds the deduplicated cross-hop dataset shared by the File Organizer table
 * and the Chronology Timeline scrubber.
 */
export function buildAddonDataset(
  trail: TrailStep[],
  placedLeads: Record<string, BoardPlacedLead>,
): AddonDataset {
  if (trail.length === 0) {
    return {
      items: [],
      entities: [],
      placedCount: 0,
      datedCount: 0,
      undatedCount: 0,
      eraBuckets: [],
      dateSpanLabel: null,
    };
  }

  const views: StepView[] = trail.map((step, clusterIndex) => ({
    step,
    clusterIndex,
    records: step.response.records,
    visible: step.response.records,
    hiddenRecordCount: 0,
  }));

  const { records, entities, aliases } = mergeHops(views);
  const stepById = new Map(trail.map((s) => [s.id, s]));

  // Map canonical nodeId -> all placed Orbit nodeIds that resolve to it
  const placedByCanonical = new Map<string, string[]>();
  for (const placedId of Object.keys(placedLeads)) {
    const canonical = aliases[placedId] ?? placedId;
    const arr = placedByCanonical.get(canonical);
    if (arr) arr.push(placedId);
    else placedByCanonical.set(canonical, [placedId]);
  }

  // Map canonical nodeId -> matching BridgeEntities
  const entitiesByRecord = new Map<string, BridgeEntity[]>();
  for (const ent of entities) {
    for (const recNodeId of ent.recordNodeIds) {
      const arr = entitiesByRecord.get(recNodeId);
      if (arr) arr.push(ent.entity);
      else entitiesByRecord.set(recNodeId, [ent.entity]);
    }
  }

  let placedCount = 0;
  let datedCount = 0;

  const items: AddonLeadItem[] = records.map((mr) => {
    const step = stepById.get(mr.stepId);
    const placedNodeIds = placedByCanonical.get(mr.nodeId) ?? [];
    const isPlaced = placedNodeIds.length > 0 || Boolean(placedLeads[leadNodeId(mr.stepId, mr.record.id)]);
    if (isPlaced) placedCount += 1;
    const time = parseRecordTime(mr.record);
    if (time) datedCount += 1;

    return {
      nodeId: mr.nodeId,
      podNodeId: tierPodNodeId(mr.stepId, mr.record.tier as SourceTier),
      stepId: mr.stepId,
      stepLabel: step?.label ?? `Hop ${mr.clusterIndex + 1}`,
      clusterIndex: mr.clusterIndex,
      hopIndexes: mr.hopIndexes,
      recordIndex: mr.recordIndex,
      record: mr.record,
      isPlaced,
      placedNodeIds,
      entities: entitiesByRecord.get(mr.nodeId) ?? [],
      time,
    };
  });

  const { buckets: eraBuckets, spanLabel: dateSpanLabel } = buildEraBuckets(items);

  return {
    items,
    entities,
    placedCount,
    datedCount,
    undatedCount: items.length - datedCount,
    eraBuckets,
    dateSpanLabel,
  };
}
