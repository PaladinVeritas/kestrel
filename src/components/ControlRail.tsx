'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight,
  BookOpen,
  Check,
  Clock,
  Compass,
  Cpu,
  Download,
  Eye,
  EyeOff,
  FolderOpen,
  GitBranch,
  History,
  KeyRound,
  Layers,
  LayoutGrid,
  Loader2,
  Moon,
  Pin,
  PinOff,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import {
  AiProviderId,
  AppSettings,
  BoardLayoutMode,
  BoardSurfaceTheme,
  CaseFile,
  ExecutionOrigin,
  FreeWebProvider,
  InvestigationResponse,
  NanoGptModelInfo,
  SearchLens,
  SourceId,
  SourceStatus,
  SourceTier,
  SweepSpeedMode,
  TrailStep,
} from '@/types/search';
import type { ReferralUrls } from '@/lib/supportConfig';
import {
  ALL_SOURCES,
  DEFAULT_APP_SETTINGS,
  sourceRunsInLens,
  TIER_META,
} from '@/lib/sourcesMeta';
import { WORKSPACE_MODES, WORKSPACE_MODE_ORDER } from '@/lib/modes';
import {
  AI_PROVIDER_ORDER,
  AI_PROVIDER_PRESETS,
  detectProviderFromKeyPrefix,
  normalizeAiProvider,
} from '@/lib/aiProviders';
import { sanitizeExternalUrl } from '@/lib/security';
import type { RelayInfo } from '@/lib/relay';
import type { CustomSource } from '@/lib/customSources';
import { CustomSourcesPanel } from './CustomSourcesPanel';
import {
  currentOrigin,
  HealthState,
  healthOf,
  HealthStore,
  RELAY_ONLY_SOURCE_IDS,
  SourceHealth,
} from '@/lib/sourceHealth';

export type RailCategory =
  | 'sources'
  | 'engines'
  | 'cases'
  | 'history'
  | 'display';

export interface RailTrigger {
  category: RailCategory;
  pin?: boolean;
  seq: number;
}

interface ControlRailProps {
  // Lens & Sources
  lens: SearchLens;
  onSelectLens: (lens: SearchLens) => void;
  sourceStatuses: SourceStatus[];
  healthStore: HealthStore;
  relayInfo: RelayInfo | null;
  relayChecking: boolean;
  onRecheckRelay: () => void;
  customSources: CustomSource[];
  onChangeCustomSources: (next: CustomSource[]) => void;
  testingConnectors: boolean;
  onTestConnectors: () => void;
  sweepTiming?: InvestigationResponse['timing'];
  filteredOutCount?: number;
  activeSourceFilter: SourceId | 'all';
  onFilterBySource: (sourceId: SourceId) => void;

  // Engine Settings
  settings: AppSettings;
  hasServerCourtListener: boolean;
  hasServerFreeWeb: boolean;
  referrals?: ReferralUrls;
  onSaveSettings: (next: AppSettings) => void;

  // Case Files
  cases: CaseFile[];
  activeCaseId: string;
  onSelectCase: (caseId: string) => void;
  onCreateCase: (name: string) => Promise<void>;
  onSaveNotes: (caseId: string, notes: string) => Promise<void>;
  onRemoveCaseItem: (caseId: string, itemId: string) => Promise<void>;
  onDeleteCase: (caseId: string) => Promise<void>;
  onPivotQuery: (query: string) => void;

  // History & Trail
  trail: TrailStep[];
  activeStepIndex: number;
  onSelectTrailStep: (idx: number) => void;
  recentPrompts: string[];
  onRunPrompt: (query: string) => void;
  onClearHistory: () => void;

  // Display & Board
  ambientMotion: boolean;
  onToggleAmbientMotion: () => void;
  surfaceTheme: BoardSurfaceTheme;
  onChangeSurfaceTheme: (theme: BoardSurfaceTheme) => void;
  layoutMode: BoardLayoutMode;
  onChangeLayoutMode: (mode: BoardLayoutMode) => void;
  onResetCardPositions: () => void;
  dossierOpen: boolean;
  hasBriefReady: boolean;
  onToggleDossier: () => void;

  // External open/mobile controls
  externalTrigger?: RailTrigger | null;
  mobileOpen?: boolean;
  onCloseMobile?: () => void;
}

const FREE_WEB_PROVIDERS: Array<{
  id: FreeWebProvider;
  label: string;
  hint: string;
  signupUrl?: string;
}> = [
  {
    id: 'tavily',
    label: 'Tavily (1,000 searches/mo free — Recommended)',
    hint: 'Clean AI-ready web snippets & forum/blog coverage. Free key at app.tavily.com',
    signupUrl: 'https://app.tavily.com/',
  },
  {
    id: 'brave',
    label: 'Brave Search API (2,000 searches/mo free)',
    hint: 'Independent web index outside Google/Bing. Free tier at api-dashboard.search.brave.com',
    signupUrl: 'https://api-dashboard.search.brave.com/',
  },
  {
    id: 'serper',
    label: 'Serper.dev (2,500 free Google SERP queries)',
    hint: 'Fast Google web index API — best for LinkedIn, Instagram, portfolios & local People OSINT. Key at serper.dev',
    signupUrl: 'https://serper.dev/',
  },
  {
    id: 'none',
    label: 'Use Built-in / Archives Only',
    hint: 'Uses built-in Live Web & archive APIs without a personal web API key.',
  },
];

const TIER_ORDER: SourceTier[] = [
  'primary',
  'community',
  'archive',
  'scholarship',
  'open_web',
];

const RAIL_NAV: Array<{
  id: RailCategory;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'sources', label: 'Sources & Modes', icon: Layers },
  { id: 'engines', label: 'AI & Web Engines', icon: Cpu },
  { id: 'cases', label: 'Case Files', icon: FolderOpen },
  { id: 'history', label: 'Trail & History', icon: History },
  { id: 'display', label: 'Display & Board', icon: SlidersHorizontal },
];

function modeSourceSummary(lens: SearchLens): string {
  const names = ALL_SOURCES.filter((m) => sourceRunsInLens(m, lens, null)).map(
    (m) => m.name,
  );
  const base =
    lens === 'all'
      ? `All ${names.length} sources`
      : `${names.length} sources: ${names.join(', ')}`;
  return `${base} · domain & @handle tools join when detected`;
}

function slugifyCaseName(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
}

const ORIGIN_LABEL: Record<ExecutionOrigin, string> = {
  browser: 'Browser',
  relay: 'Relay',
  server: 'Server',
};

const HEALTH_DOT: Record<HealthState, string> = {
  reliable: 'bg-tealrecord',
  unstable: 'bg-amber-400',
  failing: 'bg-roselore',
  untested: 'bg-zinc-600',
};

function healthTitle(h: SourceHealth, origin: ExecutionOrigin): string {
  const via = ORIGIN_LABEL[origin].toLowerCase();
  if (h.state === 'untested') return `Runs on: ${via}. Not checked yet.`;
  const mins = h.lastRunAt ? Math.round((Date.now() - h.lastRunAt) / 60_000) : 0;
  return [
    `Runs on: ${via}. Answered ${h.answered} of the last ${h.runs} runs.`,
    h.medianMs !== undefined ? `Typical answer: ${h.medianMs} ms.` : '',
    h.timeouts ? `Timed out ${h.timeouts}×.` : '',
    `Last run ${mins < 1 ? 'just now' : `${mins} min ago`}.`,
    h.lastError ? `Last problem: ${h.lastError}` : '',
  ]
    .filter(Boolean)
    .join(' ');
}

