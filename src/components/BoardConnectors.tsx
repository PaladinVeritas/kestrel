'use client';

import type { Dispatch, SetStateAction } from 'react';
import { buildConnectorPath, CardRect } from '@/lib/board/connectorPath';
import { X } from 'lucide-react';
import type { BoardLayoutData, BoardLayoutMode, BoardManualLink, TrailStep } from '@/types/search';
import type { BranchLineageResult } from '@/lib/board/branchLineage';

export interface BoardConnectorsProps {
  boardLayout: BoardLayoutData;
  edgeGeometries: Map<string, { d: string; sx: number; sy: number; ex: number; ey: number; mx: number; my: number; }>;
  branchLineage: BranchLineageResult | null;
  isolatedBranchId: string | null;
  hasSpotlight: boolean;
  spotlightMatchIds: Set<string>;
  freshStepIds: Set<string>;
  isPaper: boolean;
  activeFocusId: string | null;
  trail: TrailStep[];
  manualLinks: BoardManualLink[];
  cardRectMap: Map<string, CardRect>;
  layoutMode: BoardLayoutMode;
  setManualLinks: Dispatch<SetStateAction<BoardManualLink[]>>;
}

export function BoardConnectors({
  boardLayout,
  edgeGeometries,
  branchLineage,
  isolatedBranchId,
  hasSpotlight,
  spotlightMatchIds,
  freshStepIds,
  isPaper,
  activeFocusId,
  trail,
  manualLinks,
  cardRectMap,
  layoutMode,
  setManualLinks,
}: BoardConnectorsProps) {
  return (
    <>
      {/* Memoized SVG Connector Threads Behind Cards */}
      <svg
        width="1"
        height="1"
        style={{ overflow: 'visible' }}
        className="pointer-events-none absolute left-0 top-0 z-0"
      >
        {boardLayout.edges.map((edge) => {
          const geom = edgeGeometries.get(edge.id);
          if (!geom) return null;

          const inLineage =
            !branchLineage || branchLineage.edgeIds.has(edge.id);

          // In Isolate Branch mode, skip unrelated edges completely for clarity & FPS
          if (isolatedBranchId && !inLineage) {
            return null;
          }

          const touchesFocus = Boolean(branchLineage && inLineage);
          const matchesSpotlight =
            !hasSpotlight ||
            spotlightMatchIds.has(edge.fromId) ||
            spotlightMatchIds.has(edge.toId);

          const isSpecial =
            edge.kind === 'trail' || edge.kind === 'cross_hop';
          const isFresh = freshStepIds.has(edge.stepId);

          let opacity = isPaper ? 0.34 : 0.25;
          if (edge.kind === 'trail') opacity = 0.82;
          if (edge.kind === 'cross_hop') opacity = 0.65;

          if (hasSpotlight) {
            opacity = matchesSpotlight ? 0.9 : 0.06;
          } else if (activeFocusId) {
            opacity = touchesFocus ? 0.94 : 0.06;
          }

          const strokeWidth =
            touchesFocus || edge.kind === 'trail' ? 2.2 : 1.3;

          return (
            <g key={edge.id}>
              <path
                d={geom.d}
                fill="none"
                stroke={edge.color}
                strokeWidth={strokeWidth}
                strokeOpacity={opacity}
                strokeDasharray={
                  edge.kind === 'cross_hop' ? '6 5' : undefined
                }
                className={
                  touchesFocus ||
                  (edge.kind === 'trail' && trail.length <= 4)
                    ? 'animate-trail-flow'
                    : isFresh
                    ? 'animate-thread-draw'
                    : undefined
                }
              />
              {(touchesFocus || isSpecial) && (
                <>
                  <circle
                    cx={geom.sx}
                    cy={geom.sy}
                    r={3}
                    fill={edge.color}
                    opacity={opacity}
                  />
                  <circle
                    cx={geom.ex}
                    cy={geom.ey}
                    r={3}
                    fill={edge.color}
                    opacity={opacity}
                  />
                </>
              )}
            </g>
          );
        })}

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
                stroke="#3ba89c"
                strokeWidth={touchesFocus ? 2.6 : 2}
                strokeOpacity={activeFocusId && !touchesFocus ? 0.15 : 0.88}
                className={touchesFocus ? 'animate-trail-flow' : undefined}
              />
              <circle cx={geom.sx} cy={geom.sy} r={3.5} fill="#3ba89c" />
              <circle cx={geom.ex} cy={geom.ey} r={3.5} fill="#3ba89c" />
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
            className="pointer-events-auto absolute z-10 flex h-5 w-5 items-center justify-center rounded-full border border-tealrecord/60 bg-obsidian text-tealrecord opacity-60 transition hover:opacity-100 hover:text-roselore"
          >
            <X className="h-3 w-3" />
          </button>
        );
      })}
    </>
  );
}
