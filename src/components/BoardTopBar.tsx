'use client';

import type { Dispatch, RefObject, SetStateAction } from 'react';
import { BookOpen, FileSearch, Loader2, Menu, Network } from 'lucide-react';
import { InvestigationResponse, SearchLens, TrailStep, WorkspaceModeId } from '@/types/search';
import { WORKSPACE_MODES } from '@/lib/modes';
import Link from 'next/link';
import type { ModalTab } from './KeysSupportModal';
import type { RailCategory } from './ControlRail';
import type { OsintTarget } from '@/lib/osintDetect';
import { OSINT_KIND_LABEL, OsintTargetIcon } from './OsintTargetIcon';

export interface BoardTopBarProps {
  isHeroState: boolean;
  setMobileRailOpen: Dispatch<SetStateAction<boolean>>;
  handleReturnHome: () => void;
  openRail: (category: RailCategory, pin?: boolean) => void;
  executeSearchBoard: (queryText: string, chosenLens?: SearchLens, options?: { mode?: "branch" | "new" | undefined; parentStepId?: string | undefined; spawnedFromNodeId?: string | undefined; spawnedFromLabel?: string | undefined; trailLabel?: string | undefined; } | undefined) => Promise<void>;
  prompt: string;
  lens: SearchLens;
  loading: boolean;
  searchInputRef: RefObject<HTMLInputElement | null>;
  setPrompt: Dispatch<SetStateAction<string>>;
  detectedOsintTarget: OsintTarget | null;
  handleSelectWorkspaceMode: (nextMode: WorkspaceModeId) => void;
  setBranchMode: Dispatch<SetStateAction<"branch" | "new">>;
  branchMode: "branch" | "new";
  workspaceMode: WorkspaceModeId;
  activeResponse: InvestigationResponse | null;
  toggleDossier: () => void;
  dossierOpen: boolean;
  briefUnread: boolean;
  activeStep: TrailStep | null;
  synthesizingStepIds: Set<string>;
  settingsLoaded: boolean;
  aiReady: boolean;
  openKeysOrSupport: (tab?: ModalTab) => void;
}

