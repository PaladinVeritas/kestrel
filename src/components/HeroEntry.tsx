'use client';

import type { Dispatch, RefObject, SetStateAction } from 'react';
import { AlertTriangle, FileSearch, Search, X } from 'lucide-react';
import { WORKSPACE_MODE_ORDER, WORKSPACE_MODES } from '@/lib/modes';
import { sanitizeExternalUrl } from '@/lib/security';
import type { SearchLens, WorkspaceModeId } from '@/types/search';
import type { PublicSupportConfig } from '@/lib/supportConfig';
import type { WorkspaceModeConfig } from '@/lib/modes';
import type { OsintTarget } from '@/lib/osintDetect';
import { OSINT_KIND_LABEL, OsintTargetIcon } from './OsintTargetIcon';

export interface HeroEntryProps {
  loading: boolean;
  activeModeConfig: WorkspaceModeConfig;
  executeSearchBoard: (queryText: string, chosenLens?: SearchLens, options?: { mode?: "branch" | "new" | undefined; parentStepId?: string | undefined; spawnedFromNodeId?: string | undefined; spawnedFromLabel?: string | undefined; trailLabel?: string | undefined; } | undefined) => Promise<void>;
  prompt: string;
  lens: SearchLens;
  searchInputRef: RefObject<HTMLInputElement | null>;
  setPrompt: Dispatch<SetStateAction<string>>;
  detectedOsintTarget: OsintTarget | null;
  handleSelectWorkspaceMode: (nextMode: WorkspaceModeId) => void;
  workspaceMode: WorkspaceModeId;
  errorMsg: string;
  supportConfig: PublicSupportConfig | null;
}

