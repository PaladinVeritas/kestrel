'use client';

import { useRef, type MouseEvent as ReactMouseEvent } from 'react';
import { Link2, Plus, X } from 'lucide-react';
import { ACCENT } from '@/lib/palette';
import { buildConnectorPath, type CardRect } from '@/lib/board/connectorPath';
import type { LeadHint } from '@/lib/board/leadHints';
import { leadNodeId } from '@/lib/board/orbitLayout';
import type { BoardPlacedLead, BoardZone } from '@/types/search';

const GHOST_W = 232;
/** Layout estimate for a ghost card: source row, two-line title, reason, badge. */
const GHOST_H = 114;
const GHOST_GAP_Y = 14;
const GHOST_FLANK_OFFSET = 52;
const GHOST_STEP_X = GHOST_W + 24;
const GHOST_PAD = 16;
const TOOLBAR_W = 228;
const TOOLBAR_H = 32;
/** Clearance around a hop's adaptive ring for its Tier Pods. */
const RING_CLEARANCE = 150;
const MAX_STEPS = 16;

export interface GhostPlacement {
  hint: LeadHint;
  /** Top-left board position for a lead not yet on the board. */
  pos?: { x: number; y: number };
}

export interface GhostLinkLayerProps {
  anchorNodeId: string;
  anchorRect: CardRect;
  /** Already filtered to hints the user hasn't linked. */
  hints: LeadHint[];
  placedLeads: Record<string, BoardPlacedLead>;
  cardRectMap: Map<string, CardRect>;
  zones: BoardZone[];
  onAcceptGhost: (hint: LeadHint, pos: { x: number; y: number }) => void;
  onAcceptExistingLink: (hint: LeadHint) => void;
  onAcceptAll: (placements: GhostPlacement[]) => void;
  onDismiss: () => void;
}

const overlapsRect = (a: CardRect, b: CardRect, pad: number) =>
  b.x < a.x + a.width + pad &&
  b.x + b.width > a.x - pad &&
  b.y < a.y + a.height + pad &&
  b.y + b.height > a.y - pad;

/** Ring zones block as a disc, not their square bounding box. */
function blockedByZone(rect: CardRect, zone: BoardZone): boolean {
  if (!zone.ring) return overlapsRect(rect, zone, GHOST_PAD);
  const cx = zone.x + zone.ring.cx;
  const cy = zone.y + zone.ring.cy;
  const R = zone.ring.r + RING_CLEARANCE;
  const nx = Math.max(rect.x, Math.min(cx, rect.x + rect.width));
  const ny = Math.max(rect.y, Math.min(cy, rect.y + rect.height));
  return Math.hypot(nx - cx, ny - cy) < R;
}

const hintKey = (hint: LeadHint) => `${hint.stepId}:${hint.record.id}`;

function resolveOutwardSide(
  anchorRect: CardRect,
  anchorStepId: string | undefined,
  zones: BoardZone[],
): 'right' | 'left' {
  const acx = anchorRect.x + anchorRect.width / 2;
  const ownZone = zones.find((z) => z.stepId === anchorStepId && z.ring);
  const hubCx = ownZone?.ring ? ownZone.x + ownZone.ring.cx : acx;
  return acx >= hubCx ? 'right' : 'left';
}

/**
 * Stack unplaced ghost cards in a single aligned outward vertical column
 * relative to the anchor's Inquiry Hub, stepping further outward if any slot
 * or the column's toolbar cap intersects existing cards, hop zones, or taken spots.
 */
