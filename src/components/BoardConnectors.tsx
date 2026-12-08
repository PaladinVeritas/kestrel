'use client';

import type { Dispatch, SetStateAction } from 'react';
import { buildConnectorPath, type CardRect, type ConnectorGeometry } from '@/lib/board/connectorPath';
import { X } from 'lucide-react';
import type {
  BoardLayoutData,
  BoardManualLink,
} from '@/types/search';
import type { BranchLineageResult } from '@/lib/board/branchLineage';
import { BOARD_BG } from '@/lib/palette';

export interface BoardConnectorsProps {
  boardLayout: BoardLayoutData;
  edgeGeometries: Map<string, ConnectorGeometry>;
  branchLineage: BranchLineageResult | null;
  isolatedBranchId: string | null;
  hasSpotlight: boolean;
  spotlightMatchIds: Set<string>;
  freshStepIds: Set<string>;
  activeFocusId: string | null;
  manualLinks: BoardManualLink[];
  cardRectMap: Map<string, CardRect>;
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
  setManualLinks,
}: BoardConnectorsProps) {
  return (
    <>
      {/* Memoized Luminous SVG Constellation Spokes & Directional Branches */}
      <svg
        width="1"
        height="1"
        style={{ overflow: 'visible' }}
        className="pointer-events-none absolute left-0 top-0 z-0"
      >
        <defs>
          <filter id="constellation-glow" x="-30%" y="-30%" width="160%" height="160%">
            <feGaussianBlur stdDeviation="2.2" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        {(() => {
          const specs = boardLayout.edges.flatMap((edge) => {
            const geom = edgeGeometries.get(edge.id);
            if (!geom) return [];

            const inLineage =
              !branchLineage || branchLineage.edgeIds.has(edge.id);

            if (isolatedBranchId && !inLineage) {
              return [];
            }

            const touchesFocus = Boolean(branchLineage && inLineage);
            const matchesSpotlight =
              !hasSpotlight ||
              spotlightMatchIds.has(edge.fromId) ||
              spotlightMatchIds.has(edge.toId);

            const isStructural = edge.kind === 'trail' || Boolean(edge.structural);
            const isFresh = freshStepIds.has(edge.stepId);
            const emphasized =
              touchesFocus || (hasSpotlight && matchesSpotlight);

            if (!isStructural && !emphasized) return [];

            let opacity =
              edge.kind === 'trail'
                ? 0.62
                : edge.kind === 'inquiry_source'
                  ? 0.44
                  : edge.kind === 'tier_source'
                    ? 0.4
                    : 0.56;

            if (hasSpotlight) {
              opacity = matchesSpotlight ? 0.94 : 0.08;
            } else if (activeFocusId) {
              opacity = touchesFocus ? 0.94 : 0.1;
            }

            const strokeWidth = !emphasized
              ? edge.kind === 'trail'
                ? 1.7
                : edge.kind === 'inquiry_source'
                  ? 1.35
                  : edge.kind === 'tier_source'
                    ? 1.3
                    : 1.4
              : 2.05;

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
              {/* Dark canvas halos under focused paths keep crossings readable */}
              {specs.map(({ edge, geom, emphasized, opacity, strokeWidth }) =>
                emphasized && opacity > 0.5 ? (
                  <path
                    key={`halo-${edge.id}`}
                    d={geom.d}
                    fill="none"
                    stroke={BOARD_BG}
                    strokeWidth={strokeWidth + 3.2}
                    strokeLinecap="round"
                  />
                ) : null,
              )}

              {specs.map(({ edge, geom, emphasized, opacity, strokeWidth, animate }) => {
                const showStartDot = edge.kind === 'inquiry_source';
                const showEndDot =
                  edge.kind === 'tier_source' ||
                  edge.kind === 'source_record' ||
                  (emphasized && edge.kind !== 'inquiry_source');

                return (
                  <g key={edge.id}>
                    <path
                      d={geom.d}
                      fill="none"
                      stroke={edge.color}
                      pathLength={animate === 'animate-thread-draw' ? 1 : undefined}
                      strokeWidth={strokeWidth}
                      strokeOpacity={opacity}
                      strokeLinecap="round"
                      filter={emphasized && opacity > 0.5 ? 'url(#constellation-glow)' : undefined}
                      className={animate}
                    />
                    {showStartDot && (
                      <circle
                        cx={geom.sx}
                        cy={geom.sy}
                        r={emphasized ? 3 : 2.2}
                        fill={edge.color}
                        stroke="#0B0D13"
                        strokeWidth={1.2}
                        opacity={emphasized ? 1 : activeFocusId ? 0.16 : 0.78}
                      />
                    )}
                    {showEndDot && (
                      <circle
                        cx={geom.ex}
                        cy={geom.ey}
                        r={emphasized ? 2.8 : 2.1}
                        fill={edge.color}
                        stroke={BOARD_BG}
                        strokeWidth={1.1}
                        opacity={emphasized ? 1 : activeFocusId ? 0.14 : 0.72}
                      />
                    )}
                  </g>
                );
              })}
            </>
          );
        })()}

        {/* Manual Custom Analyst Links */}
        {manualLinks.map((ml) => {
          const fromRect = cardRectMap.get(ml.fromId);
          const toRect = cardRectMap.get(ml.toId);
          if (!fromRect || !toRect) return null;
          const inLineage =
            !branchLineage || branchLineage.manualLinkIds.has(ml.id);
          if (isolatedBranchId && !inLineage) return null;

          const geom = buildConnectorPath(fromRect, toRect, true);
          const touchesFocus = Boolean(branchLineage && inLineage);
          const strokeColor = touchesFocus ? '#E2E8F0' : '#94A3B8';

          return (
            <g key={ml.id}>
              <path
                d={geom.d}
                fill="none"
                stroke={strokeColor}
                strokeWidth={touchesFocus ? 2.4 : 1.85}
                strokeOpacity={activeFocusId && !touchesFocus ? 0.15 : 0.85}
                strokeLinecap="round"
                className={touchesFocus ? 'animate-trail-flow' : undefined}
              />
              <circle cx={geom.sx} cy={geom.sy} r={3} fill={strokeColor} stroke={BOARD_BG} strokeWidth={1.2} />
              <circle cx={geom.ex} cy={geom.ey} r={3} fill={strokeColor} stroke={BOARD_BG} strokeWidth={1.2} />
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
        const geom = buildConnectorPath(fromRect, toRect, true);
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
            className="pointer-events-auto absolute z-10 flex h-5 w-5 items-center justify-center rounded-full border border-white/15 bg-[#0C0E14] text-ink-300 opacity-65 shadow-md transition hover:border-danger-dark hover:text-danger-dark hover:opacity-100"
          >
            <X className="h-3 w-3" />
          </button>
        );
      })}
    </>
  );
}
