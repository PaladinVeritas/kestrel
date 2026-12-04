'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AppSettings,
  BoardDensityMode,
  BoardLayoutMode,
  BoardManualLink,
  BoardNode,
  BoardNoteCard,
  BoardSurfaceTheme,
  BridgeEntity,
  CaseFile,
  InvestigationResponse,
  SearchLens,
  SearchRecord,
  SourceId,
  SourceTier,
  TrailStep,
  WorkspaceModeId,
} from '@/types/search';
import { DEFAULT_APP_SETTINGS } from '@/lib/sourcesMeta';
import {
  AI_PROVIDER_PRESETS,
  detectProviderFromKeyPrefix,
  normalizeAiProvider,
} from '@/lib/aiProviders';
import {
  WORKSPACE_MODES,
  inferModeFromLens,
  normalizeWorkspaceMode,
} from '@/lib/modes';
import {
  clientHandledSourceIds,
  relaySweepConfig,
  mergeClientAndServerInvestigation,
  runClientDirectConnectors,
} from '@/lib/clientSearch';
import { buildBoardLayout } from '@/lib/board/boardLayout';
import {
  collectDescendantStepIds,
  computeBranchLineage,
} from '@/lib/board/branchLineage';
import { deriveBranchQueryForNode } from '@/lib/board/branchQuery';
import {
  buildConnectorPath,
  CardRect,
  clamp,
} from '@/lib/board/connectorPath';
import {
  clampZoom,
  ViewportState,
  zoomAroundCenter,
} from '@/lib/board/viewport';
import { detectOsintTarget } from '@/lib/osintDetect';
import {
  createLocalCase,
  deleteLocalCase,
  loadLocalCases,
  removeLocalCaseItem,
  togglePinLocalCase,
  updateLocalCase,
} from '@/lib/localCases';
import type { PublicSupportConfig } from '@/lib/supportConfig';
import { KeysSupportModal, ModalTab } from './KeysSupportModal';
import {
  broadcastBoardSync,
  loadBoardExtras,
  loadBoardSnapshot,
  saveBoardExtras,
  saveBoardSnapshot,
  subscribeBoardSync,
} from '@/lib/workspaceSync';
import AmbientBackdrop from './AmbientBackdrop';
import { ControlRail, RailCategory, RailTrigger } from './ControlRail';
import { AnalystNoteCard, NOTE_SIZE } from './AnalystNoteCard';
import { BoardCard } from './BoardCard';
import { BoardConnectors } from './BoardConnectors';
import { BoardDock, DockMenu } from './BoardDock';
import { BoardTopBar } from './BoardTopBar';
import { BoardZones } from './BoardZones';
import { LinkModeBanner } from './LinkModeBanner';
import { MobileTopBar } from './MobileTopBar';
import { SweepLoader } from './SweepLoader';
import { CardContextMenu, CardContextMenuState } from './CardContextMenu';
import { HeroEntry } from './HeroEntry';
import { Minimap } from './Minimap';
import { MobileBoardControls } from './MobileBoardControls';
import { MobileCardPreview } from './MobileCardPreview';
import { MobileTabBar, MobileViewTab } from './MobileTabBar';
import { DossierDrawer, DossierTab } from './DossierDrawer';
import { TimelineBucket } from './TimelineStrip';
import { copyCitation } from '@/lib/citation';
import { setUpstreamTransport } from '@/lib/connectors/http';
import { probeRelay, RelayInfo, relayTransport } from '@/lib/relay';
import { HealthStore, loadHealthStore, recordSweep } from '@/lib/sourceHealth';
import { CustomSource, loadCustomSources, saveCustomSources } from '@/lib/customSources';

const SETTINGS_STORAGE_KEY = 'darksearch_settings_v1';
const HISTORY_STORAGE_KEY = 'darksearch_history_v1';
const AMBIENT_STORAGE_KEY = 'darksearch_ambient_v1';
const MODE_STORAGE_KEY = 'darksearch_workspace_mode_v1';

type TouchSession =
  | {
      mode: 'pan';
      startX: number;
      startY: number;
      startVpX: number;
      startVpY: number;
    }
  | {
      mode: 'pinch';
      startDist: number;
      startZoom: number;
      startMidX: number;
      startMidY: number;
      startVpX: number;
      startVpY: number;
    };

type DragSession =
  | {
      kind: 'pan';
      startClientX: number;
      startClientY: number;
      startVpX: number;
      startVpY: number;
      moved: boolean;
    }
  | {
      kind: 'node';
      nodeId: string;
      startClientX: number;
      startClientY: number;
      startOffsetX: number;
      startOffsetY: number;
      moved: boolean;
    }
  | {
      kind: 'note';
      noteId: string;
      startClientX: number;
      startClientY: number;
      startX: number;
      startY: number;
      moved: boolean;
    };