function layoutGhosts(
  anchorRect: CardRect,
  anchorStepId: string | undefined,
  unplaced: LeadHint[],
  frozen: Map<string, CardRect>,
  cardRectMap: Map<string, CardRect>,
  zones: BoardZone[],
): { hint: LeadHint; rect: CardRect }[] {
  if (unplaced.length === 0) return [];

  const side = resolveOutwardSide(anchorRect, anchorStepId, zones);
  const dir = side === 'right' ? 1 : -1;
  const baseColX =
    side === 'right'
      ? Math.round(anchorRect.x + anchorRect.width + GHOST_FLANK_OFFSET)
      : Math.round(anchorRect.x - GHOST_W - GHOST_FLANK_OFFSET);
  const acy = anchorRect.y + anchorRect.height / 2;

  const cards = Array.from(cardRectMap.values());
  const taken = Array.from(frozen.values());
  const free = (rect: CardRect, pad = GHOST_PAD) =>
    !cards.some((c) => overlapsRect(rect, c, pad)) &&
    !zones.some((z) => blockedByZone(rect, z)) &&
    !taken.some((g) => overlapsRect(rect, g, pad));

  const missing = unplaced.filter((hint) => !frozen.has(hintKey(hint)));
  if (missing.length > 0) {
    const colH = missing.length * GHOST_H + Math.max(0, missing.length - 1) * GHOST_GAP_Y;
    const startY = Math.round(acy - colH / 2);

    // Prefer keeping all ghosts + the top cap toolbar aligned in one column.
    let alignedColX: number | null = null;
    for (let stepOut = 0; stepOut <= MAX_STEPS; stepOut += 1) {
      const colX = baseColX + dir * stepOut * GHOST_STEP_X;
      const capRect: CardRect = {
        x: colX,
        y: startY - 40,
        width: TOOLBAR_W,
        height: TOOLBAR_H,
      };
      const slotsOk =
        free(capRect, 12) &&
        missing.every((_, idx) =>
          free({
            x: colX,
            y: startY + idx * (GHOST_H + GHOST_GAP_Y),
            width: GHOST_W,
            height: GHOST_H,
          }),
        );
      if (slotsOk) {
        alignedColX = colX;
        break;
      }
    }

    if (alignedColX !== null) {
      missing.forEach((hint, idx) => {
        const rect: CardRect = {
          x: alignedColX,
          y: startY + idx * (GHOST_H + GHOST_GAP_Y),
          width: GHOST_W,
          height: GHOST_H,
        };
        frozen.set(hintKey(hint), rect);
        taken.push(rect);
      });
    } else {
      missing.forEach((hint, idx) => {
        const y = startY + idx * (GHOST_H + GHOST_GAP_Y);
        let chosen: CardRect | undefined;
        for (let stepOut = 0; stepOut <= MAX_STEPS && !chosen; stepOut += 1) {
          const cand: CardRect = {
            x: baseColX + dir * stepOut * GHOST_STEP_X,
            y,
            width: GHOST_W,
            height: GHOST_H,
          };
          if (free(cand)) chosen = cand;
        }
        if (!chosen) {
          for (let rowShift = 1; rowShift <= MAX_STEPS && !chosen; rowShift += 1) {
            const cand: CardRect = {
              x: baseColX,
              y: y + rowShift * (GHOST_H + GHOST_GAP_Y),
              width: GHOST_W,
              height: GHOST_H,
            };
            if (free(cand)) chosen = cand;
          }
        }
        const rect = chosen ?? {
          x: baseColX + dir * (MAX_STEPS + 1) * GHOST_STEP_X,
          y,
          width: GHOST_W,
          height: GHOST_H,
        };
        frozen.set(hintKey(hint), rect);
        taken.push(rect);
      });
    }
  }

  return unplaced.map((hint) => ({
    hint,
    rect: frozen.get(hintKey(hint))!,
  }));
}