function downloadFile(content: string, type: string, filename: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function ControlRail({
  lens,
  onSelectLens,
  sourceStatuses,
  healthStore,
  relayInfo,
  relayChecking,
  onRecheckRelay,
  customSources,
  onChangeCustomSources,
  testingConnectors,
  onTestConnectors,
  sweepTiming,
  filteredOutCount,
  activeSourceFilter,
  onFilterBySource,
  settings,
  hasServerCourtListener,
  hasServerFreeWeb,
  referrals,
  onSaveSettings,
  cases,
  activeCaseId,
  onSelectCase,
  onCreateCase,
  onSaveNotes,
  onRemoveCaseItem,
  onDeleteCase,
  onPivotQuery,
  trail,
  activeStepIndex,
  onSelectTrailStep,
  recentPrompts,
  onRunPrompt,
  onClearHistory,
  ambientMotion,
  onToggleAmbientMotion,
  surfaceTheme,
  onChangeSurfaceTheme,
  layoutMode,
  onChangeLayoutMode,
  onResetCardPositions,
  dossierOpen,
  hasBriefReady,
  onToggleDossier,
  externalTrigger,
  mobileOpen = false,
  onCloseMobile,
}: ControlRailProps) {
  const railContainerRef = useRef<HTMLDivElement>(null);
  const openTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pointerInsideRef = useRef(false);

  const [activeCategory, setActiveCategory] = useState<RailCategory>('sources');
  const [hoverExpanded, setHoverExpanded] = useState(false);
  const [pinned, setPinned] = useState(false);

  // Engine draft state
  const [draft, setDraft] = useState<AppSettings>(settings);
  const [showNanoKey, setShowNanoKey] = useState(false);
  const [showWebKey, setShowWebKey] = useState(false);
  const [customKeysOpen, setCustomKeysOpen] = useState(true);
  const [models, setModels] = useState<NanoGptModelInfo[]>([]);
  const [modelScope, setModelScope] = useState<'subscription' | 'all'>('subscription');
  const [modelFilter, setModelFilter] = useState('');
  const [loadingModels, setLoadingModels] = useState(false);
  const [modelsError, setModelsError] = useState('');
  const [settingsSavedToast, setSettingsSavedToast] = useState(false);

  // Case File state
  const activeCase = cases.find((c) => c.id === activeCaseId) ?? cases[0];
  const [newCaseName, setNewCaseName] = useState('');
  const [notesDraft, setNotesDraft] = useState(activeCase?.notes ?? '');
  const [notesSavedToast, setNotesSavedToast] = useState(false);

  useEffect(() => {
    setDraft(settings);
  }, [settings]);

  useEffect(() => {
    setNotesDraft(activeCase?.notes ?? '');
  }, [activeCase?.id, activeCase?.notes]);

  useEffect(() => {
    if (!externalTrigger) return;
    setActiveCategory(externalTrigger.category);
    if (externalTrigger.pin !== false) {
      setPinned(true);
      setHoverExpanded(true);
    } else {
      setHoverExpanded(true);
    }
  }, [externalTrigger]);

  const isExpanded = pinned || hoverExpanded || mobileOpen;

  const clearTimers = () => {
    if (openTimerRef.current) {
      clearTimeout(openTimerRef.current);
      openTimerRef.current = null;
    }
    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  };

  useEffect(() => {
    return () => clearTimers();
  }, []);

  const hasFocusedEditableInside = () => {
    const el = document.activeElement;
    if (!el || !railContainerRef.current?.contains(el)) return false;
    const tag = el.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
  };

  const handleMouseEnter = () => {
    pointerInsideRef.current = true;
    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    if (!pinned && !hoverExpanded) {
      openTimerRef.current = setTimeout(() => {
        setHoverExpanded(true);
      }, 140);
    }
  };

  const handleMouseLeave = () => {
    pointerInsideRef.current = false;
    if (openTimerRef.current) {
      clearTimeout(openTimerRef.current);
      openTimerRef.current = null;
    }
    if (pinned || mobileOpen) return;
    if (hasFocusedEditableInside()) return;

    closeTimerRef.current = setTimeout(() => {
      if (!pinned && !pointerInsideRef.current && !hasFocusedEditableInside()) {
        setHoverExpanded(false);
      }
    }, 180);
  };

  const handleBlurCapture = () => {
    if (pinned || mobileOpen || pointerInsideRef.current) return;
    if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
    closeTimerRef.current = setTimeout(() => {
      if (!pinned && !pointerInsideRef.current && !hasFocusedEditableInside()) {
        setHoverExpanded(false);
      }
    }, 180);
  };

  const collapseAll = () => {
    clearTimers();
    setPinned(false);
    setHoverExpanded(false);
    onCloseMobile?.();
  };

  // Close on Escape and outside click
  useEffect(() => {
    if (!isExpanded) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        collapseAll();
      }
    };

    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (railContainerRef.current?.contains(target)) return;
      if (target.closest('[data-rail-trigger="true"]')) return;
      collapseAll();
    };

    window.addEventListener('keydown', onKeyDown);
    document.addEventListener('mousedown', onPointerDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('mousedown', onPointerDown);
    };
  }, [isExpanded]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleRailIconClick = (cat: RailCategory) => {
    clearTimers();
    if (pinned && activeCategory === cat) {
      setPinned(false);
      setHoverExpanded(false);
      onCloseMobile?.();
    } else {
      setActiveCategory(cat);
      setPinned(true);
      setHoverExpanded(true);
    }
  };

  const handleFetchModels = async (scope: 'subscription' | 'all' = modelScope) => {
    const providerId = normalizeAiProvider(draft.aiProvider);
    setLoadingModels(true);
    setModelsError('');
    try {
      const res = await fetch('/api/models', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-ai-provider': providerId,
          ...(providerId === 'custom' && draft.aiBaseUrl?.trim()
            ? { 'x-ai-base-url': draft.aiBaseUrl.trim() }
            : {}),
          ...(draft.nanogptApiKey.trim()
            ? {
                'x-ai-key': draft.nanogptApiKey.trim(),
                'x-nanogpt-key': draft.nanogptApiKey.trim(),
              }
            : {}),
        },
        body: JSON.stringify({ scope }),
      });
      const data = (await res.json()) as {
        models?: NanoGptModelInfo[];
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error || 'Failed to load models');
      }
      setModels(data.models ?? []);
    } catch (err) {
      setModelsError(
        err instanceof Error ? err.message : 'Unable to fetch models'
      );
    } finally {
      setLoadingModels(false);
    }
  };

  const filteredModels = models.filter((m) => {
    if (!modelFilter.trim()) return true;
    const q = modelFilter.toLowerCase();
    return (
      m.id.toLowerCase().includes(q) ||
      (m.name && m.name.toLowerCase().includes(q))
    );
  });

  const handleToggleSourceImmediate = (id: SourceId) => {
    const next: AppSettings = {
      ...settings,
      ...draft,
      enabledSources: {
        ...settings.enabledSources,
        [id]: !settings.enabledSources[id],
      },
    };
    setDraft(next);
    onSaveSettings(next);
  };

  const handleToggleAllTier = (tier: SourceTier, enable: boolean) => {
    const updatedSources = { ...settings.enabledSources };
    for (const s of ALL_SOURCES) {
      if (s.tier === tier) updatedSources[s.id] = enable;
    }
    const next: AppSettings = {
      ...settings,
      ...draft,
      enabledSources: updatedSources,
    };
    setDraft(next);
    onSaveSettings(next);
  };

  const handleSaveEngineSettings = () => {
    onSaveSettings({
      ...draft,
      enabledSources: settings.enabledSources,
    });
    setSettingsSavedToast(true);
    setTimeout(() => setSettingsSavedToast(false), 1800);
  };

  const handleResetDefaults = () => {
    setDraft(DEFAULT_APP_SETTINGS);
    onSaveSettings(DEFAULT_APP_SETTINGS);
    setSettingsSavedToast(true);
    setTimeout(() => setSettingsSavedToast(false), 1800);
  };

  const handleCreateCaseSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCaseName.trim()) return;
    await onCreateCase(newCaseName.trim());
    setNewCaseName('');
  };

  const handleSaveCaseNotes = async () => {
    if (!activeCase) return;
    await onSaveNotes(activeCase.id, notesDraft);
    setNotesSavedToast(true);
    setTimeout(() => setNotesSavedToast(false), 1800);
  };

  const handleExportMarkdown = () => {
    if (!activeCase) return;
    const lines: string[] = [
      `# Case File: ${activeCase.name}`,
      `Exported: ${new Date().toISOString()}`,
      '',
      '## Detective Notes',
      notesDraft.trim() ? notesDraft.trim() : '_No notes recorded yet._',
      '',
      `## Pinned Leads & Evidence (${activeCase.items.length})`,
      '',
    ];

    for (const item of activeCase.items) {
      lines.push(`### ${item.title}`);
      lines.push(
        `- **Type:** ${item.type}${item.sourceName ? ` | **Source:** ${item.sourceName}` : ''}${
          item.date ? ` | **Date:** ${item.date}` : ''
        }`
      );
      if (item.url) lines.push(`- **URL:** ${item.url}`);
      if (item.snippet) lines.push(`- **Summary:** ${item.snippet}`);
      lines.push('');
    }

    downloadFile(
      lines.join('\n'),
      'text/markdown',
      `${slugifyCaseName(activeCase.name)}-dossier.md`,
    );
  };

  const handleExportJson = () => {
    if (!activeCase) return;
    const payload = {
      exportedAt: new Date().toISOString(),
      caseFile: {
        ...activeCase,
        notes: notesDraft,
      },
    };
    downloadFile(
      JSON.stringify(payload, null, 2),
      'application/json',
      `${slugifyCaseName(activeCase.name)}-dossier.json`,
    );
  };

  const activeAiProvider = normalizeAiProvider(draft.aiProvider);
  const activeAiPreset = AI_PROVIDER_PRESETS[activeAiProvider];

  const activeProviderMeta =
    FREE_WEB_PROVIDERS.find((p) => p.id === draft.freeWebProvider) ??
    FREE_WEB_PROVIDERS[0];

  const enabledSourceCount = Object.values(settings.enabledSources).filter(Boolean).length;

  // Where each connector runs on the next search, and how it has been answering there.
  const relayUp = Boolean(settings.relayEnabled && relayInfo);
  // ControlRail re-renders with every workspace change; rebuild rows only when their inputs change.
  const connectorRows = useMemo(
    () =>
      ALL_SOURCES.map((src) => {
        const origin = currentOrigin(src.id, settings, relayUp);
        return {
          id: src.id,
          name: src.name,
          origin,
          needsRelay: RELAY_ONLY_SOURCE_IDS.has(src.id) && !relayUp,
          noneSet: src.id === 'custom' && !customSources.some((d) => d.enabled),
          health: healthOf(healthStore, src.id, origin),
        };
      }),
    [settings, relayUp, customSources, healthStore],
  );
  const rowById = new Map(connectorRows.map((r) => [r.id, r]));
  const clientRows = connectorRows.filter(
    (r) =>
      settings.enabledSources[r.id] && r.origin !== 'server' && !r.needsRelay && !r.noneSet,
  );
  const fetchVerdict = (() => {
    const who = relayUp ? 'Browser + relay fetch' : 'Browser fetch';
    if (clientRows.length === 0) {
      return {
        tone: 'text-zinc-400',
        text: 'Browser fetch is off: every source runs on the server.',
      };
    }
    const total = clientRows.length;
    const reliable = clientRows.filter((r) => r.health.state === 'reliable');
    const untested = clientRows.filter((r) => r.health.state === 'untested');
    const failing = clientRows.filter((r) => r.health.state === 'failing');
    const shaky = clientRows.filter((r) => r.health.state === 'unstable');
    if (untested.length === total) {
      return {
        tone: 'text-zinc-400',
        text: `${who}: ${total} sources, not checked yet. Run a search or press Test now.`,
      };
    }
    if (failing.length === 0 && shaky.length === 0) {
      return {
        tone: 'text-tealrecord',
        text:
          untested.length === 0
            ? `${who} is reliable: all ${total} sources are answering.`
            : `${who} looks reliable: ${reliable.length} of ${total} answering, ${untested.length} not checked yet.`,
      };
    }
    const names = (rows: typeof clientRows) => rows.map((r) => r.name).join(', ');
    return {
      tone: failing.length > 0 ? 'text-roselore' : 'text-amber-400',
      text: [
        `${who}: ${reliable.length} of ${total} reliable.`,
        failing.length ? `Failing: ${names(failing)}.` : '',
        shaky.length ? `Unstable: ${names(shaky)}.` : '',
      ]
        .filter(Boolean)
        .join(' '),
    };
  })();
  const activeNanoReady = Boolean(draft.nanogptApiKey.trim());
  const totalPinned = activeCase?.items.length ?? 0;

  const panelWidthClass =
    activeCategory === 'engines' || activeCategory === 'cases'
      ? 'w-[calc(100vw-52px)] max-w-[360px] sm:w-[400px] sm:max-w-none'
      : 'w-[calc(100vw-52px)] max-w-[340px] sm:w-[350px] sm:max-w-none';

  return (
    <>
      {/* Subtle scrim when pinned or mobile open */}
      {(pinned || mobileOpen) && (
        <div
          aria-hidden="true"
          onClick={collapseAll}
          className="fixed inset-0 z-30 bg-black/70 transition-opacity md:bg-black/25 md:backdrop-blur-[1px]"
        />
      )}

      <aside
        ref={railContainerRef}
        onMouseEnter={handleMouseEnter}
        onMouseLeave={handleMouseLeave}
        onBlurCapture={handleBlurCapture}
        aria-label="Command Rail"
        className={`fixed inset-y-0 left-0 z-40 flex transition-transform duration-200 ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'
        }`}
      >
        {/* Persistent 52px Slim Rail */}
        <div className="flex h-full w-[52px] shrink-0 flex-col items-center justify-between border-r border-hairline bg-obsidian py-3.5 md:border-hairline/90 md:bg-slatecard/95 md:backdrop-blur-md">
          <div className="flex flex-col items-center gap-2.5">
            {/* Brand glyph */}
            <div
              title="Kestrel Command Rail"
              className="mb-1 flex h-8 w-8 items-center justify-center overflow-hidden rounded-lg border border-amberlink/45 bg-obsidian"
            >
              <img
                src="/brand/kestrel-mark-128.png"
                alt="Kestrel"
                className="h-full w-full object-cover"
              />
            </div>

            {RAIL_NAV.map((item) => {
              const Icon = item.icon;
              const isSelected = activeCategory === item.id && isExpanded;
              const badgeText =
                item.id === 'sources'
                  ? `${enabledSourceCount}`
                  : item.id === 'cases' && totalPinned > 0
                    ? `${totalPinned}`
                    : item.id === 'history' && trail.length > 0
                      ? `${trail.length}`
                      : null;

              return (
                <button
                  key={item.id}
                  type="button"
                  title={item.label}
                  onMouseEnter={() => {
                    if (isExpanded && !pinned) {
                      setActiveCategory(item.id);
                    }
                  }}
                  onClick={() => handleRailIconClick(item.id)}
                  className={`group relative flex h-9 w-9 items-center justify-center rounded-xl border transition ${
                    isSelected
                      ? 'border-amberlink/60 bg-amberlink/15 text-amberlink shadow-[0_0_14px_rgba(245,158,11,0.18)]'
                      : 'border-transparent text-zinc-400 hover:border-hairline hover:bg-obsidian/80 hover:text-zinc-100'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  {item.id === 'engines' && (
                    <span
                      className={`absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full ${
                        activeNanoReady ? 'bg-tealrecord' : 'bg-zinc-600'
                      }`}
                    />
                  )}
                  {badgeText && (
                    <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full border border-hairline bg-obsidian px-1 font-mono text-[9px] text-zinc-300">
                      {badgeText}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <div className="hidden md:flex flex-col items-center gap-2">
            <button
              type="button"
              data-rail-trigger="true"
              title="Toggle Dossier & Briefings (B)"
              onClick={onToggleDossier}
              className={`relative flex h-9 w-9 items-center justify-center rounded-xl border transition ${
                dossierOpen
                  ? 'border-amberlink/60 bg-amberlink/20 text-amberlink'
                  : 'border-tealrecord/35 bg-tealrecord/10 text-tealrecord hover:border-tealrecord/70 hover:bg-tealrecord/20'
              }`}
            >
              <BookOpen className="h-4 w-4" />
              {hasBriefReady && !dossierOpen && (
                <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-amberlink ring-2 ring-slatecard animate-pulse" />
              )}
            </button>
          </div>
        </div>

        {/* Expandable Categorized Drawer */}
        <div
          className={`flex h-full flex-col overflow-hidden border-r border-hairline bg-slatecard shadow-2xl md:bg-slatecard/95 md:backdrop-blur-xl transition-all duration-200 ease-out ${
            isExpanded
              ? `${panelWidthClass} opacity-100`
              : 'w-0 border-r-0 opacity-0 pointer-events-none'
          }`}
        >
          {/* Drawer Header */}
          <div className="flex shrink-0 items-center justify-between border-b border-hairline px-4 py-3">
            <div className="min-w-0">
              <p className="text-[10px] font-mono uppercase tracking-wider text-amberlink">
                Command Rail
              </p>
              <h2 className="truncate text-sm font-semibold text-zinc-100">
                {RAIL_NAV.find((n) => n.id === activeCategory)?.label}
              </h2>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setPinned((p) => !p)}
                title={pinned ? 'Unpin drawer (auto-collapse on leave)' : 'Pin drawer open'}
                className={`hidden md:inline-flex rounded-lg border p-1.5 transition ${
                  pinned
                    ? 'border-amberlink/50 bg-amberlink/15 text-amberlink'
                    : 'border-hairline text-zinc-400 hover:bg-obsidian hover:text-zinc-100'
                }`}
              >
                {pinned ? <Pin className="h-3.5 w-3.5" /> : <PinOff className="h-3.5 w-3.5" />}
              </button>
              <button
                type="button"
                onClick={collapseAll}
                title="Collapse drawer (Esc)"
                className="inline-flex items-center gap-1 rounded-lg border border-hairline bg-obsidian px-2 py-1.5 text-xs font-medium text-zinc-200 transition hover:border-zinc-600 hover:text-white md:bg-transparent md:px-1.5 md:text-zinc-400 md:hover:bg-obsidian md:hover:text-zinc-100"
              >
                <span className="md:hidden">Done</span>
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {/* Drawer Scrollable Content */}
          <div className="flex-1 overflow-y-auto px-4 py-4">
            {/* CATEGORY 1: SOURCES & LENSES */}
            {activeCategory === 'sources' && (
              <div className="space-y-5">
                {/* Sweep Speed Toggle */}
                <div>
                  <div className="mb-1.5 flex items-center justify-between">
                    <h3 className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                      Sweep Speed
                    </h3>
                    <span className="font-mono text-[10px] text-zinc-500">
                      {(settings.sweepSpeed ?? 'fast') === 'fast'
                        ? '≤5.5s cutoff'
                        : '≤9s deep wait'}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-hairline bg-obsidian p-1">
                    {(
                      [
                        {
                          id: 'fast' as SweepSpeedMode,
                          label: 'Fast (≤5.5s)',
                          icon: Zap,
                        },
                        {
                          id: 'thorough' as SweepSpeedMode,
                          label: 'Thorough (≤9s)',
                          icon: Compass,
                        },
                      ] as const
                    ).map((opt) => {
                      const active = (settings.sweepSpeed ?? 'fast') === opt.id;
                      const Icon = opt.icon;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => {
                            const next: AppSettings = {
                              ...settings,
                              sweepSpeed: opt.id,
                            };
                            setDraft((prev) => ({ ...prev, sweepSpeed: opt.id }));
                            onSaveSettings(next);
                          }}
                          className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-medium transition ${
                            active
                              ? 'bg-amberlink/15 text-amber-200 border border-amberlink/50'
                              : 'text-zinc-400 hover:text-zinc-200 border border-transparent'
                          }`}
                        >
                          <Icon className="h-3.5 w-3.5" />
                          <span>{opt.label}</span>
                        </button>
                      );
                    })}
                  </div>
                  <p className="mt-1.5 text-[11px] leading-snug text-zinc-500">
                    Fast cuts hanging APIs &amp; uses circuit breaker; Thorough waits up to 9s for slow archives.
                  </p>

                  <label className="mt-3 flex cursor-pointer items-start justify-between gap-2.5 rounded-xl border border-hairline bg-obsidian px-3 py-2 text-xs">
                    <div className="min-w-0">
                      <span className="block font-medium text-zinc-200">
                        Direct Browser Fetch (13 public archives)
                      </span>
                      <span className="mt-0.5 block text-[11px] leading-snug text-zinc-500">
                        Fetches CORS-open archives directly from your browser to keep server fast &amp; avoid shared limits.
                      </span>
                    </div>
                    <input
                      type="checkbox"
                      checked={settings.clientDirectFetch !== false}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        const next: AppSettings = {
                          ...settings,
                          clientDirectFetch: checked,
                        };
                        setDraft((prev) => ({
                          ...prev,
                          clientDirectFetch: checked,
                        }));
                        onSaveSettings(next);
                      }}
                      className="mt-0.5 h-3.5 w-3.5 shrink-0 accent-amber-500"
                    />
                  </label>

                  <div className="mt-2 rounded-xl border border-hairline bg-obsidian px-3 py-2 text-xs">
                    <label className="flex cursor-pointer items-start justify-between gap-2.5">
                      <div className="min-w-0">
                        <span className="block font-medium text-zinc-200">
                          Local relay (optional)
                        </span>
                        <span className="mt-0.5 block text-[11px] leading-snug text-zinc-500">
                          A small program on your computer that runs the server-side sources too, adds WHOIS, and takes load off the shared server. Sources then see your IP address.
                        </span>
                      </div>
                      <input
                        type="checkbox"
                        checked={Boolean(settings.relayEnabled)}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          setDraft((prev) => ({ ...prev, relayEnabled: checked }));
                          onSaveSettings({ ...settings, relayEnabled: checked });
                        }}
                        className="mt-0.5 h-3.5 w-3.5 shrink-0 accent-amber-500"
                      />
                    </label>
                    {settings.relayEnabled && (
                      <div className="mt-2 space-y-1.5 border-t border-hairline pt-2">
                        <div className="flex items-center justify-between gap-2 text-[11px]">
                          <span className="flex items-center gap-1.5 text-zinc-300">
                            <span
                              className={`h-1.5 w-1.5 rounded-full ${
                                relayChecking
                                  ? 'bg-zinc-500'
                                  : relayInfo
                                    ? 'bg-tealrecord'
                                    : 'bg-roselore'
                              }`}
                            />
                            {relayChecking
                              ? 'Checking…'
                              : relayInfo
                                ? `Connected${relayInfo.socks ? ' · SOCKS proxy on' : ''}`
                                : 'Not running'}
                          </span>
                          <button
                            type="button"
                            onClick={onRecheckRelay}
                            disabled={relayChecking}
                            className="font-mono text-[10px] text-zinc-500 hover:text-zinc-200 disabled:opacity-50"
                          >
                            Check again
                          </button>
                        </div>
                        {!relayInfo && !relayChecking && (
                          <div className="text-[10px] leading-snug text-zinc-500">
                            Needs Node 20 or newer.{' '}
                            <a
                              href="/relay/kestrel-relay.mjs"
                              download
                              className="text-amberlink hover:underline"
                            >
                              Download the relay
                            </a>
                            , then run it in a terminal:
                            <code className="mt-1 block select-all break-all rounded bg-slatecard px-1.5 py-1 font-mono text-[10px] text-zinc-300">
                              node kestrel-relay.mjs --origin {window.location.origin}
                            </code>
                            <span className="mt-1 block">
                              Optional: add{' '}
                              <span className="font-mono">--socks socks5h://127.0.0.1:9050</span>{' '}
                              to send sources you mark for Tor through it. Your browser may ask to allow access to devices on your network: that is the relay.
                            </span>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {/* Modes (each mode maps to one lens) */}
                <div>
                  <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                    Investigation Mode
                  </h3>
                  <div className="grid grid-cols-1 gap-1.5">
                    {WORKSPACE_MODE_ORDER.map((mid) => {
                      const opt = WORKSPACE_MODES[mid];
                      const active = lens === opt.defaultLens;
                      return (
                        <button
                          key={mid}
                          type="button"
                          onClick={() => onSelectLens(opt.defaultLens)}
                          className={`flex flex-col rounded-xl border px-3 py-2 text-left transition ${
                            active
                              ? 'border-amberlink/60 bg-amberlink/10 text-amber-200'
                              : 'border-hairline bg-obsidian md:bg-obsidian/60 text-zinc-300 hover:border-zinc-700 hover:text-zinc-100'
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-semibold">{opt.label}</span>
                            {active && <Check className="h-3.5 w-3.5 text-amberlink" />}
                          </div>
                          <span className="mt-0.5 text-[11px] leading-snug text-zinc-400">
                            {opt.tagline}
                          </span>
                          <span className="mt-1 font-mono text-[10px] leading-snug text-zinc-500">
                            {modeSourceSummary(opt.defaultLens)}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Live Sweep Telemetry */}
                {sourceStatuses.length > 0 && (
                  <div className="border-t border-hairline pt-4">
                    <div className="mb-2 flex flex-wrap items-center justify-between gap-1.5">
                      <h3 className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                        Last Sweep Telemetry
                      </h3>
                      <div className="flex flex-wrap items-center gap-1">
                        {sweepTiming && (
                          <span className="rounded border border-tealrecord/35 bg-obsidian px-1.5 py-0.5 font-mono text-[10px] text-tealrecord">
                            {sweepTiming.totalMs >= 1000
                              ? `${(sweepTiming.totalMs / 1000).toFixed(1)}s`
                              : `${sweepTiming.totalMs}ms`}
                            {sweepTiming.cacheHits > 0
                              ? ` · ${sweepTiming.cacheHits} cached`
                              : ''}
                          </span>
                        )}
                        {typeof filteredOutCount === 'number' && filteredOutCount > 0 && (
                          <span className="rounded bg-obsidian px-1.5 py-0.5 font-mono text-[10px] text-zinc-400">
                            {filteredOutCount} off-topic
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="space-y-1">
                      {sourceStatuses.map((s) => {
                        const dot =
                          s.status === 'ok'
                            ? 'bg-tealrecord'
                            : s.status === 'error'
                              ? 'bg-roselore'
                              : s.status === 'skipped'
                                ? 'bg-zinc-600'
                                : 'bg-zinc-500';
                        const isFilteredHere = activeSourceFilter === s.sourceId;

                        return (
                          <button
                            key={s.sourceId}
                            type="button"
                            disabled={s.count === 0}
                            onClick={() => {
                              if (s.count > 0) onFilterBySource(s.sourceId);
                            }}
                            title={s.message || `${s.sourceName}: ${s.status}`}
                            className={`flex w-full items-center justify-between rounded-lg border px-2.5 py-1.5 text-left text-[11px] transition ${
                              isFilteredHere
                                ? 'border-amberlink bg-amberlink/10 text-amber-200'
                                : s.count > 0
                                  ? 'border-hairline bg-obsidian md:bg-obsidian/60 text-zinc-200 hover:border-amberlink/50'
                                  : 'border-hairline/50 bg-obsidian md:bg-obsidian/30 text-zinc-500 cursor-default'
                            }`}
                          >
                            <span className="flex items-center gap-2 truncate">
                              <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${dot}`} />
                              <span className="truncate font-medium">{s.sourceName}</span>
                            </span>
                            <span className="flex items-center gap-2 shrink-0 font-mono text-[10px]">
                              <span className={s.count > 0 ? 'text-tealrecord' : 'text-zinc-600'}>
                                {s.count}
                              </span>
                              <span className="text-zinc-600">{s.durationMs}ms</span>
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Categorized Archive Toggles */}
                <div className="border-t border-hairline pt-4 space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                      Source Connectors ({enabledSourceCount}/{ALL_SOURCES.length})
                    </h3>
                    {clientRows.length > 0 && (
                      <button
                        type="button"
                        onClick={onTestConnectors}
                        disabled={testingConnectors}
                        className="flex items-center gap-1 font-mono text-[10px] text-zinc-500 hover:text-zinc-200 disabled:opacity-60"
                      >
                        {testingConnectors ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : (
                          <RefreshCw className="h-3 w-3" />
                        )}
                        {testingConnectors ? 'Testing…' : 'Test now'}
                      </button>
                    )}
                  </div>
                  <p className={`rounded-lg border border-hairline bg-obsidian px-2.5 py-1.5 text-[11px] leading-snug ${fetchVerdict.tone}`}>
                    {fetchVerdict.text}
                  </p>

                  {TIER_ORDER.map((tier) => {
                    const tierSources = ALL_SOURCES.filter((s) => s.tier === tier);
                    const meta = TIER_META[tier];
                    const allOn = tierSources.every((s) => settings.enabledSources[s.id]);

                    return (
                      <div key={tier} className="space-y-1.5">
                        <div className="flex items-center justify-between">
                          <span className={`flex items-center gap-1.5 text-[11px] font-semibold ${meta.colorClass}`}>
                            <span className={`h-1.5 w-1.5 rounded-full ${meta.dotClass}`} />
                            {meta.label}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleToggleAllTier(tier, !allOn)}
                            className="font-mono text-[10px] text-zinc-500 hover:text-zinc-200"
                          >
                            {allOn ? 'Disable all' : 'Enable all'}
                          </button>
                        </div>

                        <div className="space-y-1">
                          {tierSources.map((src) => {
                            const checked = Boolean(settings.enabledSources[src.id]);
                            const row = rowById.get(src.id);
                            const health = row?.health;
                            return (
                              <label
                                key={src.id}
                                className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-hairline bg-obsidian md:bg-obsidian/55 px-2.5 py-2 hover:border-zinc-700"
                              >
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => handleToggleSourceImmediate(src.id)}
                                  className="mt-0.5 h-3.5 w-3.5 rounded border-hairline bg-slatecard accent-amber-500"
                                />
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center gap-1.5">
                                    <span className="text-xs font-medium text-zinc-200">
                                      {src.name}
                                    </span>
                                    {src.requiresKey && (
                                      <span className="rounded bg-slatecard px-1 py-0.5 font-mono text-[9px] text-zinc-400">
                                        KEY
                                      </span>
                                    )}
                                    {row && health && (
                                      <span
                                        title={
                                          !checked
                                            ? 'Off in Settings'
                                            : row.needsRelay
                                              ? 'Runs only through the local relay, which is off or not running.'
                                              : healthTitle(health, row.origin)
                                        }
                                        className="ml-auto flex shrink-0 items-center gap-1 rounded bg-slatecard px-1 py-0.5 font-mono text-[9px] text-zinc-400"
                                      >
                                        <span
                                          className={`h-1.5 w-1.5 rounded-full ${
                                            checked && !row.needsRelay && !row.noneSet
                                              ? HEALTH_DOT[health.state]
                                              : 'bg-zinc-700'
                                          }`}
                                        />
                                        {row.noneSet
                                          ? 'None set'
                                          : row.needsRelay
                                            ? 'Needs relay'
                                            : ORIGIN_LABEL[row.origin]}
                                      </span>
                                    )}
                                  </div>
                                  {checked &&
                                    health &&
                                    (health.state === 'unstable' || health.state === 'failing') && (
                                      <p
                                        className={`text-[10px] leading-snug ${
                                          health.state === 'failing' ? 'text-roselore' : 'text-amber-400'
                                        }`}
                                      >
                                        {health.state === 'failing' ? 'Failing' : 'Unstable'}: answered{' '}
                                        {health.answered} of {health.runs}
                                        {health.timeouts ? `, ${health.timeouts} timed out` : ''}
                                      </p>
                                    )}
                                  <p className="text-[10px] leading-snug text-zinc-500">
                                    {src.shortDesc}
                                  </p>
                                </div>
                              </label>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
                <div className="border-t border-hairline pt-4">
                  <CustomSourcesPanel
                    sources={customSources}
                    onChange={onChangeCustomSources}
                    relayUp={relayUp}
                    relaySocks={Boolean(relayInfo?.socks)}
                  />
                </div>
              </div>
            )}

            {/* CATEGORY 2: AI & WEB ENGINES */}
            {activeCategory === 'engines' && (
              <div className="space-y-4">
                {(activeNanoReady ||
                  hasServerCourtListener ||
                  hasServerFreeWeb) && (
                  <div className="flex items-center justify-between gap-2 rounded-xl border border-tealrecord/35 bg-obsidian px-3 py-2 text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-tealrecord" />
                      <span className="truncate text-zinc-200">
                        {[
                          activeNanoReady
                            ? `${activeAiPreset.shortLabel} AI`
                            : null,
                          hasServerFreeWeb ? 'Live Web' : null,
                          hasServerCourtListener ? 'Legal Dockets' : null,
                        ]
                          .filter(Boolean)
                          .join(' · ') || 'BYOK Ready'}
                      </span>
                    </div>
                  </div>
                )}

                {/* BYOK AI Features */}
                <section className="rounded-xl border border-hairline bg-obsidian md:bg-obsidian/60 p-3.5 space-y-2.5 text-xs">
                  <label className="flex cursor-pointer items-center justify-between gap-2 text-zinc-300">
                    <span>AI Query Planner (BYOK)</span>
                    <input
                      type="checkbox"
                      checked={draft.useAiPlanner}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          useAiPlanner: e.target.checked,
                        }))
                      }
                      className="h-3.5 w-3.5 accent-amber-500"
                    />
                  </label>
                  <label className="flex cursor-pointer items-center justify-between gap-2 text-zinc-300">
                    <span>AI Detective Brief (BYOK)</span>
                    <input
                      type="checkbox"
                      checked={draft.useAiSynthesis}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          useAiSynthesis: e.target.checked,
                        }))
                      }
                      className="h-3.5 w-3.5 accent-amber-500"
                    />
                  </label>
                </section>

                {/* BYOK / Custom API Keys */}
                <section className="rounded-xl border border-hairline bg-obsidian md:bg-obsidian/60 overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setCustomKeysOpen((v) => !v)}
                    className="flex w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left text-xs font-semibold text-zinc-200 hover:bg-slatecard/60"
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <KeyRound className="h-3.5 w-3.5 text-amberlink" />
                      BYOK API Keys (Free)
                    </span>
                    <span className="font-mono text-[10px] text-zinc-500">
                      {customKeysOpen ? 'Hide' : 'Configure'}
                    </span>
                  </button>

                  {customKeysOpen && (
                    <div className="space-y-3 border-t border-hairline p-3.5">
                      {/* Personal AI Provider & Key */}
                      <div className="space-y-2">
                        <div className="flex items-center justify-between">
                          <label className="text-[11px] font-medium text-zinc-300">
                            AI Provider (BYOK)
                          </label>
                          {(() => {
                            const href = sanitizeExternalUrl(
                              (activeAiProvider === 'nanogpt'
                                ? referrals?.nanogpt
                                : activeAiProvider === 'openrouter'
                                  ? referrals?.openrouter
                                  : '') || activeAiPreset.signupUrl,
                            );
                            return href ? (
                              <a
                                href={href}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-[10px] text-tealrecord hover:underline"
                              >
                                Get key ↗
                              </a>
                            ) : null;
                          })()}
                        </div>
                            <select
                              value={activeAiProvider}
                              onChange={(e) => {
                                const nextProv = e.target.value as AiProviderId;
                                const nextPreset = AI_PROVIDER_PRESETS[nextProv];
                                setModels([]);
                                setModelsError('');
                                setDraft((prev) => ({
                                  ...prev,
                                  aiProvider: nextProv,
                                  nanogptModel:
                                    nextPreset.defaultModel || prev.nanogptModel,
                                }));
                              }}
                              className="w-full rounded-lg border border-hairline bg-slatecard px-2.5 py-1.5 text-xs text-zinc-100 outline-none focus:border-amberlink"
                            >
                              {AI_PROVIDER_ORDER.map((pid) => (
                                <option key={pid} value={pid}>
                                  {AI_PROVIDER_PRESETS[pid].label}
                                </option>
                              ))}
                            </select>

                            {activeAiProvider === 'custom' && (
                              <input
                                type="url"
                                value={draft.aiBaseUrl ?? ''}
                                onChange={(e) =>
                                  setDraft((prev) => ({
                                    ...prev,
                                    aiBaseUrl: e.target.value,
                                  }))
                                }
                                placeholder="https://api.example.com/v1"
                                className="w-full rounded-lg border border-hairline bg-slatecard px-3 py-1.5 font-mono text-xs text-zinc-100 outline-none focus:border-amberlink"
                              />
                            )}

                            <div className="relative">
                              <input
                                type={showNanoKey ? 'text' : 'password'}
                                value={draft.nanogptApiKey}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  const detected =
                                    detectProviderFromKeyPrefix(val);
                                  setDraft((prev) => {
                                    const curProv = normalizeAiProvider(
                                      prev.aiProvider,
                                    );
                                    if (
                                      detected &&
                                      curProv !== 'custom' &&
                                      detected !== curProv
                                    ) {
                                      setModels([]);
                                      setModelsError('');
                                      return {
                                        ...prev,
                                        nanogptApiKey: val,
                                        aiProvider: detected,
                                        nanogptModel:
                                          AI_PROVIDER_PRESETS[detected]
                                            .defaultModel || prev.nanogptModel,
                                      };
                                    }
                                    return {
                                      ...prev,
                                      nanogptApiKey: val,
                                    };
                                  });
                                }}
                                placeholder={activeAiPreset.keyPlaceholder}
                                className="w-full rounded-lg border border-hairline bg-slatecard px-3 py-1.5 pr-9 font-mono text-xs text-zinc-100 outline-none focus:border-amberlink"
                              />
                              <button
                                type="button"
                                onClick={() => setShowNanoKey((s) => !s)}
                                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-200"
                              >
                                {showNanoKey ? (
                                  <EyeOff className="h-3.5 w-3.5" />
                                ) : (
                                  <Eye className="h-3.5 w-3.5" />
                                )}
                              </button>
                            </div>

                            {Boolean(draft.nanogptApiKey.trim()) && (
                              <div className="space-y-2 pt-1">
                                <label className="block text-[11px] font-medium text-zinc-400">
                                  Model ID
                                </label>
                                <input
                                  type="text"
                                  value={draft.nanogptModel}
                                  onChange={(e) =>
                                    setDraft((prev) => ({
                                      ...prev,
                                      nanogptModel: e.target.value,
                                    }))
                                  }
                                  className="w-full rounded-lg border border-hairline bg-slatecard px-2.5 py-1.5 font-mono text-xs text-zinc-100 outline-none focus:border-amberlink"
                                />
                                {activeAiPreset.recommendedModels.length > 0 && (
                                  <div className="grid grid-cols-1 gap-1.5">
                                    {activeAiPreset.recommendedModels.map(
                                      (preset) => {
                                        const active =
                                          draft.nanogptModel === preset.id;
                                        return (
                                          <button
                                            key={preset.id}
                                            type="button"
                                            onClick={() =>
                                              setDraft((prev) => ({
                                                ...prev,
                                                nanogptModel: preset.id,
                                              }))
                                            }
                                            className={`rounded-lg border px-2.5 py-1.5 text-left transition ${
                                              active
                                                ? 'border-amberlink bg-amberlink/10 text-amber-200'
                                                : 'border-hairline bg-slatecard md:bg-slatecard/70 text-zinc-300 hover:border-zinc-600'
                                            }`}
                                          >
                                            <div className="flex items-center justify-between gap-2">
                                              <span className="text-[11px] font-semibold">
                                                {preset.label}
                                              </span>
                                              {preset.badge && (
                                                <span className="rounded bg-amberlink/20 px-1.5 py-0.5 text-[9px] text-amberlink">
                                                  {preset.badge}
                                                </span>
                                              )}
                                            </div>
                                            <p className="mt-0.5 font-mono text-[10px] text-zinc-500 truncate">
                                              {preset.id}
                                            </p>
                                          </button>
                                        );
                                      },
                                    )}
                                  </div>
                                )}
                                <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                                  {activeAiProvider === 'nanogpt' && (
                                    <button
                                      type="button"
                                      disabled={loadingModels}
                                      onClick={() => {
                                        setModelScope('subscription');
                                        void handleFetchModels('subscription');
                                      }}
                                      className="inline-flex items-center gap-1 rounded-lg border border-hairline bg-slatecard px-2.5 py-1 text-[11px] font-medium text-zinc-200 hover:border-amberlink disabled:opacity-50"
                                    >
                                      {loadingModels &&
                                      modelScope === 'subscription' ? (
                                        <Loader2 className="h-3 w-3 animate-spin" />
                                      ) : (
                                        <RefreshCw className="h-3 w-3" />
                                      )}
                                      Subscription Models
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    disabled={loadingModels}
                                    onClick={() => {
                                      setModelScope('all');
                                      void handleFetchModels('all');
                                    }}
                                    className="inline-flex items-center gap-1 rounded-lg border border-hairline bg-slatecard px-2.5 py-1 text-[11px] font-medium text-zinc-300 hover:border-zinc-600 disabled:opacity-50"
                                  >
                                    {loadingModels && modelScope === 'all' ? (
                                      <Loader2 className="h-3 w-3 animate-spin" />
                                    ) : (
                                      <Sparkles className="h-3 w-3" />
                                    )}
                                    Browse Provider Models
                                  </button>
                                </div>
                                {modelsError && (
                                  <p className="text-[11px] text-roselore">
                                    {modelsError}
                                  </p>
                                )}
                                {models.length > 0 && (
                                  <div className="space-y-1.5">
                                    <input
                                      type="text"
                                      value={modelFilter}
                                      onChange={(e) =>
                                        setModelFilter(e.target.value)
                                      }
                                      placeholder={`Filter ${models.length} models...`}
                                      className="w-full rounded-lg border border-hairline bg-slatecard px-2.5 py-1 text-xs text-zinc-200 outline-none focus:border-amberlink"
                                    />
                                    <div className="max-h-36 overflow-y-auto rounded-lg border border-hairline bg-slatecard p-1">
                                      {filteredModels.slice(0, 60).map((m) => (
                                        <button
                                          key={m.id}
                                          type="button"
                                          onClick={() =>
                                            setDraft((prev) => ({
                                              ...prev,
                                              nanogptModel: m.id,
                                            }))
                                          }
                                          className={`flex w-full items-center justify-between rounded px-2 py-1 text-left font-mono text-[11px] ${
                                            draft.nanogptModel === m.id
                                              ? 'bg-amberlink/20 text-amberlink'
                                              : 'text-zinc-300 hover:bg-obsidian'
                                          }`}
                                        >
                                          <span className="truncate">{m.id}</span>
                                        </button>
                                      ))}
                                    </div>
                                  </div>
                                )}
                              </div>
                            )}
                          </div>

                          {/* Custom Web Search Engine Override */}
                          <div className="space-y-2 border-t border-hairline pt-2.5">
                            <div className="flex items-center justify-between gap-2">
                              <label className="text-[11px] font-medium text-zinc-300">
                                Custom Web Search Engine
                              </label>
                              <div className="flex items-center gap-2">
                                {(() => {
                                  const wHref = sanitizeExternalUrl(
                                    (activeProviderMeta.id === 'tavily'
                                      ? referrals?.tavily
                                      : activeProviderMeta.id === 'serper'
                                        ? referrals?.serper
                                        : activeProviderMeta.id === 'brave'
                                          ? referrals?.brave
                                          : '') || activeProviderMeta.signupUrl,
                                  );
                                  return wHref ? (
                                    <a
                                      href={wHref}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="text-[10px] text-amberlink hover:underline"
                                    >
                                      Get key ↗
                                    </a>
                                  ) : null;
                                })()}
                                {hasServerFreeWeb && (
                                  <span className="text-[10px] text-tealrecord">
                                    Built-in active
                                  </span>
                                )}
                              </div>
                            </div>
                            <select
                              value={
                                draft.freeWebProvider === 'searxng'
                                  ? 'none'
                                  : draft.freeWebProvider
                              }
                              onChange={(e) =>
                                setDraft((prev) => ({
                                  ...prev,
                                  freeWebProvider: e.target
                                    .value as FreeWebProvider,
                                }))
                              }
                              className="w-full rounded-lg border border-hairline bg-slatecard px-2.5 py-1.5 text-xs text-zinc-100 outline-none focus:border-tealrecord"
                            >
                              {FREE_WEB_PROVIDERS.map((p) => (
                                <option key={p.id} value={p.id}>
                                  {p.label}
                                </option>
                              ))}
                            </select>

                            {draft.freeWebProvider !== 'none' &&
                              draft.freeWebProvider !== 'searxng' && (
                                <div className="relative">
                                  <input
                                    type={showWebKey ? 'text' : 'password'}
                                    value={draft.freeWebApiKey}
                                    onChange={(e) =>
                                      setDraft((prev) => ({
                                        ...prev,
                                        freeWebApiKey: e.target.value,
                                      }))
                                    }
                                    placeholder={`${activeProviderMeta.id} API key`}
                                    className="w-full rounded-lg border border-hairline bg-slatecard px-3 py-1.5 pr-9 font-mono text-xs text-zinc-100 outline-none focus:border-tealrecord"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => setShowWebKey((s) => !s)}
                                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-200"
                                  >
                                    {showWebKey ? (
                                      <EyeOff className="h-3.5 w-3.5" />
                                    ) : (
                                      <Eye className="h-3.5 w-3.5" />
                                    )}
                                  </button>
                                </div>
                              )}

                            {draft.freeWebProvider !== 'none' && (
                              <label className="flex cursor-pointer items-center justify-between gap-2 text-[11px] text-zinc-300">
                                <span>3-Pass Deep Social Dork (People OSINT)</span>
                                <input
                                  type="checkbox"
                                  checked={Boolean(draft.deepSocialDork)}
                                  onChange={(e) =>
                                    setDraft((prev) => ({
                                      ...prev,
                                      deepSocialDork: e.target.checked,
                                    }))
                                  }
                                  className="h-3.5 w-3.5 accent-teal-400"
                                />
                              </label>
                            )}
                          </div>

                          {/* CourtListener */}
                          <div className="space-y-1 border-t border-hairline pt-2.5">
                            <div className="flex items-center justify-between">
                              <label className="text-[11px] font-medium text-zinc-300">
                                CourtListener Token
                              </label>
                              {hasServerCourtListener && (
                                <span className="text-[10px] text-tealrecord">
                                  Built-in active
                                </span>
                              )}
                            </div>
                            <input
                              type="password"
                              value={draft.courtlistenerToken}
                              onChange={(e) =>
                                setDraft((prev) => ({
                                  ...prev,
                                  courtlistenerToken: e.target.value,
                                }))
                              }
                              placeholder="Optional free federal court token..."
                              className="w-full rounded-lg border border-hairline bg-slatecard px-3 py-1.5 font-mono text-xs text-zinc-100 outline-none focus:border-amberlink"
                            />
                          </div>
                        </div>
                      )}
                    </section>

                    {/* Actions */}
                    <div className="flex items-center justify-between gap-2 pt-1">
                      <button
                        type="button"
                        onClick={handleResetDefaults}
                        className="inline-flex items-center gap-1 rounded-lg border border-hairline px-2.5 py-1.5 text-xs text-zinc-400 hover:bg-obsidian hover:text-zinc-200"
                      >
                        <RotateCcw className="h-3 w-3" />
                        Reset
                      </button>
                      <button
                        type="button"
                        onClick={handleSaveEngineSettings}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-amberlink px-4 py-1.5 text-xs font-semibold text-zinc-950 hover:bg-amber-400"
                      >
                        {settingsSavedToast ? (
                          <>
                            <Check className="h-3.5 w-3.5" />
                            Saved
                          </>
                        ) : (
                          <>
                            <Save className="h-3.5 w-3.5" />
                            Save Engines
                          </>
                        )}
                      </button>
                    </div>
              </div>
            )}

            {/* CATEGORY 3: CASE FILES */}
            {activeCategory === 'cases' && (
              <div className="space-y-4">
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <h3 className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                      Active Case File
                    </h3>
                    {cases.length > 1 && activeCase && (
                      <button
                        type="button"
                        onClick={() => void onDeleteCase(activeCase.id)}
                        className="inline-flex items-center gap-1 text-[11px] text-zinc-500 hover:text-roselore"
                      >
                        <Trash2 className="h-3 w-3" />
                        Delete case
                      </button>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {cases.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => onSelectCase(c.id)}
                        className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                          c.id === activeCase?.id
                            ? 'border-amberlink bg-amberlink/15 text-amber-200'
                            : 'border-hairline bg-obsidian text-zinc-400 hover:text-zinc-200'
                        }`}
                      >
                        {c.name}{' '}
                        <span className="ml-1 font-mono text-[10px] opacity-70">
                          {c.items.length}
                        </span>
                      </button>
                    ))}
                  </div>

                  <form onSubmit={handleCreateCaseSubmit} className="flex gap-1.5">
                    <input
                      type="text"
                      value={newCaseName}
                      onChange={(e) => setNewCaseName(e.target.value)}
                      placeholder="New case file name..."
                      className="flex-1 rounded-lg border border-hairline bg-obsidian px-2.5 py-1.5 text-xs text-zinc-100 outline-none focus:border-amberlink"
                    />
                    <button
                      type="submit"
                      className="inline-flex items-center gap-1 rounded-lg border border-hairline bg-slateelevated px-2.5 py-1.5 text-xs font-medium text-zinc-200 hover:border-amberlink"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      New
                    </button>
                  </form>
                </div>

                {activeCase && (
                  <>
                    <div className="border-t border-hairline pt-3">
                      <div className="mb-1.5 flex items-center justify-between">
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                          Detective Notes
                        </span>
                        <button
                          type="button"
                          onClick={() => void handleSaveCaseNotes()}
                          className="inline-flex items-center gap-1 rounded-md border border-hairline bg-obsidian px-2 py-1 text-[11px] text-zinc-200 hover:border-amberlink"
                        >
                          <Save className="h-3 w-3 text-amberlink" />
                          {notesSavedToast ? 'Saved' : 'Save'}
                        </button>
                      </div>
                      <textarea
                        rows={4}
                        value={notesDraft}
                        onChange={(e) => setNotesDraft(e.target.value)}
                        placeholder="Hypotheses, corroborations, entity aliases..."
                        className="w-full rounded-xl border border-hairline bg-obsidian p-2.5 text-xs text-zinc-200 outline-none focus:border-amberlink"
                      />
                    </div>

                    <div className="border-t border-hairline pt-3 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                          Pinned Leads ({activeCase.items.length})
                        </span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={handleExportMarkdown}
                            className="inline-flex items-center gap-1 rounded-md border border-hairline bg-obsidian px-2 py-1 text-[11px] text-zinc-300 hover:border-amberlink hover:text-amber-200"
                          >
                            <Download className="h-3 w-3" />
                            .md
                          </button>
                          <button
                            type="button"
                            onClick={handleExportJson}
                            className="inline-flex items-center gap-1 rounded-md border border-hairline bg-obsidian px-2 py-1 text-[11px] text-zinc-300 hover:border-amberlink hover:text-amber-200"
                          >
                            <Download className="h-3 w-3" />
                            .json
                          </button>
                        </div>
                      </div>

                      {activeCase.items.length === 0 ? (
                        <div className="rounded-xl border border-dashed border-hairline bg-obsidian md:bg-obsidian/40 p-4 text-center text-xs text-zinc-500">
                          No pinned leads yet. Click any Pin button on records or bridge entities.
                        </div>
                      ) : (
                        <div className="space-y-2">
                          {activeCase.items.map((item) => {
                            const tierMeta = item.tier ? TIER_META[item.tier] : null;
                            return (
                              <div
                                key={item.id}
                                className="rounded-xl border border-hairline bg-obsidian md:bg-obsidian/70 p-2.5"
                              >
                                <div className="flex items-start justify-between gap-2">
                                  <div className="min-w-0 flex-1">
                                    <div className="flex items-center gap-1.5">
                                      <span className="rounded bg-slatecard px-1.5 py-0.5 font-mono text-[9px] uppercase text-zinc-400">
                                        {item.type}
                                      </span>
                                      {tierMeta && (
                                        <span className={`h-1.5 w-1.5 rounded-full ${tierMeta.dotClass}`} />
                                      )}
                                      {item.sourceName && (
                                        <span className="truncate font-mono text-[10px] text-zinc-500">
                                          {item.sourceName}
                                        </span>
                                      )}
                                    </div>
                                    <p className="mt-1 text-xs font-medium text-zinc-100">
                                      {item.title}
                                    </p>
                                  </div>

                                  <div className="flex items-center gap-1 shrink-0">
                                    <button
                                      type="button"
                                      title="Investigate this lead"
                                      onClick={() => onPivotQuery(item.title)}
                                      className="rounded p-1 text-zinc-400 hover:bg-slatecard hover:text-amberlink"
                                    >
                                      <Compass className="h-3.5 w-3.5" />
                                    </button>
                                    {sanitizeExternalUrl(item.url) && (
                                      <a
                                        href={sanitizeExternalUrl(item.url)}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        title="Open original source"
                                        className="rounded p-1 text-zinc-400 hover:bg-slatecard hover:text-zinc-100"
                                      >
                                        <ArrowUpRight className="h-3.5 w-3.5" />
                                      </a>
                                    )}
                                    <button
                                      type="button"
                                      title="Remove pin"
                                      onClick={() =>
                                        void onRemoveCaseItem(activeCase.id, item.id)
                                      }
                                      className="rounded p-1 text-zinc-500 hover:bg-slatecard hover:text-roselore"
                                    >
                                      <Trash2 className="h-3.5 w-3.5" />
                                    </button>
                                  </div>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </>
                )}
              </div>
            )}

            {/* CATEGORY 4: TRAIL & HISTORY */}
            {activeCategory === 'history' && (
              <div className="space-y-5">
                {trail.length > 0 && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <h3 className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                        <GitBranch className="h-3.5 w-3.5 text-amberlink" />
                        Current Rabbit Hole Trail ({trail.length})
                      </h3>
                    </div>
                    <div className="space-y-1.5">
                      {trail.map((step, idx) => {
                        const active = idx === activeStepIndex;
                        return (
                          <button
                            key={step.id}
                            type="button"
                            onClick={() => onSelectTrailStep(idx)}
                            className={`flex w-full items-center justify-between rounded-xl border px-3 py-2 text-left transition ${
                              active
                                ? 'border-amberlink bg-amberlink/10 text-amber-200'
                                : 'border-hairline bg-obsidian md:bg-obsidian/60 text-zinc-300 hover:border-zinc-700'
                            }`}
                          >
                            <div className="min-w-0 flex-1 pr-2">
                              <div className="flex items-center gap-1.5">
                                <span className="font-mono text-[10px] text-zinc-500">
                                  #{idx + 1}
                                </span>
                                <span className="truncate text-xs font-medium">
                                  {step.label}
                                </span>
                              </div>
                              <p className="mt-0.5 truncate font-mono text-[10px] text-zinc-500">
                                {step.lens} · {step.response.records.length} hits
                              </p>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div className={trail.length > 0 ? 'border-t border-hairline pt-4' : ''}>
                  <div className="mb-2 flex items-center justify-between">
                    <h3 className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                      Recent Investigations
                    </h3>
                    {recentPrompts.length > 0 && (
                      <button
                        type="button"
                        onClick={onClearHistory}
                        className="font-mono text-[10px] text-zinc-500 hover:text-roselore"
                      >
                        Clear
                      </button>
                    )}
                  </div>

                  {recentPrompts.length === 0 ? (
                    <p className="rounded-xl border border-dashed border-hairline bg-obsidian md:bg-obsidian/40 p-4 text-center text-xs text-zinc-500">
                      No recent searches recorded in this browser yet.
                    </p>
                  ) : (
                    <div className="space-y-1.5">
                      {recentPrompts.map((p) => (
                        <button
                          key={p}
                          type="button"
                          onClick={() => onRunPrompt(p)}
                          className="flex w-full items-center justify-between gap-2 rounded-xl border border-hairline bg-obsidian md:bg-obsidian/60 px-3 py-2 text-left text-xs text-zinc-300 transition hover:border-amberlink/55 hover:text-amber-200"
                        >
                          <span className="truncate">{p}</span>
                          <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-zinc-600" />
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* CATEGORY 5: DISPLAY & BOARD */}
            {activeCategory === 'display' && (
              <div className="space-y-5">
                {/* Whiteboard Surface Theme */}
                <section className="rounded-xl border border-hairline bg-obsidian md:bg-obsidian/65 p-3.5 space-y-2.5">
                  <h3 className="text-xs font-semibold text-zinc-100">
                    Whiteboard Surface
                  </h3>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => onChangeSurfaceTheme('dark')}
                      className={`inline-flex items-center justify-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs transition ${
                        surfaceTheme === 'dark'
                          ? 'border-amberlink bg-amberlink/15 text-amber-200'
                          : 'border-hairline bg-slatecard text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      <Moon className="h-3.5 w-3.5" /> Dark Slate
                    </button>
                    <button
                      type="button"
                      onClick={() => onChangeSurfaceTheme('paper')}
                      className={`inline-flex items-center justify-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs transition ${
                        surfaceTheme === 'paper'
                          ? 'border-tealrecord bg-tealrecord/15 text-tealrecord'
                          : 'border-hairline bg-slatecard text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      <Sun className="h-3.5 w-3.5" /> Clean Paper
                    </button>
                  </div>
                </section>

                {/* Auto-Layout Mode */}
                <section className="rounded-xl border border-hairline bg-obsidian md:bg-obsidian/65 p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-semibold text-zinc-100">
                      Board Auto-Layout
                    </h3>
                    <button
                      type="button"
                      onClick={onResetCardPositions}
                      className="inline-flex items-center gap-1 font-mono text-[10px] text-amberlink hover:underline"
                    >
                      <RotateCcw className="h-3 w-3" />
                      Reset cards
                    </button>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        { id: 'flow', label: 'Flow', icon: GitBranch },
                        { id: 'zones', label: 'Zones', icon: LayoutGrid },
                        { id: 'timeline', label: 'Timeline', icon: Clock },
                      ] as const
                    ).map((m) => {
                      const Icon = m.icon;
                      const active = layoutMode === m.id;
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => onChangeLayoutMode(m.id)}
                          className={`inline-flex items-center justify-center gap-1 rounded-lg border px-2 py-1.5 text-xs transition ${
                            active
                              ? 'border-amberlink bg-amberlink/15 text-amber-200'
                              : 'border-hairline bg-slatecard text-zinc-400 hover:text-zinc-200'
                          }`}
                        >
                          <Icon className="h-3.5 w-3.5" />
                          <span>{m.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </section>

                {/* Board Grid Motion */}
                <section className="rounded-xl border border-hairline bg-obsidian md:bg-obsidian/60 p-3.5 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h3 className="text-xs font-semibold text-zinc-100">
                        Board Grid Motion
                      </h3>
                      <p className="text-[11px] text-zinc-400">
                        Subtle architectural dot-grid, drafting lamp highlight &amp; signal traces behind the workspace.
                      </p>
                    </div>
                    <input
                      type="checkbox"
                      checked={ambientMotion}
                      onChange={onToggleAmbientMotion}
                      className="h-4 w-4 shrink-0 accent-amber-500"
                    />
                  </div>
                </section>

                {/* Provenance Tier Legend */}
                <section className="space-y-2 border-t border-hairline pt-4">
                  <h3 className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                    Provenance Tiers
                  </h3>
                  <div className="space-y-1.5">
                    {TIER_ORDER.map((tier) => {
                      const meta = TIER_META[tier];
                      const desc =
                        tier === 'primary'
                          ? 'FOIA, courts, 990s, LEIs, LittleSis & RDAP/DNS.'
                          : tier === 'community'
                            ? 'Reddit, Hacker News, Stack Exchange & @handles.'
                            : tier === 'archive'
                              ? 'Wikidata, Internet Archive scans & rare books.'
                              : tier === 'scholarship'
                                ? 'ORCID researchers, papers & monographs.'
                                : 'YouTube, Wiby indie sites & live web search.';
                      return (
                        <div
                          key={tier}
                          className="rounded-xl border border-hairline bg-obsidian md:bg-obsidian/55 px-3 py-2"
                        >
                          <div className={`flex items-center gap-1.5 text-xs font-semibold ${meta.colorClass}`}>
                            <span className={`h-2 w-2 rounded-full ${meta.dotClass}`} />
                            {meta.label}
                          </div>
                          <p className="mt-0.5 text-[11px] text-zinc-500">{desc}</p>
                        </div>
                      );
                    })}
                  </div>
                </section>

                {/* Keyboard shortcuts */}
                <section className="space-y-1.5 border-t border-hairline pt-4">
                  <h3 className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                    Keyboard Shortcuts
                  </h3>
                  <div className="space-y-1 font-mono text-[11px] text-zinc-400">
                    <div className="flex justify-between">
                      <span>Focus search</span>
                      <kbd className="rounded border border-hairline bg-obsidian px-1.5 text-zinc-200">/</kbd>
                    </div>
                    <div className="flex justify-between">
                      <span>Toggle Dossier &amp; Brief</span>
                      <kbd className="rounded border border-hairline bg-obsidian px-1.5 text-zinc-200">B / I</kbd>
                    </div>
                    <div className="flex justify-between">
                      <span>Spotlight board cards</span>
                      <kbd className="rounded border border-hairline bg-obsidian px-1.5 text-zinc-200">F</kbd>
                    </div>
                    <div className="flex justify-between">
                      <span>Fit entire board</span>
                      <kbd className="rounded border border-hairline bg-obsidian px-1.5 text-zinc-200">R</kbd>
                    </div>
                    <div className="flex justify-between">
                      <span>Fly hops</span>
                      <kbd className="rounded border border-hairline bg-obsidian px-1.5 text-zinc-200">← / →</kbd>
                    </div>
                    <div className="flex justify-between">
                      <span>Collapse rails / panels</span>
                      <kbd className="rounded border border-hairline bg-obsidian px-1.5 text-zinc-200">Esc</kbd>
                    </div>
                  </div>
                </section>
              </div>
            )}
          </div>
        </div>
      </aside>
    </>
  );
}
