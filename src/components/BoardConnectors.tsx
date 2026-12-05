'use client';

import { useEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import { buildConnectorPath, CardRect } from '@/lib/board/connectorPath';
import { X } from 'lucide-react';
import type {
  BoardEdge,
  BoardLayoutData,
  BoardLayoutMode,
  BoardManualLink,
  BoardNode,
  BridgeEntity,
  SearchRecord,
  TrailStep,
} from '@/types/search';
import type { BranchLineageResult } from '@/lib/board/branchLineage';
import {
  describeConnection,
  explainEntityLink,
  shortReason,
  type LinkReason,
} from '@/lib/board/linkReason';
import { BOARD_BG, INK } from '@/lib/palette';
import { LinkExcerpt } from '@/components/LinkExcerpt';

const isBridgeEdge = (edge: BoardEdge) =>
  edge.kind === 'source_entity' ||
  edge.kind === 'entity_record' ||
  edge.kind === 'cross_hop' ||
  edge.kind === 'record_link';

// Paint order: hierarchy underneath, single-source leads, then corroborated
// bridges on top so they stay legible where lines cross.
const paintRank = (edge: BoardEdge) =>
  !isBridgeEdge(edge) ? 0 : edge.weak ? 1 : 2;

interface LinkExplanation {
  /** Absent for record-to-record links, which may have several reasons. */
  entity?: BridgeEntity;
  chip: string;
  heading: string;
  /** Extra plain reasons, one per line. */
  lines?: string[];
  items: { record: SearchRecord; reason: LinkReason }[];
}

const MAX_POPOVER_ITEMS = 3;

function explainEdge(
  edge: BoardEdge,
  nodeById: Map<string, BoardNode>,
  recordsByStep: Map<string, SearchRecord[]>,
): LinkExplanation | null {
  const from = nodeById.get(edge.fromId);
  const to = nodeById.get(edge.toId);
  if (!from || !to) return null;
  const lead = edge.weak ? ' · 1 source' : '';

  if (edge.kind === 'record_link' && from.record && to.record) {
    const reasons = edge.reasons ?? [];
    const labels = reasons.map(describeConnection);
    return {
      chip: `${labels[0] ?? 'linked'}${labels.length > 1 ? ` +${labels.length - 1}` : ''}`,
      heading: 'These two records are linked',
      lines: labels,
      items: [],
    };
  }

  // Identifier and citation thread heads: the reason is the link itself.
  if (
    edge.kind === 'entity_record' &&
    from.entity &&
    edge.reasons?.[0] &&
    edge.reasons[0].kind !== 'entity'
  ) {
    const label = describeConnection(edge.reasons[0]);
    return {
      entity: from.entity,
      chip: label,
      heading: `This record ${label.replace(/^same /, 'has the same ')}`,
      items: [],
    };
  }

  if (edge.kind === 'entity_record' && from.entity && to.record) {
    const reason = explainEntityLink(from.entity, to.record);
    return {
      entity: from.entity,
      chip: `${shortReason(reason.via)}${lead}`,
      heading: `“${from.entity.name}” appears in this record's ${shortReason(reason.via).replace(/^in /, '')}`,
      items: [{ record: to.record, reason }],
    };
  }

  if (edge.kind === 'source_entity' && to.entity && from.sourceId) {
    const entity = to.entity;
    const ids = new Set(entity.recordIds);
    const sourceRecords = (recordsByStep.get(from.stepId) ?? []).filter(
      (r) => r.sourceId === from.sourceId,
    );
    const mentioning = sourceRecords.filter((r) => ids.has(r.id));
    return {
      entity,
      chip: `${mentioning.length} of ${sourceRecords.length} hits${lead}`,
      heading: `${mentioning.length} ${from.label} hit${mentioning.length === 1 ? '' : 's'} mention “${entity.name}”`,
      items: mentioning
        .slice(0, MAX_POPOVER_ITEMS)
        .map((record) => ({ record, reason: explainEntityLink(entity, record) })),
    };
  }

  if (edge.kind === 'cross_hop' && from.entity && to.entity) {
    return {
      entity: to.entity,
      chip: `same entity · Hop ${from.clusterIndex + 1}↔${to.clusterIndex + 1}`,
      heading: `“${to.entity.name}” surfaced in Hop ${from.clusterIndex + 1} and again in Hop ${to.clusterIndex + 1}`,
      items: [],
    };
  }

  if (edge.kind === 'cross_hop' && from.record && to.record) {
    return {
      chip: `same record · Hop ${from.clusterIndex + 1}↔${to.clusterIndex + 1}`,
      heading: `The same document surfaced in Hop ${from.clusterIndex + 1} and Hop ${to.clusterIndex + 1}`,
      items: [],
    };
  }

  return null;
}

export interface BoardConnectorsProps {
  boardLayout: BoardLayoutData;
  edgeGeometries: Map<string, { d: string; sx: number; sy: number; ex: number; ey: number; mx: number; my: number; }>;
  branchLineage: BranchLineageResult | null;
  isolatedBranchId: string | null;
  hasSpotlight: boolean;
  spotlightMatchIds: Set<string>;
  freshStepIds: Set<string>;
  activeFocusId: string | null;
  manualLinks: BoardManualLink[];
  cardRectMap: Map<string, CardRect>;
  layoutMode: BoardLayoutMode;
  setManualLinks: Dispatch<SetStateAction<BoardManualLink[]>>;
  trail: TrailStep[];
}

export function BoardConnectors({
  boardLayout,
  edgeGeometries,
  branchLineage,
  isolatedBranchId,
  hasSpotlight,
  spotlightMatchIds,
  freshStepIds,
  activeFocusId,
  manualLinks,
  cardRectMap,
  layoutMode,
  setManualLinks,
  trail,
}: BoardConnectorsProps) {
  const nodeById = useMemo(
    () => new Map(boardLayout.nodes.map((n) => [n.id, n])),
    [boardLayout.nodes],
  );
  const recordsByStep = useMemo(
    () => new Map(trail.map((s) => [s.id, s.response.records])),
    [trail],
  );
  const [openEdgeId, setOpenEdgeId] = useState<string | null>(null);
  const popoverRef = useRef<HTMLDivElement>(null);

  // Reasons only show while a card is focused; drop the popover with the focus.
  useEffect(() => {
    setOpenEdgeId(null);
  }, [activeFocusId]);

  useEffect(() => {
    if (!openEdgeId) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenEdgeId(null);
    };
    const onDown = (e: PointerEvent) => {
      if (!popoverRef.current?.contains(e.target as Node)) setOpenEdgeId(null);
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('pointerdown', onDown);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('pointerdown', onDown);
    };
  }, [openEdgeId]);

  // Chips label each focused bridge line with the reason it exists.
  const reasonChips = useMemo(() => {
    if (!branchLineage || !activeFocusId) return [];
    const chips: { edge: BoardEdge; mx: number; my: number; info: LinkExplanation }[] = [];
    for (const edge of boardLayout.edges) {
      if (!isBridgeEdge(edge) || !branchLineage.edgeIds.has(edge.id)) continue;
      const geom = edgeGeometries.get(edge.id);
      if (!geom) continue;
      const info = explainEdge(edge, nodeById, recordsByStep);
      if (info) chips.push({ edge, mx: geom.mx, my: geom.my, info });
    }
    return chips;
  }, [branchLineage, activeFocusId, boardLayout.edges, edgeGeometries, nodeById, recordsByStep]);

  const openChip = reasonChips.find((c) => c.edge.id === openEdgeId) ?? null;

  return (
    <>
      {/* Memoized SVG Connector Threads Behind Cards */}
      <svg
        width="1"
        height="1"
        style={{ overflow: 'visible' }}
        className="pointer-events-none absolute left-0 top-0 z-0"
      >
        {(() => {
        const specs = [...boardLayout.edges].sort((a, b) => paintRank(a) - paintRank(b)).flatMap((edge) => {
          const geom = edgeGeometries.get(edge.id);
          if (!geom) return [];

          const inLineage =
            !branchLineage || branchLineage.edgeIds.has(edge.id);

          // In Isolate Branch mode, skip unrelated edges completely for clarity & FPS
          if (isolatedBranchId && !inLineage) {
            return [];
          }

          const touchesFocus = Boolean(branchLineage && inLineage);
          const matchesSpotlight =
            !hasSpotlight ||
            spotlightMatchIds.has(edge.fromId) ||
            spotlightMatchIds.has(edge.toId);

          // Trails and the edges the layout marks structural rest faintly; the
          // rest only appear when their card is focused or matched.
          const isStructural = edge.kind === 'trail' || Boolean(edge.structural);
          const isFresh = freshStepIds.has(edge.stepId);
          const emphasized =
            touchesFocus || (hasSpotlight && matchesSpotlight);

          if (!isStructural && !emphasized) return [];

          const isBridge = isBridgeEdge(edge);
          let opacity = edge.kind === 'trail' ? 0.45 : 0.25;
          if (hasSpotlight) {
            opacity = matchesSpotlight ? 0.9 : 0.05;
          } else if (activeFocusId) {
            // Corroborated bridges read strongest; hierarchy stays as context.
            opacity = !touchesFocus ? 0.04 : isBridge && !edge.weak ? 1 : 0.75;
          }

          // Solid = corroborated across sources, dotted = single-source lead,
          // long dash = same entity in another hop.
          const strokeWidth = !touchesFocus
            ? edge.kind === 'trail' ? 1.5 : 1
            : isBridge
            ? edge.weak ? 1.4 : 2.4
            : 1.6;
          const dash =
            edge.kind === 'cross_hop' ? '6 5' : edge.weak ? '2 4' : undefined;
          const animate =
            touchesFocus && edge.kind === 'trail'
              ? 'animate-trail-flow'
              : isFresh && !dash
              ? 'animate-thread-draw'
              : undefined;

          return [{ edge, geom, emphasized, isBridge, opacity, strokeWidth, dash, animate }];
        });

        return (
          <>
            {/* Halos go down in their own pass first: drawn per edge, a later
                halo would paint over earlier lines and leave gaps in them. */}
            {specs.map(({ edge, geom, emphasized, opacity, strokeWidth }) =>
              emphasized && opacity > 0.5 ? (
                <path
                  key={`halo-${edge.id}`}
                  d={geom.d}
                  fill="none"
                  stroke={BOARD_BG}
                  strokeWidth={strokeWidth + 3}
                  strokeLinecap="round"
                />
              ) : null,
            )}
            {specs.map(({ edge, geom, emphasized, isBridge, opacity, strokeWidth, dash, animate }) => (
            <g key={edge.id}>
              <path
                d={geom.d}
                fill="none"
                stroke={edge.color}
                pathLength={animate === 'animate-thread-draw' ? 1 : undefined}
                strokeWidth={strokeWidth}
                strokeOpacity={opacity}
                strokeDasharray={dash}
                strokeLinecap="round"
                className={animate}
              />
              {emphasized && (
                <>
                  <circle cx={geom.sx} cy={geom.sy} r={isBridge && !edge.weak ? 3 : 2.5} fill={edge.color} opacity={opacity} />
                  <circle cx={geom.ex} cy={geom.ey} r={isBridge && !edge.weak ? 3 : 2.5} fill={edge.color} opacity={opacity} />
                </>
              )}
            </g>
            ))}
          </>
        );
        })()}

        {/* Manual Custom Links */}
        {manualLinks.map((ml) => {
          const fromRect = cardRectMap.get(ml.fromId);
          const toRect = cardRectMap.get(ml.toId);
          if (!fromRect || !toRect) return null;
          const inLineage =
            !branchLineage || branchLineage.manualLinkIds.has(ml.id);
          if (isolatedBranchId && !inLineage) return null;

          const geom = buildConnectorPath(
            fromRect,
            toRect,
            layoutMode === 'flow',
          );
          const touchesFocus = Boolean(branchLineage && inLineage);

          return (
            <g key={ml.id}>
              <path
                d={geom.d}
                fill="none"
                stroke={INK[600]}
                strokeWidth={touchesFocus ? 2.6 : 2}
                strokeOpacity={activeFocusId && !touchesFocus ? 0.15 : 0.88}
                className={touchesFocus ? 'animate-trail-flow' : undefined}
              />
              <circle cx={geom.sx} cy={geom.sy} r={3.5} fill={INK[600]} />
              <circle cx={geom.ex} cy={geom.ey} r={3.5} fill={INK[600]} />
            </g>
          );
        })}
      </svg>

      {/* Delete buttons at manual link midpoints */}
      {manualLinks.map((ml) => {
        const fromRect = cardRectMap.get(ml.fromId);
        const toRect = cardRectMap.get(ml.toId);
        if (!fromRect || !toRect) return null;
        if (
          isolatedBranchId &&
          branchLineage &&
          !branchLineage.manualLinkIds.has(ml.id)
        ) {
          return null;
        }
        const geom = buildConnectorPath(
          fromRect,
          toRect,
          layoutMode === 'flow',
        );
        return (
          <button
            key={`del-${ml.id}`}
            type="button"
            title="Remove custom link"
            onClick={(e) => {
              e.stopPropagation();
              setManualLinks((prev) =>
                prev.filter((x) => x.id !== ml.id),
              );
            }}
            style={{ left: geom.mx - 10, top: geom.my - 10 }}
            className="pointer-events-auto absolute z-10 flex h-5 w-5 items-center justify-center rounded-full border border-ink-600 bg-ink-900 text-ink-200 opacity-60 transition hover:opacity-100 hover:border-danger-dark hover:text-danger-dark"
          >
            <X className="h-3 w-3" />
          </button>
        );
      })}

      {reasonChips.map(({ edge, mx, my, info }) => (
        <button
          key={`why-${edge.id}`}
          type="button"
          title="Why are these connected?"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            setOpenEdgeId((cur) => (cur === edge.id ? null : edge.id));
          }}
          style={{ left: mx, top: my, borderColor: edge.color }}
          className={`pointer-events-auto absolute z-10 -translate-x-1/2 -translate-y-1/2 whitespace-nowrap rounded-full border bg-white px-2 py-0.5 font-mono text-[10px] text-ink-700 shadow-sm transition hover:bg-ink-50 hover:text-ink-950 ${
            edge.weak ? 'border-dashed' : ''
          } ${openEdgeId === edge.id ? 'ring-2 ring-ink-300' : ''}`}
        >
          {info.chip}
        </button>
      ))}

      {openChip && (
        <div
          ref={popoverRef}
          onPointerDown={(e) => e.stopPropagation()}
          onWheel={(e) => e.stopPropagation()}
          style={{ left: openChip.mx, top: openChip.my + 16 }}
          className="pointer-events-auto absolute z-30 w-[300px] -translate-x-1/2 rounded-xl border border-ink-300 bg-white p-3 text-left text-ink-900 shadow-xl"
        >
          <div className="flex items-start justify-between gap-2">
            <p className="text-xs font-semibold leading-snug">{openChip.info.heading}</p>
            <button
              type="button"
              title="Close"
              onClick={() => setOpenEdgeId(null)}
              className="rounded p-0.5 text-ink-500 hover:text-ink-950"
            >
              <X className="h-3 w-3" />
            </button>
          </div>
          <p className="mt-1.5 font-mono text-[10px] text-ink-500">
            <span
              className={`mr-1.5 rounded border px-1 py-px ${
                openChip.edge.weak
                  ? 'border-dashed border-ink-400 text-ink-600'
                  : 'border-signal text-signal'
              }`}
            >
              {openChip.edge.weak ? 'single-source lead' : 'corroborated'}
            </span>
            {openChip.info.entity && (
              <>
                {openChip.info.entity.sourceCount} source
                {openChip.info.entity.sourceCount === 1 ? '' : 's'} ·{' '}
                {openChip.info.entity.recordIds.length} records
              </>
            )}
          </p>
          {openChip.info.lines && openChip.info.lines.length > 0 && (
            <ul className="mt-2 space-y-1">
              {openChip.info.lines.map((line) => (
                <li
                  key={line}
                  className="border-l-2 border-ink-200 pl-2 text-[11px] leading-snug text-ink-700"
                >
                  {line}
                </li>
              ))}
            </ul>
          )}
          {openChip.info.items.length > 0 && (
            <ul className="mt-2 space-y-2">
              {openChip.info.items.map(({ record, reason }) => (
                <li key={record.id} className="border-l-2 border-ink-200 pl-2">
                  <p className="font-mono text-[10px] text-ink-500">
                    {record.sourceName} · {shortReason(reason.via)}
                  </p>
                  <p className="truncate text-[11px] font-medium text-ink-800">{record.title}</p>
                  {reason.via !== 'title' || reason.excerpt !== record.title ? (
                    <LinkExcerpt
                      reason={reason}
                      className="mt-0.5 block text-[11px] leading-snug text-ink-600"
                      markClassName="rounded-sm bg-amber-200 px-0.5 text-ink-950"
                    />
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </>
  );
}