export function BoardTopBar({
  isHeroState,
  setMobileRailOpen,
  handleReturnHome,
  openRail,
  executeSearchBoard,
  prompt,
  lens,
  loading,
  searchInputRef,
  setPrompt,
  detectedOsintTarget,
  handleSelectWorkspaceMode,
  setBranchMode,
  branchMode,
  workspaceMode,
  activeResponse,
  toggleDossier,
  dossierOpen,
  briefUnread,
  activeStep,
  synthesizingStepIds,
  settingsLoaded,
  aiReady,
  openKeysOrSupport,
}: BoardTopBarProps) {
  return (
    <>
      <header
        className={`pointer-events-none absolute left-3 right-3 top-3 z-20 items-start justify-between gap-2 ${
          isHeroState ? 'flex' : 'hidden md:flex flex-wrap'
        }`}
      >
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setMobileRailOpen(true)}
            aria-label="Open Command Rail"
            className={`pointer-events-auto inline-flex h-9 w-9 items-center justify-center rounded-xl border shadow-lg md:hidden border-ink-line bg-ink-900 text-ink-200`}
          >
            <Menu className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={handleReturnHome}
            title={
              isHeroState
                ? 'Kestrel — Investigative Whiteboard'
                : 'Clear board and return home (asks first)'
            }
            className={`pointer-events-auto flex items-center gap-2 rounded-xl border px-2.5 py-1.5 shadow-sm transition border-ink-line bg-ink-900 text-ink-100 hover:border-ink-50/50 md:hidden`}
          >
            <img
              src="/brand/kestrel-mark-128.png"
              alt="Kestrel"
              className="h-6 w-6 rounded-md border border-ink-50/45 bg-ink-950 object-cover"
            />
            <span className="font-mono text-[11px] font-bold tracking-wider">
              KESTREL
            </span>
          </button>

          {/* Compact Search & Branch Pill (Active Board Mode) */}
          {!isHeroState && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void executeSearchBoard(prompt, lens);
              }}
              className={`pointer-events-auto flex flex-wrap items-center gap-1.5 rounded-xl border p-1 shadow-md backdrop-blur-md sm:flex-nowrap border-ink-line/90 bg-ink-900/90 text-ink-100`}
            >
              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-xl text-ink-50">
                {loading ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Network className="h-3.5 w-3.5" />
                )}
              </div>

              <input
                ref={searchInputRef}
                type="text"
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder="Search org, @handle, domain, or topic... (/)"
                className={`min-w-[140px] w-44 sm:w-56 lg:w-64 bg-transparent px-1 py-1 text-xs focus:outline-none text-ink-100 placeholder:text-ink-500`}
              />

              {detectedOsintTarget && (
                <button
                  type="button"
                  onClick={() => handleSelectWorkspaceMode('osint')}
                  title={
                    detectedOsintTarget.kind === 'domain'
                      ? 'Domain recon ready: RDAP, DNS, CertSpotter CT & Wayback (click to switch to OSINT & Recon mode)'
                      : detectedOsintTarget.kind === 'person'
                        ? `Person OSINT ready: diacritic folding + Web & Social profile dorks (click to switch to OSINT & Recon mode)`
                        : 'Handle pivot ready: GitHub, Bluesky, Mastodon, Keybase proofs & HN (click to switch to OSINT & Recon mode)'
                  }
                  className={`hidden md:inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 font-mono text-[10px] transition ${
                    lens === 'osint'
                      ? 'border-ink-200/50 bg-ink-200/15 text-ink-200'
                      : 'border-ink-200/35 bg-ink-200/10 text-ink-200/90 hover:bg-ink-200/20'
                  }`}
                >
                  <OsintTargetIcon
                      kind={detectedOsintTarget.kind}
                      className="h-2.5 w-2.5"
                    />
                  <span>
                    {OSINT_KIND_LABEL[detectedOsintTarget.kind]}
                  </span>
                </button>
              )}

              <div
                className={`inline-flex rounded-lg border p-0.5 font-mono text-[10px] border-ink-line bg-ink-950/90`}
              >
                <button
                  type="button"
                  onClick={() => setBranchMode('branch')}
                  className={`rounded px-1.5 py-0.5 transition ${
                    branchMode === 'branch'
                      ? 'bg-accent/15 text-accent font-semibold'
                      : 'text-ink-400 hover:text-ink-200'
                  }`}
                >
                  +Branch
                </button>
                <button
                  type="button"
                  onClick={() => setBranchMode('new')}
                  className={`rounded px-1.5 py-0.5 transition ${
                    branchMode === 'new'
                      ? 'bg-accent/15 text-accent font-semibold'
                      : 'text-ink-400 hover:text-ink-200'
                  }`}
                >
                  New
                </button>
              </div>

              <button
                type="button"
                data-rail-trigger="true"
                onClick={() => openRail('sources')}
                title="Search mode: change it in Sources & Modes"
                className={`hidden md:block rounded-lg border px-2 py-1 text-[11px] font-medium transition hover:border-ink-50 border-ink-line bg-ink-950/90 text-ink-50`}
              >
                {WORKSPACE_MODES[workspaceMode].shortLabel}
              </button>

              <button
                type="submit"
                disabled={loading || !prompt.trim()}
                className="inline-flex items-center gap-1 rounded-lg bg-gradient-to-r from-tier-primary-dark to-ok-dark px-2.5 py-1.5 text-[11px] font-semibold text-ink-950 transition hover:brightness-110 disabled:opacity-40"
              >
                <FileSearch className="h-3 w-3" />
                {loading
                  ? 'Branching...'
                  : branchMode === 'branch'
                  ? 'Branch'
                  : 'Map'}
              </button>
            </form>
          )}
        </div>

        {/* Top-Right Controls: Hero Status OR Single Unified Brief Pill (hidden on desktop while flush Dossier is open) */}
        <div className="pointer-events-auto relative flex flex-wrap items-center gap-1.5">
          {!isHeroState && activeResponse && !dossierOpen && (
            <button
              type="button"
              onClick={() => toggleDossier()}
              title="Open Briefings, All Evidence & Deep Vaults (B)"
              className={`hidden md:inline-flex items-center gap-2 rounded-xl border px-3 py-1.5 text-xs shadow-sm transition ${
                dossierOpen || briefUnread
                  ? 'border-accent/60 bg-ink-900 text-ink-50'
                  : 'border-ink-line bg-ink-900 text-ink-100 hover:border-ink-50/60'
              }`}
            >
              <BookOpen className="h-3.5 w-3.5 text-ink-50" />
              <span className="font-semibold">
                Brief · {activeResponse.records.length}
              </span>
              {activeStep && synthesizingStepIds.has(activeStep.id) ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-ink-50/15 px-1.5 py-0.5 font-mono text-[10px] font-medium text-ink-50 animate-pulse">
                  Drafting…
                </span>
              ) : (
                settingsLoaded && (
                  <span
                    title={aiReady ? 'AI Ready' : 'Deterministic Engine'}
                    className={`h-2 w-2 rounded-full ${
                      aiReady ? 'bg-ok-dark' : 'bg-ink-500'
                    }`}
                  />
                )
              )}
              {briefUnread && !dossierOpen && (
                <span className="h-2 w-2 rounded-full bg-accent animate-pulse" />
              )}
            </button>
          )}

          {/* Compact Guide, Support & Engine Pills on Hero */}
          {isHeroState && settingsLoaded && (
            <div className="flex items-center divide-x divide-ink-line overflow-hidden rounded-xl border border-ink-line bg-ink-900/80 font-mono text-[11px] text-ink-400 md:backdrop-blur-md">
              <Link
                href="/"
                title="Welcome Guide & 40s Feature Tour"
                className="hidden px-3 py-1.5 transition hover:bg-ink-850 hover:text-ink-100 sm:inline-flex"
              >
                Guide
              </Link>
              <button
                type="button"
                onClick={() => openKeysOrSupport('support')}
                title="Support Kestrel"
                className="px-3 py-1.5 transition hover:bg-ink-850 hover:text-ink-100"
              >
                Support
              </button>
              <button
                type="button"
                onClick={() => openKeysOrSupport('byok')}
                title={aiReady ? 'AI ready: your own keys are connected' : 'Connect your own BYOK AI or Search API keys'}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 transition hover:bg-ink-850 hover:text-ink-100"
              >
                <span className={`h-1.5 w-1.5 rounded-full ${aiReady ? 'bg-ok-dark' : 'bg-ink-500'}`} />
                {aiReady ? 'AI' : 'Keys'}
              </button>
            </div>
          )}
        </div>
      </header>
    </>
  );
}
