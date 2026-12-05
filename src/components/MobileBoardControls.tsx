'use client';

import type { Dispatch, SetStateAction } from 'react';
import { BoardDensityMode, BoardLayoutMode, TrailStep } from '@/types/search';
import { Minus, Plus } from 'lucide-react';

export interface MobileBoardControlsProps {
  trail: TrailStep[];
  layoutMode: BoardLayoutMode;
  handleChangeLayoutMode: (m: BoardLayoutMode) => void;
  handleChangeDensity: (nextDensity: BoardDensityMode) => void;
  boardDensity: BoardDensityMode;
  expandedSources: Set<string>;
  zoomBy: (delta: number, durationMs: number) => void;
  setTourActive: Dispatch<SetStateAction<boolean>>;
  fitBounds: (b: { minX: number; minY: number; maxX: number; maxY: number; }, animate?: boolean) => void;
  liveBounds: { minX: number; minY: number; maxX: number; maxY: number; };
}

export function MobileBoardControls({
  trail,
  layoutMode,
  handleChangeLayoutMode,
  handleChangeDensity,
  boardDensity,
  expandedSources,
  zoomBy,
  setTourActive,
  fitBounds,
  liveBounds,
}: MobileBoardControlsProps) {
  return (
    <>
      {(
        <div
          className={`md:hidden fixed ${
            trail.length > 1 ? 'top-[140px]' : 'top-[104px]'
          } right-2.5 z-20 flex items-center gap-0.5 rounded-xl border p-0.5 shadow-xl border-ink-line bg-ink-900 text-ink-100`}
        >
          <button
            type="button"
            onClick={() => {
              const order: BoardLayoutMode[] = ['flow', 'matrix', 'timeline'];
              const nextMode =
                order[(order.indexOf(layoutMode) + 1) % order.length];
              handleChangeLayoutMode(nextMode);
            }}
            className={`h-7 rounded-lg border px-1.5 font-mono text-[10px] font-medium border-ink-line bg-ink-950 text-ink-50`}
            title="Cycle board layout (Threads / Matrix / Timeline)"
          >
            {layoutMode === 'flow'
              ? 'Threads'
              : layoutMode === 'matrix'
                ? 'Matrix'
                : 'Time'}
          </button>
          <div
            role="group"
            aria-label="Mobile board lead cap"
            className={`inline-flex h-7 items-center rounded-lg border p-0.5 font-mono text-[10px] font-semibold border-ink-line bg-ink-950`}
          >
            <button
              type="button"
              onClick={() => handleChangeDensity('compact')}
              title="Compact 8 leads/hop (resets expanded sources)"
              className={`h-full rounded px-1.5 transition ${
                boardDensity === 'compact' && expandedSources.size === 0
                  ? 'bg-ink-50/20 text-ink-50'
                  : boardDensity === 'compact' && expandedSources.size > 0
                    ? 'text-ink-50'
                    : 'text-ink-400'
              }`}
            >
              8{boardDensity === 'compact' && expandedSources.size > 0 ? '↺' : ''}
            </button>
            <button
              type="button"
              onClick={() => handleChangeDensity('expanded')}
              title="Expanded 16 leads/hop"
              className={`h-full rounded px-1.5 transition ${
                boardDensity === 'expanded'
                  ? 'bg-ink-50/20 text-ink-50'
                  : 'text-ink-400'
              }`}
            >
              16
            </button>
          </div>
          <button
            type="button"
            onClick={() => zoomBy(-0.18, 180)}
            className={`inline-flex h-7 w-7 items-center justify-center rounded-lg hover:bg-ink-950`}
            aria-label="Zoom out"
          >
            <Minus className="h-3 w-3" />
          </button>
          <button
            type="button"
            onClick={() => zoomBy(0.18, 180)}
            className={`inline-flex h-7 w-7 items-center justify-center rounded-lg hover:bg-ink-950`}
            aria-label="Zoom in"
          >
            <Plus className="h-3 w-3" />
          </button>
          <button
            type="button"
            onClick={() => {
              setTourActive(false);
              fitBounds(liveBounds, true);
            }}
            className={`h-7 rounded-lg border px-1.5 font-mono text-[10px] font-medium border-ink-line bg-ink-950 text-ink-200`}
            title="Fit board"
          >
            Fit
          </button>
        </div>
      )}
    </>
  );
}
