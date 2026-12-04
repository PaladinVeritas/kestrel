'use client';

import type { Dispatch, SetStateAction } from 'react';
import { BoardDensityMode, BoardLayoutMode, TrailStep } from '@/types/search';
import { Minus, Plus } from 'lucide-react';

export interface MobileBoardControlsProps {
  trail: TrailStep[];
  isPaper: boolean;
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
  isPaper,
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
          } right-2.5 z-20 flex items-center gap-0.5 rounded-xl border p-0.5 shadow-xl ${
            isPaper
              ? 'border-stone-300 bg-white text-zinc-900'
              : 'border-hairline bg-slatecard text-zinc-100'
          }`}
        >
          <button
            type="button"
            onClick={() => {
              const order: BoardLayoutMode[] = ['flow', 'zones', 'timeline'];
              const nextMode =
                order[(order.indexOf(layoutMode) + 1) % order.length];
              handleChangeLayoutMode(nextMode);
            }}
            className={`h-7 rounded-lg border px-1.5 font-mono text-[10px] font-medium ${
              isPaper
                ? 'border-stone-300 bg-stone-100 text-zinc-800'
                : 'border-hairline bg-obsidian text-amber-200'
            }`}
            title="Cycle board layout (Flow / Zones / Timeline)"
          >
            {layoutMode === 'flow'
              ? 'Flow'
              : layoutMode === 'zones'
                ? 'Zones'
                : 'Time'}
          </button>
          <div
            role="group"
            aria-label="Mobile board lead cap"
            className={`inline-flex h-7 items-center rounded-lg border p-0.5 font-mono text-[10px] font-semibold ${
              isPaper
                ? 'border-stone-300 bg-stone-100'
                : 'border-hairline bg-obsidian'
            }`}
          >
            <button
              type="button"
              onClick={() => handleChangeDensity('compact')}
              title="Compact 8 leads/hop (resets expanded sources)"
              className={`h-full rounded px-1.5 transition ${
                boardDensity === 'compact' && expandedSources.size === 0
                  ? 'bg-amberlink/20 text-amberlink'
                  : boardDensity === 'compact' && expandedSources.size > 0
                    ? 'text-amber-200'
                    : isPaper
                      ? 'text-zinc-600'
                      : 'text-zinc-400'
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
                  ? 'bg-amberlink/20 text-amberlink'
                  : isPaper
                    ? 'text-zinc-600'
                    : 'text-zinc-400'
              }`}
            >
              16
            </button>
          </div>
          <button
            type="button"
            onClick={() => zoomBy(-0.18, 180)}
            className={`inline-flex h-7 w-7 items-center justify-center rounded-lg ${
              isPaper ? 'hover:bg-stone-100' : 'hover:bg-obsidian'
            }`}
            aria-label="Zoom out"
          >
            <Minus className="h-3 w-3" />
          </button>
          <button
            type="button"
            onClick={() => zoomBy(0.18, 180)}
            className={`inline-flex h-7 w-7 items-center justify-center rounded-lg ${
              isPaper ? 'hover:bg-stone-100' : 'hover:bg-obsidian'
            }`}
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
            className={`h-7 rounded-lg border px-1.5 font-mono text-[10px] font-medium ${
              isPaper
                ? 'border-stone-300 bg-stone-100 text-zinc-800'
                : 'border-hairline bg-obsidian text-zinc-200'
            }`}
            title="Fit board"
          >
            Fit
          </button>
        </div>
      )}
    </>
  );
}
