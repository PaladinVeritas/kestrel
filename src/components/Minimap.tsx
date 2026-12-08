'use client';

import type { MouseEvent as ReactMouseEvent, RefObject } from 'react';
import type { BoardLayoutData } from '@/types/search';
import type { CardRect } from '@/lib/board/connectorPath';
import type { ViewportState } from '@/lib/board/viewport';

export interface MinimapProps {
  handleMinimapClick: (e: ReactMouseEvent<HTMLDivElement>) => void;
  minimapScale: { mw: number; mh: number; minX: number; minY: number; s: number; offX: number; offY: number; };
  boardLayout: BoardLayoutData;
  cardRectMap: Map<string, CardRect>;
  minimapViewportRef: RefObject<SVGRectElement | null>;
  viewportRef: RefObject<ViewportState>;
  hostSize: { width: number; height: number; };
}

export function Minimap({
  handleMinimapClick,
  minimapScale,
  boardLayout,
  cardRectMap,
  minimapViewportRef,
  viewportRef,
  hostSize,
}: MinimapProps) {
  return (
    <>
      {(
        <div
          onClick={handleMinimapClick}
          title="Click anywhere on minimap to jump camera"
          className="fixed bottom-20 right-3 z-20 hidden h-[110px] w-[176px] cursor-crosshair overflow-hidden rounded-[13px] border border-white/[0.09] bg-[#0C0E14]/92 shadow-[0_14px_36px_rgba(0,0,0,0.55),inset_0_1px_0_rgba(255,255,255,0.05)] backdrop-blur-md md:block"
        >
          <svg
            width={minimapScale.mw}
            height={minimapScale.mh}
            className="block h-full w-full"
          >
            {boardLayout.zones.map((z) => {
              const x =
                (z.x - minimapScale.minX) * minimapScale.s +
                minimapScale.offX;
              const y =
                (z.y - minimapScale.minY) * minimapScale.s +
                minimapScale.offY;
              const w = Math.max(4, z.width * minimapScale.s);
              const h = Math.max(4, z.height * minimapScale.s);
              return (
                <rect
                  key={`mm-${z.id}`}
                  x={x}
                  y={y}
                  width={w}
                  height={h}
                  rx={2}
                  fill="rgba(250, 250, 250, 0.08)"
                  stroke="rgba(250, 250, 250, 0.3)"
                  strokeWidth={0.8}
                />
              );
            })}
            {boardLayout.nodes.map((n) => {
              const r = cardRectMap.get(n.id);
              if (!r) return null;
              const cx =
                (r.x + r.width / 2 - minimapScale.minX) * minimapScale.s +
                minimapScale.offX;
              const cy =
                (r.y + r.height / 2 - minimapScale.minY) * minimapScale.s +
                minimapScale.offY;
              return (
                <circle
                  key={`mmn-${n.id}`}
                  cx={cx}
                  cy={cy}
                  r={n.type === 'inquiry' ? 2.5 : 1.5}
                  fill={n.color}
                />
              );
            })}
            <rect
              ref={minimapViewportRef}
              x={
                (-viewportRef.current.x / viewportRef.current.zoom -
                  minimapScale.minX) *
                  minimapScale.s +
                minimapScale.offX
              }
              y={
                (-viewportRef.current.y / viewportRef.current.zoom -
                  minimapScale.minY) *
                  minimapScale.s +
                minimapScale.offY
              }
              width={(hostSize.width / viewportRef.current.zoom) * minimapScale.s}
              height={(hostSize.height / viewportRef.current.zoom) * minimapScale.s}
              fill="rgba(250, 250, 250, 0.1)"
              stroke="#FAFAFA"
              strokeWidth={1.2}
            />
          </svg>
        </div>
      )}
    </>
  );
}
