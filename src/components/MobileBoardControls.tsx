'use client';

import type { Dispatch, SetStateAction } from 'react';
import type { TrailStep } from '@/types/search';
import { Clock, Minus, Plus } from 'lucide-react';

export interface MobileBoardControlsProps {
  trail: TrailStep[];
  onOpenTimeline: () => void;
  zoomBy: (delta: number, durationMs: number) => void;
  setTourActive: Dispatch<SetStateAction<boolean>>;
  fitBounds: (b: { minX: number; minY: number; maxX: number; maxY: number }, animate?: boolean) => void;
  liveBounds: { minX: number; minY: number; maxX: number; maxY: number };
}

export function MobileBoardControls({
  trail,
  onOpenTimeline,
  zoomBy,
  setTourActive,
  fitBounds,
  liveBounds,
}: MobileBoardControlsProps) {
  return (
    <div
      className={`md:hidden fixed ${
        trail.length > 1 ? 'top-[140px]' : 'top-[104px]'
      } right-2.5 z-20 flex items-center gap-0.5 rounded-full border border-ink-line bg-ink-900 p-1 text-ink-100 shadow-xl`}
    >
      <button
        type="button"
        onClick={onOpenTimeline}
        className="inline-flex h-7 w-7 items-center justify-center rounded-full hover:bg-ink-950"
        title="Open Chronology Timeline"
        aria-label="Open Chronology Timeline"
      >
        <Clock className="h-3.5 w-3.5 text-accent" />
      </button>
      <button
        type="button"
        onClick={() => zoomBy(-0.18, 180)}
        className="inline-flex h-7 w-7 items-center justify-center rounded-full hover:bg-ink-950"
        aria-label="Zoom out"
      >
        <Minus className="h-3 w-3" />
      </button>
      <button
        type="button"
        onClick={() => zoomBy(0.18, 180)}
        className="inline-flex h-7 w-7 items-center justify-center rounded-full hover:bg-ink-950"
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
        className="h-7 rounded-full border border-ink-line bg-ink-950 px-2 font-mono text-[10px] font-medium text-ink-200"
        title="Fit board"
      >
        Fit
      </button>
    </div>
  );
}