export function HeroEntry({
  loading,
  activeModeConfig,
  executeSearchBoard,
  prompt,
  lens,
  searchInputRef,
  setPrompt,
  detectedOsintTarget,
  handleSelectWorkspaceMode,
  workspaceMode,
  errorMsg,
  supportConfig,
}: HeroEntryProps) {
  return (
    <>
      {(
        <div
          className={`pointer-events-auto absolute inset-0 z-10 flex items-start justify-center overflow-y-auto px-4 pb-10 pt-20 sm:items-center sm:px-6 sm:py-16 bg-ink-950 md:bg-transparent`}
        >
          <div
            aria-hidden="true"
            className="welcome-glow-layer pointer-events-none absolute inset-0 hidden md:block"
          />
          <div className="relative w-full max-w-2xl space-y-6">
            <div className="animate-fade-up text-center">
              <h1 className="text-2xl font-semibold tracking-tight sm:text-4xl">
                Search beyond the{' '}
                <span className="bg-gradient-to-r from-tier-primary-dark to-ok-dark bg-clip-text text-transparent">
                  front page.
                </span>
              </h1>
              <p
                className={`mx-auto mt-2 max-w-lg text-xs sm:text-sm text-ink-400`}
              >
                {activeModeConfig.tagline}
              </p>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void executeSearchBoard(prompt, lens, { mode: 'new' });
              }}
              className="animate-fade-up space-y-3"
              style={{ animationDelay: '50ms' }}
            >
              <div className="relative flex items-center rounded-xl">
                <Search className="pointer-events-none absolute left-3.5 h-4 w-4 text-ink-500 sm:left-4" />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  placeholder={activeModeConfig.searchPlaceholder}
                  className={`w-full rounded-xl border py-3 pl-10 pr-24 text-base shadow-sm focus:border-accent/70 focus:outline-none focus:ring-1 focus:ring-accent/30 sm:py-3.5 sm:pl-11 sm:pr-28 sm:text-sm border-ink-line bg-ink-900 text-ink-100 placeholder:text-ink-500`}
                />
                {prompt ? (
                  <button
                    type="button"
                    onClick={() => setPrompt('')}
                    className="absolute right-16 rounded p-1 text-ink-500 hover:text-ink-300 sm:right-24"
                    aria-label="Clear search"
                  >
                    <X className="h-4 w-4" />
                  </button>
                ) : (
                  <kbd
                    className={`pointer-events-none absolute right-24 hidden rounded border px-1.5 py-0.5 font-mono text-[10px] sm:inline-block border-ink-line bg-ink-950 text-ink-500`}
                  >
                    /
                  </kbd>
                )}
                <button
                  type="submit"
                  disabled={loading || !prompt.trim()}
                  className="absolute right-2 inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-tier-primary-dark to-ok-dark px-3 py-2 text-xs font-semibold text-ink-950 transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40 sm:px-3.5"
                >
                  <FileSearch className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Search</span>
                  <span className="sm:hidden">Go</span>
                </button>
              </div>

              {detectedOsintTarget && (
                <div
                  className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs border-ink-line bg-ink-900 text-ink-100`}
                >
                  <div className="flex items-center gap-2">
                    <OsintTargetIcon
                      kind={detectedOsintTarget.kind}
                      className="h-3.5 w-3.5 shrink-0 text-ink-200"
                    />
                    <span>
                      <strong className="font-semibold">
                        {OSINT_KIND_LABEL[detectedOsintTarget.kind]}
                      </strong>
                      {' · '}
                      <span className="font-mono">
                        {detectedOsintTarget.kind === 'handle'
                          ? `@${detectedOsintTarget.value}`
                          : detectedOsintTarget.value}
                      </span>
                      {detectedOsintTarget.kind === 'person' &&
                        detectedOsintTarget.asciiValue && (
                          <span
                            className={`ml-1 font-mono text-[11px] text-ink-300`}
                          >
                            ({detectedOsintTarget.asciiValue})
                          </span>
                        )}
                    </span>
                  </div>
                  {lens !== 'osint' && (
                    <button
                      type="button"
                      onClick={() => handleSelectWorkspaceMode('osint')}
                      className={`rounded-md border px-2 py-0.5 font-mono text-[10px] font-medium transition border-ink-200/50 bg-ink-950 text-ink-200 hover:bg-ink-900`}
                    >
                      OSINT &amp; Recon mode
                    </button>
                  )}
                </div>
              )}

              <div className="flex w-full flex-nowrap items-center justify-start gap-1.5 overflow-x-auto no-scrollbar pb-0.5 sm:flex-wrap sm:justify-center sm:overflow-visible">
                {WORKSPACE_MODE_ORDER.map((mid) => {
                  const cfg = WORKSPACE_MODES[mid];
                  const active = workspaceMode === mid;
                  return (
                    <button
                      key={mid}
                      type="button"
                      title={cfg.tagline}
                      onClick={() => handleSelectWorkspaceMode(mid)}
                      className={`shrink-0 whitespace-nowrap rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                        active
                          ? 'border-accent/60 bg-accent/10 text-ink-50'
                          : 'border-ink-line bg-ink-900 text-ink-400 hover:border-ink-600 hover:text-ink-200'
                      }`}
                    >
                      {cfg.label}
                    </button>
                  );
                })}
              </div>
            </form>

            {errorMsg && (
              <div
                className={`flex items-center gap-2 rounded-xl border px-4 py-3 text-xs border-danger-dark/45 bg-ink-900 text-ink-50`}
              >
                <AlertTriangle className="h-4 w-4 shrink-0 text-danger-dark" />
                <span>{errorMsg}</span>
              </div>
            )}

            <div
              className="animate-fade-up flex flex-wrap justify-center gap-1.5"
              style={{ animationDelay: '100ms' }}
            >
              {activeModeConfig.starterPrompts.map((item) => (
                <button
                  key={item.title}
                  type="button"
                  onClick={() =>
                    void executeSearchBoard(item.prompt, item.lens, {
                      mode: 'new',
                      trailLabel: item.title,
                    })
                  }
                  className={`group inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs transition hover:border-ink-600 border-ink-line bg-ink-900/70 text-ink-200 hover:bg-ink-850`}
                >
                  <span
                    className={`font-mono text-[10px] uppercase text-ink-500`}
                  >
                    {item.tag}
                  </span>
                  <span className="font-medium">{item.title}</span>
                </button>
              ))}
            </div>

            {supportConfig?.sponsor &&
              sanitizeExternalUrl(supportConfig.sponsor.url) && (
                <div className="pt-2 text-center">
                  <a
                    href={sanitizeExternalUrl(supportConfig.sponsor.url)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-[11px] transition border-ink-line bg-ink-900 text-ink-400 hover:border-ink-50/50 hover:text-ink-200`}
                  >
                    <span className="font-mono text-[9px] uppercase tracking-wider text-ink-50">
                      {supportConfig.sponsor.badge || 'Partner'}
                    </span>
                    <span className="font-medium text-ink-200">
                      {supportConfig.sponsor.name}
                    </span>
                    <span className="hidden sm:inline opacity-75">
                      — {supportConfig.sponsor.tagline}
                    </span>
                  </a>
                </div>
              )}
          </div>
        </div>
      )}
    </>
  );
}
