'use client';

import React from 'react';
import { RotateCcw } from 'lucide-react';

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-obsidian px-4 text-zinc-100">
      <div className="w-full max-w-md rounded-xl border border-hairline bg-slatecard p-6 shadow-xl">
        <p className="font-mono text-[10px] uppercase tracking-widest text-amberlink">
          Workspace Error
        </p>
        <h1 className="mt-2 text-lg font-semibold">
          Something interrupted the board.
        </h1>
        <p className="mt-2 text-xs leading-relaxed text-zinc-400">
          {error.message || 'An unexpected rendering error occurred.'}
        </p>
        <button
          type="button"
          onClick={reset}
          className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-amberlink px-3.5 py-2 text-xs font-semibold text-obsidian hover:bg-amber-400"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Reload Workspace
        </button>
      </div>
    </main>
  );
}
