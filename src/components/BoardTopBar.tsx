'use client';

import type { Dispatch, RefObject, SetStateAction } from 'react';
import { BookOpen, FileSearch, Heart, KeyRound, Loader2, Menu, Network } from 'lucide-react';
import { SearchLens, WorkspaceModeId } from '@/types/search';
import { WORKSPACE_MODES } from '@/lib/modes';
import Link from 'next/link';
import type { ModalTab } from './KeysSupportModal';
import type { RailCategory } from './ControlRail';
import type { OsintTarget } from '@/lib/osintDetect';
import { OSINT_KIND_LABEL, OsintTargetIcon } from './OsintTargetIcon';
import { KestrelMark } from './KestrelMark';

export interface BoardTopBarProps {
  isHeroState: boolean;
  setMobileRailOpen: Dispatch<SetStateAction<boolean>>;
  handleReturnHome: () => void;
  openRail: (category: RailCategory, pin?: boolean) => void;
  executeSearchBoard: (
    queryText: string,
    chosenLens?: SearchLens,
    options?: {
      mode?: 'branch' | 'new';
      parentStepId?: string;
      spawnedFromNodeId?: string;
      spawnedFromLabel?: string;
      trailLabel?: string;
    },
  ) => Promise<void>;
  prompt: string;
  lens: SearchLens;
  loading: boolean;
  searchInputRef: RefObject<HTMLInputElement | null>;
  setPrompt: Dispatch<SetStateAction<string>>;
  detectedOsintTarget: OsintTarget | null;
  handleSelectWorkspaceMode: (nextMode: WorkspaceModeId) => void;
  setBranchMode: Dispatch<SetStateAction<'branch' | 'new'>>;
  branchMode: 'branch' | 'new';
  workspaceMode: WorkspaceModeId;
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
  settingsLoaded,
  aiReady,
  openKeysOrSupport,
}: BoardTopBarProps) {
  return (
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
          className="pointer-events-auto inline-flex h-9 w-9 items-center justify-center rounded-xl border border-ink-line bg-ink-900 text-ink-200 shadow-lg md:hidden"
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
          className="pointer-events-auto flex items-center gap-2 rounded-xl border border-ink-line bg-ink-900 px-2.5 py-1.5 text-ink-100 shadow-sm transition hover:border-ink-50/50 md:hidden"
        >
          <KestrelMark className="h-5 w-5 shrink-0" />
          <span className="font-mono text-[11px] font-bold tracking-[0.14em]">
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
            className="pointer-events-auto flex flex-wrap items-center gap-1.5 rounded-[13px] border border-white/[0.09] bg-[#0C0E14]/90 p-1 text-ink-100 shadow-[0_14px_36px_rgba(0,0,0,0.55),inset_0_1px_0_rgba(255,255,255,0.05)] backdrop-blur-md sm:flex-nowrap"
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
              className="min-w-[140px] w-44 sm:w-56 lg:w-64 bg-transparent px-1 py-1 text-xs text-ink-100 placeholder:text-ink-500 focus:outline-none"
            />

            {detectedOsintTarget && (
              <button
                type="button"
                onClick={() => handleSelectWorkspaceMode('osint')}
                title={
                  detectedOsintTarget.kind === 'domain'
                    ? 'Domain recon ready: RDAP, DNS, CertSpotter CT & Wayback'
                    : detectedOsintTarget.kind === 'person'
                      ? 'Person OSINT ready: diacritic folding + Web & Social profile dorks'
                      : 'Handle pivot ready: GitHub, Bluesky, Mastodon, Keybase proofs & HN'
                }
                className={`hidden md:inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 font-mono text-[10px] transition ${
                  lens === 'osint'
                    ? 'border-ink-200/50 bg-ink-200/15 text-ink-200'
                    : 'border-ink-200/35 bg-ink-200/10 text-ink-200/90 hover:bg-ink-200/20'
                }`}
              >
                <OsintTargetIcon kind={detectedOsintTarget.kind} className="h-2.5 w-2.5" />
                <span>{OSINT_KIND_LABEL[detectedOsintTarget.kind]}</span>
              </button>
            )}

            <div className="inline-flex rounded-lg border border-ink-line bg-ink-950/90 p-0.5 font-mono text-[10px]">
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
              className="hidden md:block rounded-lg border border-ink-line bg-ink-950/90 px-2 py-1 text-[11px] font-medium text-ink-50 transition hover:border-ink-50"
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

      {/* Top-Right stays 100% open on Active Board; Icon-Led Guide/Support/Keys appear only on Hero */}
      {isHeroState && settingsLoaded && (
        <div className="pointer-events-auto inline-flex items-center gap-0.5 rounded-md border border-[#24242B] bg-[#0B0B0D]/85 p-[3px] text-[#8A8A95] md:backdrop-blur-md">
          <Link
            href="/#walkthrough"
            aria-label="Walkthrough & Guide"
            className="group/tip relative hidden h-7 w-[30px] items-center justify-center rounded transition hover:bg-white/[0.06] hover:text-ink-50 sm:inline-flex"
          >
            <BookOpen className="h-3.5 w-3.5" />
            <span className="pointer-events-none absolute right-0 top-[calc(100%+8px)] z-50 hidden -translate-y-1 whitespace-nowrap rounded border border-[#2A2A33] bg-[#0A0A0D]/95 px-2 py-1 font-mono text-[10px] text-ink-100 opacity-0 shadow-xl transition duration-150 group-hover/tip:translate-y-0 group-hover/tip:opacity-100 sm:block">
              Walkthrough &amp; Guide
            </span>
          </Link>
          <button
            type="button"
            onClick={() => openKeysOrSupport('support')}
            aria-label="Support Kestrel"
            className="group/tip relative inline-flex h-7 w-[30px] items-center justify-center rounded transition hover:bg-white/[0.06] hover:text-ink-50"
          >
            <Heart className="h-3.5 w-3.5" />
            <span className="pointer-events-none absolute right-0 top-[calc(100%+8px)] z-50 hidden -translate-y-1 whitespace-nowrap rounded border border-[#2A2A33] bg-[#0A0A0D]/95 px-2 py-1 font-mono text-[10px] text-ink-100 opacity-0 shadow-xl transition duration-150 group-hover/tip:translate-y-0 group-hover/tip:opacity-100 sm:block">
              Support Kestrel
            </span>
          </button>
          <button
            type="button"
            onClick={() => openKeysOrSupport('byok')}
            aria-label={aiReady ? 'AI Keys Connected' : 'BYOK AI & Search Keys'}
            className="group/tip relative inline-flex h-7 w-[30px] items-center justify-center rounded transition hover:bg-white/[0.06] hover:text-ink-50"
          >
            <KeyRound className="h-3.5 w-3.5" />
            <span
              className={`absolute right-1 top-1 h-1.5 w-1.5 rounded-full border border-[#0B0B0D] ${
                aiReady ? 'bg-ok-dark' : 'bg-[#52525B]'
              }`}
            />
            <span className="pointer-events-none absolute right-0 top-[calc(100%+8px)] z-50 hidden -translate-y-1 whitespace-nowrap rounded border border-[#2A2A33] bg-[#0A0A0D]/95 px-2 py-1 font-mono text-[10px] text-ink-100 opacity-0 shadow-xl transition duration-150 group-hover/tip:translate-y-0 group-hover/tip:opacity-100 sm:block">
              {aiReady ? 'AI Keys Connected' : 'BYOK AI & Search Keys'}
            </span>
          </button>
        </div>
      )}
    </header>
  );
}