function dockedToolbarPosition(
  anchorNodeId: string,
  anchorRect: CardRect,
  side: 'right' | 'left',
  cardRectMap: Map<string, CardRect>,
  existing: { hint: LeadHint; rect: CardRect }[],
): { left: number; top: number } {
  const dir = side === 'right' ? 1 : -1;
  const primaryX =
    side === 'right' ? anchorRect.x + anchorRect.width + 16 : anchorRect.x - 244;
  const primaryY = Math.round(anchorRect.y + anchorRect.height / 2 - 16);

  const otherCards = Array.from(cardRectMap.entries())
    .filter(([id]) => id !== anchorNodeId)
    .map(([, r]) => r);
  const badgeRects: CardRect[] = existing.map(({ rect }) => ({
    x: rect.x + 8,
    y: rect.y - 14,
    width: Math.max(120, rect.width - 16),
    height: 26,
  }));

  const isFree = (x: number, y: number) => {
    const box: CardRect = { x, y, width: TOOLBAR_W, height: TOOLBAR_H };
    return (
      !overlapsRect(box, anchorRect, 8) &&
      !otherCards.some((c) => overlapsRect(box, c, 10)) &&
      !badgeRects.some((b) => overlapsRect(box, b, 6))
    );
  };

  for (let stepOut = 0; stepOut <= 6; stepOut += 1) {
    const cx = primaryX + dir * stepOut * 256;
    if (isFree(cx, primaryY)) return { left: cx, top: primaryY };
  }

  const fallbacks = [
    { left: anchorRect.x, top: anchorRect.y - 40 },
    { left: anchorRect.x, top: anchorRect.y + anchorRect.height + 14 },
  ];
  for (const fb of fallbacks) {
    if (isFree(fb.left, fb.top)) return fb;
  }
  return { left: primaryX, top: primaryY };
}

const stop = (e: ReactMouseEvent) => e.stopPropagation();
const shortWhy = (why: string) => (why.length > 28 ? `${why.slice(0, 27)}…` : why);

