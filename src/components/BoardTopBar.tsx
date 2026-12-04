'use client';

import type { Dispatch, RefObject, SetStateAction } from 'react';
import { BookOpen, FileSearch, Loader2, Menu, Network } from 'lucide-react';
import { InvestigationResponse, SearchLens, TrailStep, WorkspaceModeId } from '@/types/search';
import { WORKSPACE_MODE_ORDER, WORKSPACE_MODES } from '@/lib/modes';
import Link from 'next/link';
import type { ModalTab } from './KeysSupportModal';
import type { OsintTarget } from '@/lib/osintDetect';
import { OSINT_KIND_LABEL, OsintTargetIcon } from './OsintTargetIcon';

export interface BoardTopBarProps {
  isHeroState: boolean;
  setMobileRailOpen: Dispatch<SetStateAction<boolean>>;
  isPaper: boolean;
  handleReturnHome: () => void;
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
  isPaper,
  handleReturnHome,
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
            className={`pointer-events-auto inline-flex h-9 w-9 items-center justify-center rounded-xl border shadow-lg md:hidden ${
              isPaper
                ? 'border-stone-300 bg-white text-zinc-800'
                : 'border-hairline bg-slatecard text-zinc-200'
            }`}
          >
            <Menu className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={handleReturnHome}
            title={
              isHeroState
                ? 'Kestrel — Investigative Whiteboard'
                : 'Return to Home'
            }
            className={`pointer-events-auto flex items-center gap-2 rounded-xl border px-2.5 py-1.5 shadow-sm md:backdrop-blur-md transition ${
              isPaper
                ? 'border-stone-300 bg-white md:bg-white/95 text-zinc-900 hover:border-amberlink'
                : 'border-hairline bg-slatecard md:border-hairline/90 md:bg-slatecard/90 text-zinc-100 hover:border-amberlink/50'
            }`}
          >
            <img
              src="/brand/kestrel-mark-128.png"
              alt="Kestrel"
              className="h-6 w-6 rounded-md border border-amberlink/45 bg-obsidian object-cover"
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
              className={`pointer-events-auto flex flex-wrap items-center gap-1.5 rounded-xl border p-1 shadow-md backdrop-blur-md sm:flex-nowrap ${
                isPaper
                  ? 'border-stone-300 bg-white/95 text-zinc-900'
                  : 'border-hairline/90 bg-slatecard/90 text-zinc-100'
              }`}
            >
              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-xl text-amberlink">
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
                className={`min-w-[140px] w-44 sm:w-56 lg:w-64 bg-transparent px-1 py-1 text-xs focus:outline-none ${
                  isPaper
                    ? 'text-zinc-900 placeholder:text-zinc-500'
                    : 'text-zinc-100 placeholder:text-zinc-500'
                }`}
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
                      ? 'border-tealrecord/50 bg-tealrecord/15 text-tealrecord'
                      : isPaper
                        ? 'border-teal-600/35 bg-teal-50 text-teal-800 hover:bg-teal-100'
                        : 'border-tealrecord/35 bg-tealrecord/10 text-tealrecord/90 hover:bg-tealrecord/20'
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
                className={`inline-flex rounded-lg border p-0.5 font-mono text-[10px] ${
                  isPaper
                    ? 'border-stone-300 bg-stone-100'
                    : 'border-hairline bg-obsidian/90'
                }`}
              >
                <button
                  type="button"
                  onClick={() => setBranchMode('branch')}
                  className={`rounded px-1.5 py-0.5 transition ${
                    branchMode === 'branch'
                      ? isPaper
                        ? 'bg-amber-500/20 text-amber-900 font-semibold'
                        : 'bg-amberlink/20 text-amber-200 font-semibold'
                      : isPaper
                      ? 'text-zinc-500 hover:text-zinc-900'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  +Branch
                </button>
                <button
                  type="button"
                  onClick={() => setBranchMode('new')}
                  className={`rounded px-1.5 py-0.5 transition ${
                    branchMode === 'new'
                      ? isPaper
                        ? 'bg-amber-500/20 text-amber-900 font-semibold'
                        : 'bg-amberlink/20 text-amber-200 font-semibold'
                      : isPaper
                      ? 'text-zinc-500 hover:text-zinc-900'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  New
                </button>
              </div>

              <select
                value={workspaceMode}
                onChange={(e) =>
                  handleSelectWorkspaceMode(e.target.value as WorkspaceModeId)
                }
                aria-label="Workspace Mode"
                className={`hidden md:block rounded-lg border px-2 py-1 text-[11px] font-medium outline-none focus:border-amberlink ${
                  isPaper
                    ? 'border-stone-300 bg-stone-100 text-zinc-800'
                    : 'border-hairline bg-obsidian/90 text-amber-200'
                }`}
              >
                {WORKSPACE_MODE_ORDER.map((mid) => (
                  <option key={mid} value={mid}>
                    {WORKSPACE_MODES[mid].shortLabel}
                  </option>
                ))}
              </select>

              <button
                type="submit"
                disabled={loading || !prompt.trim()}
                className="inline-flex items-center gap-1 rounded-lg bg-amberlink px-2.5 py-1.5 text-[11px] font-semibold text-obsidian transition hover:bg-amber-400 disabled:opacity-50"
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

        {/* Top-Right Controls: Hero Status OR Single Unified Brief Pill */}
        <div className="pointer-events-auto relative flex flex-wrap items-center gap-1.5">
          {!isHeroState && activeResponse && (
            <button
              type="button"
              onClick={() => toggleDossier()}
              title="Open Briefings, All Evidence & Deep Vaults (B)"
              className={`hidden md:inline-flex items-center gap-2 rounded-xl border px-3 py-1.5 text-xs shadow-sm transition ${
                dossierOpen || briefUnread
                  ? 'border-amberlink/70 bg-slatecard text-amber-200'
                  : isPaper
                  ? 'border-stone-300 bg-white text-zinc-800 hover:border-amberlink'
                  : 'border-hairline bg-slatecard text-zinc-100 hover:border-amberlink/60'
              }`}
            >
              <BookOpen className="h-3.5 w-3.5 text-amberlink" />
              <span className="font-semibold">
                Brief · {activeResponse.records.length}
              </span>
              {activeStep && synthesizingStepIds.has(activeStep.id) ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-amberlink/15 px-1.5 py-0.5 font-mono text-[10px] font-medium text-amber-200 animate-pulse">
                  Drafting…
                </span>
              ) : (
                settingsLoaded && (
                  <span
                    title={aiReady ? 'AI Ready' : 'Deterministic Engine'}
                    className={`h-2 w-2 rounded-full ${
                      aiReady ? 'bg-tealrecord' : 'bg-zinc-500'
                    }`}
                  />
                )
              )}
              {briefUnread && !dossierOpen && (
                <span className="h-2 w-2 rounded-full bg-amberlink animate-pulse" />
              )}
            </button>
          )}

          {/* Compact Guide, Support & Engine Pills on Hero */}
          {isHeroState && settingsLoaded && (
            <div className="flex items-center gap-1.5">
              <Link
                href="/"
                title="Welcome Guide & 40s Feature Tour"
                className={`hidden sm:inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-xs shadow-sm md:backdrop-blur-md transition ${
                  isPaper
                    ? 'border-stone-300 bg-white text-zinc-700 hover:border-amberlink'
                    : 'border-hairline bg-slatecard md:bg-slatecard/90 text-zinc-300 hover:border-amberlink/50 hover:text-zinc-100'
                }`}
              >
                <span className="font-mono text-[11px]">Guide</span>
              </Link>
              <button
                type="button"
                onClick={() => openKeysOrSupport('support')}
                title="Support Kestrel"
                className={`inline-flex items-center gap-1 rounded-xl border px-2 py-1 text-[10px] sm:gap-1.5 sm:px-2.5 sm:py-1.5 sm:text-xs shadow-sm md:backdrop-blur-md transition ${
                  isPaper
                    ? 'border-stone-300 bg-white text-zinc-700 hover:border-amberlink'
                    : 'border-hairline bg-slatecard md:bg-slatecard/90 text-zinc-300 hover:border-amberlink/60 hover:text-amber-200'
                }`}
              >
                <span className="font-mono text-[10px] sm:text-[11px] font-medium">
                  Support
                </span>
              </button>
              <button
                type="button"
                onClick={() => openKeysOrSupport('byok')}
                title="Connect your own BYOK AI or Search API keys"
                className={`inline-flex items-center gap-1 rounded-xl border px-2 py-1 text-[10px] sm:gap-1.5 sm:px-2.5 sm:py-1.5 sm:text-xs shadow-sm md:backdrop-blur-md transition ${
                  isPaper
                    ? 'border-stone-300 bg-white text-zinc-700 hover:border-amberlink'
                    : 'border-hairline bg-slatecard md:bg-slatecard/90 text-zinc-200 hover:border-amberlink/50'
                }`}
              >
                <span
                  className={`h-2 w-2 rounded-full ${
                    aiReady ? 'bg-tealrecord' : 'bg-zinc-500'
                  }`}
                />
                <span className="font-mono text-[10px] sm:text-[11px]">
                  {aiReady ? 'AI Ready' : 'API Keys'}
                </span>
              </button>
            </div>
          )}
        </div>
      </header>
    </>
  );
}
