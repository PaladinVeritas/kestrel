'use client';

import React from 'react';
import { ArrowUpRight } from 'lucide-react';
import { RailSection } from './RailSection';

interface RailHistoryPanelProps {
  recentPrompts: string[];
  onRunPrompt: (query: string) => void;
  onClearHistory: () => void;
}

/**
 * Past browser-local searches. Active board hops are managed directly in the
 * bottom merged dock (with inline hop pruning) to avoid duplicate trail lists.
 */
export function RailHistoryPanel({
  recentPrompts,
  onRunPrompt,
  onClearHistory,
}: RailHistoryPanelProps) {
  return (
    <div className="space-y-3">
      <RailSection
        title="Recent searches"
        summary={recentPrompts.length > 0 ? `${recentPrompts.length}` : 'None'}
        defaultOpen
        actions={
          recentPrompts.length > 0 && (
            <button
              type="button"
              onClick={onClearHistory}
              className="font-mono text-[10px] text-ink-500 hover:text-danger-dark"
            >
              Clear
            </button>
          )
        }
      >
        {recentPrompts.length === 0 ? (
          <p className="px-1 text-[11px] text-ink-500">
            No recent searches recorded in this browser yet.
          </p>
        ) : (
          <div className="space-y-0.5">
            {recentPrompts.map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => onRunPrompt(p)}
                title={p}
                className="flex w-full items-center justify-between gap-2 rounded-md px-2 py-1 text-left text-[11px] text-ink-300 transition hover:bg-ink-950 hover:text-ink-50"
              >
                <span className="truncate">{p}</span>
                <ArrowUpRight className="h-3 w-3 shrink-0 text-ink-600" />
              </button>
            ))}
          </div>
        )}
      </RailSection>
    </div>
  );
}
