'use client';

import type { AppSettings } from '@/types/search';

export interface SweepLoaderProps {
  isPaper: boolean;
  settings: AppSettings;
}

export function SweepLoader({
  isPaper,
  settings,
}: SweepLoaderProps) {
  return (
    <>
      {(
        <div
          className={`pointer-events-none absolute inset-0 z-20 flex items-center justify-center px-4 ${
            isPaper ? 'bg-[#f4f3ee] md:bg-transparent' : 'bg-obsidian md:bg-transparent'
          }`}
        >
          <div
            className={`animate-fade-up w-full max-w-sm rounded-xl border p-6 shadow-xl ${
              isPaper
                ? 'border-stone-300 bg-white text-zinc-900'
                : 'border-hairline bg-slatecard text-zinc-100'
            }`}
          >
            <div className="flex items-center justify-between text-xs font-medium">
              <span>Sweeping sources…</span>
              <span className="font-mono text-[10px] uppercase text-amberlink">
                {(settings.sweepSpeed ?? 'fast') === 'fast' ? 'Fast' : 'Thorough'}
              </span>
            </div>
            <div className="mt-3 h-1 w-full overflow-hidden rounded-full bg-hairline">
              <div className="animate-subtle-scan h-full w-2/5 rounded-full bg-amberlink" />
            </div>
            <p
              className={`mt-2.5 text-[11px] ${
                isPaper ? 'text-zinc-600' : 'text-zinc-400'
              }`}
            >
              Querying enabled archives, registries, and web indices in parallel.
            </p>
          </div>
        </div>
      )}
    </>
  );
}
