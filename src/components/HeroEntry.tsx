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
  isPaper: boolean;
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
  isPaper,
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
          className={`pointer-events-auto absolute inset-0 z-10 flex items-start justify-center overflow-y-auto px-4 pb-10 pt-20 sm:items-center sm:px-6 sm:py-16 ${
            isPaper ? 'bg-[#f4f3ee] md:bg-transparent' : 'bg-obsidian md:bg-transparent'
          }`}
        >
          <div className="w-full max-w-2xl space-y-6">
            <div className="animate-fade-up text-center">
              <div className="mx-auto mb-3.5 flex justify-center">
                <img
                  src="/brand/kestrel-mark-256.png"
                  alt="Kestrel"
                  className="h-12 w-12 rounded-xl border border-amberlink/40 bg-obsidian object-cover shadow-[0_0_24px_rgba(217,155,56,0.16)]"
                />
              </div>
              <h1 className="text-2xl font-semibold tracking-tight sm:text-4xl">
                Search beyond the front page.
              </h1>
              <p
                className={`mx-auto mt-2 max-w-lg text-xs sm:text-sm ${
                  isPaper ? 'text-zinc-600' : 'text-zinc-400'
                }`}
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
                <Search className="pointer-events-none absolute left-3.5 h-4 w-4 text-zinc-500 sm:left-4" />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  placeholder={activeModeConfig.searchPlaceholder}
                  className={`w-full rounded-xl border py-3 pl-10 pr-24 text-base shadow-sm focus:border-amberlink/70 focus:outline-none focus:ring-1 focus:ring-amberlink/30 sm:py-3.5 sm:pl-11 sm:pr-28 sm:text-sm ${
                    isPaper
                      ? 'border-stone-300 bg-white text-zinc-900 placeholder:text-zinc-400'
                      : 'border-hairline bg-slatecard text-zinc-100 placeholder:text-zinc-500'
                  }`}
                />
                {prompt ? (
                  <button
                    type="button"
                    onClick={() => setPrompt('')}
                    className="absolute right-16 rounded p-1 text-zinc-500 hover:text-zinc-300 sm:right-24"
                    aria-label="Clear search"
                  >
                    <X className="h-4 w-4" />
                  </button>
                ) : (
                  <kbd
                    className={`pointer-events-none absolute right-24 hidden rounded border px-1.5 py-0.5 font-mono text-[10px] sm:inline-block ${
                      isPaper
                        ? 'border-stone-300 bg-stone-100 text-zinc-500'
                        : 'border-hairline bg-obsidian text-zinc-500'
                    }`}
                  >
                    /
                  </kbd>
                )}
                <button
                  type="submit"
                  disabled={loading || !prompt.trim()}
                  className="absolute right-2 inline-flex items-center gap-1.5 rounded-lg bg-amberlink px-3 py-2 text-xs font-semibold text-obsidian transition hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-50 sm:px-3.5"
                >
                  <FileSearch className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Search</span>
                  <span className="sm:hidden">Go</span>
                </button>
              </div>

              {detectedOsintTarget && (
                <div
                  className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs ${
                    isPaper
                      ? 'border-teal-600/35 bg-teal-50 text-teal-900'
                      : 'border-tealrecord/40 bg-[#0d2224] md:border-tealrecord/35 md:bg-tealrecord/10 text-teal-100'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <OsintTargetIcon
                      kind={detectedOsintTarget.kind}
                      className="h-3.5 w-3.5 shrink-0 text-tealrecord"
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
                            className={`ml-1 font-mono text-[11px] ${
                              isPaper ? 'text-teal-800' : 'text-teal-300'
                            }`}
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
                      className={`rounded-md border px-2 py-0.5 font-mono text-[10px] font-medium transition ${
                        isPaper
                          ? 'border-teal-700/40 bg-white text-teal-900 hover:bg-teal-100'
                          : 'border-tealrecord/50 bg-obsidian text-teal-200 hover:bg-slatecard'
                      }`}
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
                          ? isPaper
                            ? 'border-amberlink bg-amber-100 text-amber-900'
                            : 'border-amberlink/60 bg-[#251f14] text-amber-200'
                          : isPaper
                            ? 'border-stone-300 bg-white text-zinc-600 hover:text-zinc-900'
                            : 'border-hairline bg-slatecard text-zinc-400 hover:border-zinc-600 hover:text-zinc-200'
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
                className={`flex items-center gap-2 rounded-xl border px-4 py-3 text-xs ${
                  isPaper
                    ? 'border-rose-300 bg-rose-50 text-rose-900'
                    : 'border-roselore/45 bg-[#2a1219] text-rose-200'
                }`}
              >
                <AlertTriangle className="h-4 w-4 shrink-0 text-roselore" />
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
                  className={`group inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs transition hover:border-amberlink/55 ${
                    isPaper
                      ? 'border-stone-300 bg-white text-zinc-700 hover:bg-stone-50'
                      : 'border-hairline bg-slatecard text-zinc-300 hover:bg-slateelevated'
                  }`}
                >
                  <span
                    className={`font-mono text-[10px] uppercase ${
                      isPaper ? 'text-amber-700' : 'text-amberlink'
                    }`}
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
                    className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-[11px] transition ${
                      isPaper
                        ? 'border-stone-300 bg-white text-zinc-600 hover:border-amberlink hover:text-zinc-900'
                        : 'border-hairline bg-slatecard text-zinc-400 hover:border-amberlink/50 hover:text-zinc-200'
                    }`}
                  >
                    <span className="font-mono text-[9px] uppercase tracking-wider text-amberlink">
                      {supportConfig.sponsor.badge || 'Partner'}
                    </span>
                    <span className="font-medium text-zinc-200">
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
