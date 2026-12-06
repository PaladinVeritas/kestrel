'use client';

import type { Dispatch, SetStateAction } from 'react';
import { buildConnectorPath, CardRect } from '@/lib/board/connectorPath';
import { X } from 'lucide-react';
import type {
  BoardLayoutData,
  BoardLayoutMode,
  BoardManualLink,
} from '@/types/search';
import type { BranchLineageResult } from '@/lib/board/branchLineage';
import { BOARD_BG, INK } from '@/lib/palette';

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
        {(() => {
        const specs = boardLayout.edges.flatMap((edge) => {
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

          let opacity =
            edge.kind === 'trail'
              ? 0.45
              : edge.kind === 'inquiry_source'
                ? 0.22
                : 0.55;
          if (hasSpotlight) {
            opacity = matchesSpotlight ? 0.9 : 0.05;
          } else if (activeFocusId) {
            opacity = touchesFocus ? 0.85 : 0.04;
          }

          const strokeWidth = !emphasized
            ? edge.kind === 'trail'
              ? 1.5
              : edge.kind === 'inquiry_source'
                ? 1.25
                : 1.4
            : 1.9;
          const animate =
            touchesFocus && edge.kind === 'trail'
              ? 'animate-trail-flow'
              : isFresh
              ? 'animate-thread-draw'
              : undefined;

          return [{ edge, geom, emphasized, opacity, strokeWidth, animate }];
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
            {specs.map(({ edge, geom, emphasized, opacity, strokeWidth, animate }) => (
            <g key={edge.id}>
              <path
                d={geom.d}
                fill="none"
                stroke={edge.color}
                pathLength={animate === 'animate-thread-draw' ? 1 : undefined}
                strokeWidth={strokeWidth}
                strokeOpacity={opacity}
                strokeLinecap="round"
                className={animate}
              />
              {emphasized && (
                <>
                  <circle cx={geom.sx} cy={geom.sy} r={2.5} fill={edge.color} opacity={opacity} />
                  <circle cx={geom.ex} cy={geom.ey} r={2.5} fill={edge.color} opacity={opacity} />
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

    </>
  );
}
