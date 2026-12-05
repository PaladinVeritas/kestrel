'use client';

import type { AppSettings } from '@/types/search';

export interface SweepLoaderProps {
  settings: AppSettings;
}

export function SweepLoader({
  settings,
}: SweepLoaderProps) {
  return (
    <>
      {(
        <div
          className={`pointer-events-none absolute inset-0 z-20 flex items-center justify-center px-4 bg-ink-950 md:bg-transparent`}
        >
          <div
            className={`animate-fade-up w-full max-w-sm rounded-xl border p-6 shadow-xl border-ink-line bg-ink-900 text-ink-100`}
          >
            <div className="flex items-center justify-between text-xs font-medium">
              <span>Sweeping sources…</span>
              <span className="font-mono text-[10px] uppercase text-ink-50">
                {(settings.sweepSpeed ?? 'fast') === 'fast' ? 'Fast' : 'Thorough'}
              </span>
            </div>
            <div className="mt-3 h-1 w-full overflow-hidden rounded-full bg-ink-line">
              <div className="animate-subtle-scan h-full w-2/5 rounded-full bg-ink-50" />
            </div>
            <p
              className={`mt-2.5 text-[11px] text-ink-400`}
            >
              Querying enabled archives, registries, and web indices in parallel.
            </p>
          </div>
        </div>
      )}
    </>
  );
}
