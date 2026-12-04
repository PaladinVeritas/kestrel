import {
  BoardDensityMode,
  BoardEdge,
  BoardLayoutData,
  BoardLayoutMode,
  BoardNode,
  BoardZone,
  SearchRecord,
  SourceId,
  SourceTier,
  TrailStep,
} from '@/types/search';

interface BoardLayoutOptions {
  density?: BoardDensityMode;
  expandedSources?: Set<string>;
}

const TIER_COLOR: Record<SourceTier, string> = {
  primary: '#3ba89c',
  community: '#fb923c',
  archive: '#9b7ede',
  scholarship: '#38bdf8',
  open_web: '#d99b38',
};

const CARD_SIZE = {
  inquiry: { width: 268, height: 94 },
  source: { width: 168, height: 46 },
  entity: { width: 180, height: 50 },
  record: { width: 232, height: 94 },
};

const ERA_DEFS = [
  { id: 'pre1950', label: 'Pre-1950' },
  { id: '1950_1989', label: '1950–1989' },
  { id: '1990_2009', label: '1990–2009' },
  { id: '2010_2019', label: '2010–2019' },
  { id: '2020_now', label: '2020–Present' },
  { id: 'undated', label: 'Undated' },
] as const;

type EraId = (typeof ERA_DEFS)[number]['id'];

function truncateText(text: string, max: number): string {
  return text.length <= max ? text : `${text.slice(0, max - 1)}…`;
}