export function GhostLinkLayer({
  anchorNodeId,
  anchorRect,
  hints,
  placedLeads,
  cardRectMap,
  zones,
  onAcceptGhost,
  onAcceptExistingLink,
  onAcceptAll,
  onDismiss,
}: GhostLinkLayerProps) {
  const anchorStepId = placedLeads[anchorNodeId]?.stepId;
  const existing: { hint: LeadHint; rect: CardRect }[] = [];
  const unplaced: LeadHint[] = [];
  for (const hint of hints) {
    const id = leadNodeId(hint.stepId, hint.record.id);
    const rect = placedLeads[id] ? cardRectMap.get(id) : undefined;
    if (rect) existing.push({ hint, rect });
    else unplaced.push(hint);
  }
  // Ghost spots hold until the anchor itself moves or changes.
  const freezeKey = `${anchorNodeId}@${anchorRect.x},${anchorRect.y},${anchorRect.width},${anchorRect.height}`;
  const frozenRef = useRef<{ key: string; rects: Map<string, CardRect> }>({ key: '', rects: new Map() });
  if (frozenRef.current.key !== freezeKey) frozenRef.current = { key: freezeKey, rects: new Map() };
  const ghosts = layoutGhosts(anchorRect, anchorStepId, unplaced, frozenRef.current.rects, cardRectMap, zones);

  const paths = [...ghosts, ...existing].map(({ hint, rect }) => ({
    hint,
    geo: buildConnectorPath(anchorRect, rect, false),
  }));

  const side = resolveOutwardSide(anchorRect, anchorStepId, zones);
  const topGhost =
    ghosts.length > 0
      ? ghosts.reduce((best, g) => (g.rect.y < best.rect.y ? g : best), ghosts[0])
      : null;
  const toolbarPos = topGhost
    ? { left: topGhost.rect.x, top: topGhost.rect.y - 40 }
    : dockedToolbarPosition(anchorNodeId, anchorRect, side, cardRectMap, existing);

  return (
    <>
      {/* Dashed preview curves drawn behind cards */}
      <svg className="pointer-events-none absolute left-0 top-0 z-[5] overflow-visible" width={1} height={1}>
        {paths.map(({ hint, geo }) => (
          <path
            key={`${hint.stepId}:${hint.record.id}`}
            d={geo.d}
            fill="none"
            stroke={ACCENT}
            strokeWidth={1.5}
            strokeDasharray="5 4"
            strokeLinecap="round"
            opacity={0.85}
          />
        ))}
      </svg>

      <div className="pointer-events-none absolute left-0 top-0 z-20">
        {/* Toolbar capping the ghost column (or docked on the anchor's outward flank when all targets are already placed) */}
        <div
          style={{ left: toolbarPos.left, top: toolbarPos.top }}
          onMouseDown={stop}
          className="pointer-events-auto absolute flex items-center gap-1.5 whitespace-nowrap rounded-full border border-accent/45 bg-white/95 px-2.5 py-1 shadow-sm backdrop-blur-sm"
        >
          <span className="text-[11px] font-semibold text-ink-800">Proposed links ({hints.length})</span>
          {hints.length >= 2 && (
            <button
              type="button"
              title="Place every proposed lead into its outward lane and link them all"
              onClick={(e) => {
                e.stopPropagation();
                onAcceptAll([
                  ...ghosts.map(({ hint, rect }) => ({ hint, pos: { x: rect.x, y: rect.y } })),
                  ...existing.map(({ hint }) => ({ hint })),
                ]);
              }}
              className="rounded-full bg-accent px-2 py-0.5 text-[10px] font-semibold text-white hover:bg-accent/90"
            >
              Link all
            </button>
          )}
          <button
            type="button"
            title="Done (Esc)"
            onClick={(e) => {
              e.stopPropagation();
              onDismiss();
            }}
            className="inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[10px] text-ink-600 hover:bg-ink-100 hover:text-ink-950"
          >
            Done
            <X className="h-3 w-3" />
          </button>
        </div>

        {ghosts.map(({ hint, rect }) => {
          const crossHop = hint.stepId !== anchorStepId;
          return (
            <button
              key={`${hint.stepId}:${hint.record.id}`}
              type="button"
              title={`Place "${hint.record.title}" and link it`}
              onMouseDown={stop}
              onClick={(e) => {
                e.stopPropagation();
                onAcceptGhost(hint, { x: rect.x, y: rect.y });
              }}
              style={{ left: rect.x, top: rect.y, width: GHOST_W }}
              className="animate-ghost-in pointer-events-auto absolute flex cursor-pointer flex-col gap-1 rounded-xl border border-dashed border-accent/65 bg-white/[0.92] p-2.5 text-left shadow-md backdrop-blur-md transition-colors hover:border-accent hover:bg-white"
            >
              <span className="flex min-w-0 items-center gap-1.5">
                <span className="truncate font-mono text-[10px] text-ink-500">{hint.record.sourceName}</span>
                {crossHop && (
                  <span className="shrink-0 rounded-full bg-ink-100 px-1.5 font-mono text-[9px] font-semibold text-ink-600">
                    Hop {hint.hopIndex + 1}
                  </span>
                )}
              </span>
              <span className="line-clamp-2 text-[11px] font-semibold leading-snug text-ink-900">
                {hint.record.title}
              </span>
              <span
                title={hint.why}
                className="self-start truncate rounded-full bg-accent/10 px-2 py-0.5 text-[10px] text-accent"
                style={{ maxWidth: '100%' }}
              >
                {hint.why}
              </span>
              <span className="inline-flex items-center gap-0.5 self-end whitespace-nowrap text-[10px] font-semibold text-accent">
                <Plus className="h-3 w-3" />
                Place &amp; Link
              </span>
            </button>
          );
        })}

        {/* Card-docked target badges anchored on already-placed targets */}
        {existing.map(({ hint, rect }) => (
          <div
            key={`${hint.stepId}:${hint.record.id}`}
            style={{
              left: rect.x + rect.width - 8,
              top: rect.y - 12,
              maxWidth: Math.max(120, rect.width - 12),
            }}
            className="pointer-events-auto absolute -translate-x-full"
          >
            <button
              type="button"
              title={`Link to "${hint.record.title}": ${hint.why}`}
              onMouseDown={stop}
              onClick={(e) => {
                e.stopPropagation();
                onAcceptExistingLink(hint);
              }}
              className="animate-ghost-in inline-flex max-w-full items-center gap-1 whitespace-nowrap rounded-full border border-accent/60 bg-white/95 px-2 py-0.5 text-[10px] font-semibold text-accent shadow-sm hover:border-accent hover:bg-accent hover:text-white"
            >
              <Link2 className="h-3 w-3 shrink-0" />
              <span className="truncate">+ Link · {shortWhy(hint.why)}</span>
            </button>
          </div>
        ))}
      </div>
    </>
  );
}
