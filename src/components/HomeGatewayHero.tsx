'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowRight,
  BookOpen,
  ChevronDown,
  Heart,
  History,
  KeyRound,
  LayoutGrid,
} from 'lucide-react';
import {
  inferModeFromLens,
  WORKSPACE_MODES,
  type ModeStarterPrompt,
} from '@/lib/modes';
import { detectOsintTarget } from '@/lib/osintDetect';
import { DEFAULT_ENABLED_SOURCES } from '@/lib/sourcesMeta';
import {
  loadSettings,
  loadWorkspaceMode,
  saveWorkspaceMode,
} from '@/lib/workspacePrefs';
import { loadBoardSnapshot } from '@/lib/workspaceSync';
import type { SponsorConfig } from '@/lib/supportConfig';
import type { SourceId, WorkspaceModeId } from '@/types/search';
import { DossierSearchGateway } from './DossierSearchGateway';

interface HomeGatewayHeroProps {
  sponsor: SponsorConfig | null;
}

interface SavedBoardSummary {
  label: string;
  hopCount: number;
}

export function HomeGatewayHero({ sponsor }: HomeGatewayHeroProps) {
  const router = useRouter();
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const [workspaceMode, setWorkspaceMode] = useState<WorkspaceModeId>('osint');
  const [prompt, setPrompt] = useState('');
  const [navigating, setNavigating] = useState(false);
  const [enabledSources, setEnabledSources] = useState<
    Record<SourceId, boolean>
  >(DEFAULT_ENABLED_SOURCES);
  const [aiReady, setAiReady] = useState(false);
  const [savedBoard, setSavedBoard] = useState<SavedBoardSummary | null>(null);

  // Hydrate saved preferences & active board summary client-side
  useEffect(() => {
    const savedMode = loadWorkspaceMode();
    if (savedMode) setWorkspaceMode(savedMode);

    const settings = loadSettings();
    if (settings) {
      setEnabledSources(settings.enabledSources);
      setAiReady(Boolean(settings.nanogptApiKey.trim()));
    }

    const snap = loadBoardSnapshot();
    if (snap && snap.trail.length > 0) {
      const latest =
        snap.trail[snap.activeStepIndex] ?? snap.trail[snap.trail.length - 1];
      if (latest?.prompt) {
        setSavedBoard({
          label: latest.label || latest.prompt,
          hopCount: snap.trail.length,
        });
      }
    }
  }, []);

  // '/' keyboard shortcut to focus search
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = document.activeElement?.tagName;
      const inInput = tag === 'INPUT' || tag === 'TEXTAREA';
      if (e.key === '/' && !inInput && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const activeModeConfig = WORKSPACE_MODES[workspaceMode];
  const lens = activeModeConfig.defaultLens;
  const detectedOsintTarget = useMemo(
    () => detectOsintTarget(prompt),
    [prompt],
  );

  const handleSelectWorkspaceMode = (nextMode: WorkspaceModeId) => {
    setWorkspaceMode(nextMode);
    saveWorkspaceMode(nextMode);
  };

  const launchSweep = (queryText: string, targetMode: WorkspaceModeId) => {
    const clean = queryText.trim();
    if (!clean || navigating) return;
    setNavigating(true);
    saveWorkspaceMode(targetMode);
    const params = new URLSearchParams({
      q: clean,
      mode: targetMode,
    });
    router.push(`/app?${params.toString()}`);
  };

  const handleSelectStarter = (item: ModeStarterPrompt) => {
    const starterMode = inferModeFromLens(item.lens);
    setPrompt(item.prompt);
    launchSweep(item.prompt, starterMode);
  };

  const resumeSlot = savedBoard ? (
    <div className="animate-fade-up pt-1" style={{ animationDelay: '120ms' }}>
      <Link
        href="/app"
        className="group inline-flex max-w-full items-center gap-2 rounded-md border border-[#22222B] bg-[#0A0A0D]/90 px-3 py-1.5 text-[11.5px] text-[#A1A1AA] transition hover:border-tier-primary-dark/45 hover:bg-[#101016] hover:text-ink-50"
      >
        <History className="h-3.5 w-3.5 shrink-0 text-tier-primary-dark" />
        <span className="font-mono text-[10px] uppercase tracking-wider text-[#6E6E7A]">
          Resume
        </span>
        <span className="max-w-[200px] truncate font-medium text-ink-200 sm:max-w-[280px]">
          {savedBoard.label}
        </span>
        {savedBoard.hopCount > 1 && (
          <span className="font-mono text-[10px] text-[#6E6E7A]">
            · {savedBoard.hopCount} hops
          </span>
        )}
        <ArrowRight className="h-3 w-3 shrink-0 text-[#6E6E7A] transition group-hover:translate-x-0.5 group-hover:text-tier-primary-dark" />
      </Link>
    </div>
  ) : null;

  return (
    <section className="relative flex min-h-[100svh] flex-col justify-between overflow-x-clip border-b border-[#1A1A21] bg-[#050507]">
      {/* Architectural 64px hairline grid + subtle teal top vignette */}
      <div
        aria-hidden="true"
        className="bg-dossier-grid pointer-events-none absolute inset-0 z-0"
      />
      <div
        aria-hidden="true"
        className="bg-dossier-vignette pointer-events-none absolute inset-0 z-0"
      />

      {/* Minimal Floating Top-Right Icon Bar (no competing top-left logo) */}
      <header className="relative z-20 flex items-center justify-end px-4 pt-3.5 sm:px-5">
        <nav
          aria-label="Workspace utilities"
          className="inline-flex items-center gap-0.5 rounded-md border border-[#24242B] bg-[#0B0B0D]/85 p-[3px] text-[#8A8A95] backdrop-blur-md"
        >
          <a
            href="#walkthrough"
            aria-label="Walkthrough & Guide"
            className="group/tip relative inline-flex h-7 w-[30px] items-center justify-center rounded transition hover:bg-white/[0.06] hover:text-ink-50"
          >
            <BookOpen className="h-3.5 w-3.5" />
            <span className="pointer-events-none absolute right-0 top-[calc(100%+8px)] z-50 hidden -translate-y-1 whitespace-nowrap rounded border border-[#2A2A33] bg-[#0A0A0D]/95 px-2 py-1 font-mono text-[10px] text-ink-100 opacity-0 shadow-xl transition duration-150 group-hover/tip:translate-y-0 group-hover/tip:opacity-100 sm:block">
              Walkthrough &amp; Guide
            </span>
          </a>

          <Link
            href="/app?support=1"
            aria-label="Support Kestrel"
            className="group/tip relative inline-flex h-7 w-[30px] items-center justify-center rounded transition hover:bg-white/[0.06] hover:text-ink-50"
          >
            <Heart className="h-3.5 w-3.5" />
            <span className="pointer-events-none absolute right-0 top-[calc(100%+8px)] z-50 hidden -translate-y-1 whitespace-nowrap rounded border border-[#2A2A33] bg-[#0A0A0D]/95 px-2 py-1 font-mono text-[10px] text-ink-100 opacity-0 shadow-xl transition duration-150 group-hover/tip:translate-y-0 group-hover/tip:opacity-100 sm:block">
              Support Kestrel
            </span>
          </Link>

          <Link
            href="/app?keys=1"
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
          </Link>

          <span
            aria-hidden="true"
            className="mx-0.5 h-3.5 w-px bg-[#22222A]"
          />

          <Link
            href="/app"
            aria-label="Open Empty Board"
            className="group/tip relative inline-flex h-7 w-[30px] items-center justify-center rounded text-tier-primary-dark/90 transition hover:bg-tier-primary-dark/10 hover:text-tier-primary-dark"
          >
            <LayoutGrid className="h-3.5 w-3.5" />
            <span className="pointer-events-none absolute right-0 top-[calc(100%+8px)] z-50 hidden -translate-y-1 whitespace-nowrap rounded border border-[#2A2A33] bg-[#0A0A0D]/95 px-2 py-1 font-mono text-[10px] text-ink-100 opacity-0 shadow-xl transition duration-150 group-hover/tip:translate-y-0 group-hover/tip:opacity-100 sm:block">
              Open Workbench (/app)
            </span>
          </Link>
        </nav>
      </header>

      {/* Centered Intelligence Dossier Search Gateway */}
      <div className="relative z-10 flex flex-1 items-center justify-center px-4 py-10 sm:px-6">
        <DossierSearchGateway
          prompt={prompt}
          onPromptChange={setPrompt}
          workspaceMode={workspaceMode}
          onSelectWorkspaceMode={handleSelectWorkspaceMode}
          activeModeConfig={activeModeConfig}
          lens={lens}
          detectedOsintTarget={detectedOsintTarget}
          enabledSources={enabledSources}
          loading={navigating}
          searchInputRef={searchInputRef}
          onSubmit={(q) => launchSweep(q, workspaceMode)}
          onSelectStarter={handleSelectStarter}
          sponsor={sponsor}
          resumeSlot={resumeSlot}
        />
      </div>

      {/* Whisper-Quiet Scroll Cue to Informational Sections Below */}
      <div className="relative z-10 flex justify-center pb-5 pt-2">
        <a
          href="#walkthrough"
          className="group inline-flex items-center gap-2 rounded-md px-3 py-1.5 font-mono text-[10.5px] tracking-wide text-[#6B6B76] transition hover:text-ink-200"
        >
          <span>How Kestrel works · 25 sources · FAQ</span>
          <ChevronDown className="h-3.5 w-3.5 text-tier-primary-dark/70 transition group-hover:translate-y-0.5 group-hover:text-tier-primary-dark" />
        </a>
      </div>
    </section>
  );
}
