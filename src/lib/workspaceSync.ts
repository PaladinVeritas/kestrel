import {
  BoardDensityMode,
  BoardLayoutMode,
  BoardManualLink,
  BoardNoteCard,
  BoardSyncPayload,
  TrailStep,
} from '@/types/search';
import { normalizeLens } from '@/lib/modes';

const BOARD_STORAGE_KEY = 'darksearch_board_v1';
const LEGACY_GALAXY_STORAGE_KEY = 'darksearch_galaxy_v1';
const BOARD_EXTRAS_STORAGE_KEY = 'darksearch_board_extras_v1';
const BOARD_CHANNEL_NAME = 'darksearch_board_sync';

interface StoredBoardSnapshot {
  trail: TrailStep[];
  activeStepIndex: number;
  updatedAt: number;
}

interface BoardExtrasState {
  offsets: Record<string, { x: number; y: number }>;
  notes: BoardNoteCard[];
  manualLinks: BoardManualLink[];
  layoutMode: BoardLayoutMode;
  density?: BoardDensityMode;
}

const DEFAULT_BOARD_EXTRAS: BoardExtrasState = {
  offsets: {},
  notes: [],
  manualLinks: [],
  layoutMode: 'flow',
  density: 'compact',
};

export function saveBoardSnapshot(
  trail: TrailStep[],
  activeStepIndex: number,
): void {
  if (typeof window === 'undefined') return;
  try {
    const cappedTrail = trail.slice(-12);
    const offset = Math.max(0, trail.length - cappedTrail.length);
    const adjustedIndex = Math.max(
      -1,
      Math.min(cappedTrail.length - 1, activeStepIndex - offset),
    );

    const payload: StoredBoardSnapshot = {
      trail: cappedTrail,
      activeStepIndex: adjustedIndex,
      updatedAt: Date.now(),
    };
    localStorage.setItem(BOARD_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore quota / private-browsing storage errors
  }
}

function isRenderableStep(value: unknown): value is TrailStep {
  if (!value || typeof value !== 'object') return false;
  const step = value as Partial<TrailStep>;
  const response = step.response as Partial<TrailStep['response']> | undefined;
  return (
    typeof step.id === 'string' &&
    typeof step.prompt === 'string' &&
    typeof step.label === 'string' &&
    !!response &&
    Array.isArray(response.records) &&
    Array.isArray(response.sourceStatuses) &&
    Array.isArray(response.graph?.entities) &&
    Array.isArray(response.graph?.edges)
  );
}

export function loadBoardSnapshot(): {
  trail: TrailStep[];
  activeStepIndex: number;
} | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw =
      localStorage.getItem(BOARD_STORAGE_KEY) ||
      localStorage.getItem(LEGACY_GALAXY_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredBoardSnapshot>;
    // A malformed step crashes buildBoardLayout on every load, so discard
    // the whole snapshot rather than locking the user out of /app.
    if (!Array.isArray(parsed.trail) || !parsed.trail.every(isRenderableStep)) {
      return null;
    }
    const activeStepIndex =
      typeof parsed.activeStepIndex === 'number'
        ? Math.max(-1, Math.min(parsed.trail.length - 1, parsed.activeStepIndex))
        : parsed.trail.length - 1;
    return {
      trail: parsed.trail.map((step) => ({
        ...step,
        lens: normalizeLens(step.lens),
      })),
      activeStepIndex,
    };
  } catch {
    return null;
  }
}

export function saveBoardExtras(extras: BoardExtrasState): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(BOARD_EXTRAS_STORAGE_KEY, JSON.stringify(extras));
  } catch {
    // Ignore storage errors
  }
}

export function loadBoardExtras(): BoardExtrasState {
  if (typeof window === 'undefined') return DEFAULT_BOARD_EXTRAS;
  try {
    const raw = localStorage.getItem(BOARD_EXTRAS_STORAGE_KEY);
    if (!raw) return DEFAULT_BOARD_EXTRAS;
    const parsed = JSON.parse(raw) as Partial<Omit<BoardExtrasState, 'layoutMode'>> & {
      layoutMode?: string;
    };
    return {
      offsets:
        parsed.offsets && typeof parsed.offsets === 'object'
          ? parsed.offsets
          : {},
      notes: Array.isArray(parsed.notes) ? parsed.notes : [],
      manualLinks: Array.isArray(parsed.manualLinks) ? parsed.manualLinks : [],
      layoutMode:
        parsed.layoutMode === 'timeline'
          ? 'timeline'
          : // 'zones' is the Matrix layout's old name.
            parsed.layoutMode === 'matrix' || parsed.layoutMode === 'zones'
            ? 'matrix'
            : 'flow',
      density: parsed.density === 'expanded' ? 'expanded' : 'compact',
    };
  } catch {
    return DEFAULT_BOARD_EXTRAS;
  }
}

export function broadcastBoardSync(payload: BoardSyncPayload): void {
  if (typeof window === 'undefined' || typeof BroadcastChannel === 'undefined') {
    return;
  }
  try {
    const ch = new BroadcastChannel(BOARD_CHANNEL_NAME);
    ch.postMessage(payload);
    ch.close();
  } catch {
    // Ignore BroadcastChannel errors
  }
}

export function subscribeBoardSync(
  senderId: string,
  onMessage: (payload: BoardSyncPayload) => void,
): () => void {
  if (typeof window === 'undefined' || typeof BroadcastChannel === 'undefined') {
    return () => {};
  }
  let ch: BroadcastChannel | null = null;
  try {
    ch = new BroadcastChannel(BOARD_CHANNEL_NAME);
    ch.onmessage = (ev: MessageEvent<BoardSyncPayload>) => {
      if (!ev.data || ev.data.senderId === senderId) return;
      onMessage(ev.data);
    };
  } catch {
    return () => {};
  }

  return () => {
    try {
      ch?.close();
    } catch {
      // Ignore
    }
  };
}
