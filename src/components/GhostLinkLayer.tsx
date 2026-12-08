'use client';

import { useRef, type MouseEvent as ReactMouseEvent } from 'react';
import { Link2, Plus, X } from 'lucide-react';
import { ACCENT } from '@/lib/palette';
import {
  buildConnectorPath,
  buildRadialCircleBranchPath,
  type CardRect,
} from '@/lib/board/connectorPath';
import type { LeadHint } from '@/lib/board/leadHints';
import { leadNodeId } from '@/lib/board/orbitLayout';
import type { BoardPlacedLead, BoardZone, PodDirection } from '@/types/search';

const GHOST_STAR_SIZE = 32;
const GHOST_RADIAL_STEP = 108;
const GHOST_FAN_RAD = 0.11;
const GHOST_PAD = 18;
const TOOLBAR_W = 228;
const TOOLBAR_H = 32;

export interface GhostPlacement {
  hint: LeadHint;
  /** Top-left board position for a lead not yet on the board. */
  pos?: { x: number; y: number };
}

export interface GhostLinkLayerProps {
  anchorNodeId: string;
  anchorRect: CardRect;
  anchorDirection?: PodDirection;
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

const hintKey = (hint: LeadHint) => `${hint.stepId}:${hint.record.id}`;

function resolveRingCenter(
  anchorRect: CardRect,
  anchorStepId: string | undefined,
  zones: BoardZone[],
): { cx: number; cy: number } {
  const ownZone = zones.find((z) => z.stepId === anchorStepId && z.ring);
  if (ownZone?.ring) {
    return {
      cx: ownZone.x + ownZone.ring.cx,
      cy: ownZone.y + ownZone.ring.cy,
    };
  }
  return {
    cx: anchorRect.x + anchorRect.width / 2 - 240,
    cy: anchorRect.y + anchorRect.height / 2,
  };
}

/**
 * Places unplaced Ghost Stars along a clean radial outer arc 108px beyond the
 * anchor Lead Star, fanning slightly so multiple ghosts never collide.
 */
function layoutRadialGhostStars(
  anchorRect: CardRect,
  ringCenter: { cx: number; cy: number },
  unplaced: LeadHint[],
  frozen: Map<string, CardRect>,
  cardRectMap: Map<string, CardRect>,
): { hint: LeadHint; rect: CardRect }[] {
  if (unplaced.length === 0) return [];

  const acx = anchorRect.x + anchorRect.width / 2;
  const acy = anchorRect.y + anchorRect.height / 2;
  const baseAngle = Math.atan2(acy - ringCenter.cy, acx - ringCenter.cx);
  const anchorR = Math.max(120, Math.hypot(acx - ringCenter.cx, acy - ringCenter.cy));

  const cards = Array.from(cardRectMap.values());
  const taken = Array.from(frozen.values());
  const free = (rect: CardRect) =>
    !cards.some((c) => overlapsRect(rect, c, GHOST_PAD)) &&
    !taken.some((g) => overlapsRect(rect, g, GHOST_PAD));

  const missing = unplaced.filter((h) => !frozen.has(hintKey(h)));
  if (missing.length > 0) {
    const n = missing.length;
    missing.forEach((hint, idx) => {
      const fanOffset = n > 1 ? (idx - (n - 1) / 2) * GHOST_FAN_RAD : 0;
      const angle = baseAngle + fanOffset;

      let chosen: CardRect | undefined;
      for (let step = 0; step <= 8 && !chosen; step += 1) {
        const gR = anchorR + GHOST_RADIAL_STEP + step * 74;
        const cand: CardRect = {
          x: Math.round(ringCenter.cx + gR * Math.cos(angle) - GHOST_STAR_SIZE / 2),
          y: Math.round(ringCenter.cy + gR * Math.sin(angle) - GHOST_STAR_SIZE / 2),
          width: GHOST_STAR_SIZE,
          height: GHOST_STAR_SIZE,
        };
        if (free(cand)) chosen = cand;
      }

      const rect = chosen ?? {
        x: Math.round(ringCenter.cx + (anchorR + GHOST_RADIAL_STEP) * Math.cos(angle) - GHOST_STAR_SIZE / 2),
        y: Math.round(ringCenter.cy + (anchorR + GHOST_RADIAL_STEP) * Math.sin(angle) - GHOST_STAR_SIZE / 2),
        width: GHOST_STAR_SIZE,
        height: GHOST_STAR_SIZE,
      };
      frozen.set(hintKey(hint), rect);
      taken.push(rect);
    });
  }

  return unplaced.map((hint) => ({
    hint,
    rect: frozen.get(hintKey(hint))!,
  }));
}

function dockedToolbarPosition(
  anchorNodeId: string,
  anchorRect: CardRect,
  side: 'left' | 'right',
  cardRectMap: Map<string, CardRect>,
): { left: number; top: number } {
  const sign = side === 'right' ? 1 : -1;
  const primaryX =
    side === 'right' ? anchorRect.x + anchorRect.width + 20 : anchorRect.x - TOOLBAR_W - 20;
  const primaryY = Math.round(anchorRect.y + anchorRect.height / 2 - TOOLBAR_H / 2);

  const otherCards = Array.from(cardRectMap.entries())
    .filter(([id]) => id !== anchorNodeId)
    .map(([, r]) => r);

  const isFree = (x: number, y: number) => {
    const box: CardRect = { x, y, width: TOOLBAR_W, height: TOOLBAR_H };
    return (
      !overlapsRect(box, anchorRect, 8) &&
      !otherCards.some((c) => overlapsRect(box, c, 10))
    );
  };

  for (let stepOut = 0; stepOut <= 4; stepOut += 1) {
    const cx = primaryX + sign * stepOut * 120;
    if (isFree(cx, primaryY)) return { left: cx, top: primaryY };
  }
  return { left: anchorRect.x - 90, top: anchorRect.y - 44 };
}

const stop = (e: ReactMouseEvent) => e.stopPropagation();
const shortWhy = (why: string) => (why.length > 28 ? `${why.slice(0, 27)}…` : why);

export function GhostLinkLayer({
  anchorNodeId,
  anchorRect,
  anchorDirection,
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

  const ringCenter = resolveRingCenter(anchorRect, anchorStepId, zones);

  const freezeKey = `${anchorNodeId}@${anchorRect.x},${anchorRect.y}`;
  const frozenRef = useRef<{ key: string; rects: Map<string, CardRect> }>({ key: '', rects: new Map() });
  if (frozenRef.current.key !== freezeKey) frozenRef.current = { key: freezeKey, rects: new Map() };
  const ghosts = layoutRadialGhostStars(anchorRect, ringCenter, unplaced, frozenRef.current.rects, cardRectMap);

  const paths = [
    ...ghosts.map(({ hint, rect }) => ({
      hint,
      geo: buildRadialCircleBranchPath(anchorRect, rect, ringCenter),
    })),
    ...existing.map(({ hint, rect }) => ({
      hint,
      geo: buildConnectorPath(anchorRect, rect, false),
    })),
  ];

  const topGhost =
    ghosts.length > 0
      ? ghosts.reduce((best, g) => (g.rect.y < best.rect.y ? g : best), ghosts[0])
      : null;

  const toolbarPos = topGhost
    ? { left: Math.round(topGhost.rect.x + topGhost.rect.width / 2 - 96), top: topGhost.rect.y - 40 }
    : dockedToolbarPosition(
        anchorNodeId,
        anchorRect,
        anchorDirection === 'left' ? 'left' : 'right',
        cardRectMap,
      );

  return (
    <>
      {/* Dashed radial-tangent preview curves */}
      <svg className="pointer-events-none absolute left-0 top-0 z-[5] overflow-visible" width={1} height={1}>
        {paths.map(({ hint, geo }) => (
          <path
            key={`${hint.stepId}:${hint.record.id}`}
            d={geo.d}
            fill="none"
            stroke={ACCENT}
            strokeWidth={1.5}
            strokeDasharray="4 4"
            strokeLinecap="round"
            opacity={0.88}
          />
        ))}
      </svg>

      <div className="pointer-events-none absolute left-0 top-0 z-20">
        {/* Toolbar capping the radial ghost stars */}
        <div
          style={{ left: toolbarPos.left, top: toolbarPos.top }}
          onMouseDown={stop}
          className="pointer-events-auto absolute flex items-center gap-1.5 whitespace-nowrap rounded-full border border-accent/40 bg-[#0C1016]/95 px-2.5 py-1 shadow-[0_8px_24px_rgba(0,0,0,0.55)] backdrop-blur-md"
        >
          <span className="text-[11px] font-semibold text-ink-100">Proposed links ({hints.length})</span>
          {hints.length >= 2 && (
            <button
              type="button"
              title="Place every proposed lead onto the constellation and link them all"
              onClick={(e) => {
                e.stopPropagation();
                onAcceptAll([
                  ...ghosts.map(({ hint, rect }) => ({ hint, pos: { x: rect.x, y: rect.y } })),
                  ...existing.map(({ hint }) => ({ hint })),
                ]);
              }}
              className="rounded-full bg-accent px-2 py-0.5 text-[10px] font-bold text-[#06070A] transition hover:brightness-110"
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
            className="inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[10px] text-[#8E95A4] transition hover:bg-white/[0.08] hover:text-white"
          >
            Done
            <X className="h-3 w-3" />
          </button>
        </div>

        {/* Circular Dashed Ghost Stars */}
        {ghosts.map(({ hint, rect }) => {
          const crossHop = hint.stepId !== anchorStepId;
          return (
            <div
              key={`${hint.stepId}:${hint.record.id}`}
              style={{ left: rect.x, top: rect.y, width: rect.width, height: rect.height }}
              className="animate-ghost-in pointer-events-none absolute flex flex-col items-center"
            >
              <button
                type="button"
                title={`Place & link "${hint.record.title}" (${hint.why})`}
                onMouseDown={stop}
                onClick={(e) => {
                  e.stopPropagation();
                  onAcceptGhost(hint, { x: rect.x, y: rect.y });
                }}
                className="pointer-events-auto flex h-[32px] w-[32px] cursor-pointer items-center justify-center rounded-full border-[1.5px] border-dashed border-accent/75 bg-[#0C181A]/92 text-accent shadow-[0_0_18px_rgba(45,212,191,0.28)] transition hover:scale-110 hover:bg-accent hover:text-[#06070A]"
              >
                <Plus className="h-3.5 w-3.5" strokeWidth={2.4} />
              </button>

              <button
                type="button"
                onMouseDown={stop}
                onClick={(e) => {
                  e.stopPropagation();
                  onAcceptGhost(hint, { x: rect.x, y: rect.y });
                }}
                className="pointer-events-auto absolute left-1/2 top-[37px] flex w-[118px] -translate-x-1/2 flex-col items-center gap-0.5 text-center"
              >
                <span className="line-clamp-2 rounded-md bg-[#06070A]/85 px-1 py-0.5 text-[9.5px] font-medium leading-tight text-accent">
                  {crossHop ? `Hop ${hint.hopIndex + 1} · ` : ''}
                  {hint.record.title}
                </span>
                <span className="max-w-full truncate rounded-full bg-accent/15 px-1.5 py-px font-mono text-[8.5px] text-accent">
                  {shortWhy(hint.why)}
                </span>
              </button>
            </div>
          );
        })}

        {/* Card-docked target badges anchored on already-placed targets */}
        {existing.map(({ hint, rect }) => (
          <div
            key={`${hint.stepId}:${hint.record.id}`}
            style={{
              left: rect.x + rect.width / 2,
              top: rect.y - 24,
            }}
            className="pointer-events-auto absolute -translate-x-1/2"
          >
            <button
              type="button"
              title={`Link to "${hint.record.title}": ${hint.why}`}
              onMouseDown={stop}
              onClick={(e) => {
                e.stopPropagation();
                onAcceptExistingLink(hint);
              }}
              className="animate-ghost-in inline-flex max-w-[180px] items-center gap-1 whitespace-nowrap rounded-full border border-accent/55 bg-[#0C1016]/95 px-2 py-0.5 text-[10px] font-semibold text-accent shadow-md transition hover:border-accent hover:bg-accent hover:text-[#06070A]"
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