export function EvidenceBoardWorkspace() {
  const canvasHostRef = useRef<HTMLDivElement>(null);
  const canvasStageRef = useRef<HTMLDivElement>(null);
  const zoomLabelRef = useRef<HTMLSpanElement>(null);
  const minimapViewportRef = useRef<SVGRectElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const spotlightInputRef = useRef<HTMLInputElement>(null);
  const dockRef = useRef<HTMLDivElement>(null);
  const senderIdRef = useRef<string>(
    `desk-${Math.random().toString(36).slice(2, 9)}`,
  );

  // Trail & Selection
  const [trail, setTrail] = useState<TrailStep[]>([]);
  const [activeStepIndex, setActiveStepIndex] = useState<number>(-1);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [freshStepIds, setFreshStepIds] = useState<Set<string>>(new Set());

  // Prompt & Search State
  const [prompt, setPrompt] = useState('');
  const [workspaceMode, setWorkspaceMode] =
    useState<WorkspaceModeId>('general');
  // Each mode maps to exactly one lens; the lens is never chosen separately.
  const lens: SearchLens = WORKSPACE_MODES[workspaceMode].defaultLens;
  const [branchMode, setBranchMode] = useState<'branch' | 'new'>('branch');
  const [loading, setLoading] = useState(false);
  const [synthesizingStepIds, setSynthesizingStepIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [supportConfig, setSupportConfig] =
    useState<PublicSupportConfig | null>(null);
  const [keysModalOpen, setKeysModalOpen] = useState(false);
  const [modalInitialTab, setModalInitialTab] = useState<ModalTab>('byok');
  const searchAbortRef = useRef<AbortController | null>(null);
  const synthAbortMapRef = useRef<Map<string, AbortController>>(new Map());
  const trailRef = useRef<TrailStep[]>(trail);
  const activeStepIndexRef = useRef<number>(activeStepIndex);
  const dossierOpenRef = useRef<boolean>(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [recentPrompts, setRecentPrompts] = useState<string[]>([]);
  const detectedOsintTarget = useMemo(
    () => detectOsintTarget(prompt, { lens }),
    [prompt, lens],
  );

  // Whiteboard Modes & Extras
  const [layoutMode, setLayoutMode] = useState<BoardLayoutMode>('flow');
  const [boardDensity, setBoardDensity] = useState<BoardDensityMode>('compact');
  const [surfaceTheme, setSurfaceTheme] = useState<BoardSurfaceTheme>('dark');
  const [ambientMotion, setAmbientMotion] = useState(true);
  const [dragOffsets, setDragOffsets] = useState<
    Record<string, { x: number; y: number }>
  >({});
  const [notes, setNotes] = useState<BoardNoteCard[]>([]);
  const [manualLinks, setManualLinks] = useState<BoardManualLink[]>([]);
  const [collapsedSources, setCollapsedSources] = useState<Set<string>>(
    new Set(),
  );
  const [expandedSources, setExpandedSources] = useState<Set<string>>(
    new Set(),
  );
  const [isolatedBranchId, setIsolatedBranchId] = useState<string | null>(null);
  const [minimapOverride, setMinimapOverride] = useState<boolean | null>(null);
  const [extrasLoaded, setExtrasLoaded] = useState(false);

  // Left Control Rail & Right Dossier Drawer
  const [railTrigger, setRailTrigger] = useState<RailTrigger | null>(null);
  const [mobileRailOpen, setMobileRailOpen] = useState(false);
  const [isMobileViewport, setIsMobileViewport] = useState(false);
  const [mobileTab, setMobileTab] = useState<MobileViewTab>('evidence');

  const [dossierOpen, setDossierOpen] = useState(false);
  const [dossierExpandedSplit, setDossierExpandedSplit] = useState(false);
  const [dossierTab, setDossierTab] = useState<DossierTab>('brief');
  const [briefUnread, setBriefUnread] = useState(false);
  const [dossierSourceFilter, setDossierSourceFilter] = useState<
    SourceId | 'all'
  >('all');
  const [dossierEntityFilter, setDossierEntityFilter] =
    useState<BridgeEntity | null>(null);
  const [dossierYearFilter, setDossierYearFilter] =
    useState<TimelineBucket | null>(null);
  const [highlightedRecordIndex, setHighlightedRecordIndex] = useState<
    number | null
  >(null);

  // Board Tools & HUD State
  const [linkMode, setLinkMode] = useState(false);
  const [linkSourceId, setLinkSourceId] = useState<string | null>(null);
  const [tierFilter, setTierFilter] = useState<SourceTier | 'all'>('all');
  const [spotlightQuery, setSpotlightQuery] = useState('');
  const [spotlightOpen, setSpotlightOpen] = useState(false);
  const [dockMenu, setDockMenu] = useState<DockMenu>(
    null,
  );
  const [tourActive, setTourActive] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [cardContextMenu, setCardContextMenu] =
    useState<CardContextMenuState | null>(null);

  // Viewport Pan & Zoom (Ref-driven for 60 FPS transforms)
  const [, setViewport] = useState<ViewportState>({
    x: 80,
    y: 120,
    zoom: 0.85,
  });
  const viewportRef = useRef<ViewportState>({ x: 80, y: 120, zoom: 0.85 });
  const hostSizeRef = useRef<{ width: number; height: number }>({
    width: 1280,
    height: 800,
  });
  const minimapScaleRef = useRef({
    mw: 176,
    mh: 110,
    minX: -400,
    minY: -300,
    s: 0.2,
    offX: 0,
    offY: 0,
  });
  const wheelSyncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hoverTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const applyViewportDom = useCallback((vp: ViewportState) => {
    viewportRef.current = vp;
    if (canvasStageRef.current) {
      canvasStageRef.current.style.transform = `translate3d(${vp.x}px, ${vp.y}px, 0) scale(${vp.zoom})`;
    }
    if (zoomLabelRef.current) {
      zoomLabelRef.current.textContent = `${Math.round(vp.zoom * 100)}%`;
    }
    const mmRect = minimapViewportRef.current;
    if (mmRect) {
      const mm = minimapScaleRef.current;
      const rx = (-vp.x / vp.zoom - mm.minX) * mm.s + mm.offX;
      const ry = (-vp.y / vp.zoom - mm.minY) * mm.s + mm.offY;
      const rw = (hostSizeRef.current.width / vp.zoom) * mm.s;
      const rh = (hostSizeRef.current.height / vp.zoom) * mm.s;
      mmRect.setAttribute('x', String(rx));
      mmRect.setAttribute('y', String(ry));
      mmRect.setAttribute('width', String(Math.max(1, rw)));
      mmRect.setAttribute('height', String(Math.max(1, rh)));
    }
  }, []);

  const setViewportSynced = useCallback(
    (next: ViewportState | ((prev: ViewportState) => ViewportState)) => {
      const resolved =
        typeof next === 'function' ? next(viewportRef.current) : next;
      applyViewportDom(resolved);
      setViewport(resolved);
    },
    [applyViewportDom],
  );

  const dragSessionRef = useRef<DragSession | null>(null);
  const touchSessionRef = useRef<TouchSession | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const spaceHeldRef = useRef(false);
  const [spaceCursor, setSpaceCursor] = useState(false);
  const vpAnimRafRef = useRef<number | null>(null);
  const tourTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Settings & Server Info
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_APP_SETTINGS);
  // Local relay: null while off, not checked yet, or not running.
  const [relayInfo, setRelayInfo] = useState<RelayInfo | null>(null);
  const [relayChecking, setRelayChecking] = useState(false);

  const checkRelay = useCallback(async (): Promise<RelayInfo | null> => {
    setRelayChecking(true);
    const info = await probeRelay();
    setUpstreamTransport(info ? relayTransport : null);
    // Same answer as last time: keep the object so the workspace doesn't re-render.
    setRelayInfo((prev) =>
      prev && info && prev.version === info.version && prev.socks === info.socks ? prev : info,
    );
    setRelayChecking(false);
    return info;
  }, []);

  // Recent live outcomes per connector (src/lib/sourceHealth.ts).
  const [healthStore, setHealthStore] = useState<HealthStore>({});
  const [testingConnectors, setTestingConnectors] = useState(false);
  useEffect(() => {
    setHealthStore(loadHealthStore());
  }, []);

  const [customSources, setCustomSources] = useState<CustomSource[]>([]);
  useEffect(() => {
    setCustomSources(loadCustomSources());
  }, []);
  const updateCustomSources = (next: CustomSource[]) => {
    setCustomSources(next);
    saveCustomSources(next);
  };

  useEffect(() => {
    if (settings.relayEnabled) {
      void checkRelay();
    } else {
      setUpstreamTransport(null);
      setRelayInfo(null);
    }
  }, [settings.relayEnabled, checkRelay]);
  const [settingsLoaded, setSettingsLoaded] = useState(false);
  const [hasServerCourtListener, setHasServerCourtListener] = useState(false);
  const [hasServerFreeWeb, setHasServerFreeWeb] = useState(false);

  // Case Files
  const [cases, setCases] = useState<CaseFile[]>([]);
  const [activeCaseId, setActiveCaseId] = useState<string>('case-default');

  const [hostSize, setHostSize] = useState({ width: 1280, height: 800 });

  // Measure viewport host reliably (always mounted so ResizeObserver stays valid)
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 767px)');
    const updateMq = () => setIsMobileViewport(mq.matches);
    updateMq();
    mq.addEventListener('change', updateMq);

    const el = canvasHostRef.current;
    if (!el) return () => mq.removeEventListener('change', updateMq);
    const update = () => {
      const nextSize = {
        width: Math.max(el.clientWidth, 320),
        height: Math.max(el.clientHeight, 240),
      };
      hostSizeRef.current = nextSize;
      setHostSize(nextSize);
    };
    update();
    const obs = new ResizeObserver(update);
    obs.observe(el);
    return () => {
      obs.disconnect();
      mq.removeEventListener('change', updateMq);
    };
  }, []);

  const boardLayout = useMemo(
    () =>
      buildBoardLayout(trail, layoutMode, collapsedSources, {
        density: boardDensity,
        expandedSources,
      }),
    [trail, layoutMode, collapsedSources, boardDensity, expandedSources],
  );

  // Layout from the current board settings, overriding state that was just set
  // but hasn't re-rendered yet (callers focus/fit before the next render).
  const relayout = (o: {
    trail?: TrailStep[];
    mode?: BoardLayoutMode;
    collapsed?: Set<string>;
    density?: BoardDensityMode;
    expanded?: Set<string>;
  } = {}) =>
    buildBoardLayout(o.trail ?? trail, o.mode ?? layoutMode, o.collapsed ?? collapsedSources, {
      density: o.density ?? boardDensity,
      expandedSources: o.expanded ?? expandedSources,
    });
  // The cross-tab sync subscription is registered once on mount.
  const relayoutRef = useRef(relayout);
  useEffect(() => {
    relayoutRef.current = relayout;
  });

  const boardNodeIds = useMemo(
    () => new Set(boardLayout.nodes.map((n) => n.id)),
    [boardLayout.nodes],
  );

  // Live count of currently visible records per source card (used to show +more on compact pills)
  const onBoardSourceCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const n of boardLayout.nodes) {
      if (n.type === 'record' && n.sourceId) {
        const key = `src:${n.stepId}:${n.sourceId}`;
        map.set(key, (map.get(key) ?? 0) + 1);
      }
    }
    return map;
  }, [boardLayout.nodes]);

  // Live position map incorporating manual drag offsets + Analyst Note cards
  const cardRectMap = useMemo(() => {
    const map = new Map<string, CardRect>();
    for (const n of boardLayout.nodes) {
      const off = dragOffsets[n.id];
      map.set(n.id, {
        x: n.x + (off?.x ?? 0),
        y: n.y + (off?.y ?? 0),
        width: n.width,
        height: n.height,
      });
    }
    for (const note of notes) {
      map.set(note.id, {
        x: note.x,
        y: note.y,
        width: NOTE_SIZE.width,
        height: NOTE_SIZE.height,
      });
    }
    return map;
  }, [boardLayout.nodes, dragOffsets, notes]);

  // Expanded bounding box including dragged nodes & custom notes
  const liveBounds = useMemo(() => {
    if (cardRectMap.size === 0 && boardLayout.zones.length === 0) {
      return boardLayout.bounds;
    }
    let minX = boardLayout.bounds.minX;
    let minY = boardLayout.bounds.minY;
    let maxX = boardLayout.bounds.maxX;
    let maxY = boardLayout.bounds.maxY;
    for (const r of cardRectMap.values()) {
      minX = Math.min(minX, r.x);
      minY = Math.min(minY, r.y);
      maxX = Math.max(maxX, r.x + r.width);
      maxY = Math.max(maxY, r.y + r.height);
    }
    return { minX, minY, maxX, maxY };
  }, [boardLayout.bounds, boardLayout.zones.length, cardRectMap]);

  const stopViewportAnim = useCallback(() => {
    if (vpAnimRafRef.current !== null) {
      cancelAnimationFrame(vpAnimRafRef.current);
      vpAnimRafRef.current = null;
    }
  }, []);

  const animateViewportTo = useCallback(
    (targetX: number, targetY: number, targetZoom: number, durationMs = 500) => {
      stopViewportAnim();
      const startVp = { ...viewportRef.current };
      const startTime = performance.now();

      const tick = (now: number) => {
        const rawT = Math.min(1, (now - startTime) / durationMs);
        const eased = 1 - Math.pow(1 - rawT, 3);
        const vpNow = {
          x: startVp.x + (targetX - startVp.x) * eased,
          y: startVp.y + (targetY - startVp.y) * eased,
          zoom: startVp.zoom + (targetZoom - startVp.zoom) * eased,
        };
        applyViewportDom(vpNow);
        if (rawT < 1) {
          vpAnimRafRef.current = requestAnimationFrame(tick);
        } else {
          vpAnimRafRef.current = null;
          setViewport(vpNow);
        }
      };

      vpAnimRafRef.current = requestAnimationFrame(tick);
    },
    [applyViewportDom, stopViewportAnim],
  );

  const zoomBy = useCallback(
    (delta: number, durationMs: number) => {
      const next = zoomAroundCenter(viewportRef.current, delta, hostSize);
      animateViewportTo(next.x, next.y, next.zoom, durationMs);
    },
    [animateViewportTo, hostSize],
  );

  const fitBounds = useCallback(
    (
      b: { minX: number; minY: number; maxX: number; maxY: number },
      animate = true,
    ) => {
      const el = canvasHostRef.current;
      const w = el ? Math.max(el.clientWidth, 320) : hostSize.width;
      const h = el ? Math.max(el.clientHeight, 240) : hostSize.height;
      const isMob = w < 768;
      const padX = isMob ? 18 : 72;
      const padTop = isMob ? (trail.length > 1 ? 184 : 148) : 92;
      const padBottom = isMob ? (selectedNodeId ? 196 : 108) : 86;
      const availW = Math.max(w - padX * 2, 180);
      const availH = Math.max(h - padTop - padBottom, 160);
      const bw = Math.max(b.maxX - b.minX, 260);
      const bh = Math.max(b.maxY - b.minY, 180);

      const zoom = clamp(Math.min(availW / bw, availH / bh), 0.25, 1.25);
      const cx = (b.minX + b.maxX) / 2;
      const cy = (b.minY + b.maxY) / 2;
      const tx = w / 2 - cx * zoom;
      const ty = (padTop + (h - padBottom)) / 2 - cy * zoom;

      if (animate) {
        animateViewportTo(tx, ty, zoom, 520);
      } else {
        stopViewportAnim();
        setViewportSynced({ x: tx, y: ty, zoom });
      }
    },
    [
      animateViewportTo,
      hostSize.height,
      hostSize.width,
      selectedNodeId,
      setViewportSynced,
      stopViewportAnim,
      trail.length,
    ],
  );

  const focusStep = useCallback(
    (stepId: string, layoutOverride?: typeof boardLayout) => {
      const lay = layoutOverride ?? boardLayout;
      const zone = lay.zones.find((z) => z.stepId === stepId);
      if (zone) {
        fitBounds(
          {
            minX: zone.x,
            minY: zone.y,
            maxX: zone.x + zone.width,
            maxY: zone.y + zone.height,
          },
          true,
        );
        return;
      }
      const inq = lay.nodes.find((n) => n.id === `inq:${stepId}`);
      if (inq) {
        const el = canvasHostRef.current;
        const w = el ? el.clientWidth : hostSize.width;
        const h = el ? el.clientHeight : hostSize.height;
        const zoom = 0.92;
        const tx = w / 2 - (inq.x + inq.width / 2) * zoom;
        const ty = h * 0.35 - (inq.y + inq.height / 2) * zoom;
        animateViewportTo(tx, ty, zoom, 520);
      }
    },
    [animateViewportTo, boardLayout, fitBounds, hostSize.height, hostSize.width],
  );

  const focusCard = useCallback(
    (cardId: string) => {
      const rect = cardRectMap.get(cardId);
      if (!rect) return;
      const el = canvasHostRef.current;
      const w = el ? el.clientWidth : hostSize.width;
      const h = el ? el.clientHeight : hostSize.height;
      const zoom = clamp(Math.max(viewportRef.current.zoom, 0.92), 0.7, 1.3);
      const tx = w / 2 - (rect.x + rect.width / 2) * zoom;
      const ty = h / 2 - (rect.y + rect.height / 2) * zoom;
      animateViewportTo(tx, ty, zoom, 480);
    },
    [animateViewportTo, cardRectMap, hostSize.height, hostSize.width],
  );

  // Persist board extras after initial hydration. Skipped mid-drag (offsets
  // change every mousemove); clearing draggingId on mouseup saves the result.
  useEffect(() => {
    if (!extrasLoaded || draggingId) return;
    saveBoardExtras({
      offsets: dragOffsets,
      notes,
      manualLinks,
      surfaceTheme,
      layoutMode,
      density: boardDensity,
    });
  }, [
    dragOffsets,
    notes,
    manualLinks,
    surfaceTheme,
    layoutMode,
    boardDensity,
    extrasLoaded,
    draggingId,
  ]);

  // Keep mutable refs synchronized for non-blocking Phase 2 synthesis hydration
  useEffect(() => {
    trailRef.current = trail;
    activeStepIndexRef.current = activeStepIndex;
    dossierOpenRef.current = dossierOpen;
  }, [trail, activeStepIndex, dossierOpen]);

  // Dismiss card context menu on outside click or window blur
  useEffect(() => {
    if (!cardContextMenu) return;
    const onPointerDown = (ev: MouseEvent) => {
      const target = ev.target as HTMLElement | null;
      if (!target?.closest('[data-card-context-menu="true"]')) {
        setCardContextMenu(null);
      }
    };
    const onBlur = () => setCardContextMenu(null);
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('blur', onBlur);
    };
  }, [cardContextMenu]);

  // Clear isolated branch if its target node leaves the board
  useEffect(() => {
    if (!isolatedBranchId) return;
    const exists =
      boardLayout.nodes.some((n) => n.id === isolatedBranchId) ||
      notes.some((n) => n.id === isolatedBranchId);
    if (!exists) setIsolatedBranchId(null);
  }, [boardLayout.nodes, isolatedBranchId, notes]);

  // Hydrate settings, history, ambient motion, board snapshot, server info, cases & sync
  useEffect(() => {
    try {
      const savedAmbient = localStorage.getItem(AMBIENT_STORAGE_KEY);
      if (savedAmbient !== null) {
        setAmbientMotion(savedAmbient !== 'false');
      }

      // Settings get their own try: corrupt settings must not skip the
      // ?mode / ?keys handling and history restore below.
      try {
        const savedSettings = localStorage.getItem(SETTINGS_STORAGE_KEY);
        const rawParsed: unknown = savedSettings ? JSON.parse(savedSettings) : null;
        if (rawParsed && typeof rawParsed === 'object') {
          // Drop fields whose type differs from the defaults (e.g. a null key).
          const parsed = Object.fromEntries(
            Object.entries(rawParsed).filter(([key, value]) => {
              const fallback = (DEFAULT_APP_SETTINGS as unknown as Record<string, unknown>)[key];
              return fallback === undefined || typeof value === typeof fallback;
            }),
          ) as Partial<AppSettings>;
          const prefixProv = parsed.nanogptApiKey
            ? detectProviderFromKeyPrefix(parsed.nanogptApiKey)
            : null;
          const explicitProv = parsed.aiProvider
            ? normalizeAiProvider(parsed.aiProvider)
            : null;
          const migratedProvider =
            explicitProv === 'custom'
              ? 'custom'
              : prefixProv ??
                explicitProv ??
                DEFAULT_APP_SETTINGS.aiProvider ??
                'openrouter';
          const rawSavedModel = parsed.nanogptModel?.trim() || '';
          const wrongOpenRouterModel =
            migratedProvider !== 'openrouter' &&
            rawSavedModel === AI_PROVIDER_PRESETS.openrouter.defaultModel;
          setSettings({
            ...DEFAULT_APP_SETTINGS,
            ...parsed,
            aiProvider: migratedProvider,
            aiBaseUrl: parsed.aiBaseUrl ?? '',
            nanogptModel:
              rawSavedModel && !wrongOpenRouterModel
                ? rawSavedModel
                : AI_PROVIDER_PRESETS[migratedProvider].defaultModel ||
                  DEFAULT_APP_SETTINGS.nanogptModel,
            clientDirectFetch: parsed.clientDirectFetch !== false,
            enabledSources: {
              ...DEFAULT_APP_SETTINGS.enabledSources,
              ...(parsed.enabledSources ?? {}),
            },
          });
        }
      } catch {
        // Corrupt settings: keep defaults
      }

      const savedMode = localStorage.getItem(MODE_STORAGE_KEY);
      if (savedMode) {
        const normMode = normalizeWorkspaceMode(savedMode);
        setWorkspaceMode(normMode);
      }

      if (typeof window !== 'undefined' && window.location.search) {
        const qp = new URLSearchParams(window.location.search);
        const rawMode = qp.get('mode');
        if (rawMode) {
          const urlMode = normalizeWorkspaceMode(rawMode);
          setWorkspaceMode(urlMode);
          localStorage.setItem(MODE_STORAGE_KEY, urlMode);
        }
        if (qp.get('keys') === '1') {
          setModalInitialTab('byok');
          setKeysModalOpen(true);
        } else if (qp.get('support') === '1' || qp.get('upgrade') === '1') {
          setModalInitialTab('support');
          setKeysModalOpen(true);
        }
      }

      const savedHistory = localStorage.getItem(HISTORY_STORAGE_KEY);
      if (savedHistory) {
        const parsedHist = JSON.parse(savedHistory);
        if (Array.isArray(parsedHist)) {
          setRecentPrompts(
            parsedHist.filter((x): x is string => typeof x === 'string'),
          );
        }
      }
    } catch {
      // Ignore corrupt localStorage
    } finally {
      setSettingsLoaded(true);
    }

    const extras = loadBoardExtras();
    setDragOffsets(extras.offsets);
    setNotes(extras.notes);
    setManualLinks(extras.manualLinks);
    setSurfaceTheme(extras.surfaceTheme);
    setLayoutMode(extras.layoutMode);
    const resolvedDensity: BoardDensityMode =
      extras.density === 'expanded' ? 'expanded' : 'compact';
    setBoardDensity(resolvedDensity);
    setExtrasLoaded(true);

    const snap = loadBoardSnapshot();
    if (snap && snap.trail.length > 0) {
      setTrail(snap.trail);
      setActiveStepIndex(snap.activeStepIndex);
      const targetStep =
        snap.trail[snap.activeStepIndex] ?? snap.trail[snap.trail.length - 1];
      if (targetStep) {
        setPrompt(targetStep.prompt);
        setWorkspaceMode(inferModeFromLens(targetStep.lens));
      }
      const initialLayout = buildBoardLayout(snap.trail, extras.layoutMode, undefined, {
        density: resolvedDensity,
      });
      requestAnimationFrame(() => {
        fitBounds(initialLayout.bounds, false);
      });
    }

    fetch('/api/config')
      .then((r) => r.json())
      .then(
        (
          d: PublicSupportConfig & {
            hasServerCourtListenerToken?: boolean;
            hasServerFreeWeb?: boolean;
          },
        ) => {
          setSupportConfig(d);
          setHasServerCourtListener(Boolean(d.hasServerCourtListenerToken));
          setHasServerFreeWeb(Boolean(d.hasServerFreeWeb));
        },
      )
      .catch(() => {});

    const localCases = loadLocalCases();
    if (localCases.length > 0) {
      setCases(localCases);
      setActiveCaseId(localCases[0].id);
    }

    const unsubscribe = subscribeBoardSync(senderIdRef.current, (payload) => {
      if (payload.type === 'trail_update' && Array.isArray(payload.trail)) {
        const nextTrail = payload.trail;
        const nextIdx =
          typeof payload.activeStepIndex === 'number'
            ? payload.activeStepIndex
            : nextTrail.length - 1;
        setTrail(nextTrail);
        setActiveStepIndex(nextIdx);
        const latest = nextTrail[nextIdx];
        if (latest) {
          setFreshStepIds(new Set([latest.id]));
          const built = relayoutRef.current({ trail: nextTrail });
          setTimeout(() => focusStep(latest.id, built), 60);
        }
      } else if (payload.type === 'cases_update') {
        const updatedCases = loadLocalCases();
        if (updatedCases.length > 0) {
          setCases(updatedCases);
        }
      }
    });

    return () => {
      unsubscribe();
      stopViewportAnim();
      searchAbortRef.current?.abort();
      for (const ctrl of synthAbortMapRef.current.values()) {
        ctrl.abort();
      }
      synthAbortMapRef.current.clear();
      if (wheelSyncTimerRef.current) clearTimeout(wheelSyncTimerRef.current);
      if (hoverTimerRef.current) clearTimeout(hoverTimerRef.current);
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Cursor-centered wheel zoom on canvas host (ref-driven for 60 FPS)
  useEffect(() => {
    const el = canvasHostRef.current;
    if (!el) return;

    const onWheel = (e: WheelEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest('[data-scrollable="true"]')) {
        return;
      }
      e.preventDefault();
      setCardContextMenu(null);
      stopViewportAnim();
      setTourActive(false);

      const rect = el.getBoundingClientRect();
      const vp = viewportRef.current;
      const factor = Math.exp(-e.deltaY * 0.0014);
      const nextZoom = clampZoom(vp.zoom * factor);
      const scale = nextZoom / vp.zoom;
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;

      applyViewportDom({
        x: mx - (mx - vp.x) * scale,
        y: my - (my - vp.y) * scale,
        zoom: nextZoom,
      });

      if (wheelSyncTimerRef.current) {
        clearTimeout(wheelSyncTimerRef.current);
      }
      wheelSyncTimerRef.current = setTimeout(() => {
        setViewport({ ...viewportRef.current });
      }, 120);
    };

    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [applyViewportDom, stopViewportAnim]);

  // Close dock popover on outside click
  useEffect(() => {
    if (!dockMenu) return;
    const onPointerDown = (e: MouseEvent) => {
      if (dockRef.current && !dockRef.current.contains(e.target as Node)) {
        setDockMenu(null);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, [dockMenu]);

  const selectedNode = useMemo(
    () => boardLayout.nodes.find((n) => n.id === selectedNodeId) ?? null,
    [boardLayout.nodes, selectedNodeId],
  );

  const activeStep = useMemo(() => {
    if (selectedNode) {
      return trail.find((s) => s.id === selectedNode.stepId) ?? null;
    }
    if (activeStepIndex >= 0 && activeStepIndex < trail.length) {
      return trail[activeStepIndex];
    }
    return trail[trail.length - 1] ?? null;
  }, [selectedNode, trail, activeStepIndex]);

  const activeResponse = activeStep?.response ?? null;

  const activeCase = useMemo(
    () => cases.find((c) => c.id === activeCaseId) ?? cases[0],
    [cases, activeCaseId],
  );

  const pinnedIds = useMemo(
    () => new Set((activeCase?.items ?? []).map((i) => i.id)),
    [activeCase],
  );

  const activeModeConfig = WORKSPACE_MODES[workspaceMode];

  const openKeysOrSupport = (tab: ModalTab = 'byok') => {
    setModalInitialTab(tab);
    setKeysModalOpen(true);
  };

  const handleSelectWorkspaceMode = (nextMode: WorkspaceModeId) => {
    setWorkspaceMode(nextMode);
    try {
      localStorage.setItem(MODE_STORAGE_KEY, nextMode);
    } catch {
      // Ignore storage errors
    }
  };

  const aiReady = Boolean(
    settings.nanogptApiKey.trim() &&
      (settings.useAiPlanner || settings.useAiSynthesis),
  );

  const webEngineReady = Boolean(
    hasServerFreeWeb ||
      (settings.freeWebProvider !== 'none' &&
        (settings.freeWebProvider === 'searxng'
          ? settings.searxngUrl.trim()
          : settings.freeWebApiKey.trim())),
  );

  const openRail = (category: RailCategory, pin = true) => {
    setRailTrigger({ category, pin, seq: Date.now() + Math.random() });
  };

  const openDossier = (tab: DossierTab) => {
    setDossierTab(tab);
    setDossierOpen(true);
    setMobileTab(tab);
    setBriefUnread(false);
  };

  const toggleDossier = () => {
    setDossierOpen((prev) => {
      const next = !prev;
      if (next) {
        setBriefUnread(false);
        if (dossierTab === 'card' && (!selectedNode || selectedNode.type === 'inquiry')) {
          setDossierTab('brief');
        }
      }
      return next;
    });
  };

  const nodeMatchesSpotlight = useCallback(
    (node: BoardNode) => {
      const q = spotlightQuery.trim().toLowerCase();
      if (!q) return true;
      const haystack = [
        node.label,
        node.sublabel ?? '',
        node.record?.title ?? '',
        node.record?.snippet ?? '',
        node.record?.sourceName ?? '',
        node.record?.authors.join(' ') ?? '',
        node.entity?.name ?? '',
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    },
    [spotlightQuery],
  );

  const spotlightMatchIds = useMemo(() => {
    const q = spotlightQuery.trim().toLowerCase();
    const set = new Set<string>();
    if (!q) return set;
    for (const n of boardLayout.nodes) {
      if (nodeMatchesSpotlight(n)) set.add(n.id);
    }
    for (const note of notes) {
      if (note.text.toLowerCase().includes(q)) set.add(note.id);
    }
    return set;
  }, [boardLayout.nodes, nodeMatchesSpotlight, notes, spotlightQuery]);

  const activeFocusId = isolatedBranchId ?? hoveredId ?? selectedNodeId;

  const branchLineage = useMemo(() => {
    if (!activeFocusId) return null;
    return computeBranchLineage(
      activeFocusId,
      boardLayout.nodes,
      boardLayout.edges,
      manualLinks,
    );
  }, [activeFocusId, boardLayout.nodes, boardLayout.edges, manualLinks]);

  const edgeGeometries = useMemo(() => {
    const map = new Map<string, ReturnType<typeof buildConnectorPath>>();
    for (const edge of boardLayout.edges) {
      const fromRect = cardRectMap.get(edge.fromId);
      const toRect = cardRectMap.get(edge.toId);
      if (!fromRect || !toRect) continue;
      map.set(
        edge.id,
        buildConnectorPath(
          fromRect,
          toRect,
          layoutMode === 'flow' && edge.kind !== 'cross_hop',
        ),
      );
    }
    return map;
  }, [boardLayout.edges, cardRectMap, layoutMode]);

  const nodeMatchesTier = useCallback(
    (node: BoardNode) => {
      if (tierFilter === 'all' || node.type === 'inquiry') {
        return true;
      }
      if (node.tier) return node.tier === tierFilter;
      if (node.type === 'entity' && node.entity) {
        return node.entity.recordIds.some((rid) => {
          const recNode = boardLayout.nodes.find(
            (x) => x.id === `rec:${node.stepId}:${rid}`,
          );
          return recNode?.tier === tierFilter;
        });
      }
      return true;
    },
    [boardLayout.nodes, tierFilter],
  );

  const goToHop = useCallback(
    (idx: number) => {
      if (idx < 0 || idx >= trail.length) return;
      const step = trail[idx];
      setActiveStepIndex(idx);
      focusStep(step.id);
      if (dossierOpen) {
        setSelectedNodeId(`inq:${step.id}`);
        if (dossierTab === 'card') setDossierTab('brief');
      } else {
        setSelectedNodeId(null);
      }
    },
    [dossierOpen, dossierTab, focusStep, trail],
  );

  // The tour reads these through refs so layout changes and finished briefs
  // don't restart playback from hop 1.
  const focusStepRef = useRef(focusStep);
  useEffect(() => {
    focusStepRef.current = focusStep;
  }, [focusStep]);

  // Auto-Tour chronological playback across hops
  useEffect(() => {
    if (!tourActive) {
      if (tourTimerRef.current) {
        clearInterval(tourTimerRef.current);
        tourTimerRef.current = null;
      }
      return;
    }

    const trail = trailRef.current;
    const focusStep = focusStepRef.current;
    if (trail.length === 0) {
      setTourActive(false);
      return;
    }

    let cursor = 0;
    setSelectedNodeId(null);
    setActiveStepIndex(0);
    focusStep(trail[0].id);

    if (trail.length === 1) {
      const t = setTimeout(() => setTourActive(false), 2600);
      return () => clearTimeout(t);
    }

    tourTimerRef.current = setInterval(() => {
      cursor += 1;
      if (cursor >= trail.length) {
        setTourActive(false);
        return;
      }
      setActiveStepIndex(cursor);
      focusStepRef.current(trail[cursor].id);
    }, 3200);

    return () => {
      if (tourTimerRef.current) {
        clearInterval(tourTimerRef.current);
        tourTimerRef.current = null;
      }
    };
  }, [tourActive]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        const inEd =
          document.activeElement?.tagName === 'INPUT' ||
          document.activeElement?.tagName === 'TEXTAREA' ||
          document.activeElement?.tagName === 'SELECT';
        if (!inEd) {
          spaceHeldRef.current = true;
          setSpaceCursor(true);
        }
      }

      if (e.key === 'Escape') {
        setTourActive(false);
        setDockMenu(null);
        if (cardContextMenu) {
          setCardContextMenu(null);
          return;
        }
        if (linkMode) {
          setLinkMode(false);
          setLinkSourceId(null);
          return;
        }
        if (isolatedBranchId) {
          setIsolatedBranchId(null);
          return;
        }
        if (spotlightOpen) {
          setSpotlightOpen(false);
        } else if (dossierOpen) {
          setDossierOpen(false);
        } else if (selectedNodeId) {
          setSelectedNodeId(null);
        }
        return;
      }

      const inEditable =
        document.activeElement?.tagName === 'INPUT' ||
        document.activeElement?.tagName === 'TEXTAREA' ||
        document.activeElement?.tagName === 'SELECT';
      if (inEditable) return;

      if (e.key === '/') {
        e.preventDefault();
        searchInputRef.current?.focus();
      } else if (
        e.key.toLowerCase() === 'f' &&
        !e.ctrlKey &&
        !e.metaKey &&
        trail.length > 0
      ) {
        e.preventDefault();
        setSpotlightOpen(true);
        setTimeout(() => spotlightInputRef.current?.focus(), 20);
      } else if (
        (e.key.toLowerCase() === 'r' || e.key === '0') &&
        !e.ctrlKey &&
        !e.metaKey &&
        trail.length > 0
      ) {
        e.preventDefault();
        setTourActive(false);
        fitBounds(liveBounds, true);
      } else if (
        (e.key.toLowerCase() === 'b' || e.key.toLowerCase() === 'i') &&
        !e.ctrlKey &&
        !e.metaKey &&
        trail.length > 0
      ) {
        e.preventDefault();
        setDossierOpen((wasOpen) => {
          const next = !wasOpen;
          if (next) {
            setBriefUnread(false);
            if (!selectedNodeId && activeStep) {
              setDossierTab('brief');
            }
          }
          return next;
        });
      } else if (e.key === 'ArrowLeft' && trail.length > 0) {
        e.preventDefault();
        setTourActive(false);
        const cur = activeStepIndex >= 0 ? activeStepIndex : trail.length - 1;
        goToHop(Math.max(0, cur - 1));
      } else if (e.key === 'ArrowRight' && trail.length > 0) {
        e.preventDefault();
        setTourActive(false);
        const cur = activeStepIndex >= 0 ? activeStepIndex : 0;
        goToHop(Math.min(trail.length - 1, cur + 1));
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        spaceHeldRef.current = false;
        setSpaceCursor(false);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [
    activeStep,
    activeStepIndex,
    cardContextMenu,
    dossierOpen,
    fitBounds,
    goToHop,
    isolatedBranchId,
    linkMode,
    liveBounds,
    selectedNodeId,
    spotlightOpen,
    trail.length,
  ]);

  const syncTrailState = useCallback(
    (nextTrail: TrailStep[], nextIndex: number) => {
      setTrail(nextTrail);
      setActiveStepIndex(nextIndex);
      saveBoardSnapshot(nextTrail, nextIndex);
      broadcastBoardSync({
        type: 'trail_update',
        senderId: senderIdRef.current,
        trail: nextTrail,
        activeStepIndex: nextIndex,
        timestamp: Date.now(),
      });
    },
    [],
  );

  const pushRecentPrompt = (q: string) => {
    const trimmed = q.trim();
    if (!trimmed) return;
    setRecentPrompts((prev) => {
      const updated = [trimmed, ...prev.filter((x) => x !== trimmed)].slice(
        0,
        8,
      );
      try {
        localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(updated));
      } catch {
        // Ignore
      }
      return updated;
    });
  };

  const handleClearHistory = () => {
    setRecentPrompts([]);
    try {
      localStorage.removeItem(HISTORY_STORAGE_KEY);
    } catch {
      // Ignore
    }
  };

  const handleToggleAmbientMotion = () => {
    setAmbientMotion((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(AMBIENT_STORAGE_KEY, String(next));
      } catch {
        // Ignore
      }
      return next;
    });
  };

  const triggerSynthesisForStep = (
    step: TrailStep,
    opts?: { bypassCache?: boolean },
  ) => {
    const nanoHeaderKey = settings.nanogptApiKey.trim();
    if (!nanoHeaderKey || step.response.records.length === 0) return;
    if (synthesizingStepIds.has(step.id)) return;

    synthAbortMapRef.current.get(step.id)?.abort();
    const synthController = new AbortController();
    synthAbortMapRef.current.set(step.id, synthController);
    setSynthesizingStepIds((prev) => {
      const next = new Set(prev);
      next.add(step.id);
      return next;
    });

    const synthProvider = normalizeAiProvider(settings.aiProvider);
    void fetch('/api/synthesize', {
      method: 'POST',
      signal: synthController.signal,
      headers: {
        'Content-Type': 'application/json',
        'x-ai-provider': synthProvider,
        'x-ai-key': nanoHeaderKey,
        'x-nanogpt-key': nanoHeaderKey,
        ...(synthProvider === 'custom' && settings.aiBaseUrl?.trim()
          ? { 'x-ai-base-url': settings.aiBaseUrl.trim() }
          : {}),
      },
      body: JSON.stringify({
        prompt: step.prompt,
        lens: step.lens,
        records: step.response.records.slice(0, 12),
        graph: step.response.graph,
        model: settings.nanogptModel,
        bypassCache: Boolean(opts?.bypassCache),
      }),
    })
      .then(async (synthRes) => {
        const synthData = (await synthRes.json().catch(() => ({}))) as {
          synthesis?: InvestigationResponse['synthesis'];
          warning?: string;
          error?: string;
        };
        const currentTrail = trailRef.current;
        if (!currentTrail.some((s) => s.id === step.id)) return;

        const errWarning = !synthRes.ok
          ? `BYOK AI synthesis error (${synthData.error || `HTTP ${synthRes.status}`}); showing Evidence Digest.`
          : synthData.warning;

        const updatedTrail = currentTrail.map((s) => {
          if (s.id !== step.id) return s;
          // Drop stale prior AI synthesis warnings when retrying
          const baseWarnings = s.response.warnings.filter(
            (w) =>
              !/byok ai synthesis|ai synthesis/i.test(w),
          );
          const nextWarnings = errWarning
            ? [...baseWarnings, errWarning]
            : baseWarnings;
          return {
            ...s,
            response: {
              ...s.response,
              synthesis: synthData.synthesis ?? s.response.synthesis,
              synthesisPending: false,
              warnings: nextWarnings,
            },
          };
        });
        syncTrailState(updatedTrail, activeStepIndexRef.current);
        if (synthData.synthesis && !dossierOpenRef.current) {
          setBriefUnread(true);
        }
      })
      .catch((err) => {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        const msg = err instanceof Error ? err.message : 'Network error';
        const currentTrail = trailRef.current;
        if (!currentTrail.some((s) => s.id === step.id)) return;
        const updatedTrail = currentTrail.map((s) => {
          if (s.id !== step.id) return s;
          const baseWarnings = s.response.warnings.filter(
            (w) => !/byok ai synthesis|ai synthesis/i.test(w),
          );
          return {
            ...s,
            response: {
              ...s.response,
              synthesisPending: false,
              warnings: [
                ...baseWarnings,
                `BYOK AI synthesis unavailable (${msg}); showing Evidence Digest.`,
              ],
            },
          };
        });
        syncTrailState(updatedTrail, activeStepIndexRef.current);
      })
      .finally(() => {
        synthAbortMapRef.current.delete(step.id);
        setSynthesizingStepIds((prev) => {
          if (!prev.has(step.id)) return prev;
          const next = new Set(prev);
          next.delete(step.id);
          return next;
        });
      });
  };

  const executeSearchBoard = async (
    queryText: string,
    chosenLens: SearchLens = lens,
    options?: {
      mode?: 'branch' | 'new';
      parentStepId?: string;
      spawnedFromNodeId?: string;
      spawnedFromLabel?: string;
      trailLabel?: string;
    },
  ) => {
    const clean = queryText.trim();
    if (!clean) return;

    const mode = options?.mode ?? (trail.length === 0 ? 'new' : branchMode);

    searchAbortRef.current?.abort();
    const requestController = new AbortController();
    searchAbortRef.current = requestController;

    if (mode === 'new') {
      for (const ctrl of synthAbortMapRef.current.values()) {
        ctrl.abort();
      }
      synthAbortMapRef.current.clear();
      setSynthesizingStepIds(new Set());
    }

    setTourActive(false);
    setPrompt(clean);
    const chosenMode = inferModeFromLens(chosenLens);
    handleSelectWorkspaceMode(chosenMode);
    setLoading(true);
    setErrorMsg('');
    setTierFilter('all');
    setDossierSourceFilter('all');
    setDossierEntityFilter(null);
    setDossierYearFilter(null);
    setHighlightedRecordIndex(null);

    try {
      const activeAiProvider = normalizeAiProvider(settings.aiProvider);
      const byokAiKey = settings.nanogptApiKey.trim();
      const effectiveSpeed =
        settings.sweepSpeed === 'thorough' ? 'thorough' : 'fast';
      // Re-probed every search, so a stopped relay falls back to the normal split.
      const relayUp = settings.relayEnabled ? await checkRelay() : null;
      const relay = relayUp ? relaySweepConfig(settings, relayUp.socks) : null;
      const freeWebKey = settings.freeWebApiKey.trim();
      const courtlistenerToken = settings.courtlistenerToken.trim();
      const useClientDirect =
        settings.clientDirectFetch !== false || Boolean(relay);
      const clientHandledSources = useClientDirect
        ? clientHandledSourceIds(relay)
        : [];

      const serverPromise = fetch('/api/search', {
        method: 'POST',
        signal: requestController.signal,
        headers: {
          'Content-Type': 'application/json',
          ...(byokAiKey
            ? {
                'x-ai-provider': activeAiProvider,
                'x-ai-key': byokAiKey,
                'x-nanogpt-key': byokAiKey,
                ...(activeAiProvider === 'custom' && settings.aiBaseUrl?.trim()
                  ? { 'x-ai-base-url': settings.aiBaseUrl.trim() }
                  : {}),
              }
            : {}),
          // Keys used through the relay go straight to the provider, not to us.
          ...(courtlistenerToken && !relay?.courtlistenerToken
            ? { 'x-courtlistener-token': courtlistenerToken }
            : {}),
          ...(settings.freeWebProvider
            ? { 'x-freeweb-provider': settings.freeWebProvider }
            : {}),
          ...(freeWebKey && !relay?.freeWebConfig
            ? { 'x-freeweb-key': freeWebKey }
            : {}),
          ...(settings.searxngUrl.trim()
            ? { 'x-searxng-url': settings.searxngUrl.trim() }
            : {}),
        },
        body: JSON.stringify({
          prompt: clean,
          lens: chosenLens,
          enabledSources: settings.enabledSources,
          ...(clientHandledSources.length > 0 ? { clientHandledSources } : {}),
          useAiPlanner: settings.useAiPlanner,
          useAiSynthesis: settings.useAiSynthesis,
          deepSocialDork: Boolean(settings.deepSocialDork),
          ...(byokAiKey ? { model: settings.nanogptModel } : {}),
          deferSynthesis: true,
          speedMode: effectiveSpeed,
        }),
      });

      const clientPromise = useClientDirect
        ? runClientDirectConnectors({
            prompt: clean,
            lens: chosenLens,
            enabledSources: settings.enabledSources,
            speedMode: effectiveSpeed,
            signal: requestController.signal,
            relay,
            customSources,
          })
        : Promise.resolve(null);

      const [res, clientResult] = await Promise.all([
        serverPromise,
        clientPromise,
      ]);

      const rawServerData = (await res.json()) as InvestigationResponse & {
        error?: string;
      };
      if (!res.ok) {
        throw new Error(
          rawServerData.error || `Search failed (HTTP ${res.status})`,
        );
      }

      const data: InvestigationResponse = clientResult
        ? mergeClientAndServerInvestigation({
            serverResponse: rawServerData,
            clientResult,
            prompt: clean,
            lens: chosenLens,
            workspaceMode: chosenMode,
            cases,
          })
        : rawServerData;

      setHealthStore(recordSweep(data.sourceStatuses));

      const parentStepId =
        mode === 'branch' && trail.length > 0
          ? options?.parentStepId || activeStep?.id || trail[trail.length - 1].id
          : undefined;
      const spawnedFromNodeId =
        mode === 'branch' && parentStepId
          ? options?.spawnedFromNodeId ||
            (selectedNode?.stepId === parentStepId
              ? selectedNode.id
              : `inq:${parentStepId}`)
          : undefined;

      const step: TrailStep = {
        id: `step-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        prompt: clean,
        lens: chosenLens,
        label:
          options?.trailLabel ||
          (clean.length > 32 ? `${clean.slice(0, 31)}…` : clean),
        response: data,
        parentStepId,
        spawnedFromNodeId,
        spawnedFromLabel: options?.spawnedFromLabel,
      };

      // trailRef, not the closure's trail: briefs that finished during the await
      // live only in the latest trail and would otherwise be dropped.
      const nextTrail = mode === 'new' ? [step] : [...trailRef.current, step];
      const nextIndex = nextTrail.length - 1;
      const nextExpanded = mode === 'new' ? new Set<string>() : expandedSources;
      if (mode === 'new') {
        setExpandedSources(nextExpanded);
        setIsolatedBranchId(null);
      }
      setFreshStepIds(new Set([step.id]));
      syncTrailState(nextTrail, nextIndex);
      pushRecentPrompt(clean);
      setSelectedNodeId(null);

      // Keep Dossier auto-collapsed on desktop; open Brief/Leads cleanly on mobile phones
      if (typeof window !== 'undefined' && window.matchMedia('(max-width: 767px)').matches) {
        setMobileTab(
          data.synthesis || data.synthesisPending ? 'brief' : 'evidence',
        );
        setBriefUnread(false);
      } else if (!dossierOpen) {
        setBriefUnread(true);
      } else {
        setBriefUnread(false);
        if (dossierTab === 'card') setDossierTab('brief');
      }

      const nextLayout = relayout({ trail: nextTrail, expanded: nextExpanded });
      setTimeout(() => {
        focusStep(step.id, nextLayout);
      }, 60);

      // Phase 2: Hydrate AI Brief asynchronously without blocking or moving the board
      if (data.synthesisPending && !data.synthesis && data.records.length > 0) {
        triggerSynthesisForStep(step);
      }
    } catch (err) {
      if (
        (err instanceof DOMException && err.name === 'AbortError') ||
        (err instanceof Error && err.name === 'AbortError')
      ) {
        return;
      }
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to execute investigation.',
      );
    } finally {
      if (searchAbortRef.current === requestController) {
        setLoading(false);
      }
    }
  };

  const handleCustomBranchFromNode = (node: BoardNode) => {
    const parentStep = trail.find((s) => s.id === node.stepId);
    const derived = deriveBranchQueryForNode(node, parentStep?.prompt);
    setCardContextMenu(null);
    setSelectedNodeId(node.id);
    setBranchMode('branch');
    setPrompt(node.type === 'inquiry' ? `${derived.query} ` : derived.query);
    setTimeout(() => {
      const input = searchInputRef.current;
      if (!input) return;
      input.focus();
      const len = input.value.length;
      input.setSelectionRange(len, len);
    }, 20);
  };

  const handleBranchFromNode = (node: BoardNode) => {
    setCardContextMenu(null);
    if (node.type === 'inquiry') {
      handleCustomBranchFromNode(node);
      return;
    }
    const parentStep = trail.find((s) => s.id === node.stepId);
    const derived = deriveBranchQueryForNode(node, parentStep?.prompt);
    void executeSearchBoard(derived.query, lens, {
      mode: 'branch',
      parentStepId: node.stepId,
      spawnedFromNodeId: node.id,
      spawnedFromLabel: derived.label,
      trailLabel: derived.label,
    });
  };

  const handlePruneBranch = (stepId: string) => {
    setTourActive(false);
    const toRemove = collectDescendantStepIds(stepId, trail);
    const remaining = trail.filter((s) => !toRemove.has(s.id));
    for (const removedId of toRemove) {
      synthAbortMapRef.current.get(removedId)?.abort();
      synthAbortMapRef.current.delete(removedId);
    }
    setSynthesizingStepIds((prev) => {
      const next = new Set(prev);
      for (const removedId of toRemove) next.delete(removedId);
      return next;
    });
    const nextIdx = remaining.length - 1;
    syncTrailState(remaining, nextIdx);
    if (remaining.length === 0) {
      setDossierOpen(false);
      setBriefUnread(false);
      setSelectedNodeId(null);
      setIsolatedBranchId(null);
      return;
    }
    if (nextIdx >= 0) {
      const nextLay = relayout({ trail: remaining });
      setTimeout(() => focusStep(remaining[nextIdx].id, nextLay), 50);
    }
  };

  const handleCopyCitation = async (rec: SearchRecord) => {
    if (!(await copyCitation(rec))) return;
    setCopiedId(rec.id);
    setTimeout(() => setCopiedId(null), 1600);
  };

  // Other open tabs re-read cases from localStorage on this signal.
  const applyCases = (updatedCases: CaseFile[]) => {
    setCases(updatedCases);
    broadcastBoardSync({
      type: 'cases_update',
      senderId: senderIdRef.current,
      timestamp: Date.now(),
    });
  };

  const handleTogglePinRecord = async (record: SearchRecord) => {
    const targetCaseId = activeCase?.id || 'case-default';
    const { cases: updatedCases } = togglePinLocalCase(targetCaseId, {
      id: record.id,
      type: 'record',
      title: record.title,
      url: record.url,
      sourceName: record.sourceName,
      tier: record.tier,
      snippet: record.snippet,
      date: record.date,
    });
    applyCases(updatedCases);
  };

  const handleTogglePinEntity = async (entity: BridgeEntity) => {
    const targetCaseId = activeCase?.id || 'case-default';
    const { cases: updatedCases } = togglePinLocalCase(targetCaseId, {
      id: entity.id,
      type: 'entity',
      title: entity.name,
      snippet: `Bridge entity (${entity.kind.replace('_', ' ')}) spanning ${entity.sourceCount} independent sources.`,
    });
    applyCases(updatedCases);
  };

  // On-demand check of the connectors this browser runs (or the relay runs),
  // with a neutral query, so health isn't 'untested' before the first search.
  const testConnectors = async () => {
    if (testingConnectors) return;
    setTestingConnectors(true);
    try {
      const relay = settings.relayEnabled ? await checkRelay() : null;
      const result = await runClientDirectConnectors({
        prompt: 'climate change',
        lens: 'all',
        enabledSources: settings.enabledSources,
        speedMode: 'thorough',
        bypassCache: true,
        relay: relay ? relaySweepConfig(settings, relay.socks) : null,
        customSources,
      });
      setHealthStore(recordSweep(result.sourceStatuses));
    } catch {
      // Nothing recorded; the drawer keeps showing the previous health.
    } finally {
      setTestingConnectors(false);
    }
  };

  const saveSettings = (next: AppSettings) => {
    setSettings(next);
    try {
      localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore
    }
  };

  const handleCreateCase = async (name: string) => {
    const { caseFile, cases: updatedCases } = createLocalCase(name);
    applyCases(updatedCases);
    setActiveCaseId(caseFile.id);
  };

  const handleSaveNotes = async (caseId: string, notesText: string) => {
    const updatedCases = updateLocalCase(caseId, { notes: notesText });
    applyCases(updatedCases);
  };

  const handleRemoveCaseItem = async (caseId: string, itemId: string) => {
    const updatedCases = removeLocalCaseItem(caseId, itemId);
    applyCases(updatedCases);
  };

  const handleDeleteCase = async (caseId: string) => {
    const updatedCases = deleteLocalCase(caseId);
    applyCases(updatedCases);
    if (updatedCases.length > 0) {
      setActiveCaseId(updatedCases[0].id);
    }
  };

  const handleChangeLayoutMode = (m: BoardLayoutMode) => {
    setLayoutMode(m);
    if (trail.length > 0) {
      const nextLay = relayout({ mode: m });
      setTimeout(() => fitBounds(nextLay.bounds, true), 40);
    }
  };

  const handleChangeDensity = (nextDensity: BoardDensityMode) => {
    const clearedExpanded = new Set<string>();
    setBoardDensity(nextDensity);
    setExpandedSources(clearedExpanded);
    if (trail.length > 0) {
      const nextLay = relayout({ density: nextDensity, expanded: clearedExpanded });
      setTimeout(() => fitBounds(nextLay.bounds, true), 40);
    }
  };

  const handleResetCardPositions = () => {
    setDragOffsets({});
    setCollapsedSources(new Set());
    setExpandedSources(new Set());
    setIsolatedBranchId(null);
    if (trail.length > 0) {
      const nextLay = relayout({ collapsed: new Set(), expanded: new Set() });
      setTimeout(() => fitBounds(nextLay.bounds, true), 40);
    }
  };

  const addAnalystNoteAt = (bx?: number, by?: number) => {
    const vp = viewportRef.current;
    const jitter = (notes.length % 4) * 24;
    const defaultX =
      (hostSize.width / 2 - vp.x) / vp.zoom - NOTE_SIZE.width / 2 + jitter;
    const defaultY =
      (hostSize.height / 2 - vp.y) / vp.zoom - NOTE_SIZE.height / 2 + jitter;
    const note: BoardNoteCard = {
      id: `note-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      text: '',
      x: Math.round(bx ?? defaultX),
      y: Math.round(by ?? defaultY),
      color: 'amber',
      createdAt: new Date().toISOString(),
    };
    setNotes((prev) => [...prev, note]);
  };

  // Global mousemove / mouseup during pan or card drag
  useEffect(() => {
    const onMouseMove = (e: MouseEvent) => {
      const sess = dragSessionRef.current;
      if (!sess) return;

      const dx = e.clientX - sess.startClientX;
      const dy = e.clientY - sess.startClientY;
      if (!sess.moved && dx * dx + dy * dy > 16) {
        sess.moved = true;
      }
      if (!sess.moved) return;

      if (sess.kind === 'pan') {
        applyViewportDom({
          x: sess.startVpX + dx,
          y: sess.startVpY + dy,
          zoom: viewportRef.current.zoom,
        });
      } else if (sess.kind === 'node') {
        const z = viewportRef.current.zoom;
        setDragOffsets((prev) => ({
          ...prev,
          [sess.nodeId]: {
            x: Math.round(sess.startOffsetX + dx / z),
            y: Math.round(sess.startOffsetY + dy / z),
          },
        }));
      } else if (sess.kind === 'note') {
        const z = viewportRef.current.zoom;
        setNotes((prev) =>
          prev.map((n) =>
            n.id === sess.noteId
              ? {
                  ...n,
                  x: Math.round(sess.startX + dx / z),
                  y: Math.round(sess.startY + dy / z),
                }
              : n,
          ),
        );
      }
    };

    const onMouseUp = () => {
      const sess = dragSessionRef.current;
      if (!sess) return;
      if (sess.kind === 'pan') {
        if (sess.moved) {
          setViewport({ ...viewportRef.current });
        } else {
          setSelectedNodeId(null);
          if (linkSourceId) setLinkSourceId(null);
        }
      }
      dragSessionRef.current = null;
      setDraggingId(null);
    };

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    return () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };
  }, [applyViewportDom, linkSourceId]);

  const handleCanvasMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.button !== 0 || trail.length === 0) return;
    stopViewportAnim();
    setTourActive(false);
    const vp = viewportRef.current;
    dragSessionRef.current = {
      kind: 'pan',
      startClientX: e.clientX,
      startClientY: e.clientY,
      startVpX: vp.x,
      startVpY: vp.y,
      moved: false,
    };
    setDraggingId('__pan__');
  };

  const handleCanvasDoubleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (trail.length === 0) return;
    const target = e.target as HTMLElement;
    if (target.closest('[data-board-card="true"]')) return;
    const rect = canvasHostRef.current?.getBoundingClientRect();
    if (!rect) return;
    const vp = viewportRef.current;
    const bx = (e.clientX - rect.left - vp.x) / vp.zoom - NOTE_SIZE.width / 2;
    const by = (e.clientY - rect.top - vp.y) / vp.zoom - NOTE_SIZE.height / 2;
    addAnalystNoteAt(bx, by);
  };

  const handleCanvasTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (trail.length === 0) return;
    const target = e.target as HTMLElement;
    if (target.closest('[data-scrollable="true"], button, a, input, textarea, select')) {
      return;
    }

    stopViewportAnim();
    setTourActive(false);
    const vp = viewportRef.current;

    if (e.touches.length === 1) {
      touchSessionRef.current = {
        mode: 'pan',
        startX: e.touches[0].clientX,
        startY: e.touches[0].clientY,
        startVpX: vp.x,
        startVpY: vp.y,
      };
    } else if (e.touches.length >= 2) {
      const t0 = e.touches[0];
      const t1 = e.touches[1];
      const rect = canvasHostRef.current?.getBoundingClientRect();
      const midX = (t0.clientX + t1.clientX) / 2 - (rect?.left ?? 0);
      const midY = (t0.clientY + t1.clientY) / 2 - (rect?.top ?? 0);
      touchSessionRef.current = {
        mode: 'pinch',
        startDist: Math.max(20, Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY)),
        startZoom: vp.zoom,
        startMidX: midX,
        startMidY: midY,
        startVpX: vp.x,
        startVpY: vp.y,
      };
    }
  };

  const handleCanvasTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    const sess = touchSessionRef.current;
    if (!sess) return;

    if (sess.mode === 'pan' && e.touches.length === 1) {
      const dx = e.touches[0].clientX - sess.startX;
      const dy = e.touches[0].clientY - sess.startY;
      applyViewportDom({
        x: sess.startVpX + dx,
        y: sess.startVpY + dy,
        zoom: viewportRef.current.zoom,
      });
    } else if (sess.mode === 'pinch' && e.touches.length >= 2) {
      const t0 = e.touches[0];
      const t1 = e.touches[1];
      const dist = Math.max(20, Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY));
      const rect = canvasHostRef.current?.getBoundingClientRect();
      const midX = (t0.clientX + t1.clientX) / 2 - (rect?.left ?? 0);
      const midY = (t0.clientY + t1.clientY) / 2 - (rect?.top ?? 0);
      const nextZoom = clampZoom(sess.startZoom * (dist / sess.startDist));
      const worldX = (sess.startMidX - sess.startVpX) / sess.startZoom;
      const worldY = (sess.startMidY - sess.startVpY) / sess.startZoom;
      applyViewportDom({
        x: midX - worldX * nextZoom,
        y: midY - worldY * nextZoom,
        zoom: nextZoom,
      });
    }
  };

  const handleCanvasTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length === 1) {
      const vp = viewportRef.current;
      touchSessionRef.current = {
        mode: 'pan',
        startX: e.touches[0].clientX,
        startY: e.touches[0].clientY,
        startVpX: vp.x,
        startVpY: vp.y,
      };
      return;
    }
    if (e.touches.length === 0) {
      if (touchSessionRef.current) {
        setViewport({ ...viewportRef.current });
      }
      touchSessionRef.current = null;
    }
  };

  const handleCardMouseDown = (
    e: React.MouseEvent,
    kind: 'node' | 'note',
    id: string,
  ) => {
    if (e.button !== 0) return;
    const target = e.target as HTMLElement;
    if (target.closest('button, a, input, textarea, select')) {
      return;
    }

    if (spaceHeldRef.current) {
      return;
    }

    e.stopPropagation();
    stopViewportAnim();
    setTourActive(false);
    setCardContextMenu(null);

    if (linkMode) {
      if (!linkSourceId) {
        setLinkSourceId(id);
      } else if (linkSourceId === id) {
        setLinkSourceId(null);
      } else {
        setManualLinks((prev) => [
          ...prev,
          {
            id: `ml-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
            fromId: linkSourceId,
            toId: id,
          },
        ]);
        setLinkSourceId(null);
        setLinkMode(false);
      }
      return;
    }

    if (kind === 'node') {
      const off = dragOffsets[id] ?? { x: 0, y: 0 };
      dragSessionRef.current = {
        kind: 'node',
        nodeId: id,
        startClientX: e.clientX,
        startClientY: e.clientY,
        startOffsetX: off.x,
        startOffsetY: off.y,
        moved: false,
      };
      setDraggingId(id);
    } else {
      const note = notes.find((n) => n.id === id);
      if (!note) return;
      dragSessionRef.current = {
        kind: 'note',
        noteId: id,
        startClientX: e.clientX,
        startClientY: e.clientY,
        startX: note.x,
        startY: note.y,
        moved: false,
      };
      setDraggingId(id);
    }
  };

  const isPaper = surfaceTheme === 'paper';
  const hasSpotlight = spotlightQuery.trim().length > 0;
  const isHeroState = trail.length === 0;
  const showMinimap =
    minimapOverride !== null ? minimapOverride : trail.length > 1;

  // Minimap coordinate projection
  const minimapScale = useMemo(() => {
    const mw = 176;
    const mh = 110;
    const pad = 40;
    const minX = liveBounds.minX - pad;
    const minY = liveBounds.minY - pad;
    const spanX = Math.max(liveBounds.maxX - liveBounds.minX + pad * 2, 320);
    const spanY = Math.max(liveBounds.maxY - liveBounds.minY + pad * 2, 220);
    const s = Math.min(mw / spanX, mh / spanY);
    const offX = (mw - spanX * s) / 2;
    const offY = (mh - spanY * s) / 2;
    const computed = { mw, mh, minX, minY, s, offX, offY };
    minimapScaleRef.current = computed;
    return computed;
  }, [liveBounds]);

  const handleMinimapClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const cx = e.clientX - rect.left;
    const cy = e.clientY - rect.top;
    const { minX, minY, s, offX, offY } = minimapScale;
    const boardX = (cx - offX) / s + minX;
    const boardY = (cy - offY) / s + minY;
    const z = viewportRef.current.zoom;
    animateViewportTo(
      hostSize.width / 2 - boardX * z,
      hostSize.height / 2 - boardY * z,
      z,
      400,
    );
  };

  const handleReturnHome = () => {
    searchAbortRef.current?.abort();
    for (const ctrl of synthAbortMapRef.current.values()) {
      ctrl.abort();
    }
    synthAbortMapRef.current.clear();
    setSynthesizingStepIds(new Set());
    setLoading(false);
    setTourActive(false);
    syncTrailState([], -1);
    setSelectedNodeId(null);
    setIsolatedBranchId(null);
    setExpandedSources(new Set());
    setCollapsedSources(new Set());
    setDockMenu(null);
    setDossierOpen(false);
    setBriefUnread(false);
    setPrompt('');
    setErrorMsg('');
  };

  return (
    <div
      className={`relative h-screen w-screen overflow-hidden flex md:pl-[52px] transition-colors duration-300 ${
        isPaper
          ? 'bg-board-grid-paper text-zinc-900'
          : 'bg-board-grid-dark text-zinc-100'
      }`}
    >
      {/* Left 52px Slim Collapsible Command Rail (Settings, Sources, Cases, History, Display) */}
      <ControlRail
        lens={lens}
        onSelectLens={(next) =>
          handleSelectWorkspaceMode(inferModeFromLens(next))
        }
        sourceStatuses={activeResponse?.sourceStatuses ?? []}
        healthStore={healthStore}
        relayInfo={relayInfo}
        relayChecking={relayChecking}
        onRecheckRelay={() => void checkRelay()}
        customSources={customSources}
        onChangeCustomSources={updateCustomSources}
        testingConnectors={testingConnectors}
        onTestConnectors={() => void testConnectors()}
        sweepTiming={activeResponse?.timing}
        filteredOutCount={activeResponse?.filteredOutCount}
        activeSourceFilter={dossierSourceFilter}
        onFilterBySource={(sid) => {
          setDossierSourceFilter(sid);
          setTierFilter('all');
          setDossierEntityFilter(null);
          setDossierYearFilter(null);
          setMobileRailOpen(false);
          openDossier('evidence');
        }}
        settings={settings}
        hasServerCourtListener={hasServerCourtListener}
        hasServerFreeWeb={hasServerFreeWeb}
        referrals={supportConfig?.referrals}
        onSaveSettings={saveSettings}
        cases={cases}
        activeCaseId={activeCaseId}
        onSelectCase={setActiveCaseId}
        onCreateCase={handleCreateCase}
        onSaveNotes={handleSaveNotes}
        onRemoveCaseItem={handleRemoveCaseItem}
        onDeleteCase={handleDeleteCase}
        onPivotQuery={(q) => void executeSearchBoard(q, lens)}
        trail={trail}
        activeStepIndex={activeStepIndex}
        onSelectTrailStep={(idx) => goToHop(idx)}
        recentPrompts={recentPrompts}
        onRunPrompt={(q) =>
          void executeSearchBoard(q, lens, { mode: 'new' })
        }
        onClearHistory={handleClearHistory}
        ambientMotion={ambientMotion}
        onToggleAmbientMotion={handleToggleAmbientMotion}
        surfaceTheme={surfaceTheme}
        onChangeSurfaceTheme={setSurfaceTheme}
        layoutMode={layoutMode}
        onChangeLayoutMode={handleChangeLayoutMode}
        onResetCardPositions={handleResetCardPositions}
        dossierOpen={dossierOpen}
        hasBriefReady={Boolean(activeResponse)}
        onToggleDossier={toggleDossier}
        externalTrigger={railTrigger}
        mobileOpen={mobileRailOpen}
        onCloseMobile={() => setMobileRailOpen(false)}
      />

      {/* Main Board Workspace Area */}
      <div className="relative flex-1 h-full w-full overflow-hidden">
        {/* Animated Architectural Dot-Grid & Signal Trace Backdrop (Hero entry only) */}
        <AmbientBackdrop
          dimmed={!isHeroState || loading}
          paused={!ambientMotion || isPaper || !isHeroState}
        />

        {/* Mobile Compact Top Bar (< 768px Active Board) */}
        {!isHeroState && (
          <MobileTopBar
            isPaper={isPaper}
            setMobileRailOpen={setMobileRailOpen}
            executeSearchBoard={executeSearchBoard}
            prompt={prompt}
            lens={lens}
            setPrompt={setPrompt}
            loading={loading}
            handleReturnHome={handleReturnHome}
            workspaceMode={workspaceMode}
            handleSelectWorkspaceMode={handleSelectWorkspaceMode}
            detectedOsintTarget={detectedOsintTarget}
            activeResponse={activeResponse}
            setBranchMode={setBranchMode}
            branchMode={branchMode}
            trail={trail}
            activeStep={activeStep}
            goToHop={goToHop}
          />
        )}

        {/* Top Bar (Minimal in Hero Home, Full Whiteboard Controls when Active on Desktop) */}
        <BoardTopBar
          isHeroState={isHeroState}
          setMobileRailOpen={setMobileRailOpen}
          isPaper={isPaper}
          handleReturnHome={handleReturnHome}
          executeSearchBoard={executeSearchBoard}
          prompt={prompt}
          lens={lens}
          loading={loading}
          searchInputRef={searchInputRef}
          setPrompt={setPrompt}
          detectedOsintTarget={detectedOsintTarget}
          handleSelectWorkspaceMode={handleSelectWorkspaceMode}
          setBranchMode={setBranchMode}
          branchMode={branchMode}
          workspaceMode={workspaceMode}
          activeResponse={activeResponse}
          toggleDossier={toggleDossier}
          dossierOpen={dossierOpen}
          briefUnread={briefUnread}
          activeStep={activeStep}
          synthesizingStepIds={synthesizingStepIds}
          settingsLoaded={settingsLoaded}
          aiReady={aiReady}
          openKeysOrSupport={openKeysOrSupport}
        />

        {/* Link Mode Status Banner */}
        {linkMode && (
          <LinkModeBanner
            trail={trail}
            linkSourceId={linkSourceId}
            setLinkMode={setLinkMode}
            setLinkSourceId={setLinkSourceId}
            errorMsg={errorMsg}
            isHeroState={isHeroState}
            setErrorMsg={setErrorMsg}
          />
        )}

        {/* Always-Mounted Infinite Pan & Zoom Whiteboard Canvas */}
        <div
          ref={canvasHostRef}
          onMouseDown={handleCanvasMouseDown}
          onDoubleClick={handleCanvasDoubleClick}
          onTouchStart={handleCanvasTouchStart}
          onTouchMove={handleCanvasTouchMove}
          onTouchEnd={handleCanvasTouchEnd}
          onTouchCancel={() => {
            touchSessionRef.current = null;
          }}
          className={`relative h-full w-full select-none overflow-hidden ${
            isHeroState
              ? 'cursor-default'
              : `touch-none ${
                  spaceCursor || draggingId === '__pan__'
                    ? 'cursor-grabbing'
                    : linkMode
                      ? 'cursor-crosshair'
                      : 'cursor-grab'
                }`
          }`}
        >
          {!isHeroState && (
            <div
              ref={canvasStageRef}
              style={{
                transform: `translate3d(${viewportRef.current.x}px, ${viewportRef.current.y}px, 0) scale(${viewportRef.current.zoom})`,
                transformOrigin: '0 0',
                willChange: 'transform',
              }}
              className="absolute left-0 top-0"
            >
              <BoardZones
                boardLayout={boardLayout}
                isPaper={isPaper}
                boardDensity={boardDensity}
                handleChangeDensity={handleChangeDensity}
                openDossier={openDossier}
              />

              <BoardConnectors
                boardLayout={boardLayout}
                edgeGeometries={edgeGeometries}
                branchLineage={branchLineage}
                isolatedBranchId={isolatedBranchId}
                hasSpotlight={hasSpotlight}
                spotlightMatchIds={spotlightMatchIds}
                freshStepIds={freshStepIds}
                isPaper={isPaper}
                activeFocusId={activeFocusId}
                trail={trail}
                manualLinks={manualLinks}
                cardRectMap={cardRectMap}
                layoutMode={layoutMode}
                setManualLinks={setManualLinks}
              />

              {/* Board Dossier Cards */}
              {boardLayout.nodes.map((node, idx) => {
                return (
                  <BoardCard
                    key={node.id}
                    cardRectMap={cardRectMap}
                    node={node}
                    selectedNodeId={selectedNodeId}
                    isolatedBranchId={isolatedBranchId}
                    linkSourceId={linkSourceId}
                    nodeMatchesTier={nodeMatchesTier}
                    hasSpotlight={hasSpotlight}
                    spotlightMatchIds={spotlightMatchIds}
                    branchLineage={branchLineage}
                    draggingId={draggingId}
                    isPaper={isPaper}
                    onBoardSourceCounts={onBoardSourceCounts}
                    handleCardMouseDown={handleCardMouseDown}
                    hoverTimerRef={hoverTimerRef}
                    setHoveredId={setHoveredId}
                    linkMode={linkMode}
                    setSelectedNodeId={setSelectedNodeId}
                    setIsolatedBranchId={setIsolatedBranchId}
                    openDossier={openDossier}
                    setDockMenu={setDockMenu}
                    setCardContextMenu={setCardContextMenu}
                    freshStepIds={freshStepIds}
                    idx={idx}
                    handleCustomBranchFromNode={handleCustomBranchFromNode}
                    boardDensity={boardDensity}
                    collapsedSources={collapsedSources}
                    expandedSources={expandedSources}
                    setExpandedSources={setExpandedSources}
                    setCollapsedSources={setCollapsedSources}
                    handleBranchFromNode={handleBranchFromNode}
                    handleTogglePinEntity={handleTogglePinEntity}
                    pinnedIds={pinnedIds}
                    handleTogglePinRecord={handleTogglePinRecord}
                    handleCopyCitation={handleCopyCitation}
                    copiedId={copiedId}
                  />
                );
              })}

              {/* Custom Analyst Note Cards */}
              {notes.map((note) => {
                return (
                  <AnalystNoteCard
                    key={note.id}
                    hasSpotlight={hasSpotlight}
                    spotlightMatchIds={spotlightMatchIds}
                    note={note}
                    linkSourceId={linkSourceId}
                    draggingId={draggingId}
                    handleCardMouseDown={handleCardMouseDown}
                    setHoveredId={setHoveredId}
                    setDockMenu={setDockMenu}
                    setCardContextMenu={setCardContextMenu}
                    isPaper={isPaper}
                    setNotes={setNotes}
                    setManualLinks={setManualLinks}
                  />
                );
              })}
            </div>
          )}
        </div>

        {/* Right-Click Card / Note Context Menu */}
        {cardContextMenu && (cardContextMenu.node || cardContextMenu.note) && (
          <CardContextMenu
            cardContextMenu={cardContextMenu}
            isPaper={isPaper}
            handleBranchFromNode={handleBranchFromNode}
            handleCustomBranchFromNode={handleCustomBranchFromNode}
            setIsolatedBranchId={setIsolatedBranchId}
            setCardContextMenu={setCardContextMenu}
            isolatedBranchId={isolatedBranchId}
            setSelectedNodeId={setSelectedNodeId}
            openDossier={openDossier}
            handleTogglePinRecord={handleTogglePinRecord}
            pinnedIds={pinnedIds}
            handleTogglePinEntity={handleTogglePinEntity}
            executeSearchBoard={executeSearchBoard}
            lens={lens}
            activeStep={activeStep}
            setNotes={setNotes}
            setManualLinks={setManualLinks}
          />
        )}

        {/* Minimal Hero Entry (Initial Empty Frontpage State) */}
        {isHeroState && !loading && (
          <HeroEntry
            loading={loading}
            isPaper={isPaper}
            activeModeConfig={activeModeConfig}
            executeSearchBoard={executeSearchBoard}
            prompt={prompt}
            lens={lens}
            searchInputRef={searchInputRef}
            setPrompt={setPrompt}
            detectedOsintTarget={detectedOsintTarget}
            handleSelectWorkspaceMode={handleSelectWorkspaceMode}
            workspaceMode={workspaceMode}
            errorMsg={errorMsg}
            supportConfig={supportConfig}
          />
        )}

        {/* Minimal Sweep Loader */}
        {isHeroState && loading && (
          <SweepLoader
            isPaper={isPaper}
            settings={settings}
          />
        )}

        {/* Corner Minimap (Hidden on single-hop by default; toggleable via ••• menu) */}
        {!isHeroState && showMinimap && (
          <Minimap
            handleMinimapClick={handleMinimapClick}
            isPaper={isPaper}
            minimapScale={minimapScale}
            boardLayout={boardLayout}
            cardRectMap={cardRectMap}
            minimapViewportRef={minimapViewportRef}
            viewportRef={viewportRef}
            hostSize={hostSize}
          />
        )}

        {/* Unified Floating Bottom Dock Pill (Desktop Active Board) */}
        {!isHeroState && (
          <BoardDock
            dockRef={dockRef}
            dockMenu={dockMenu}
            isPaper={isPaper}
            trail={trail}
            setDockMenu={setDockMenu}
            setTourActive={setTourActive}
            tourActive={tourActive}
            activeStep={activeStep}
            goToHop={goToHop}
            handlePruneBranch={handlePruneBranch}
            layoutMode={layoutMode}
            handleChangeLayoutMode={handleChangeLayoutMode}
            setSurfaceTheme={setSurfaceTheme}
            surfaceTheme={surfaceTheme}
            setTierFilter={setTierFilter}
            tierFilter={tierFilter}
            handleResetCardPositions={handleResetCardPositions}
            setMinimapOverride={setMinimapOverride}
            showMinimap={showMinimap}
            settings={settings}
            saveSettings={saveSettings}
            openKeysOrSupport={openKeysOrSupport}
            openRail={openRail}
            aiReady={aiReady}
            handleReturnHome={handleReturnHome}
            activeStepIndex={activeStepIndex}
            isolatedBranchId={isolatedBranchId}
            selectedNode={selectedNode}
            setIsolatedBranchId={setIsolatedBranchId}
            handleChangeDensity={handleChangeDensity}
            expandedSources={expandedSources}
            boardDensity={boardDensity}
            spotlightOpen={spotlightOpen}
            spotlightInputRef={spotlightInputRef}
            spotlightQuery={spotlightQuery}
            setSpotlightQuery={setSpotlightQuery}
            hasSpotlight={hasSpotlight}
            spotlightMatchIds={spotlightMatchIds}
            setSpotlightOpen={setSpotlightOpen}
            addAnalystNoteAt={addAnalystNoteAt}
            setLinkMode={setLinkMode}
            setLinkSourceId={setLinkSourceId}
            linkMode={linkMode}
            viewportRef={viewportRef}
            zoomBy={zoomBy}
            fitBounds={fitBounds}
            liveBounds={liveBounds}
            zoomLabelRef={zoomLabelRef}
          />
        )}

        {/* Mobile Board Floating Mini-Controls (< 768px on Board Tab) */}
        {!isHeroState && activeResponse && mobileTab === 'board' && (
          <MobileBoardControls
            trail={trail}
            isPaper={isPaper}
            layoutMode={layoutMode}
            handleChangeLayoutMode={handleChangeLayoutMode}
            handleChangeDensity={handleChangeDensity}
            boardDensity={boardDensity}
            expandedSources={expandedSources}
            zoomBy={zoomBy}
            setTourActive={setTourActive}
            fitBounds={fitBounds}
            liveBounds={liveBounds}
          />
        )}

        {/* Mobile Board Selected Card Quick-Preview Sheet or Focus/Tap Hint */}
        {!isHeroState && activeResponse && mobileTab === 'board' && (
          <MobileCardPreview
            selectedNode={selectedNode}
            isPaper={isPaper}
            setSelectedNodeId={setSelectedNodeId}
            setDossierTab={setDossierTab}
            setMobileTab={setMobileTab}
            setIsolatedBranchId={setIsolatedBranchId}
            isolatedBranchId={isolatedBranchId}
            handleBranchFromNode={handleBranchFromNode}
          />
        )}

        {/* Mobile Bottom 4-Tab Bar (< 768px Active Board) */}
        {!isHeroState && activeResponse && (
          <MobileTabBar
            activeResponse={activeResponse}
            isPaper={isPaper}
            activeStep={activeStep}
            synthesizingStepIds={synthesizingStepIds}
            mobileTab={mobileTab}
            setMobileTab={setMobileTab}
            focusStep={focusStep}
          />
        )}

        {/* Right Edge Collapsible Dossier (Desktop) / Full-Bleed Tab View (Mobile) */}
        <DossierDrawer
          mobileMode={isMobileViewport}
          mobileTopOffsetClass={trail.length > 1 ? 'top-[132px]' : 'top-[96px]'}
          isOpen={
            isMobileViewport
              ? !isHeroState && Boolean(activeResponse) && mobileTab !== 'board'
              : dossierOpen
          }
          isExpandedSplit={dossierExpandedSplit}
          activeTab={isMobileViewport ? (mobileTab === 'board' ? 'brief' : mobileTab) : dossierTab}
          onChangeTab={(nextTab) => {
            setDossierTab(nextTab);
            if (isMobileViewport) setMobileTab(nextTab);
          }}
          onToggleExpandSplit={() => setDossierExpandedSplit((v) => !v)}
          onClose={() => {
            if (isMobileViewport) {
              setMobileTab('board');
            } else {
              setDossierOpen(false);
            }
          }}
          activeStep={activeStep}
          selectedNode={selectedNode}
          boardNodeIds={boardNodeIds}
          pinnedIds={pinnedIds}
          copiedId={copiedId}
          hasAiReady={aiReady}
          hasWebEngineReady={webEngineReady}
          workspaceMode={workspaceMode}
          sourceFilter={dossierSourceFilter}
          onChangeSourceFilter={setDossierSourceFilter}
          tierFilter={tierFilter}
          onChangeTierFilter={setTierFilter}
          entityFilter={dossierEntityFilter}
          onChangeEntityFilter={setDossierEntityFilter}
          yearFilter={dossierYearFilter}
          onChangeYearFilter={setDossierYearFilter}
          highlightedRecordIndex={highlightedRecordIndex}
          onHighlightRecordIndex={setHighlightedRecordIndex}
          onLocateCard={(cid) => {
            if (isMobileViewport) setMobileTab('board');
            focusCard(cid);
          }}
          onSelectCard={(cid) => setSelectedNodeId(cid)}
          onBranchSearch={(q, nextLens, opts) =>
            void executeSearchBoard(q, nextLens || lens, {
              mode: 'branch',
              parentStepId: opts?.parentStepId,
              spawnedFromNodeId: opts?.spawnedFromNodeId,
              spawnedFromLabel: opts?.spawnedFromLabel,
              trailLabel: opts?.trailLabel,
            })
          }
          onTogglePinRecord={(rec) => void handleTogglePinRecord(rec)}
          onTogglePinEntity={(ent) => void handleTogglePinEntity(ent)}
          onCopyCitation={(rec) => void handleCopyCitation(rec)}
          isSynthesizing={
            activeStep ? synthesizingStepIds.has(activeStep.id) : false
          }
          onTriggerAiSynthesis={
            activeStep
              ? () => triggerSynthesisForStep(activeStep, { bypassCache: true })
              : undefined
          }
          onOpenUpgrade={() => openKeysOrSupport('byok')}
          onOpenRailCategory={(cat) => {
            if (isMobileViewport) setMobileRailOpen(true);
            openRail(cat, true);
          }}
        />

        <KeysSupportModal
          isOpen={keysModalOpen}
          initialTab={modalInitialTab}
          onClose={() => setKeysModalOpen(false)}
          supportConfig={supportConfig}
          aiProvider={normalizeAiProvider(settings.aiProvider)}
          aiBaseUrl={settings.aiBaseUrl ?? ''}
          currentAiKey={settings.nanogptApiKey}
          currentAiModel={settings.nanogptModel}
          onSaveByokConfig={(patch) => {
            saveSettings({
              ...settings,
              ...patch,
              ...(patch.nanogptApiKey.trim() ? { useAiSynthesis: true } : {}),
            });
          }}
        />
      </div>
    </div>
  );
}
