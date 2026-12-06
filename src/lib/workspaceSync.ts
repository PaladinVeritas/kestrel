import {
  BoardLayoutMode,
  BoardLeadScope,
  BoardManualLink,
  BoardNoteCard,
  BoardPlacedLead,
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
  placedLeads: Record<string, BoardPlacedLead>;
  layoutMode: BoardLayoutMode;
  leadScope: BoardLeadScope;
}

const DEFAULT_BOARD_EXTRAS: BoardExtrasState = {
  offsets: {},
  notes: [],
  manualLinks: [],
  placedLeads: {},
  layoutMode: 'flow',
  leadScope: 'placed',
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

const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const VALID_NOTE_COLORS = new Set<BoardNoteCard['color']>(['slate', 'amber', 'teal', 'violet']);

// Malformed entries would put NaN coordinates into the layout bounds.
function sanitizePlacedLeads(raw: unknown): Record<string, BoardPlacedLead> {
  if (!raw || typeof raw !== 'object') return {};
  const out: Record<string, BoardPlacedLead> = {};
  for (const [id, v] of Object.entries(raw as Record<string, Partial<BoardPlacedLead>>)) {
    if (UNSAFE_KEYS.has(id)) continue;
    if (
      v &&
      typeof v.stepId === 'string' &&
      typeof v.recordId === 'string' &&
      Number.isFinite(v.x) &&
      Number.isFinite(v.y)
    ) {
      out[id] = { stepId: v.stepId, recordId: v.recordId, x: v.x!, y: v.y! };
    }
  }
  return out;
}

function sanitizeOffsets(raw: unknown): Record<string, { x: number; y: number }> {
  if (!raw || typeof raw !== 'object') return {};
  const out: Record<string, { x: number; y: number }> = {};
  for (const [id, v] of Object.entries(raw as Record<string, { x?: unknown; y?: unknown }>)) {
    if (UNSAFE_KEYS.has(id)) continue;
    if (v && typeof v === 'object' && Number.isFinite(v.x) && Number.isFinite(v.y)) {
      out[id] = { x: Number(v.x), y: Number(v.y) };
    }
  }
  return out;
}

function sanitizeNotes(raw: unknown): BoardNoteCard[] {
  if (!Array.isArray(raw)) return [];
  const out: BoardNoteCard[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const n = item as Partial<BoardNoteCard>;
    if (
      typeof n.id === 'string' &&
      n.id.length > 0 &&
      typeof n.text === 'string' &&
      Number.isFinite(n.x) &&
      Number.isFinite(n.y)
    ) {
      out.push({
        id: n.id,
        text: n.text,
        x: n.x!,
        y: n.y!,
        color: n.color && VALID_NOTE_COLORS.has(n.color) ? n.color : 'amber',
        createdAt: typeof n.createdAt === 'string' ? n.createdAt : '',
      });
    }
  }
  return out;
}

function sanitizeManualLinks(raw: unknown): BoardManualLink[] {
  if (!Array.isArray(raw)) return [];
  const out: BoardManualLink[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const ml = item as Partial<BoardManualLink>;
    if (
      typeof ml.id === 'string' &&
      ml.id.length > 0 &&
      typeof ml.fromId === 'string' &&
      ml.fromId.length > 0 &&
      typeof ml.toId === 'string' &&
      ml.toId.length > 0
    ) {
      out.push({
        id: ml.id,
        fromId: ml.fromId,
        toId: ml.toId,
        ...(typeof ml.label === 'string' ? { label: ml.label } : {}),
      });
    }
  }
  return out;
}

export function loadBoardExtras(): BoardExtrasState {
  if (typeof window === 'undefined') return DEFAULT_BOARD_EXTRAS;
  try {
    const raw = localStorage.getItem(BOARD_EXTRAS_STORAGE_KEY);
    if (!raw) return DEFAULT_BOARD_EXTRAS;
    const parsed = JSON.parse(raw) as Partial<Omit<BoardExtrasState, 'layoutMode'>> & {
      layoutMode?: string;
    };
    const offsets = sanitizeOffsets(parsed.offsets);
    const placedLeads = sanitizePlacedLeads(parsed.placedLeads);
    // Placed leads used to be dragged via offsets; they now store live x/y.
    for (const id of Object.keys(placedLeads)) {
      const off = offsets[id];
      if (!off) continue;
      placedLeads[id] = {
        ...placedLeads[id],
        x: placedLeads[id].x + off.x,
        y: placedLeads[id].y + off.y,
      };
      delete offsets[id];
    }
    return {
      offsets,
      notes: sanitizeNotes(parsed.notes),
      manualLinks: sanitizeManualLinks(parsed.manualLinks),
      placedLeads,
      layoutMode:
        parsed.layoutMode === 'timeline'
          ? 'timeline'
          : // 'zones' is the Matrix layout's old name.
            parsed.layoutMode === 'matrix' || parsed.layoutMode === 'zones'
            ? 'matrix'
            : 'flow',
      leadScope: parsed.leadScope === 'top' ? 'top' : 'placed',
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
