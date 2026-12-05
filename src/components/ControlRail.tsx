'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  Cpu,
  FolderOpen,
  History,
  Layers,
  Pin,
  PinOff,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import {
  AppSettings,
  CaseFile,
  InvestigationResponse,
  SearchLens,
  SourceId,
  SourceStatus,
  TrailStep,
} from '@/types/search';
import type { ReferralUrls } from '@/lib/supportConfig';
import type { HealthStore } from '@/lib/sourceHealth';
import { RailSourcesPanel } from './RailSourcesPanel';
import { RailEnginesPanel } from './RailEnginesPanel';
import { RailCasesPanel } from './RailCasesPanel';
import { RailHistoryPanel } from './RailHistoryPanel';
import { RailDisplayPanel } from './RailDisplayPanel';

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
  onReturnHome: () => void;
  // Lens & Sources
  lens: SearchLens;
  onSelectLens: (lens: SearchLens) => void;
  sourceStatuses: SourceStatus[];
  healthStore: HealthStore;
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
  onPruneTrailStep: (stepId: string) => void;
  recentPrompts: string[];
  onRunPrompt: (query: string) => void;
  onClearHistory: () => void;

  // Display & Board
  onResetCardPositions: () => void;

  // External open/mobile controls
  externalTrigger?: RailTrigger | null;
  mobileOpen?: boolean;
  onCloseMobile?: () => void;
}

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

export function ControlRail({
  lens,
  onSelectLens,
  sourceStatuses,
  healthStore,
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
  onPruneTrailStep,
  recentPrompts,
  onRunPrompt,
  onClearHistory,
  onResetCardPositions,
  externalTrigger,
  mobileOpen = false,
  onCloseMobile,
  onReturnHome,
}: ControlRailProps) {
  const railContainerRef = useRef<HTMLDivElement>(null);
  const openTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pointerInsideRef = useRef(false);

  const [activeCategory, setActiveCategory] = useState<RailCategory>('sources');
  const [hoverExpanded, setHoverExpanded] = useState(false);
  const [pinned, setPinned] = useState(false);

  // Unsaved edits live here, not in the tab panels: panels unmount when the
  // user switches tabs, and source toggles merge the engine draft when saving.
  const [draft, setDraft] = useState<AppSettings>(settings);

  const activeCase = cases.find((c) => c.id === activeCaseId) ?? cases[0];
  const [notesDraft, setNotesDraft] = useState(activeCase?.notes ?? '');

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

  const enabledSourceCount = Object.values(settings.enabledSources).filter(Boolean).length;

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
        <div className="flex h-full w-[52px] shrink-0 flex-col items-center justify-between border-r border-ink-line bg-ink-950 py-3.5 md:border-ink-line/90 md:bg-ink-900/95 md:backdrop-blur-md">
          <div className="flex flex-col items-center gap-2.5">
            {/* Brand glyph */}
            <button
              type="button"
              onClick={onReturnHome}
              title="Kestrel: return home"
              className="mb-1 flex h-8 w-8 items-center justify-center overflow-hidden rounded-lg border border-ink-line bg-ink-950 transition hover:border-accent/60"
            >
              <img
                src="/brand/kestrel-mark-128.png"
                alt="Kestrel"
                className="h-full w-full object-cover"
              />
            </button>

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
                      ? 'border-ink-line bg-ink-850 text-ink-50 before:absolute before:-left-[9px] before:top-2 before:bottom-2 before:w-[2px] before:rounded-full before:bg-accent'
                      : 'border-transparent text-ink-400 hover:border-ink-line hover:bg-ink-950/80 hover:text-ink-100'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  {item.id === 'engines' && (
                    <span
                      className={`absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full ${
                        activeNanoReady ? 'bg-ink-200' : 'bg-ink-600'
                      }`}
                    />
                  )}
                  {badgeText && (
                    <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full border border-ink-line bg-ink-950 px-1 font-mono text-[9px] text-ink-300">
                      {badgeText}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Expandable Categorized Drawer */}
        <div
          className={`flex h-full flex-col overflow-hidden border-r border-ink-line bg-ink-900 shadow-2xl md:bg-ink-900/95 md:backdrop-blur-xl transition-all duration-200 ease-out ${
            isExpanded
              ? `${panelWidthClass} opacity-100`
              : 'w-0 border-r-0 opacity-0 pointer-events-none'
          }`}
        >
          {/* Drawer Header */}
          <div className="flex shrink-0 items-center justify-between border-b border-ink-line px-4 py-3">
            <div className="min-w-0">
              <p className="text-[10px] font-mono uppercase tracking-wider text-ink-50">
                Command Rail
              </p>
              <h2 className="truncate text-sm font-semibold text-ink-100">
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
                    ? 'border-ink-50/50 bg-ink-50/15 text-ink-50'
                    : 'border-ink-line text-ink-400 hover:bg-ink-950 hover:text-ink-100'
                }`}
              >
                {pinned ? <Pin className="h-3.5 w-3.5" /> : <PinOff className="h-3.5 w-3.5" />}
              </button>
              <button
                type="button"
                onClick={collapseAll}
                title="Collapse drawer (Esc)"
                className="inline-flex items-center gap-1 rounded-lg border border-ink-line bg-ink-950 px-2 py-1.5 text-xs font-medium text-ink-200 transition hover:border-ink-600 hover:text-white md:bg-transparent md:px-1.5 md:text-ink-400 md:hover:bg-ink-950 md:hover:text-ink-100"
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
              <RailSourcesPanel
                lens={lens}
                onSelectLens={onSelectLens}
                sourceStatuses={sourceStatuses}
                healthStore={healthStore}
                testingConnectors={testingConnectors}
                onTestConnectors={onTestConnectors}
                sweepTiming={sweepTiming}
                filteredOutCount={filteredOutCount}
                activeSourceFilter={activeSourceFilter}
                onFilterBySource={onFilterBySource}
                settings={settings}
                draft={draft}
                setDraft={setDraft}
                onSaveSettings={onSaveSettings}
              />
            )}

            {activeCategory === 'engines' && (
              <RailEnginesPanel
                settings={settings}
                draft={draft}
                setDraft={setDraft}
                onSaveSettings={onSaveSettings}
                hasServerCourtListener={hasServerCourtListener}
                hasServerFreeWeb={hasServerFreeWeb}
                referrals={referrals}
              />
            )}

            {activeCategory === 'cases' && (
              <RailCasesPanel
                cases={cases}
                activeCase={activeCase}
                notesDraft={notesDraft}
                setNotesDraft={setNotesDraft}
                onSelectCase={onSelectCase}
                onCreateCase={onCreateCase}
                onSaveNotes={onSaveNotes}
                onRemoveCaseItem={onRemoveCaseItem}
                onDeleteCase={onDeleteCase}
                onPivotQuery={onPivotQuery}
              />
            )}

            {activeCategory === 'history' && (
              <RailHistoryPanel
                trail={trail}
                activeStepIndex={activeStepIndex}
                onSelectTrailStep={onSelectTrailStep}
                onPruneTrailStep={onPruneTrailStep}
                recentPrompts={recentPrompts}
                onRunPrompt={onRunPrompt}
                onClearHistory={onClearHistory}
              />
            )}

            {activeCategory === 'display' && (
              <RailDisplayPanel
                onResetCardPositions={onResetCardPositions}
              />
            )}
          </div>
        </div>
      </aside>
    </>
  );
}
