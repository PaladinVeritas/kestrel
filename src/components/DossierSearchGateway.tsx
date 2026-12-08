'use client';

import React, { useEffect, useMemo, useState } from 'react';
import type { ReactNode, RefObject } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  AtSign,
  BookOpen,
  Building2,
  CornerDownLeft,
  FileText,
  Globe,
  History,
  Info,
  Landmark,
  Loader2,
  Radar,
  ScrollText,
  X,
} from 'lucide-react';
import {
  WORKSPACE_MODE_ORDER,
  WORKSPACE_MODES,
  type ModeStarterPrompt,
  type WorkspaceModeConfig,
} from '@/lib/modes';
import {
  ALL_SOURCES,
  DEFAULT_ENABLED_SOURCES,
  sourceRunsInLens,
} from '@/lib/sourcesMeta';
import { TIER_DARK } from '@/lib/palette';
import { sanitizeExternalUrl } from '@/lib/security';
import type { OsintTarget } from '@/lib/osintDetect';
import type { SponsorConfig } from '@/lib/supportConfig';
import type {
  SearchLens,
  SourceId,
  SourceTier,
  WorkspaceModeId,
} from '@/types/search';
import { KestrelMark } from './KestrelMark';
import { OSINT_KIND_LABEL, OsintTargetIcon } from './OsintTargetIcon';
import { MODE_ICON } from './boardIcons';

const MODE_SHORT_CHIP: Record<WorkspaceModeId, string> = {
  general: 'General',
  osint: 'OSINT',
  foia: 'FOIA',
  forensics: 'Archive',
};

const TIER_ORDER: SourceTier[] = [
  'primary',
  'archive',
  'scholarship',
  'community',
  'open_web',
];

function getStarterIcon(
  tag: string,
): React.ComponentType<{ className?: string }> {
  const t = tag.toLowerCase();
  if (t.includes('handle')) return AtSign;
  if (t.includes('recon')) return Radar;
  if (t.includes('domain') || t.includes('early web')) return Globe;
  if (t.includes('wayback')) return History;
  if (t.includes('rare text')) return BookOpen;
  if (t.includes('manuscript') || t.includes('federal')) return ScrollText;
  if (t.includes('filings')) return Landmark;
  if (t.includes('foia') || t.includes('document')) return FileText;
  if (t.includes('org') || t.includes('lei') || t.includes('990')) return Building2;
  return Globe;
}

export interface DossierSearchGatewayProps {
  prompt: string;
  onPromptChange: (value: string) => void;
  workspaceMode: WorkspaceModeId;
  onSelectWorkspaceMode: (mode: WorkspaceModeId) => void;
  activeModeConfig: WorkspaceModeConfig;
  lens: SearchLens;
  detectedOsintTarget: OsintTarget | null;
  enabledSources?: Record<SourceId, boolean>;
  loading?: boolean;
  errorMsg?: string;
  searchInputRef?: RefObject<HTMLInputElement | null>;
  onSubmit: (query: string) => void;
  onSelectStarter: (starter: ModeStarterPrompt) => void;
  sponsor?: SponsorConfig | null;
  resumeSlot?: ReactNode;
}