function classifyRecordEra(rec: SearchRecord): { id: EraId; label: string } {
  const candidates = [rec.date ?? '', rec.title, rec.snippet];
  for (const text of candidates) {
    const match = text.match(/(?:^|\D)(1[0-9]{3}|20[0-2][0-9])(?:\D|$)/);
    if (match) {
      const yr = Number(match[1]);
      if (yr < 1950) return { id: 'pre1950', label: 'Pre-1950' };
      if (yr <= 1989) return { id: '1950_1989', label: '1950–1989' };
      if (yr <= 2009) return { id: '1990_2009', label: '1990–2009' };
      if (yr <= 2019) return { id: '2010_2019', label: '2010–2019' };
      return { id: '2020_now', label: '2020–Present' };
    }
  }
  return { id: 'undated', label: 'Undated' };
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

function resolveSpawnNodeId(
  rawId: string | undefined,
  parentStepId: string | undefined,
  nodeById: Map<string, BoardNode>,
): string | null {
  if (rawId) {
    const normalizedId = rawId.startsWith('hub:')
      ? `inq:${rawId.slice(4)}`
      : rawId;
    if (nodeById.has(normalizedId)) return normalizedId;
  }
  if (parentStepId && nodeById.has(`inq:${parentStepId}`)) {
    return `inq:${parentStepId}`;
  }
  return null;
}

function appendIntraStepEdges(
  stepId: string,
  activeSources: Array<[SourceId, { sourceName: string; tier: SourceTier; count: number }]>,
  clusterEntities: TrailStep['response']['graph']['entities'],
  satellites: SearchRecord[],
  nodeById: Map<string, BoardNode>,
  edges: BoardEdge[],
) {
  const inqId = `inq:${stepId}`;

  for (const [sid, info] of activeSources) {
    const sNodeId = `src:${stepId}:${sid}`;
    if (nodeById.has(inqId) && nodeById.has(sNodeId)) {
      edges.push({
        id: `e:${inqId}->${sNodeId}`,
        fromId: inqId,
        toId: sNodeId,
        kind: 'inquiry_source',
        color: TIER_COLOR[info.tier],
        stepId,
      });
    }
  }

  for (const ent of clusterEntities) {
    const eNodeId = `ent:${stepId}:${ent.id}`;
    if (!nodeById.has(eNodeId)) continue;
    for (const sid of ent.sourceIds) {
      const sNodeId = `src:${stepId}:${sid}`;
      if (nodeById.has(sNodeId)) {
        edges.push({
          id: `e:${sNodeId}->${eNodeId}`,
          fromId: sNodeId,
          toId: eNodeId,
          kind: 'source_entity',
          color: '#d99b38',
          stepId,
        });
      }
    }
  }

  for (const rec of satellites) {
    const rNodeId = `rec:${stepId}:${rec.id}`;
    if (!nodeById.has(rNodeId)) continue;

    const sNodeId = `src:${stepId}:${rec.sourceId}`;
    if (nodeById.has(sNodeId)) {
      edges.push({
        id: `e:${sNodeId}->${rNodeId}`,
        fromId: sNodeId,
        toId: rNodeId,
        kind: 'source_record',
        color: TIER_COLOR[rec.tier],
        stepId,
      });
    }

    for (const ent of clusterEntities) {
      if (ent.recordIds.includes(rec.id)) {
        const eNodeId = `ent:${stepId}:${ent.id}`;
        if (nodeById.has(eNodeId)) {
          edges.push({
            id: `e:${eNodeId}->${rNodeId}`,
            fromId: eNodeId,
            toId: rNodeId,
            kind: 'entity_record',
            color: '#d99b38',
            stepId,
          });
        }
      }
    }
  }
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
    const maxEntities = density === 'compact' ? 6 : 10;
    const baseRecordCap = density === 'compact' ? 8 : 16;

    const activeSources = Array.from(sourceMap.entries())
      .sort((a, b) => b[1].count - a[1].count)
      .slice(0, maxSources);
    const sourceRank = new Map(activeSources.map(([sid], idx) => [sid, idx]));

    const clusterEntities = step.response.graph.entities.slice(0, maxEntities);

    const selectedRecords: SearchRecord[] = records.slice(0, baseRecordCap);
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
      activeSources,
      clusterEntities,
      visibleSatellites,
      hiddenRecordCount,
    };
  };

  if (mode === 'flow') {
    const hopZonesByStepId = new Map<string, BoardZone>();
    const placedZones: BoardZone[] = [];
    const childCountByParent = new Map<string, number>();

    const padX = 24;
    const headerH = 44;
    const padBottom = 24;
    const inqW = 276;
    const inqH = 92;
    const srcW = 168;
    const srcH = 46;
    const srcGapX = 12;
    const srcGapY = 12;
    const entW = 180;
    const entH = 50;
    const entGapX = 12;
    const entGapY = 12;
    const recW = 232;
    const recH = 94;
    const recGapX = 14;
    const recGapY = 14;

    trail.forEach((step, clusterIndex) => {
      const {
        records,
        activeSources,
        clusterEntities,
        visibleSatellites,
        hiddenRecordCount,
      } = extractStepCollections(step);

      const srcCols = Math.min(4, activeSources.length);
      const maxSrcRowW =
        srcCols > 0 ? srcCols * srcW + (srcCols - 1) * srcGapX : 0;

      const entCols = Math.min(4, clusterEntities.length);
      const maxEntRowW =
        entCols > 0 ? entCols * entW + (entCols - 1) * entGapX : 0;

      const recCols = Math.min(4, visibleSatellites.length);
      const maxRecRowW =
        recCols > 0 ? recCols * recW + (recCols - 1) * recGapX : 0;

      const maxRowWidth = Math.max(inqW, maxSrcRowW, maxEntRowW, maxRecRowW);
      const zoneWidth = Math.max(540, maxRowWidth + padX * 2);

      // Compute vertical tier offsets relative to zone top
      let curY = headerH;
      const inqLocalY = curY;
      curY += inqH;

      let srcStartLocalY = curY;
      if (activeSources.length > 0) {
        curY += 48;
        srcStartLocalY = curY;
        const srcRows = Math.ceil(activeSources.length / 4);
        curY += srcRows * srcH + (srcRows - 1) * srcGapY;
      }

      let entStartLocalY = curY;
      if (clusterEntities.length > 0) {
        curY += 48;
        entStartLocalY = curY;
        const entRows = Math.ceil(clusterEntities.length / 4);
        curY += entRows * entH + (entRows - 1) * entGapY;
      }

      let recStartLocalY = curY;
      if (visibleSatellites.length > 0) {
        curY += 50;
        recStartLocalY = curY;
        const recRows = Math.ceil(visibleSatellites.length / 4);
        curY += recRows * recH + (recRows - 1) * recGapY;
      }

      const zoneHeight = Math.max(188, curY + padBottom);

      const parentZone =
        step.parentStepId && hopZonesByStepId.has(step.parentStepId)
          ? hopZonesByStepId.get(step.parentStepId)!
          : null;

      let ox = 0;
      let oy = 0;

      if (!parentZone) {
        oy = 0;
        const rootZones = placedZones.filter((z) => z.y === 0);
        const placedRootRight = rootZones.reduce(
          (max, z) => Math.max(max, z.x + z.width),
          0,
        );
        ox = rootZones.length > 0 ? placedRootRight + 72 : 0;
      } else {
        const sibIdx = childCountByParent.get(parentZone.id) ?? 0;
        childCountByParent.set(parentZone.id, sibIdx + 1);

        oy = parentZone.y + parentZone.height + 96;
        const desiredCenterX = parentZone.x + parentZone.width / 2;
        ox = desiredCenterX - zoneWidth / 2 + sibIdx * (zoneWidth + 72);

        // Push right cleanly if overlapping any placed zone in the same vertical band
        for (let attempt = 0; attempt < 24; attempt += 1) {
          const overlap = placedZones.find((z) => {
            const hOverlap = z.x < ox + zoneWidth + 24 && z.x + z.width > ox - 24;
            const vOverlap =
              z.y < oy + zoneHeight + 24 && z.y + z.height > oy - 24;
            return hOverlap && vOverlap;
          });
          if (!overlap) break;
          ox = overlap.x + overlap.width + 72;
        }
      }

      const zone: BoardZone = {
        id: `zone:${step.id}`,
        stepId: step.id,
        title: `HOP #${String(clusterIndex + 1).padStart(2, '0')} · ${truncateText(
          step.response.queryPlan.coreQuery || step.label,
          36,
        )}`,
        subtitle:
          hiddenRecordCount > 0
            ? `${visibleSatellites.length} of ${records.length} leads on board · ${clusterEntities.length} bridges`
            : `${records.length} leads · ${clusterEntities.length} bridges`,
        x: ox,
        y: oy,
        width: zoneWidth,
        height: zoneHeight,
        clusterIndex,
        kind: 'hop',
        hiddenRecordCount,
      };
      zones.push(zone);
      placedZones.push(zone);
      hopZonesByStepId.set(step.id, zone);

      const cx = ox + zoneWidth / 2;

      // Tier 0: Head Inquiry Card
      const inqId = `inq:${step.id}`;
      const inqNode: BoardNode = {
        id: inqId,
        stepId: step.id,
        type: 'inquiry',
        label: step.response.queryPlan.coreQuery || step.label,
        sublabel: `${step.lens} · ${records.length} leads`,
        x: Math.round(cx - inqW / 2),
        y: Math.round(oy + inqLocalY),
        width: inqW,
        height: inqH,
        color: '#d99b38',
        count: records.length,
        clusterIndex,
      };
      nodes.push(inqNode);
      nodeById.set(inqId, inqNode);

      // Tier 1: Source Platform Row(s) centered below Head Inquiry
      const sourceXMap = new Map<SourceId, number>();
      activeSources.forEach(([sid, info], sIdx) => {
        const rowIdx = Math.floor(sIdx / 4);
        const colIdx = sIdx % 4;
        const rowCount = Math.min(4, activeSources.length - rowIdx * 4);
        const rowW = rowCount * srcW + (rowCount - 1) * srcGapX;
        const x = Math.round(cx - rowW / 2 + colIdx * (srcW + srcGapX));
        const y = Math.round(oy + srcStartLocalY + rowIdx * (srcH + srcGapY));
        const sNodeId = `src:${step.id}:${sid}`;
        sourceXMap.set(sid, x + srcW / 2);

        const sNode: BoardNode = {
          id: sNodeId,
          stepId: step.id,
          type: 'source',
          label: info.sourceName,
          sublabel: `${info.count} hit${info.count === 1 ? '' : 's'}`,
          x,
          y,
          width: srcW,
          height: srcH,
          color: TIER_COLOR[info.tier],
          tier: info.tier,
          sourceId: sid,
          count: info.count,
          clusterIndex,
        };
        nodes.push(sNode);
        nodeById.set(sNodeId, sNode);
      });

      // Tier 2: Bridge Entities sorted by weighted mean X of connected sources
      const sortedEntities = [...clusterEntities].sort((a, b) => {
        const avgX = (ent: typeof a) => {
          let sum = 0;
          let cnt = 0;
          for (const sid of ent.sourceIds) {
            const sx = sourceXMap.get(sid);
            if (sx !== undefined) {
              sum += sx;
              cnt += 1;
            }
          }
          return cnt > 0 ? sum / cnt : Infinity;
        };
        return avgX(a) - avgX(b);
      });

      sortedEntities.forEach((ent, eIdx) => {
        const rowIdx = Math.floor(eIdx / 4);
        const colIdx = eIdx % 4;
        const rowCount = Math.min(4, sortedEntities.length - rowIdx * 4);
        const rowW = rowCount * entW + (rowCount - 1) * entGapX;
        const x = Math.round(cx - rowW / 2 + colIdx * (entW + entGapX));
        const y = Math.round(oy + entStartLocalY + rowIdx * (entH + entGapY));

        const eNodeId = `ent:${step.id}:${ent.id}`;
        const eNode: BoardNode = {
          id: eNodeId,
          stepId: step.id,
          type: 'entity',
          label: truncateText(ent.name, 22),
          sublabel: `${ent.sourceCount} src · ${ent.recordIds.length} rec`,
          x,
          y,
          width: entW,
          height: entH,
          color: ent.sourceCount >= 2 ? '#d99b38' : '#94a3b8',
          entity: ent,
          count: ent.recordIds.length,
          clusterIndex,
        };
        nodes.push(eNode);
        nodeById.set(eNodeId, eNode);
        entityNodesAcrossHops.push({ node: eNode, normalized: ent.normalized });
      });

      // Tier 3: Evidence Cards centered grid below Bridge Entities
      visibleSatellites.forEach((rec, rIdx) => {
        const rowIdx = Math.floor(rIdx / 4);
        const colIdx = rIdx % 4;
        const rowCount = Math.min(4, visibleSatellites.length - rowIdx * 4);
        const rowW = rowCount * recW + (rowCount - 1) * recGapX;
        const x = Math.round(cx - rowW / 2 + colIdx * (recW + recGapX));
        const y = Math.round(oy + recStartLocalY + rowIdx * (recH + recGapY));

        const globalRecIndex = records.findIndex((r) => r.id === rec.id) + 1;
        const rNodeId = `rec:${step.id}:${rec.id}`;
        const rNode: BoardNode = {
          id: rNodeId,
          stepId: step.id,
          type: 'record',
          label: truncateText(rec.title, 46),
          sublabel: rec.sourceName,
          x,
          y,
          width: recW,
          height: recH,
          color: TIER_COLOR[rec.tier],
          tier: rec.tier,
          sourceId: rec.sourceId,
          record: rec,
          recordIndex: globalRecIndex,
          clusterIndex,
        };
        nodes.push(rNode);
        nodeById.set(rNodeId, rNode);
      });

      appendIntraStepEdges(
        step.id,
        activeSources,
        sortedEntities,
        visibleSatellites,
        nodeById,
        edges,
      );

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
            color: '#d99b38',
            stepId: step.id,
            label: step.spawnedFromLabel,
          });
        }
      }
    });
  } else if (mode === 'zones') {
    const zoneWidth = 780;
    const colGap = 72;
    const rowGap = 60;
    const colBottomY = [0, 0];

    trail.forEach((step, clusterIndex) => {
      const {
        records,
        activeSources,
        clusterEntities,
        visibleSatellites,
        hiddenRecordCount,
      } = extractStepCollections(step);

      const colIdx = colBottomY[0] <= colBottomY[1] ? 0 : 1;
      const ox = colIdx * (zoneWidth + colGap);
      const oy = colBottomY[colIdx];

      const leftH =
        activeSources.length * 54 +
        (activeSources.length > 0 && clusterEntities.length > 0 ? 14 : 0) +
        clusterEntities.length * 58;
      const rightRows = Math.ceil(visibleSatellites.length / 2);
      const rightH = Math.max(0, rightRows * 108 - 12);
      const bodyH = Math.max(100, leftH, rightH);
      const zoneHeight = 46 + 76 + 18 + bodyH + 20;

      colBottomY[colIdx] = oy + zoneHeight + rowGap;

      zones.push({
        id: `zone:${step.id}`,
        stepId: step.id,
        title: `CASE ZONE #${String(clusterIndex + 1).padStart(2, '0')} · ${truncateText(
          step.response.queryPlan.coreQuery || step.label,
          36,
        )}`,
        subtitle:
          hiddenRecordCount > 0
            ? `${visibleSatellites.length} of ${records.length} leads on board · ${clusterEntities.length} bridges`
            : `${records.length} leads · ${clusterEntities.length} bridges`,
        x: ox,
        y: oy,
        width: zoneWidth,
        height: zoneHeight,
        clusterIndex,
        kind: 'hop',
        hiddenRecordCount,
      });

      const inqId = `inq:${step.id}`;
      const inqNode: BoardNode = {
        id: inqId,
        stepId: step.id,
        type: 'inquiry',
        label: step.response.queryPlan.coreQuery || step.label,
        sublabel: `${step.lens} · ${records.length} leads`,
        x: ox + 20,
        y: oy + 46,
        width: 740,
        height: 76,
        color: '#d99b38',
        count: records.length,
        clusterIndex,
      };
      nodes.push(inqNode);
      nodeById.set(inqId, inqNode);

      const bodyY = oy + 46 + 76 + 18;
      let leftCursorY = bodyY;

      activeSources.forEach(([sid, info]) => {
        const sNodeId = `src:${step.id}:${sid}`;
        const sNode: BoardNode = {
          id: sNodeId,
          stepId: step.id,
          type: 'source',
          label: info.sourceName,
          sublabel: `${info.count} hit${info.count === 1 ? '' : 's'}`,
          x: ox + 20,
          y: leftCursorY,
          width: 212,
          height: 46,
          color: TIER_COLOR[info.tier],
          tier: info.tier,
          sourceId: sid,
          count: info.count,
          clusterIndex,
        };
        nodes.push(sNode);
        nodeById.set(sNodeId, sNode);
        leftCursorY += 54;
      });

      if (activeSources.length > 0 && clusterEntities.length > 0) {
        leftCursorY += 14;
      }

      clusterEntities.forEach((ent) => {
        const eNodeId = `ent:${step.id}:${ent.id}`;
        const eNode: BoardNode = {
          id: eNodeId,
          stepId: step.id,
          type: 'entity',
          label: truncateText(ent.name, 22),
          sublabel: `${ent.sourceCount} src · ${ent.recordIds.length} rec`,
          x: ox + 20,
          y: leftCursorY,
          width: 212,
          height: 50,
          color: ent.sourceCount >= 2 ? '#d99b38' : '#94a3b8',
          entity: ent,
          count: ent.recordIds.length,
          clusterIndex,
        };
        nodes.push(eNode);
        nodeById.set(eNodeId, eNode);
        entityNodesAcrossHops.push({ node: eNode, normalized: ent.normalized });
        leftCursorY += 58;
      });

      visibleSatellites.forEach((rec, rIdx) => {
        const col = rIdx % 2;
        const row = Math.floor(rIdx / 2);
        const globalRecIndex = records.findIndex((r) => r.id === rec.id) + 1;
        const rNodeId = `rec:${step.id}:${rec.id}`;
        const rNode: BoardNode = {
          id: rNodeId,
          stepId: step.id,
          type: 'record',
          label: truncateText(rec.title, 46),
          sublabel: rec.sourceName,
          x: ox + 248 + col * 260,
          y: bodyY + row * 108,
          width: 248,
          height: 94,
          color: TIER_COLOR[rec.tier],
          tier: rec.tier,
          sourceId: rec.sourceId,
          record: rec,
          recordIndex: globalRecIndex,
          clusterIndex,
        };
        nodes.push(rNode);
        nodeById.set(rNodeId, rNode);
      });

      appendIntraStepEdges(
        step.id,
        activeSources,
        clusterEntities,
        visibleSatellites,
        nodeById,
        edges,
      );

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
            color: '#d99b38',
            stepId: step.id,
            label: step.spawnedFromLabel,
          });
        }
      }
    });
  } else {
    // Timeline Chronological Lanes
    const laneCounts = new Map<EraId, number>();
    ERA_DEFS.forEach((e) => laneCounts.set(e.id, 0));

    const laneWidth = 260;
    const laneStride = 284;
    const allStepEntities: Array<{
      step: TrailStep;
      clusterIndex: number;
      entities: TrailStep['response']['graph']['entities'];
    }> = [];

    trail.forEach((step, clusterIndex) => {
      const { records, clusterEntities, visibleSatellites } =
        extractStepCollections(step);

      const inqId = `inq:${step.id}`;
      const inqNode: BoardNode = {
        id: inqId,
        stepId: step.id,
        type: 'inquiry',
        label: step.response.queryPlan.coreQuery || step.label,
        sublabel: `Hop ${clusterIndex + 1} · ${records.length} leads`,
        x: clusterIndex * 286,
        y: -146,
        width: CARD_SIZE.inquiry.width,
        height: CARD_SIZE.inquiry.height,
        color: '#d99b38',
        count: records.length,
        clusterIndex,
      };
      nodes.push(inqNode);
      nodeById.set(inqId, inqNode);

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
            color: '#d99b38',
            stepId: step.id,
            label: step.spawnedFromLabel,
          });
        }
      }

      visibleSatellites.forEach((rec) => {
        const era = classifyRecordEra(rec);
        const eraIdx = ERA_DEFS.findIndex((e) => e.id === era.id);
        const slot = laneCounts.get(era.id) ?? 0;
        laneCounts.set(era.id, slot + 1);

        const globalRecIndex = records.findIndex((r) => r.id === rec.id) + 1;
        const rNodeId = `rec:${step.id}:${rec.id}`;
        const rNode: BoardNode = {
          id: rNodeId,
          stepId: step.id,
          type: 'record',
          label: truncateText(rec.title, 46),
          sublabel: rec.sourceName,
          x: eraIdx * laneStride + 14,
          y: 52 + slot * 108,
          width: CARD_SIZE.record.width,
          height: CARD_SIZE.record.height,
          color: TIER_COLOR[rec.tier],
          tier: rec.tier,
          sourceId: rec.sourceId,
          record: rec,
          recordIndex: globalRecIndex,
          clusterIndex,
        };
        nodes.push(rNode);
        nodeById.set(rNodeId, rNode);
      });

      allStepEntities.push({ step, clusterIndex, entities: clusterEntities });
    });

    let maxLaneHeight = 190;
    ERA_DEFS.forEach((era) => {
      const cnt = laneCounts.get(era.id) ?? 0;
      if (cnt > 0) {
        maxLaneHeight = Math.max(maxLaneHeight, 52 + cnt * 108 + 12);
      }
    });

    ERA_DEFS.forEach((era, eraIdx) => {
      const cnt = laneCounts.get(era.id) ?? 0;
      zones.push({
        id: `era:${era.id}`,
        title: era.label,
        subtitle: `${cnt} record${cnt === 1 ? '' : 's'}`,
        x: eraIdx * laneStride,
        y: 0,
        width: laneWidth,
        height: maxLaneHeight,
        kind: 'era',
      });
    });

    // Place Bridge Entities across bottom thread bar to connect recurring actors across decades
    let entCursor = 0;
    const entYBase = maxLaneHeight + 56;
    for (const group of allStepEntities) {
      for (const ent of group.entities) {
        const col = entCursor % 8;
        const row = Math.floor(entCursor / 8);
        const eNodeId = `ent:${group.step.id}:${ent.id}`;
        const eNode: BoardNode = {
          id: eNodeId,
          stepId: group.step.id,
          type: 'entity',
          label: truncateText(ent.name, 22),
          sublabel: `${ent.sourceCount} src · Hop ${group.clusterIndex + 1}`,
          x: col * 204,
          y: entYBase + row * 66,
          width: CARD_SIZE.entity.width,
          height: CARD_SIZE.entity.height,
          color: ent.sourceCount >= 2 ? '#d99b38' : '#94a3b8',
          entity: ent,
          count: ent.recordIds.length,
          clusterIndex: group.clusterIndex,
        };
        nodes.push(eNode);
        nodeById.set(eNodeId, eNode);
        entityNodesAcrossHops.push({ node: eNode, normalized: ent.normalized });
        entCursor += 1;

        for (const rid of ent.recordIds) {
          const rNodeId = `rec:${group.step.id}:${rid}`;
          if (nodeById.has(rNodeId)) {
            edges.push({
              id: `e:${eNodeId}->${rNodeId}`,
              fromId: eNodeId,
              toId: rNodeId,
              kind: 'entity_record',
              color: '#d99b38',
              stepId: group.step.id,
            });
          }
        }
      }
    }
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
          color: '#9b7ede',
          stepId: b.stepId,
        });
        crossHopCount += 1;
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
