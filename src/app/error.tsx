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
    <main className="flex min-h-screen items-center justify-center bg-ink-950 px-4 text-ink-100">
      <div className="w-full max-w-md rounded-xl border border-ink-line bg-ink-900 p-6 shadow-xl">
        <p className="font-mono text-[10px] uppercase tracking-widest text-ink-50">
          Workspace Error
        </p>
        <h1 className="mt-2 text-lg font-semibold">
          Something interrupted the board.
        </h1>
        <p className="mt-2 text-xs leading-relaxed text-ink-400">
          {error.message || 'An unexpected rendering error occurred.'}
        </p>
        <button
          type="button"
          onClick={reset}
          className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-ink-50 px-3.5 py-2 text-xs font-semibold text-ink-950 hover:bg-ink-200"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Reload Workspace
        </button>
      </div>
    </main>
  );
}