export function DossierSearchGateway({
  prompt,
  onPromptChange,
  workspaceMode,
  onSelectWorkspaceMode,
  activeModeConfig,
  lens,
  detectedOsintTarget,
  enabledSources = DEFAULT_ENABLED_SOURCES,
  loading = false,
  errorMsg = '',
  searchInputRef,
  onSubmit,
  onSelectStarter,
  sponsor,
  resumeSlot,
}: DossierSearchGatewayProps) {
  const [sourcesOpen, setSourcesOpen] = useState(false);

  // Close source inspector on Escape
  useEffect(() => {
    if (!sourcesOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSourcesOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [sourcesOpen]);

  // Live active sources for the currently selected mode (+ any auto-triggered target tools)
  const { activeSources, boostedIds, activeTiers } = useMemo(() => {
    const active = ALL_SOURCES.filter(
      (meta) =>
        enabledSources[meta.id] !== false &&
        sourceRunsInLens(meta, lens, detectedOsintTarget),
    );
    const boosted = new Set<SourceId>();
    if (detectedOsintTarget) {
      for (const meta of active) {
        if (meta.triggers?.includes(detectedOsintTarget.kind)) {
          boosted.add(meta.id);
        }
      }
    }
    const tiersPresent = TIER_ORDER.filter((tier) =>
      active.some((s) => s.tier === tier),
    );
    return {
      activeSources: active,
      boostedIds: boosted,
      activeTiers: tiersPresent,
    };
  }, [enabledSources, lens, detectedOsintTarget]);

  // Precomputed per-mode summaries for hover tooltips
  const modeSummaries = useMemo(() => {
    const map = {} as Record<
      WorkspaceModeId,
      { count: number; preview: string }
    >;
    for (const mid of WORKSPACE_MODE_ORDER) {
      const modeLens = WORKSPACE_MODES[mid].defaultLens;
      const list = ALL_SOURCES.filter(
        (meta) =>
          enabledSources[meta.id] !== false &&
          sourceRunsInLens(meta, modeLens, null),
      );
      const topNames = list.slice(0, 5).map((s) => s.name);
      const overflow = list.length > 5 ? ` · +${list.length - 5}` : '';
      map[mid] = {
        count: list.length,
        preview: `${topNames.join(' · ')}${overflow}`,
      };
    }
    return map;
  }, [enabledSources]);

  const safeSponsorUrl = sponsor ? sanitizeExternalUrl(sponsor.url) : '';

  const osintAutoNote =
    detectedOsintTarget?.kind === 'domain'
      ? '+ RDAP · DNS · CT · Wayback'
      : detectedOsintTarget?.kind === 'handle'
        ? '+ GitHub · Bluesky · Mastodon · Keybase'
        : '+ Web & social profile dorks';

  return (
    <div className="relative flex w-full max-w-[636px] flex-col items-center gap-5">
      {/* Stacked Framed Brand Lockup */}
      <div className="animate-fade-up flex flex-col items-center text-center">
        <div className="dossier-emblem-frame mb-3.5 flex h-[46px] w-[46px] items-center justify-center rounded-lg border border-[#26262E] bg-[#0A0A0D]">
          <KestrelMark className="h-[26px] w-[26px]" />
        </div>
        <h1 className="pl-[0.36em] font-mono text-[14.5px] font-bold tracking-[0.36em] text-ink-50">
          KESTREL
        </h1>
        <div
          aria-hidden="true"
          className="my-2.5 h-px w-36 bg-gradient-to-r from-transparent via-tier-primary-dark/55 to-transparent"
        />
        <p className="max-w-md text-[13px] leading-relaxed text-[#898994]">
          {activeModeConfig.tagline}
        </p>
      </div>

      {/* Precision Search Bar + Icon Mode Strip + Live Source Telemetry */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (prompt.trim()) onSubmit(prompt);
        }}
        className="animate-fade-up flex w-full flex-col gap-2.5"
        style={{ animationDelay: '45ms' }}
      >
        <div className="group flex items-center gap-2.5 rounded-md border border-[#27272F] bg-[#0A0A0D] py-1.5 pl-3.5 pr-1.5 transition focus-within:border-tier-primary-dark/60 focus-within:ring-1 focus-within:ring-tier-primary-dark/20">
          <span
            aria-hidden="true"
            className="select-none font-mono text-[13px] font-semibold text-tier-primary-dark"
          >
            &gt;
          </span>
          <input
            ref={searchInputRef}
            type="text"
            value={prompt}
            onChange={(e) => onPromptChange(e.target.value)}
            placeholder={activeModeConfig.searchPlaceholder}
            autoComplete="off"
            className="min-w-0 flex-1 bg-transparent py-2 text-base text-ink-100 placeholder:text-[#63636D] focus:outline-none sm:text-sm"
          />
          {prompt ? (
            <button
              type="button"
              onClick={() => {
                onPromptChange('');
                searchInputRef?.current?.focus();
              }}
              className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded text-ink-500 transition hover:bg-white/5 hover:text-ink-200"
              aria-label="Clear search"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          ) : (
            <kbd className="pointer-events-none hidden shrink-0 select-none rounded border border-[#26262C] bg-[#070709] px-1.5 py-1 font-mono text-[10px] leading-none text-ink-500 sm:inline-block">
              /
            </kbd>
          )}
          <button
            type="submit"
            disabled={loading || !prompt.trim()}
            aria-label="Run investigative sweep"
            title="Run sweep (Enter)"
            className="inline-flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded border border-tier-primary-dark/45 bg-tier-primary-dark/12 text-tier-primary-dark transition hover:bg-tier-primary-dark hover:text-[#050507] disabled:cursor-not-allowed disabled:opacity-30"
          >
            {loading ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <CornerDownLeft className="h-3.5 w-3.5" />
            )}
          </button>
        </div>

        {/* Mode Segmented Icon Bar + Live Source Count Pill */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div
            role="tablist"
            aria-label="Workspace search modes"
            className="inline-flex items-center rounded-md border border-[#1E1E25] bg-[#08080B]"
          >
            {WORKSPACE_MODE_ORDER.map((mid, idx) => {
              const cfg = WORKSPACE_MODES[mid];
              const Icon = MODE_ICON[mid];
              const active = workspaceMode === mid;
              const summary = modeSummaries[mid];
              return (
                <button
                  key={mid}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  aria-label={cfg.label}
                  onClick={() => onSelectWorkspaceMode(mid)}
                  className={`group/tip relative inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11.5px] font-medium transition sm:px-3 ${
                    idx < WORKSPACE_MODE_ORDER.length - 1
                      ? 'border-r border-[#1B1B22]'
                      : ''
                  } ${
                    active
                      ? 'bg-[#111116] text-ink-50'
                      : 'text-[#7D7D88] hover:bg-white/[0.02] hover:text-ink-200'
                  }`}
                >
                  <Icon
                    className={`h-3.5 w-3.5 shrink-0 ${
                      active ? 'text-tier-primary-dark' : ''
                    }`}
                  />
                  <span className="hidden sm:inline">
                    {MODE_SHORT_CHIP[mid]}
                  </span>
                  {active && (
                    <span
                      aria-hidden="true"
                      className="absolute inset-x-0 bottom-0 h-[2px] bg-tier-primary-dark"
                    />
                  )}
                  {/* Rich Hover Tooltip */}
                  <span
                    role="tooltip"
                    className="pointer-events-none absolute bottom-[calc(100%+9px)] left-1/2 z-50 hidden w-60 -translate-x-1/2 translate-y-1 rounded-lg border border-[#2A2A33] bg-[#0A0A0D]/95 p-2.5 text-left opacity-0 shadow-2xl backdrop-blur-md transition duration-150 group-hover/tip:translate-y-0 group-hover/tip:opacity-100 group-focus-visible/tip:translate-y-0 group-focus-visible/tip:opacity-100 sm:block"
                  >
                    <span className="mb-1 flex items-center justify-between gap-2">
                      <span className="text-[11.5px] font-semibold text-ink-50">
                        {cfg.label}
                      </span>
                      <span className="font-mono text-[10px] text-tier-primary-dark">
                        {summary.count} sources
                      </span>
                    </span>
                    <span className="block text-[11px] font-normal leading-snug text-[#9A9AA4]">
                      {cfg.tagline}
                    </span>
                    <span className="mt-1.5 block border-t border-[#1E1E25] pt-1.5 font-mono text-[9.5px] font-normal leading-relaxed text-[#747480]">
                      {summary.preview}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => setSourcesOpen((prev) => !prev)}
            aria-expanded={sourcesOpen}
            title="Inspect active public sources for this mode"
            className={`inline-flex items-center gap-2 rounded-md border px-2.5 py-1.5 font-mono text-[10.5px] transition ${
              sourcesOpen
                ? 'border-tier-primary-dark/45 bg-[#101015] text-ink-50'
                : 'border-[#1E1E25] bg-[#08080B] text-[#8E8E9A] hover:border-tier-primary-dark/40 hover:text-ink-50'
            }`}
          >
            <span className="inline-flex items-center gap-1" aria-hidden="true">
              {activeTiers.map((tier) => (
                <span
                  key={tier}
                  className="h-[5px] w-[5px] rounded-full"
                  style={{ backgroundColor: TIER_DARK[tier] }}
                />
              ))}
            </span>
            <span>{activeSources.length} sources</span>
            <Info className="h-3 w-3 opacity-80" />
          </button>
        </div>

        {/* Live OSINT Target Detection Banner */}
        {detectedOsintTarget && (
          <div className="animate-fade-up flex flex-wrap items-center justify-between gap-2 rounded-md border border-[#23232A] bg-[#0B0B0E] px-3 py-2 text-xs text-ink-100">
            <div className="flex min-w-0 items-center gap-2">
              <OsintTargetIcon
                kind={detectedOsintTarget.kind}
                className="h-3.5 w-3.5 shrink-0 text-tier-primary-dark"
              />
              <span className="truncate">
                <strong className="font-semibold">
                  {OSINT_KIND_LABEL[detectedOsintTarget.kind]}
                </strong>
                <span className="text-[#6E6E78]"> · </span>
                <span className="font-mono text-[11.5px] text-ink-50">
                  {detectedOsintTarget.kind === 'handle'
                    ? `@${detectedOsintTarget.value}`
                    : detectedOsintTarget.value}
                </span>
                {detectedOsintTarget.kind === 'person' &&
                  detectedOsintTarget.asciiValue && (
                    <span className="ml-1 font-mono text-[11px] text-ink-400">
                      ({detectedOsintTarget.asciiValue})
                    </span>
                  )}
              </span>
            </div>
            {lens !== 'osint' ? (
              <button
                type="button"
                onClick={() => onSelectWorkspaceMode('osint')}
                className="inline-flex items-center gap-1 rounded border border-tier-primary-dark/35 bg-tier-primary-dark/10 px-2 py-0.5 font-mono text-[10.5px] font-medium text-tier-primary-dark transition hover:border-tier-primary-dark/60 hover:bg-tier-primary-dark/20"
              >
                <Radar className="h-3 w-3" />
                OSINT
              </button>
            ) : (
              <span className="font-mono text-[10px] text-[#7D7D88]">
                {osintAutoNote}
              </span>
            )}
          </div>
        )}

        {/* Expandable Active Sources Panel */}
        {sourcesOpen && (
          <div
            role="region"
            aria-label="Active public sources"
            className="animate-fade-up rounded-md border border-[#22222A] bg-[#0B0B0E]/95 p-3"
          >
            <div className="mb-2 flex items-center justify-between gap-2 text-[11px] text-[#9A9AA4]">
              <span>
                <strong className="font-semibold text-ink-50">
                  {activeModeConfig.label}
                </strong>
                {' · '}
                {activeSources.length} public sources ready
              </span>
              <button
                type="button"
                onClick={() => setSourcesOpen(false)}
                aria-label="Close source list"
                className="inline-flex h-5 w-5 items-center justify-center rounded text-ink-500 transition hover:bg-white/5 hover:text-ink-200"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {activeSources.map((src) => {
                const isBoosted = boostedIds.has(src.id);
                return (
                  <span
                    key={src.id}
                    title={src.shortDesc}
                    className={`inline-flex items-center gap-1.5 rounded border px-2 py-0.5 font-mono text-[10px] ${
                      isBoosted
                        ? 'border-tier-primary-dark/45 bg-tier-primary-dark/10 text-tier-primary-dark'
                        : 'border-[#1E1E26] bg-[#08080B] text-[#C8C8D2]'
                    }`}
                  >
                    <span
                      className="h-1.5 w-1.5 rounded-full"
                      style={{ backgroundColor: TIER_DARK[src.tier] }}
                    />
                    {isBoosted ? `+ ${src.name}` : src.name}
                  </span>
                );
              })}
            </div>
          </div>
        )}
      </form>

      {/* Error Message */}
      {errorMsg && (
        <div className="flex w-full items-center gap-2 rounded-md border border-danger-dark/45 bg-[#0B0B0E] px-3.5 py-2.5 text-xs text-ink-50">
          <AlertTriangle className="h-4 w-4 shrink-0 text-danger-dark" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* 2x2 Icon-Led Starter Dossier Grid */}
      <div
        className="animate-fade-up grid w-full grid-cols-1 gap-2 sm:grid-cols-2"
        style={{ animationDelay: '90ms' }}
      >
        {activeModeConfig.starterPrompts.map((item) => {
          const Icon = getStarterIcon(item.tag);
          return (
            <button
              key={item.title}
              type="button"
              title={`${item.tag} — ${item.title}`}
              onClick={() => onSelectStarter(item)}
              className="group/item relative flex items-center justify-between gap-2.5 rounded-md border border-[#1C1C23] bg-[#0A0A0D]/75 px-3 py-2.5 text-left transition hover:border-[#34343F] hover:bg-[#111116]"
            >
              <span className="flex min-w-0 items-center gap-2.5">
                <Icon className="h-3.5 w-3.5 shrink-0 text-[#6B6B76] transition group-hover/item:text-tier-primary-dark" />
                <span className="truncate text-[12.5px] font-medium text-[#DCDCE2] transition group-hover/item:text-ink-50">
                  {item.title}
                </span>
              </span>
              <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-[#4B4B55] transition group-hover/item:-translate-y-0.5 group-hover/item:translate-x-0.5 group-hover/item:text-tier-primary-dark" />
              {/* Whisper-quiet hover hint */}
              <span
                role="tooltip"
                className="pointer-events-none absolute left-1/2 top-[calc(100%+7px)] z-40 hidden -translate-x-1/2 -translate-y-1 whitespace-nowrap rounded border border-[#2A2A33] bg-[#0A0A0D]/95 px-2 py-1 font-mono text-[10px] text-[#B8B8C4] opacity-0 shadow-xl backdrop-blur-md transition duration-150 group-hover/item:translate-y-0 group-hover/item:opacity-100 sm:block"
              >
                {item.tag}
              </span>
            </button>
          );
        })}
      </div>

      {/* Optional Returning-Session Resume Slot (used on /) */}
      {resumeSlot}

      {/* Optional Ethical Sponsor Pill */}
      {sponsor && safeSponsorUrl && (
        <div className="pt-1 text-center">
          <a
            href={safeSponsorUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 rounded-md border border-[#1E1E25] bg-[#0A0A0D]/80 px-3 py-1 text-[11px] text-[#8E8E9A] transition hover:border-[#34343F] hover:text-ink-100"
          >
            <span className="font-mono text-[9px] uppercase tracking-wider text-tier-primary-dark">
              {sponsor.badge || 'Partner'}
            </span>
            <span className="font-medium text-ink-200">{sponsor.name}</span>
            <span className="hidden opacity-75 sm:inline">
              — {sponsor.tagline}
            </span>
          </a>
        </div>
      )}
    </div>
  );
}
