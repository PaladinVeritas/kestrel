'use client';

import type { Dispatch, SetStateAction } from 'react';
import { BoardLayoutMode, BoardLeadScope, TrailStep } from '@/types/search';
import { Minus, Plus } from 'lucide-react';
import { TOP_LEADS_PER_HOP } from '@/lib/board/boardLayout';

export interface MobileBoardControlsProps {
  trail: TrailStep[];
  layoutMode: BoardLayoutMode;
  handleChangeLayoutMode: (m: BoardLayoutMode) => void;
  leadScope: BoardLeadScope;
  handleChangeLeadScope: (next: BoardLeadScope) => void;
  zoomBy: (delta: number, durationMs: number) => void;
  setTourActive: Dispatch<SetStateAction<boolean>>;
  fitBounds: (b: { minX: number; minY: number; maxX: number; maxY: number; }, animate?: boolean) => void;
  liveBounds: { minX: number; minY: number; maxX: number; maxY: number; };
}

export function MobileBoardControls({
  trail,
  layoutMode,
  handleChangeLayoutMode,
  leadScope,
  handleChangeLeadScope,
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
            title="Cycle board layout (Orbit / Matrix / Timeline)"
          >
            {layoutMode === 'flow'
              ? 'Orbit'
              : layoutMode === 'matrix'
                ? 'Matrix'
                : 'Time'}
          </button>
          {/* Orbit always shows placed leads; the scope applies to Matrix and Timeline. */}
          {layoutMode !== 'flow' && (
            <div
              role="group"
              aria-label="Which leads Matrix and Timeline show"
              className={`inline-flex h-7 items-center rounded-lg border p-0.5 font-mono text-[10px] font-semibold border-ink-line bg-ink-950`}
            >
              {(
                [
                  { id: 'placed', label: 'Placed', title: 'Only leads you placed in Orbit' },
                  { id: 'top', label: 'Top', title: `Each hop's top ${TOP_LEADS_PER_HOP} leads` },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => handleChangeLeadScope(opt.id)}
                  title={opt.title}
                  className={`h-full rounded px-1.5 transition ${
                    leadScope === opt.id ? 'bg-ink-50/20 text-ink-50' : 'text-ink-400'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          )}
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
