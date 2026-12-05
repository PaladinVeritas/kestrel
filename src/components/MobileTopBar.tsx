'use client';

import type { Dispatch, SetStateAction } from 'react';
import { Home, Loader2, Menu, X } from 'lucide-react';
import { InvestigationResponse, SearchLens, TrailStep, WorkspaceModeId } from '@/types/search';
import { WORKSPACE_MODE_ORDER, WORKSPACE_MODES } from '@/lib/modes';
import type { OsintTarget } from '@/lib/osintDetect';

export interface MobileTopBarProps {
  setMobileRailOpen: Dispatch<SetStateAction<boolean>>;
  executeSearchBoard: (queryText: string, chosenLens?: SearchLens, options?: { mode?: "branch" | "new" | undefined; parentStepId?: string | undefined; spawnedFromNodeId?: string | undefined; spawnedFromLabel?: string | undefined; trailLabel?: string | undefined; } | undefined) => Promise<void>;
  prompt: string;
  lens: SearchLens;
  setPrompt: Dispatch<SetStateAction<string>>;
  loading: boolean;
  handleReturnHome: () => void;
  workspaceMode: WorkspaceModeId;
  handleSelectWorkspaceMode: (nextMode: WorkspaceModeId) => void;
  detectedOsintTarget: OsintTarget | null;
  activeResponse: InvestigationResponse | null;
  setBranchMode: Dispatch<SetStateAction<"branch" | "new">>;
  branchMode: "branch" | "new";
  trail: TrailStep[];
  activeStep: TrailStep | null;
  goToHop: (idx: number) => void;
}

export function MobileTopBar({
  setMobileRailOpen,
  executeSearchBoard,
  prompt,
  lens,
  setPrompt,
  loading,
  handleReturnHome,
  workspaceMode,
  handleSelectWorkspaceMode,
  detectedOsintTarget,
  activeResponse,
  setBranchMode,
  branchMode,
  trail,
  activeStep,
  goToHop,
}: MobileTopBarProps) {
  return (
    <>
      {(
        <div className="md:hidden fixed inset-x-0 top-0 z-30">
          {/* Row 1: Menu · Search Input + Go · Home (56px, 100% opaque) */}
          <div
            className={`flex h-14 items-center gap-2 border-b px-2.5 border-ink-line bg-ink-950 text-ink-100`}
          >
            <button
              type="button"
              onClick={() => setMobileRailOpen(true)}
              aria-label="Open Command Rail"
              className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-ink-line bg-ink-900 text-ink-100`}
            >
              <Menu className="h-4 w-4" />
            </button>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void executeSearchBoard(prompt, lens);
              }}
              className={`flex min-w-0 flex-1 items-center gap-1 rounded-xl border px-2.5 py-1 border-ink-line bg-ink-900`}
            >
              <input
                type="text"
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder="Trace person, @handle, topic..."
                className={`min-w-0 flex-1 bg-transparent text-[16px] leading-tight focus:outline-none text-ink-100 placeholder:text-ink-500`}
              />
              {prompt && (
                <button
                  type="button"
                  onClick={() => setPrompt('')}
                  aria-label="Clear prompt"
                  className="rounded p-1 text-ink-500 hover:text-ink-300"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
              <button
                type="submit"
                disabled={loading || !prompt.trim()}
                aria-label="Search"
                className="inline-flex h-7 shrink-0 items-center justify-center rounded-lg bg-gradient-to-r from-tier-primary-dark to-ok-dark px-2.5 text-xs font-semibold text-ink-950 disabled:opacity-50"
              >
                {loading ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  'Go'
                )}
              </button>
            </form>

            <button
              type="button"
              onClick={handleReturnHome}
              title="New investigation / Home"
              aria-label="New investigation / Home"
              className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-ink-line bg-ink-900 text-ink-200`}
            >
              <Home className="h-4 w-4" />
            </button>
          </div>

          {/* Row 2: Lens · OSINT Pill / Telemetry · Branch/New Toggle (40px, 100% opaque) */}
          <div
            className={`flex h-10 items-center justify-between gap-1.5 border-b px-2.5 border-ink-line bg-ink-900 text-ink-200`}
          >
            <select
              value={workspaceMode}
              onChange={(e) =>
                handleSelectWorkspaceMode(e.target.value as WorkspaceModeId)
              }
              aria-label="Mobile Search Mode"
              className={`h-7 w-[118px] shrink-0 truncate rounded-lg border px-2 text-[11px] font-medium outline-none focus:border-ink-50 border-ink-line bg-ink-950 text-ink-100`}
            >
              {WORKSPACE_MODE_ORDER.map((mid) => (
                <option key={mid} value={mid}>
                  {WORKSPACE_MODES[mid].shortLabel}
                </option>
              ))}
            </select>

            <div className="flex min-w-0 flex-1 items-center gap-1.5 overflow-hidden">
              {detectedOsintTarget && lens !== 'osint' ? (
                <button
                  type="button"
                  onClick={() => handleSelectWorkspaceMode('osint')}
                  className={`shrink-0 rounded-lg border px-2 py-0.5 font-mono text-[10px] font-semibold border-ink-50/50 bg-ink-900 text-ink-50`}
                >
                  Use OSINT
                </button>
              ) : (
                <span
                  className={`truncate font-mono text-[10px] text-ink-400`}
                >
                  {activeResponse
                    ? `${activeResponse.records.length} leads · ${activeResponse.deepLinks.length} vaults`
                    : ''}
                </span>
              )}
            </div>

            <button
              type="button"
              onClick={() =>
                setBranchMode((m) => (m === 'branch' ? 'new' : 'branch'))
              }
              title={
                branchMode === 'branch'
                  ? 'Next search branches from active card (tap to switch to New)'
                  : 'Next search starts a fresh board (tap to switch to +Branch)'
              }
              className={`shrink-0 rounded-lg border px-2.5 py-1 font-mono text-[10px] font-semibold ${
                branchMode === 'branch'
                  ? 'border-ink-50/60 bg-ink-950 text-ink-50'
                  : 'border-ink-line bg-ink-950 text-ink-300'
              }`}
            >
              {branchMode === 'branch' ? '+Branch' : 'New'}
            </button>
          </div>

          {/* Row 3: Dedicated Scrollable Multi-Hop Strip when trail > 1 */}
          {trail.length > 1 && (
            <div
              className={`flex h-9 items-center gap-1.5 overflow-x-auto border-b px-2.5 no-scrollbar border-ink-line bg-ink-950 text-ink-200`}
            >
              {trail.map((step, idx) => {
                const isActive = step.id === activeStep?.id;
                return (
                  <button
                    key={`mob-hop-${step.id}`}
                    type="button"
                    onClick={() => goToHop(idx)}
                    className={`max-w-[180px] shrink-0 truncate rounded-lg border px-2.5 py-0.5 text-[11px] font-medium transition ${
                      isActive
                        ? 'border-ink-50 bg-ink-900 text-ink-50'
                        : 'border-ink-line bg-ink-900 text-ink-400'
                    }`}
                  >
                    #{idx + 1} {step.label}
                  </button>
                );
              })}
            </div>
          )}

          {loading && (
            <div className="h-0.5 w-full bg-ink-50 animate-pulse" />
          )}
        </div>
      )}
    </>
  );
}
