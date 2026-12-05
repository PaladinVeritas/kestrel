'use client';

import React from 'react';
import { ArrowUpRight, GitBranch, X } from 'lucide-react';
import { TrailStep } from '@/types/search';
import { RailSection } from './RailSection';

interface RailHistoryPanelProps {
  trail: TrailStep[];
  activeStepIndex: number;
  onSelectTrailStep: (idx: number) => void;
  onPruneTrailStep: (stepId: string) => void;
  recentPrompts: string[];
  onRunPrompt: (query: string) => void;
  onClearHistory: () => void;
}

export function RailHistoryPanel({
  trail,
  activeStepIndex,
  onSelectTrailStep,
  onPruneTrailStep,
  recentPrompts,
  onRunPrompt,
  onClearHistory,
}: RailHistoryPanelProps) {
  return (
    <div className="space-y-3">
      {trail.length > 0 && (
        <RailSection
          title={
            <>
              <GitBranch className="h-3 w-3 text-ink-50" />
              Trail
            </>
          }
          summary={`${trail.length} ${trail.length === 1 ? 'hop' : 'hops'}`}
          defaultOpen
        >
          <div className="space-y-0.5">
            {trail.map((step, idx) => {
              const active = idx === activeStepIndex;
              return (
                <div
                  key={step.id}
                  className={`flex w-full items-center rounded-md transition ${
                    active ? 'bg-accent/10 text-ink-50' : 'text-ink-300 hover:bg-ink-950'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onSelectTrailStep(idx)}
                    title={`${step.label} · ${step.lens} · ${step.response.records.length} hits`}
                    className="flex min-w-0 flex-1 items-center gap-1.5 px-2 py-1 text-left"
                  >
                    <span className="font-mono text-[10px] text-ink-500">#{idx + 1}</span>
                    <span className="truncate text-[11px] font-medium">{step.label}</span>
                    <span className="ml-auto shrink-0 font-mono text-[10px] text-ink-500">
                      {step.response.records.length}
                    </span>
                  </button>
                  {trail.length > 1 && (
                    <button
                      type="button"
                      onClick={() => onPruneTrailStep(step.id)}
                      title="Remove this hop and everything branched from it"
                      aria-label={`Remove hop ${idx + 1}`}
                      className="mr-1 shrink-0 rounded p-0.5 text-ink-500 hover:text-danger-dark"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </RailSection>
      )}

      <RailSection
        title="Recent"
        summary={recentPrompts.length > 0 ? `${recentPrompts.length}` : 'None'}
        defaultOpen={trail.length === 0}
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
