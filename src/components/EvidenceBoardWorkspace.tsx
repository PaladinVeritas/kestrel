'use client';

import React, { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import {
  AddonScope,
  AppSettings,
  BoardManualLink,
  BoardNode,
  BoardNoteCard,
  BoardPlacedLead,
  BridgeEntity,
  CaseFile,
  ConstellationDepth,
  InvestigationResponse,
  SearchLens,
  SearchRecord,
  SourceId,
  SourceTier,
  TrailStep,
  WorkspaceModeId,
  WorkspaceSheetTab,
  WorthPullingChip,
} from '@/types/search';
import { DEFAULT_APP_SETTINGS } from '@/lib/sourcesMeta';
import { normalizeAiProvider } from '@/lib/aiProviders';
import {
  WORKSPACE_MODES,
  inferModeFromLens,
  normalizeLens,
  normalizeWorkspaceMode,
} from '@/lib/modes';
import {
  clientHandledSourceIds,
  mergeClientAndServerInvestigation,
  runClientDirectConnectors,
} from '@/lib/clientSearch';
import { buildDeterministicQueryPlan } from '@/lib/queryPlan';
import { buildDeepLinks } from '@/lib/deepLinks';
import { buildBoardLayout } from '@/lib/board/boardLayout';
import { buildAddonDataset, type AddonLeadItem } from '@/lib/board/addonData';
import {
  collectDescendantStepIds,
  computeBranchLineage,
} from '@/lib/board/branchLineage';
import { deriveBranchQueryForNode } from '@/lib/board/branchQuery';
import {
  buildConnectorPath,
  buildRadialCircleBranchPath,
  buildRadialSpokeToCircle,
  CardRect,
  clamp,
  type ConnectorGeometry,
} from '@/lib/board/connectorPath';
import { leadHints, type LeadHint } from '@/lib/board/leadHints';
import {
  defaultLeadPosition,
  LEAD_DRAG_TYPE,
  leadNodeId,
  tierCollapseKey,
} from '@/lib/board/orbitLayout';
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
import {
  loadRecentPrompts,
  loadSettings,
  loadWorkspaceMode,
  saveRecentPrompts,
  saveSettings as persistSettings,
  saveWorkspaceMode,
} from '@/lib/workspacePrefs';
import AmbientBackdrop from './AmbientBackdrop';
import { ControlRail, RailCategory, RailTrigger } from './ControlRail';
import { AnalystNoteCard, NOTE_SIZE } from './AnalystNoteCard';
import { BoardCard } from './BoardCard';
import { GhostLinkLayer, type GhostPlacement } from './GhostLinkLayer';
import { BoardConnectors } from './BoardConnectors';
import { BoardDock, DockMenu } from './BoardDock';
import { BoardTopBar } from './BoardTopBar';
import { BoardZones } from './BoardZones';
import { SourcePeekPopover, type SourcePeekRecordItem } from './SourcePeekPopover';
import { LinkModeBanner } from './LinkModeBanner';
import { MobileTopBar } from './MobileTopBar';
import { SweepLoader } from './SweepLoader';
import { CardContextMenu, CardContextMenuState } from './CardContextMenu';
import { HeroEntry } from './HeroEntry';
import { Minimap } from './Minimap';
import { MobileBoardControls } from './MobileBoardControls';
import { MobileCardPreview } from './MobileCardPreview';
import { MobileTabBar, MobileViewTab } from './MobileTabBar';
import { WorkspaceSheet } from './WorkspaceSheet';
import { OrbitCardInspector } from './OrbitCardInspector';
import { useDossierFilters, useWorkspaceSheet } from './useDossier';
import { copyCitation } from '@/lib/citation';
import { HealthStore, loadHealthStore, recordSweep } from '@/lib/sourceHealth';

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
      startX: number;
      startY: number;
      moved: boolean;
    }
  | {
      kind: 'offset';
      nodeId: string;
      startClientX: number;
      startClientY: number;
      startX: number;
      startY: number;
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

/** The hop a board card belongs to; undefined for notes and other free cards. */
const stepOfNodeId = (id: string) => /^(?:inq|src|leaf|rec|ent):([^:]+)/.exec(id)?.[1];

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

  // Whiteboard Extras & Unified Sheet State
  const [addonScope, setAddonScope] = useState<AddonScope>('all');
  const [sheetSelectedItemId, setSheetSelectedItemId] = useState<string | null>(null);
  const [timelineSpotlightIds, setTimelineSpotlightIds] = useState<Set<string> | null>(null);
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [dragOffsets, setDragOffsets] = useState<
    Record<string, { x: number; y: number }>
  >({});
  const [notes, setNotes] = useState<BoardNoteCard[]>([]);
  const [manualLinks, setManualLinks] = useState<BoardManualLink[]>([]);
  const [placedLeads, setPlacedLeads] = useState<Record<string, BoardPlacedLead>>({});
  /** Placed lead whose proposed links are previewed on the canvas. */
  const [activeHintsCardId, setActiveHintsCardId] = useState<string | null>(null);
  /** Tier Medallion / Source Leaf currently previewed in the inline Quick-Peek popover. */
  const [activeSourcePeek, setActiveSourcePeek] = useState<{
    stepId: string;
    podNodeId: string;
    leafNodeId?: string;
    sourceId: SourceId;
  } | null>(null);
  const [collapsedTiers, setCollapsedTiers] = useState<Set<string>>(() => new Set());
  const [constellationDepth, setConstellationDepth] = useState<ConstellationDepth>('stars');
  const [hoveredLeadPreview, setHoveredLeadPreview] = useState<{
    node: BoardNode;
    left: number;
    top: number;
  } | null>(null);
  const activeSourcePeekRef = useRef(activeSourcePeek);
  activeSourcePeekRef.current = activeSourcePeek;
  const justDraggedCardRef = useRef(false);
  const [isolatedBranchId, setIsolatedBranchId] = useState<string | null>(null);
  const [minimapOverride, setMinimapOverride] = useState<boolean | null>(null);
  const [extrasLoaded, setExtrasLoaded] = useState(false);
  const [pendingAutoQuery, setPendingAutoQuery] = useState<{
    query: string;
    lens: SearchLens;
  } | null>(null);

  // Left Control Rail & Unified Workspace Sheet
  const [railTrigger, setRailTrigger] = useState<RailTrigger | null>(null);
  const [mobileRailOpen, setMobileRailOpen] = useState(false);
  const [isMobileViewport, setIsMobileViewport] = useState(false);
  const [mobileTab, setMobileTab] = useState<MobileViewTab>('board');

  const {
    activeSheetTab,
    sheetSize,
    briefUnread,
    setBriefUnread,
    openSheet,
    toggleSheetTab,
    hideSheet,
    toggleSheetSize,
  } = useWorkspaceSheet();
  const {
    dossierSourceFilter,
    setDossierSourceFilter,
    dossierEntityFilter,
    setDossierEntityFilter,
    dossierRecordIdFilter,
    setDossierRecordIdFilter,
    resetDossierFilters,
    filterDossierBySource,
  } = useDossierFilters();

  // Board Tools & HUD State
  const [linkMode, setLinkMode] = useState(false);
  const [linkSourceId, setLinkSourceId] = useState<string | null>(null);
  const [tierFilter, setTierFilter] = useState<SourceTier | 'all'>('all');
  const [spotlightQuery, setSpotlightQuery] = useState('');
  const [dockMenu, setDockMenu] = useState<DockMenu>(null);
  const [tourActive, setTourActive] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [cardContextMenu, setCardContextMenu] =
    useState<CardContextMenuState | null>(null);

  // Viewport Pan & Zoom (Ref-driven for 60 FPS transforms). Gestures move the
  // DOM directly; renderViewport re-renders once they settle so React-drawn
  // parts that read viewportRef (minimap etc.) catch up.
  const [, renderViewport] = useReducer((n: number) => n + 1, 0);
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
      renderViewport();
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
  // Recent live outcomes per connector (src/lib/sourceHealth.ts).
  const [healthStore, setHealthStore] = useState<HealthStore>({});
  const [testingConnectors, setTestingConnectors] = useState(false);
  useEffect(() => {
    setHealthStore(loadHealthStore());
  }, []);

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
    () => buildBoardLayout(trail, { placedLeads, collapsedTiers, depth: constellationDepth }),
    [trail, placedLeads, collapsedTiers, constellationDepth],
  );

  const addonDataset = useMemo(
    () => buildAddonDataset(trail, placedLeads),
    [trail, placedLeads],
  );

  // Layout from the current board settings, overriding state that was just set
  // but hasn't re-rendered yet (callers focus/fit before the next render).
  const relayout = (o: { trail?: TrailStep[]; collapsedTiers?: ReadonlySet<string>; depth?: ConstellationDepth } = {}) =>
    buildBoardLayout(o.trail ?? trail, {
      placedLeads,
      collapsedTiers: o.collapsedTiers ?? collapsedTiers,
      depth: o.depth ?? constellationDepth,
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

  // Live position map; Orbit, Matrix, and Timeline lock board nodes deterministically.
  // Analyst Note cards stay freely draggable.
  const cardRectMap = useMemo(() => {
    const map = new Map<string, CardRect>();
    for (const n of boardLayout.nodes) {
      map.set(n.id, {
        x: n.x,
        y: n.y,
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
  }, [boardLayout.nodes, notes]);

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
        if (activeSourcePeekRef.current) {
          renderViewport();
        }
        if (rawT < 1) {
          vpAnimRafRef.current = requestAnimationFrame(tick);
        } else {
          vpAnimRafRef.current = null;
          renderViewport();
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
      placedLeads,
    });
  }, [
    dragOffsets,
    notes,
    manualLinks,
    placedLeads,
    extrasLoaded,
    draggingId,
  ]);

  // Keep mutable refs synchronized for non-blocking Phase 2 synthesis hydration
  useEffect(() => {
    trailRef.current = trail;
    activeStepIndexRef.current = activeStepIndex;
    dossierOpenRef.current = activeSheetTab === 'brief';
  }, [trail, activeStepIndex, activeSheetTab]);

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

  // Placed leads of hops that left the trail (new board, prune, the 12-hop cap).
  // An empty trail is skipped: it is also the state before the snapshot loads.
  useEffect(() => {
    if (trail.length === 0) return;
    const stepIds = new Set(trail.map((s) => s.id));
    setPlacedLeads((prev) => {
      const stale = Object.keys(prev).filter((id) => !stepIds.has(prev[id].stepId));
      if (stale.length === 0) return prev;
      const next = { ...prev };
      for (const id of stale) delete next[id];
      return next;
    });
    // Links to cards of those hops (removed leads included) would dangle.
    setManualLinks((prev) => {
      const live = (id: string) => {
        const stepId = stepOfNodeId(id);
        return !stepId || stepIds.has(stepId);
      };
      const next = prev.filter((ml) => live(ml.fromId) && live(ml.toId));
      return next.length === prev.length ? prev : next;
    });
  }, [trail]);

  // Clear isolated branch if its target node leaves the board
  useEffect(() => {
    if (!isolatedBranchId) return;
    const exists =
      boardLayout.nodes.some((n) => n.id === isolatedBranchId) ||
      notes.some((n) => n.id === isolatedBranchId);
    if (!exists) setIsolatedBranchId(null);
  }, [boardLayout.nodes, isolatedBranchId, notes]);

  // Hydrate settings, history, board snapshot, server info, cases & sync
  useEffect(() => {
    const savedSettings = loadSettings();
    if (savedSettings) setSettings(savedSettings);

    const savedMode = loadWorkspaceMode();
    let resolvedMode: WorkspaceModeId = savedMode ?? 'general';
    if (savedMode) setWorkspaceMode(savedMode);

    let hasIncomingQuery = false;
    if (window.location.search) {
      const qp = new URLSearchParams(window.location.search);
      const rawMode = qp.get('mode');
      const rawLens = qp.get('lens');
      if (rawMode) {
        resolvedMode = normalizeWorkspaceMode(rawMode);
        setWorkspaceMode(resolvedMode);
        saveWorkspaceMode(resolvedMode);
      } else if (rawLens) {
        resolvedMode = inferModeFromLens(normalizeLens(rawLens));
        setWorkspaceMode(resolvedMode);
        saveWorkspaceMode(resolvedMode);
      }

      const rawQ = qp.get('q')?.trim();
      if (rawQ) {
        hasIncomingQuery = true;
        const targetLens = rawLens
          ? normalizeLens(rawLens)
          : WORKSPACE_MODES[resolvedMode].defaultLens;
        setPrompt(rawQ);
        setPendingAutoQuery({ query: rawQ, lens: targetLens });
      }

      if (qp.get('keys') === '1') {
        setModalInitialTab('byok');
        setKeysModalOpen(true);
      } else if (qp.get('support') === '1' || qp.get('upgrade') === '1') {
        setModalInitialTab('support');
        setKeysModalOpen(true);
      }
    }

    setRecentPrompts(loadRecentPrompts());
    setSettingsLoaded(true);

    const extras = loadBoardExtras();
    setDragOffsets(extras.offsets);
    setNotes(extras.notes);
    setManualLinks(extras.manualLinks);
    setPlacedLeads(extras.placedLeads);
    setExtrasLoaded(true);

    if (!hasIncomingQuery) {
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
        const initialLayout = buildBoardLayout(snap.trail, {
          placedLeads: extras.placedLeads,
        });
        requestAnimationFrame(() => {
          fitBounds(initialLayout.bounds, false);
        });
      }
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
      if (activeSourcePeekRef.current) {
        renderViewport();
      }

      if (wheelSyncTimerRef.current) {
        clearTimeout(wheelSyncTimerRef.current);
      }
      wheelSyncTimerRef.current = setTimeout(() => {
        renderViewport();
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
    saveWorkspaceMode(nextMode);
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

  // Hints only for a lead the user has put on the board: it is the link's anchor.
  // Keyed on which leads are out, not where: dragging a card must not recompute hints.
  const placedLeadKeys = Object.values(placedLeads)
    .map((l) => `${l.stepId}\u0000${l.recordId}`)
    .sort()
    .join('\u0001');
  const placedLeadHintsMap = useMemo(() => {
    const map = new Map<string, LeadHint[]>();
    if (!placedLeadKeys) return map;
    for (const key of placedLeadKeys.split('\u0001')) {
      const [stepId, recordId] = key.split('\u0000');
      map.set(leadNodeId(stepId, recordId), leadHints(trail, stepId, recordId));
    }
    return map;
  }, [placedLeadKeys, trail]);
  const selectedLeadHints = useMemo(
    () => (selectedNodeId ? placedLeadHintsMap.get(selectedNodeId) ?? [] : []),
    [selectedNodeId, placedLeadHintsMap],
  );
  const unlinkedHintCount = (nodeId: string) =>
    (placedLeadHintsMap.get(nodeId) ?? []).filter(
      (h) => !isManuallyLinked(nodeId, leadNodeId(h.stepId, h.record.id)),
    ).length;

  const openWorkspaceTab = useCallback(
    (tab: WorkspaceSheetTab) => {
      setInspectorOpen(false);
      setActiveSourcePeek(null);
      openSheet(tab);
      if (isMobileViewport) setMobileTab(tab);
    },
    [isMobileViewport, openSheet],
  );

  const handleToggleSheetTab = useCallback(
    (tab: WorkspaceSheetTab) => {
      setInspectorOpen(false);
      setActiveSourcePeek(null);
      toggleSheetTab(tab);
    },
    [toggleSheetTab],
  );

  const handleInspectNode = useCallback(
    (node: BoardNode) => {
      setSelectedNodeId(node.id);
      setActiveSourcePeek(null);
      if (node.type === 'inquiry') {
        openWorkspaceTab('brief');
        return;
      }
      if (node.type === 'source') {
        resetDossierFilters();
        if (node.tier) setTierFilter(node.tier);
        openWorkspaceTab('files');
        return;
      }
      if (node.type === 'source_leaf' && node.sourceId) {
        filterDossierBySource(node.sourceId);
        setTierFilter('all');
        openWorkspaceTab('files');
        return;
      }
      // Record or Entity card -> open lightweight floating OrbitCardInspector
      hideSheet();
      if (isMobileViewport) {
        setSheetSelectedItemId(node.id);
        setMobileTab('files');
        return;
      }
      setInspectorOpen(true);
    },
    [filterDossierBySource, hideSheet, isMobileViewport, openWorkspaceTab, resetDossierFilters],
  );

  const handleLocateAddonItem = useCallback(
    (item: AddonLeadItem) => {
      hideSheet();
      setTimelineSpotlightIds(null);
      if (isMobileViewport) setMobileTab('board');
      const targetId = item.isPlaced
        ? item.placedNodeIds[0] ?? item.nodeId
        : item.podNodeId;
      setSelectedNodeId(targetId);
      setTimeout(() => focusCard(targetId), 40);
    },
    [focusCard, hideSheet, isMobileViewport],
  );

  const handleSelectBriefCitation = useCallback(
    (recordIndex: number) => {
      if (!activeStep) return;
      const rec = activeStep.response.records[recordIndex - 1];
      if (!rec) return;
      const cardId = leadNodeId(activeStep.id, rec.id);
      if (!isMobileViewport && boardNodeIds.has(cardId)) {
        hideSheet();
        setSelectedNodeId(cardId);
        setInspectorOpen(true);
        setTimeout(() => focusCard(cardId), 40);
        return;
      }
      resetDossierFilters();
      setTierFilter('all');
      setSheetSelectedItemId(cardId);
      openWorkspaceTab('files');
    },
    [activeStep, boardNodeIds, focusCard, hideSheet, isMobileViewport, openWorkspaceTab, resetDossierFilters],
  );

  const nodeMatchesSpotlight = useCallback(
    (node: BoardNode) => {
      const q = spotlightQuery.trim().toLowerCase();
      if (!q) return true;
      const haystack = [
        node.label,
        node.sublabel ?? '',
        node.podSources?.map((s) => s.sourceName).join(' ') ?? '',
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
    if (q) {
      for (const n of boardLayout.nodes) {
        if (nodeMatchesSpotlight(n)) set.add(n.id);
      }
      for (const note of notes) {
        if (note.text.toLowerCase().includes(q)) set.add(note.id);
      }
    }
    if (timelineSpotlightIds && timelineSpotlightIds.size > 0) {
      if (q) {
        for (const id of Array.from(set)) {
          if (!timelineSpotlightIds.has(id)) set.delete(id);
        }
      } else {
        for (const id of timelineSpotlightIds) set.add(id);
      }
    }
    return set;
  }, [boardLayout.nodes, nodeMatchesSpotlight, notes, spotlightQuery, timelineSpotlightIds]);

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
    const ringCenterByStep = new Map<string, { cx: number; cy: number }>();
    for (const z of boardLayout.zones) {
      if (z.stepId && z.ring) {
        ringCenterByStep.set(z.stepId, {
          cx: z.x + z.ring.cx,
          cy: z.y + z.ring.cy,
        });
      }
    }
    const map = new Map<string, ConnectorGeometry>();
    for (const edge of boardLayout.edges) {
      if (edge.hidden) continue;
      const fromRect = cardRectMap.get(edge.fromId);
      const toRect = cardRectMap.get(edge.toId);
      if (!fromRect || !toRect) continue;
      if (edge.kind === 'inquiry_source') {
        map.set(edge.id, buildRadialSpokeToCircle(fromRect, toRect));
      } else if (edge.kind === 'tier_source' || edge.kind === 'source_record') {
        const ringCenter = ringCenterByStep.get(edge.stepId);
        map.set(
          edge.id,
          ringCenter
            ? buildRadialCircleBranchPath(fromRect, toRect, ringCenter)
            : buildConnectorPath(fromRect, toRect, true),
        );
      } else {
        map.set(edge.id, buildConnectorPath(fromRect, toRect, true));
      }
    }
    return map;
  }, [boardLayout.edges, boardLayout.zones, cardRectMap]);

  const nodeMatchesTier = useCallback(
    (node: BoardNode) => {
      if (tierFilter === 'all' || node.type === 'inquiry') {
        return true;
      }
      if (node.tier) return node.tier === tierFilter;
      return true;
    },
    [tierFilter],
  );

  const goToHop = useCallback(
    (idx: number) => {
      if (idx < 0 || idx >= trail.length) return;
      const step = trail[idx];
      setActiveStepIndex(idx);
      focusStep(step.id);
      setInspectorOpen(false);
      setSelectedNodeId(activeSheetTab ? `inq:${step.id}` : null);
    },
    [activeSheetTab, focusStep, trail],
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
        if (activeSourcePeek) {
          setActiveSourcePeek(null);
          return;
        }
        if (activeHintsCardId) {
          setActiveHintsCardId(null);
          return;
        }
        if (inspectorOpen) {
          setInspectorOpen(false);
          return;
        }
        if (activeSheetTab) {
          hideSheet();
          return;
        }
        if (selectedNodeId) {
          setSelectedNodeId(null);
        }
        return;
      }

      const inEditable =
        document.activeElement?.tagName === 'INPUT' ||
        document.activeElement?.tagName === 'TEXTAREA' ||
        document.activeElement?.tagName === 'SELECT';
      if (inEditable) return;

      const key = e.key.toLowerCase();
      if (e.key === '/') {
        e.preventDefault();
        searchInputRef.current?.focus();
      } else if (key === 'f' && !e.ctrlKey && !e.metaKey && trail.length > 0) {
        e.preventDefault();
        setDockMenu('spotlight');
        setTimeout(() => spotlightInputRef.current?.focus(), 20);
      } else if ((key === 'r' || e.key === '0') && !e.ctrlKey && !e.metaKey && trail.length > 0) {
        e.preventDefault();
        setTourActive(false);
        fitBounds(liveBounds, true);
      } else if (key === 'o' && !e.ctrlKey && !e.metaKey && trail.length > 0) {
        e.preventDefault();
        handleToggleSheetTab('files');
      } else if (key === 't' && !e.ctrlKey && !e.metaKey && trail.length > 0) {
        e.preventDefault();
        handleToggleSheetTab('timeline');
      } else if ((key === 'b' || key === 'i') && !e.ctrlKey && !e.metaKey && trail.length > 0) {
        e.preventDefault();
        handleToggleSheetTab('brief');
      } else if (key === 'v' && !e.ctrlKey && !e.metaKey && trail.length > 0) {
        e.preventDefault();
        handleToggleSheetTab('vaults');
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
    activeHintsCardId,
    activeSheetTab,
    activeSourcePeek,
    activeStepIndex,
    cardContextMenu,
    fitBounds,
    goToHop,
    handleToggleSheetTab,
    hideSheet,
    inspectorOpen,
    isolatedBranchId,
    linkMode,
    liveBounds,
    selectedNodeId,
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
      saveRecentPrompts(updated);
      return updated;
    });
  };

  const handleClearHistory = () => {
    setRecentPrompts([]);
    saveRecentPrompts(null);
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
    resetDossierFilters();

    try {
      const activeAiProvider = normalizeAiProvider(settings.aiProvider);
      const byokAiKey = settings.nanogptApiKey.trim();
      const effectiveSpeed =
        settings.sweepSpeed === 'thorough' ? 'thorough' : 'fast';
      const freeWebKey = settings.freeWebApiKey.trim();
      const courtlistenerToken = settings.courtlistenerToken.trim();
      const useClientDirect = settings.clientDirectFetch !== false;
      const clientHandledSources = useClientDirect ? clientHandledSourceIds() : [];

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
          ...(courtlistenerToken
            ? { 'x-courtlistener-token': courtlistenerToken }
            : {}),
          ...(settings.freeWebProvider
            ? { 'x-freeweb-provider': settings.freeWebProvider }
            : {}),
          ...(freeWebKey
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
          })
        : Promise.resolve(null);

      // A failed server half (429, 5xx, a proxy's HTML error page, network) must
      // not throw away the browser sources' results.
      const readServer = async (): Promise<
        { ok: true; data: InvestigationResponse } | { ok: false; error: string }
      > => {
        try {
          const res = await serverPromise;
          const body = (await res.json().catch(() => null)) as
            | (InvestigationResponse & { error?: string })
            | null;
          if (res.ok && body) return { ok: true, data: body };
          return { ok: false, error: body?.error || `Search failed (HTTP ${res.status})` };
        } catch (err) {
          if (requestController.signal.aborted) throw err;
          return { ok: false, error: err instanceof Error ? err.message : 'Search request failed' };
        }
      };

      const [server, clientResult] = await Promise.all([readServer(), clientPromise]);
      if (requestController.signal.aborted) return;
      if (!server.ok && !clientResult?.rawRecords.length) {
        throw new Error(server.error);
      }

      const serverData: InvestigationResponse = server.ok
        ? server.data
        : {
            queryPlan: buildDeterministicQueryPlan(clean, chosenLens),
            records: [],
            sourceStatuses: [],
            graph: { entities: [], edges: [] },
            deterministicRabbitHoles: [],
            deepLinks: buildDeepLinks(clean, chosenLens),
            warnings: [`Server sources unavailable: ${server.error}`],
            generatedAt: new Date().toISOString(),
            // The server normally decides this; /api/synthesize may still answer.
            synthesisPending: Boolean(byokAiKey && settings.useAiSynthesis !== false),
          };

      const data: InvestigationResponse = clientResult
        ? mergeClientAndServerInvestigation({
            serverResponse: serverData,
            clientResult,
            prompt: clean,
            lens: chosenLens,
            workspaceMode: chosenMode,
            cases,
          })
        : serverData;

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
      if (mode === 'new') {
        setIsolatedBranchId(null);
        clearBoardCards();
      }
      setFreshStepIds(new Set([step.id]));
      syncTrailState(nextTrail, nextIndex);
      pushRecentPrompt(clean);
      setSelectedNodeId(null);

      // Keep Workspace Sheet closed by default on desktop ("unless asked for, don't show it")
      if (typeof window !== 'undefined' && window.matchMedia('(max-width: 767px)').matches) {
        setMobileTab('board');
        setBriefUnread(false);
      } else if (activeSheetTab !== 'brief') {
        setBriefUnread(true);
      } else {
        setBriefUnread(false);
      }

      const nextLayout = relayout({ trail: nextTrail });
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

  const executeSearchBoardRef = useRef(executeSearchBoard);
  executeSearchBoardRef.current = executeSearchBoard;

  // Auto-run 1-hop incoming ?q= sweeps once user settings are hydrated.
  // Deferred to next tick with cleanup so React Strict Mode double-mount stays single-flight.
  useEffect(() => {
    if (!settingsLoaded || !pendingAutoQuery) return;
    const timer = window.setTimeout(() => {
      const next = pendingAutoQuery;
      setPendingAutoQuery(null);
      if (window.location.search) {
        const cleaned = new URLSearchParams(window.location.search);
        cleaned.delete('q');
        cleaned.delete('lens');
        const nextSearch = cleaned.toString();
        window.history.replaceState(
          null,
          '',
          `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ''}`,
        );
      }
      void executeSearchBoardRef.current(next.query, next.lens, {
        mode: 'new',
      });
    }, 0);
    return () => window.clearTimeout(timer);
  }, [settingsLoaded, pendingAutoQuery]);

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

  // Seats leads one at a time so each lands clear of the ones before it.
  const seatLeads = (
    base: Record<string, BoardPlacedLead>,
    leads: { stepId: string; record: SearchRecord }[],
  ) => {
    const next = { ...base };
    for (const { stepId, record } of leads) {
      const orbit = buildBoardLayout(trail, {
        placedLeads: next,
        collapsedTiers,
        depth: constellationDepth,
      });
      const pos = defaultLeadPosition(orbit, stepId, record.sourceId, record.tier);
      next[leadNodeId(stepId, record.id)] = { stepId, recordId: record.id, ...pos };
    }
    return next;
  };

  const handleBulkPlaceLeads = (items: Array<{ stepId: string; record: SearchRecord }>) => {
    if (items.length === 0) return;
    setPlacedLeads((prev) => seatLeads(prev, items));
  };

  const handleBulkRemoveLeads = (nodeIds: string[]) => {
    if (nodeIds.length === 0) return;
    const removeSet = new Set(nodeIds);
    setActiveHintsCardId((cur) => (cur && removeSet.has(cur) ? null : cur));
    setPlacedLeads((prev) => {
      const next = { ...prev };
      for (const id of removeSet) delete next[id];
      return next;
    });
    setManualLinks((prev) =>
      prev.filter((ml) => !removeSet.has(ml.fromId) && !removeSet.has(ml.toId)),
    );
    setSelectedNodeId((cur) => (cur && removeSet.has(cur) ? null : cur));
  };

  const placeLeadAtDefault = (stepId: string, record: SearchRecord) => {
    setPlacedLeads(seatLeads(placedLeads, [{ stepId, record }]));
  };

  const handlePlaceTopFromSource = (stepId: string, sourceId: SourceId, count = 3) => {
    const step = trail.find((s) => s.id === stepId);
    if (!step) return;
    // Records are already ranked best-first.
    const picks = step.response.records
      .filter((r) => r.sourceId === sourceId && !placedLeads[leadNodeId(stepId, r.id)])
      .slice(0, count)
      .map((record) => ({ stepId, record }));
    if (picks.length > 0) setPlacedLeads(seatLeads(placedLeads, picks));
  };

  // A new board or going home: only notes survive, so only note-to-note links do.
  const clearBoardCards = () => {
    setPlacedLeads({});
    setCollapsedTiers(new Set());
    setActiveHintsCardId(null);
    setActiveSourcePeek(null);
    setManualLinks((prev) => {
      const next = prev.filter((ml) => !stepOfNodeId(ml.fromId) && !stepOfNodeId(ml.toId));
      return next.length === prev.length ? prev : next;
    });
  };

  const handleTogglePlaceLead = (stepId: string, record: SearchRecord) => {
    const id = leadNodeId(stepId, record.id);
    if (placedLeads[id]) handleRemoveLead(id);
    else placeLeadAtDefault(stepId, record);
  };

  const isManuallyLinked = (a: string, b: string) =>
    manualLinks.some(
      (ml) => (ml.fromId === a && ml.toId === b) || (ml.fromId === b && ml.toId === a),
    );

  const hintLink = (fromId: string, toId: string, hint: LeadHint): BoardManualLink => ({
    id: `ml-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    fromId,
    toId,
    label: hint.why.length > 40 ? `${hint.why.slice(0, 39)}…` : hint.why,
  });

  // Accepting a hint is the only way the machine's suggestion becomes a line.
  // Newly placed leads snap cleanly into their pod's deterministic outward lane.
  const handleAcceptHint = (
    hint: LeadHint,
    _positionOverride?: { x: number; y: number },
    anchorId?: string,
  ) => {
    const fromId = anchorId ?? selectedNodeId;
    if (!fromId || !placedLeads[fromId]) return;
    const toId = leadNodeId(hint.stepId, hint.record.id);
    if (!placedLeads[toId]) {
      placeLeadAtDefault(hint.stepId, hint.record);
    }
    if (isManuallyLinked(fromId, toId)) return;
    setManualLinks((prev) => [...prev, hintLink(fromId, toId, hint)]);
  };

  // "Link all" from the canvas: the user approved every proposal at once.
  const handleAcceptAllHints = (anchorId: string, items: GhostPlacement[]) => {
    if (!placedLeads[anchorId]) return;
    const unseated: { stepId: string; record: SearchRecord }[] = [];
    const seenUnseated = new Set<string>();
    const links: BoardManualLink[] = [];
    for (const { hint } of items) {
      const toId = leadNodeId(hint.stepId, hint.record.id);
      if (!placedLeads[toId] && !seenUnseated.has(toId)) {
        seenUnseated.add(toId);
        unseated.push({ stepId: hint.stepId, record: hint.record });
      }
      if (!isManuallyLinked(anchorId, toId) && !links.some((l) => l.toId === toId)) {
        links.push(hintLink(anchorId, toId, hint));
      }
    }
    if (unseated.length > 0) setPlacedLeads(seatLeads(placedLeads, unseated));
    if (links.length > 0) setManualLinks((prev) => [...prev, ...links]);
    setActiveHintsCardId(null);
  };

  const activeHintsRect =
    activeHintsCardId ? cardRectMap.get(activeHintsCardId) : undefined;
  const activeHints =
    activeHintsRect && activeHintsCardId
      ? (placedLeadHintsMap.get(activeHintsCardId) ?? []).filter(
          (h) => !isManuallyLinked(activeHintsCardId, leadNodeId(h.stepId, h.record.id)),
        )
      : [];

  const isLeadDrag = (e: React.DragEvent) =>
    e.dataTransfer.types.includes(LEAD_DRAG_TYPE);

  // Dropped from the Dossier or Quick-Peek list: snap cleanly into the pod's deterministic outward lane.
  const handleLeadDrop = (e: React.DragEvent) => {
    if (!isLeadDrag(e)) return;
    e.preventDefault();
    let payload: { stepId?: unknown; recordId?: unknown };
    try {
      payload = JSON.parse(e.dataTransfer.getData(LEAD_DRAG_TYPE));
    } catch {
      return;
    }
    const step = trail.find((s) => s.id === payload.stepId);
    const record = step?.response.records.find((r) => r.id === payload.recordId);
    if (!step || !record) return;
    const id = leadNodeId(step.id, record.id);
    if (!placedLeads[id]) {
      placeLeadAtDefault(step.id, record);
    }
    setDragOffsets((prev) => {
      if (!prev[id]) return prev;
      const next = { ...prev };
      delete next[id];
      return next;
    });
    setSelectedNodeId(id);
  };

  const handleRemoveLead = (nodeId: string) => {
    setActiveHintsCardId((cur) => (cur === nodeId ? null : cur));
    setPlacedLeads((prev) => {
      const next = { ...prev };
      delete next[nodeId];
      return next;
    });
    setManualLinks((prev) => {
      const next = prev.filter((ml) => ml.fromId !== nodeId && ml.toId !== nodeId);
      return next.length === prev.length ? prev : next;
    });
    setDragOffsets((prev) => {
      if (!prev[nodeId]) return prev;
      const next = { ...prev };
      delete next[nodeId];
      return next;
    });
    setSelectedNodeId((cur) => (cur === nodeId ? null : cur));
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

  const handlePullChip = useCallback(
    (stepId: string, chip: WorthPullingChip) => {
      const step = trail.find((s) => s.id === stepId);
      if (!step) return;
      const entity =
        chip.kind === 'entity'
          ? step.response.graph.entities.find((e) => e.id === chip.entityId)
          : undefined;
      if (chip.kind === 'entity' && !entity) return;
      if (chip.kind === 'identifier' && !chip.recordIds?.length) return;
      setActiveSourcePeek(null);
      setSelectedNodeId(`inq:${stepId}`);
      resetDossierFilters();
      if (entity) setDossierEntityFilter(entity);
      else setDossierRecordIdFilter({ label: chip.label, ids: new Set(chip.recordIds) });
      setTierFilter('all');
      openWorkspaceTab('files');
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [trail, openWorkspaceTab],
  );

  const handlePruneBranch = (stepId: string) => {
    setTourActive(false);
    setActiveSourcePeek(null);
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
      hideSheet();
      setInspectorOpen(false);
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

  // On-demand check of the connectors this browser runs,
  // with a neutral query, so health isn't 'untested' before the first search.
  const testConnectors = async () => {
    if (testingConnectors) return;
    setTestingConnectors(true);
    try {
      const result = await runClientDirectConnectors({
        prompt: 'climate change',
        lens: 'all',
        enabledSources: settings.enabledSources,
        speedMode: 'thorough',
        bypassCache: true,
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
    persistSettings(next);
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

  const handleResetCardPositions = () => {
    setDragOffsets({});
    setCollapsedTiers(new Set());
    setActiveHintsCardId(null);
    setActiveSourcePeek(null);
    setIsolatedBranchId(null);
    // Re-seat in hop order: a lead only shifts the rings of later hops.
    const hopOf = new Map(trail.map((s, i) => [s.id, i]));
    const kept = Object.values(placedLeads)
      .map((l) => ({
        stepId: l.stepId,
        record: trail[hopOf.get(l.stepId) ?? -1]?.response.records.find((r) => r.id === l.recordId),
      }))
      .filter((l): l is { stepId: string; record: SearchRecord } => Boolean(l.record))
      .sort((a, b) => (hopOf.get(a.stepId) ?? 0) - (hopOf.get(b.stepId) ?? 0));
    const reseated = seatLeads({}, kept);
    setPlacedLeads(reseated);
    if (trail.length > 0) {
      const nextLay = buildBoardLayout(trail, { placedLeads: reseated });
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
        if (activeSourcePeekRef.current) {
          renderViewport();
        }
      } else if (sess.kind === 'node') {
        const z = viewportRef.current.zoom;
        setPlacedLeads((prev) => {
          const lead = prev[sess.nodeId];
          if (!lead) return prev;
          return {
            ...prev,
            [sess.nodeId]: {
              ...lead,
              x: Math.round(sess.startX + dx / z),
              y: Math.round(sess.startY + dy / z),
            },
          };
        });
      } else if (sess.kind === 'offset') {
        const z = viewportRef.current.zoom;
        setDragOffsets((prev) => ({
          ...prev,
          [sess.nodeId]: {
            x: Math.round(sess.startX + dx / z),
            y: Math.round(sess.startY + dy / z),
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
          renderViewport();
        } else {
          setSelectedNodeId(null);
          setInspectorOpen(false);
          setActiveHintsCardId(null);
          setActiveSourcePeek(null);
          if (linkSourceId) setLinkSourceId(null);
        }
      } else if (sess.moved) {
        justDraggedCardRef.current = true;
        setTimeout(() => {
          justDraggedCardRef.current = false;
        }, 0);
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
    setHoveredLeadPreview(null);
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
      if (activeSourcePeekRef.current) {
        renderViewport();
      }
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
      if (activeSourcePeekRef.current) {
        renderViewport();
      }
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
        renderViewport();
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
      // Orbit, Matrix, and Timeline lock board nodes into deterministic coordinates.
      return;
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

  const hasSpotlight =
    spotlightQuery.trim().length > 0 ||
    (timelineSpotlightIds !== null && timelineSpotlightIds.size > 0);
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
    clearBoardCards();
    setSelectedNodeId(null);
    setInspectorOpen(false);
    setIsolatedBranchId(null);
    setTimelineSpotlightIds(null);
    setDockMenu(null);
    hideSheet();
    setPrompt('');
    setErrorMsg('');
  };

  // The logo and Home buttons look harmless but wipe the board, so ask first.
  const confirmReturnHome = () => {
    if (
      trail.length > 0 &&
      !window.confirm(
        'Clear this board and go back to the start screen? Your pinned Case Files are kept.',
      )
    ) {
      return;
    }
    handleReturnHome();
  };

  return (
    <div
      className={`relative h-screen w-screen overflow-hidden flex md:pl-[52px] transition-colors duration-300 ${
        isHeroState
          ? 'bg-board-grid-dark text-ink-50'
          : 'bg-constellation-dark text-ink-50'
      }`}
    >
      {/* Left 52px Slim Collapsible Command Rail (Settings, Sources, Cases, History, Display) */}
      <ControlRail
        onReturnHome={handleReturnHome}
        lens={lens}
        onSelectLens={(next) =>
          handleSelectWorkspaceMode(inferModeFromLens(next))
        }
        sourceStatuses={activeResponse?.sourceStatuses ?? []}
        healthStore={healthStore}
        testingConnectors={testingConnectors}
        onTestConnectors={() => void testConnectors()}
        sweepTiming={activeResponse?.timing}
        filteredOutCount={activeResponse?.filteredOutCount}
        activeSourceFilter={dossierSourceFilter}
        onFilterBySource={(sid) => {
          filterDossierBySource(sid);
          setTierFilter('all');
          setMobileRailOpen(false);
          openWorkspaceTab('files');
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
        recentPrompts={recentPrompts}
        onRunPrompt={(q) =>
          void executeSearchBoard(q, lens, { mode: 'new' })
        }
        onClearHistory={handleClearHistory}
        onResetCardPositions={handleResetCardPositions}
        externalTrigger={railTrigger}
        mobileOpen={mobileRailOpen}
        onCloseMobile={() => setMobileRailOpen(false)}
      />

      {/* Main Board Workspace Area */}
      <div className="relative flex-1 h-full w-full overflow-hidden">
        {/* Architectural Grid Backdrop (Hero entry only) */}
        {isHeroState && (
          <AmbientBackdrop
            dimmed={loading}
            paused={false}
          />
        )}

        {/* Mobile Compact Top Bar (< 768px Active Board) */}
        {!isHeroState && (
          <MobileTopBar
            setMobileRailOpen={setMobileRailOpen}
            executeSearchBoard={executeSearchBoard}
            prompt={prompt}
            lens={lens}
            setPrompt={setPrompt}
            loading={loading}
            handleReturnHome={confirmReturnHome}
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

        {/* Top Bar (Minimal in Hero Home, Compact Top-Left Search Only on Active Desktop) */}
        <BoardTopBar
          isHeroState={isHeroState}
          setMobileRailOpen={setMobileRailOpen}
          handleReturnHome={confirmReturnHome}
          openRail={openRail}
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
          onDragOver={(e) => {
            if (!isLeadDrag(e)) return;
            e.preventDefault();
            e.dataTransfer.dropEffect = 'copy';
          }}
          onDrop={handleLeadDrop}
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
              className="absolute left-0 top-0 font-board text-ink-50"
            >
              <BoardZones boardLayout={boardLayout} />

              <BoardConnectors
                boardLayout={boardLayout}
                edgeGeometries={edgeGeometries}
                branchLineage={branchLineage}
                isolatedBranchId={isolatedBranchId}
                hasSpotlight={hasSpotlight}
                spotlightMatchIds={spotlightMatchIds}
                freshStepIds={freshStepIds}
                activeFocusId={activeFocusId}
                manualLinks={manualLinks}
                cardRectMap={cardRectMap}
                setManualLinks={setManualLinks}
              />

              {/* Orbit Spatial Board Cards */}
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
                    spotlightQuery={spotlightQuery}
                    branchLineage={branchLineage}
                    draggingId={draggingId}
                    handleCardMouseDown={handleCardMouseDown}
                    wasCardDraggedRef={justDraggedCardRef}
                    hoverTimerRef={hoverTimerRef}
                    setHoveredId={setHoveredId}
                    linkMode={linkMode}
                    setSelectedNodeId={setSelectedNodeId}
                    setIsolatedBranchId={setIsolatedBranchId}
                    onInspectNode={handleInspectNode}
                    setDockMenu={setDockMenu}
                    setCardContextMenu={setCardContextMenu}
                    freshStepIds={freshStepIds}
                    idx={idx}
                    handleCustomBranchFromNode={handleCustomBranchFromNode}
                    onSelectPodSource={(sourceNode, sourceId) => {
                      setCardContextMenu(null);
                      setDockMenu(null);
                      setActiveHintsCardId(null);
                      const podNodeId =
                        sourceNode.type === 'source_leaf'
                          ? sourceNode.parentPodId ?? sourceNode.id
                          : sourceNode.id;
                      const leafNodeId =
                        sourceNode.type === 'source_leaf' ? sourceNode.id : undefined;
                      setActiveSourcePeek((cur) =>
                        cur?.podNodeId === podNodeId && cur.sourceId === sourceId
                          ? null
                          : { stepId: sourceNode.stepId, podNodeId, leafNodeId, sourceId },
                      );
                    }}
                    onToggleTierCollapse={(podNode) => {
                      if (!podNode.tier) return;
                      const key = tierCollapseKey(podNode.stepId, podNode.tier);
                      setCollapsedTiers((prev) => {
                        const next = new Set(prev);
                        if (next.has(key)) next.delete(key);
                        else next.add(key);
                        return next;
                      });
                      setActiveSourcePeek((cur) =>
                        cur?.podNodeId === podNode.id ? null : cur,
                      );
                    }}
                    onOpenTierInFiles={(podNode) => {
                      setActiveSourcePeek(null);
                      setSelectedNodeId(podNode.id);
                      resetDossierFilters();
                      if (podNode.tier) setTierFilter(podNode.tier);
                      openWorkspaceTab('files');
                    }}
                    onPullChip={handlePullChip}
                    activePeekSource={activeSourcePeek}
                    unlinkedHintCount={
                      placedLeads[node.id] ? unlinkedHintCount(node.id) : undefined
                    }
                    onHoverLeadStar={(starNode, domRect) => {
                      const left = Math.min(
                        hostSize.width - 280,
                        Math.max(64, domRect.left + domRect.width / 2 - 134),
                      );
                      const top = domRect.top > 130 ? domRect.top - 94 : domRect.bottom + 14;
                      setHoveredLeadPreview({ node: starNode, left, top });
                    }}
                    onLeaveLeadStar={(nid) => {
                      setHoveredLeadPreview((cur) => (cur?.node.id === nid ? null : cur));
                    }}
                  />
                );
              })}

              {activeHintsCardId && activeHintsRect && activeHints.length > 0 && (
                <GhostLinkLayer
                  anchorNodeId={activeHintsCardId}
                  anchorRect={activeHintsRect}
                  anchorDirection={
                    boardLayout.nodes.find((n) => n.id === activeHintsCardId)?.podDirection
                  }
                  hints={activeHints}
                  placedLeads={placedLeads}
                  cardRectMap={cardRectMap}
                  zones={boardLayout.zones}
                  onAcceptGhost={(hint, pos) => handleAcceptHint(hint, pos, activeHintsCardId)}
                  onAcceptExistingLink={(hint) => handleAcceptHint(hint, undefined, activeHintsCardId)}
                  onAcceptAll={(items) => handleAcceptAllHints(activeHintsCardId, items)}
                  onDismiss={() => setActiveHintsCardId(null)}
                />
              )}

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
                    setNotes={setNotes}
                    setManualLinks={setManualLinks}
                  />
                );
              })}
            </div>
          )}

          {/* Inline Source Quick-Peek Popover (1:1 viewport scale, inside canvas host for HTML5 drag-drop) */}
          {!isHeroState &&
            activeSourcePeek &&
            (() => {
              const peekStep = trail.find((s) => s.id === activeSourcePeek.stepId);
              const podNode = boardLayout.nodes.find(
                (n) => n.id === activeSourcePeek.podNodeId,
              );
              const leafNode = activeSourcePeek.leafNodeId
                ? boardLayout.nodes.find((n) => n.id === activeSourcePeek.leafNodeId)
                : undefined;
              const anchorNode = leafNode ?? podNode;
              const podRect = anchorNode ? cardRectMap.get(anchorNode.id) : undefined;
              if (!peekStep || !anchorNode || !podRect) return null;

              const items: SourcePeekRecordItem[] = [];
              peekStep.response.records.forEach((record, i) => {
                if (record.sourceId === activeSourcePeek.sourceId) {
                  items.push({ record, globalIndex: i + 1 });
                }
              });
              if (items.length === 0) return null;

              const sourceName =
                leafNode?.label ??
                podNode?.podSources?.find(
                  (s) => s.sourceId === activeSourcePeek.sourceId,
                )?.sourceName ??
                items[0].record.sourceName;
              const hubRect = cardRectMap.get(`inq:${peekStep.id}`);
              const placedLeadRects = boardLayout.nodes
                .filter(
                  (n) =>
                    n.type === 'record' &&
                    n.stepId === peekStep.id &&
                    n.sourceId === activeSourcePeek.sourceId,
                )
                .map((n) => cardRectMap.get(n.id))
                .filter((r): r is CardRect => Boolean(r));

              return (
                <SourcePeekPopover
                  stepId={peekStep.id}
                  sourceId={activeSourcePeek.sourceId}
                  sourceName={sourceName}
                  tierColor={anchorNode.color}
                  items={items}
                  podRect={podRect}
                  podDirection={anchorNode.podDirection ?? podNode?.podDirection}
                  hubRect={hubRect}
                  placedLeadRects={placedLeadRects}
                  viewport={viewportRef.current}
                  hostSize={hostSize}
                  isLeadPlaced={(recordId) =>
                    Boolean(placedLeads[leadNodeId(peekStep.id, recordId)])
                  }
                  onTogglePlace={(rec) => handleTogglePlaceLead(peekStep.id, rec)}
                  onPlaceTop={(count) =>
                    handlePlaceTopFromSource(
                      peekStep.id,
                      activeSourcePeek.sourceId,
                      count,
                    )
                  }
                  onOpenInDossier={() => {
                    setSelectedNodeId(anchorNode.id);
                    filterDossierBySource(activeSourcePeek.sourceId);
                    setTierFilter('all');
                    setActiveSourcePeek(null);
                    openWorkspaceTab('files');
                  }}
                  onClose={() => setActiveSourcePeek(null)}
                />
              );
            })()}
        </div>

        {/* Right-Click Card / Note Context Menu */}
        {cardContextMenu && (cardContextMenu.node || cardContextMenu.note) && (
          <CardContextMenu
            cardContextMenu={cardContextMenu}
            handleBranchFromNode={handleBranchFromNode}
            handleCustomBranchFromNode={handleCustomBranchFromNode}
            setIsolatedBranchId={setIsolatedBranchId}
            setCardContextMenu={setCardContextMenu}
            isolatedBranchId={isolatedBranchId}
            setSelectedNodeId={setSelectedNodeId}
            onInspectNode={handleInspectNode}
            handleTogglePinRecord={handleTogglePinRecord}
            pinnedIds={pinnedIds}
            handleTogglePinEntity={handleTogglePinEntity}
            executeSearchBoard={executeSearchBoard}
            lens={lens}
            activeStep={activeStep}
            setNotes={setNotes}
            setManualLinks={setManualLinks}
            onRemoveFromBoard={(n) => handleRemoveLead(n.id)}
          />
        )}

        {/* Non-Blocking Floating Lead Star Hover Preview */}
        {!isHeroState && hoveredLeadPreview && hoveredLeadPreview.node.record && (
          <div
            style={{
              left: hoveredLeadPreview.left,
              top: hoveredLeadPreview.top,
              borderColor: `${hoveredLeadPreview.node.color}55`,
            }}
            className="animate-fade-up pointer-events-none fixed z-50 w-[268px] rounded-[13px] border bg-[#0C0F16]/[0.96] px-3 py-2.5 text-ink-50 shadow-[0_20px_50px_rgba(0,0,0,0.72),inset_0_1px_0_rgba(255,255,255,0.06)] backdrop-blur-xl"
          >
            <div className="mb-1 flex items-center justify-between gap-2 font-mono text-[9.5px] text-[#8E95A4]">
              <span className="inline-flex min-w-0 items-center gap-1.5">
                <span
                  style={{
                    backgroundColor: `${hoveredLeadPreview.node.color}22`,
                    color: hoveredLeadPreview.node.color,
                  }}
                  className="shrink-0 rounded px-1 py-px font-bold"
                >
                  [{hoveredLeadPreview.node.recordIndex}]
                </span>
                <span className="truncate">{hoveredLeadPreview.node.record.sourceName}</span>
              </span>
              {hoveredLeadPreview.node.record.date && (
                <span className="shrink-0">{hoveredLeadPreview.node.record.date.slice(0, 10)}</span>
              )}
            </div>
            <p className="line-clamp-2 text-[12px] font-bold leading-snug text-white">
              {hoveredLeadPreview.node.record.title}
            </p>
            <p className="mt-1.5 font-mono text-[9.5px] text-accent">
              Click star for Dock actions · Double-click to inspect
            </p>
          </div>
        )}

        {/* Minimal Hero Entry (Initial Empty Frontpage State) */}
        {isHeroState && !loading && !pendingAutoQuery && (
          <HeroEntry
            loading={loading}
            activeModeConfig={activeModeConfig}
            executeSearchBoard={executeSearchBoard}
            prompt={prompt}
            lens={lens}
            searchInputRef={searchInputRef}
            setPrompt={setPrompt}
            detectedOsintTarget={detectedOsintTarget}
            handleSelectWorkspaceMode={handleSelectWorkspaceMode}
            workspaceMode={workspaceMode}
            enabledSources={settings.enabledSources}
            errorMsg={errorMsg}
            supportConfig={supportConfig}
          />
        )}

        {/* Minimal Sweep Loader */}
        {isHeroState && (loading || Boolean(pendingAutoQuery)) && (
          <SweepLoader settings={settings} />
        )}

        {/* Corner Minimap (Hidden on single-hop by default; toggleable via ••• menu) */}
        {!isHeroState && showMinimap && !activeSheetTab && (
          <Minimap
            handleMinimapClick={handleMinimapClick}
            minimapScale={minimapScale}
            boardLayout={boardLayout}
            cardRectMap={cardRectMap}
            minimapViewportRef={minimapViewportRef}
            viewportRef={viewportRef}
            hostSize={hostSize}
          />
        )}

        {/* Single Merged Bottom Floating Dock (Desktop Active Board) */}
        {!isHeroState && (
          <BoardDock
            dockRef={dockRef}
            dockMenu={dockMenu}
            setDockMenu={setDockMenu}
            trail={trail}
            activeStep={activeStep}
            activeStepIndex={activeStepIndex}
            goToHop={goToHop}
            onPruneTrailStep={handlePruneBranch}
            isolatedBranchId={isolatedBranchId}
            selectedNode={selectedNode}
            setIsolatedBranchId={setIsolatedBranchId}
            constellationDepth={constellationDepth}
            onChangeConstellationDepth={(nextDepth) => {
              setConstellationDepth(nextDepth);
              if (nextDepth !== 'stars') {
                setActiveHintsCardId(null);
                setHoveredLeadPreview(null);
              }
              if (nextDepth === 'icons') {
                setActiveSourcePeek(null);
              }
              const nextLayout = relayout({ depth: nextDepth });
              setTimeout(() => {
                fitBounds(
                  {
                    minX: nextLayout.bounds.minX,
                    minY: nextLayout.bounds.minY,
                    maxX: nextLayout.bounds.maxX,
                    maxY: nextLayout.bounds.maxY,
                  },
                  true,
                );
              }, 30);
            }}
            hopStatsSummary={
              activeStep
                ? `${activeStep.response.records.length} · ${new Set(activeStep.response.records.map((r) => r.tier)).size}T`
                : undefined
            }
            onClearSelection={() => {
              setSelectedNodeId(null);
              setIsolatedBranchId(null);
              setActiveHintsCardId(null);
              setActiveSourcePeek(null);
            }}
            onInspectSelected={handleInspectNode}
            onBranchSelected={handleBranchFromNode}
            onRemoveSelectedLead={(n) => handleRemoveLead(n.id)}
            onToggleSelectedHints={(n) => {
              setSelectedNodeId(n.id);
              setActiveHintsCardId((cur) => (cur === n.id ? null : n.id));
            }}
            selectedUnlinkedHintCount={
              selectedNode && placedLeads[selectedNode.id]
                ? unlinkedHintCount(selectedNode.id)
                : undefined
            }
            selectedHintsOpen={Boolean(selectedNode && activeHintsCardId === selectedNode.id)}
            onPeekSelectedSource={(sourceNode) => {
              if (!sourceNode.sourceId) return;
              const podNodeId = sourceNode.parentPodId ?? sourceNode.id;
              setActiveSourcePeek((cur) =>
                cur?.podNodeId === podNodeId && cur.sourceId === sourceNode.sourceId
                  ? null
                  : {
                      stepId: sourceNode.stepId,
                      podNodeId,
                      leafNodeId: sourceNode.id,
                      sourceId: sourceNode.sourceId!,
                    },
              );
            }}
            onPlaceTopSelectedSource={(sourceNode) => {
              if (!sourceNode.sourceId) return;
              if (constellationDepth !== 'stars') setConstellationDepth('stars');
              handlePlaceTopFromSource(sourceNode.stepId, sourceNode.sourceId, 3);
            }}
            onToggleSelectedTierCollapse={(podNode) => {
              if (!podNode.tier) return;
              if (constellationDepth === 'icons') {
                setConstellationDepth('stars');
              }
              const key = tierCollapseKey(podNode.stepId, podNode.tier);
              setCollapsedTiers((prev) => {
                const next = new Set(prev);
                if (next.has(key)) next.delete(key);
                else next.add(key);
                return next;
              });
              setActiveSourcePeek((cur) =>
                cur?.podNodeId === podNode.id ? null : cur,
              );
            }}
            onOpenContextFiles={() => {
              if (!selectedNode) {
                handleToggleSheetTab('files');
                return;
              }
              setActiveSourcePeek(null);
              if (selectedNode.type === 'source_leaf' && selectedNode.sourceId) {
                filterDossierBySource(selectedNode.sourceId);
                setTierFilter('all');
                openWorkspaceTab('files');
                return;
              }
              if (selectedNode.type === 'source') {
                resetDossierFilters();
                if (selectedNode.tier) setTierFilter(selectedNode.tier);
                openWorkspaceTab('files');
                return;
              }
              handleToggleSheetTab('files');
            }}
            spotlightInputRef={spotlightInputRef}
            spotlightQuery={spotlightQuery}
            setSpotlightQuery={setSpotlightQuery}
            hasSpotlight={hasSpotlight}
            spotlightMatchIds={spotlightMatchIds}
            tierFilter={tierFilter}
            setTierFilter={setTierFilter}
            addAnalystNoteAt={addAnalystNoteAt}
            linkMode={linkMode}
            setLinkMode={setLinkMode}
            setLinkSourceId={setLinkSourceId}
            activeSheetTab={activeSheetTab}
            onToggleSheetTab={handleToggleSheetTab}
            filesCount={addonDataset.items.length}
            datedCount={addonDataset.datedCount}
            vaultsCount={activeResponse?.deepLinks.length ?? 0}
            aiReady={aiReady}
            isSynthesizing={Boolean(activeStep && synthesizingStepIds.has(activeStep.id))}
            briefUnread={briefUnread}
            setTourActive={setTourActive}
            tourActive={tourActive}
            setMinimapOverride={setMinimapOverride}
            showMinimap={showMinimap}
            handleReturnHome={confirmReturnHome}
            viewportRef={viewportRef}
            zoomBy={zoomBy}
            fitBounds={fitBounds}
            liveBounds={liveBounds}
            zoomLabelRef={zoomLabelRef}
          />
        )}

        {/* Mobile Board Floating Mini-Controls (< 768px on Orbit Tab) */}
        {!isHeroState && activeResponse && mobileTab === 'board' && (
          <MobileBoardControls
            trail={trail}
            onOpenTimeline={() => setMobileTab('timeline')}
            zoomBy={zoomBy}
            setTourActive={setTourActive}
            fitBounds={fitBounds}
            liveBounds={liveBounds}
          />
        )}

        {/* Mobile Board Selected Card Quick-Preview Sheet */}
        {!isHeroState && activeResponse && mobileTab === 'board' && (
          <MobileCardPreview
            selectedNode={selectedNode}
            setSelectedNodeId={setSelectedNodeId}
            onInspectNode={handleInspectNode}
            setIsolatedBranchId={setIsolatedBranchId}
            isolatedBranchId={isolatedBranchId}
            handleBranchFromNode={handleBranchFromNode}
          />
        )}

        {/* Mobile Bottom 5-Tab Bar (< 768px Active Board) */}
        {!isHeroState && activeResponse && (
          <MobileTabBar
            activeResponse={activeResponse}
            activeStep={activeStep}
            synthesizingStepIds={synthesizingStepIds}
            filesCount={addonDataset.items.length}
            datedCount={addonDataset.datedCount}
            mobileTab={mobileTab}
            setMobileTab={setMobileTab}
            focusStep={focusStep}
          />
        )}

        {/* Lightweight Floating Orbit Card Inspector (Desktop only, when explicitly inspecting a card) */}
        {!isHeroState && !isMobileViewport && inspectorOpen && !activeSheetTab && selectedNode && (
          <OrbitCardInspector
            node={selectedNode}
            step={activeStep}
            isPlaced={Boolean(placedLeads[selectedNode.id])}
            pinnedIds={pinnedIds}
            copiedId={copiedId}
            leadHints={selectedLeadHints}
            isHintLinked={(hint) =>
              isManuallyLinked(selectedNode.id, leadNodeId(hint.stepId, hint.record.id))
            }
            onAcceptHint={(hint) => handleAcceptHint(hint, undefined, selectedNode.id)}
            onTogglePlace={
              selectedNode.record
                ? () => handleTogglePlaceLead(selectedNode.stepId, selectedNode.record!)
                : undefined
            }
            onLocate={() => focusCard(selectedNode.id)}
            onCopyCitation={(rec) => void handleCopyCitation(rec)}
            onTogglePinRecord={(rec) => void handleTogglePinRecord(rec)}
            onTogglePinEntity={(ent) => void handleTogglePinEntity(ent)}
            onBranchSearch={(q, nextLens, opts) =>
              void executeSearchBoard(q, nextLens || lens, {
                mode: 'branch',
                parentStepId: opts?.parentStepId,
                spawnedFromNodeId: opts?.spawnedFromNodeId,
                spawnedFromLabel: opts?.spawnedFromLabel,
                trailLabel: opts?.trailLabel,
              })
            }
            onFilterEntityInFiles={(ent) => {
              setInspectorOpen(false);
              resetDossierFilters();
              setTierFilter('all');
              setDossierEntityFilter(ent);
              openWorkspaceTab('files');
            }}
            onClose={() => setInspectorOpen(false)}
          />
        )}

        {/* Unified Hideable Workspace Sheet (Full-Screen Default ↔ Peek Orbit ↔ Hidden) */}
        {!isHeroState && (
          <WorkspaceSheet
            mobileMode={isMobileViewport}
            mobileTopOffsetClass={trail.length > 1 ? 'top-[132px]' : 'top-[96px]'}
            activeTab={
              isMobileViewport
                ? mobileTab === 'board'
                  ? null
                  : mobileTab
                : activeSheetTab
            }
            sheetSize={sheetSize}
            onToggleSize={toggleSheetSize}
            onHide={() => {
              if (isMobileViewport) setMobileTab('board');
              else hideSheet();
            }}
            onSwitchTab={(tab) => openWorkspaceTab(tab)}
            trail={trail}
            activeStep={activeStep}
            activeStepIndex={activeStepIndex}
            dataset={addonDataset}
            scope={addonScope}
            onChangeScope={setAddonScope}
            pinnedIds={pinnedIds}
            copiedId={copiedId}
            hasAiReady={aiReady}
            hasWebEngineReady={webEngineReady}
            workspaceMode={workspaceMode}
            isSynthesizing={Boolean(activeStep && synthesizingStepIds.has(activeStep.id))}
            tierFilter={tierFilter}
            sourceFilter={dossierSourceFilter}
            entityFilter={dossierEntityFilter}
            recordIdFilter={dossierRecordIdFilter}
            onChangeTierFilter={setTierFilter}
            onChangeSourceFilter={setDossierSourceFilter}
            onChangeEntityFilter={setDossierEntityFilter}
            onClearRecordIdFilter={() => setDossierRecordIdFilter(null)}
            selectedItemNodeId={sheetSelectedItemId}
            onSelectItemNodeId={setSheetSelectedItemId}
            onEraSpotlightChange={setTimelineSpotlightIds}
            onTogglePlaceLead={handleTogglePlaceLead}
            onBulkPlaceLeads={handleBulkPlaceLeads}
            onBulkRemoveLeads={handleBulkRemoveLeads}
            onPlaceTopFromSource={handlePlaceTopFromSource}
            onTogglePinRecord={(rec) => void handleTogglePinRecord(rec)}
            onCopyCitation={(rec) => void handleCopyCitation(rec)}
            onLocateItem={handleLocateAddonItem}
            onSelectCitation={handleSelectBriefCitation}
            onBranchSearch={(q, nextLens, opts) => {
              hideSheet();
              void executeSearchBoard(q, nextLens || lens, {
                mode: 'branch',
                parentStepId: opts?.parentStepId,
                spawnedFromNodeId: opts?.spawnedFromNodeId,
                spawnedFromLabel: opts?.spawnedFromLabel,
                trailLabel: opts?.trailLabel,
              });
            }}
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
            getHintsForItem={(item) =>
              item.isPlaced
                ? placedLeadHintsMap.get(item.placedNodeIds[0] ?? item.nodeId) ?? []
                : []
            }
            isHintLinked={(anchorNodeId, hint) =>
              isManuallyLinked(anchorNodeId, leadNodeId(hint.stepId, hint.record.id))
            }
            onAcceptHint={(anchorNodeId, hint) => handleAcceptHint(hint, undefined, anchorNodeId)}
          />
        )}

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
