'use client';

import type { Dispatch, MouseEvent as ReactMouseEvent, SetStateAction } from 'react';
import { X } from 'lucide-react';
import type { BoardManualLink, BoardNoteCard } from '@/types/search';
import type { CardContextMenuState } from './CardContextMenu';
import type { DockMenu } from './BoardDock';
import { INK, SIGNAL, TIER } from '@/lib/palette';

export const NOTE_COLOR_CYCLE: BoardNoteCard['color'][] = [
  'slate',
  'amber',
  'teal',
  'violet',
];

const NOTE_COLOR_HEX: Record<BoardNoteCard['color'], string> = {
  slate: INK[400],
  amber: SIGNAL,
  teal: TIER.primary,
  violet: TIER.archive,
};

export const NOTE_SIZE = { width: 236, height: 142 };

export interface AnalystNoteCardProps {
  hasSpotlight: boolean;
  spotlightMatchIds: Set<string>;
  note: BoardNoteCard;
  linkSourceId: string | null;
  draggingId: string | null;
  handleCardMouseDown: (e: ReactMouseEvent, kind: "node" | "note", id: string) => void;
  setHoveredId: Dispatch<SetStateAction<string | null>>;
  setDockMenu: Dispatch<SetStateAction<DockMenu>>;
  setCardContextMenu: Dispatch<SetStateAction<CardContextMenuState | null>>;
  setNotes: Dispatch<SetStateAction<BoardNoteCard[]>>;
  setManualLinks: Dispatch<SetStateAction<BoardManualLink[]>>;
}

export function AnalystNoteCard({
  hasSpotlight,
  spotlightMatchIds,
  note,
  linkSourceId,
  draggingId,
  handleCardMouseDown,
  setHoveredId,
  setDockMenu,
  setCardContextMenu,
  setNotes,
  setManualLinks,
}: AnalystNoteCardProps) {
  const matchesSpot =
    !hasSpotlight || spotlightMatchIds.has(note.id);
  const isLinkSrc = linkSourceId === note.id;
  const isDraggingThis = draggingId === note.id;
  const accentHex = NOTE_COLOR_HEX[note.color];

  return (
    <div
      key={note.id}
      data-board-card="true"
      onMouseDown={(e) => handleCardMouseDown(e, 'note', note.id)}
      onMouseEnter={() => setHoveredId(note.id)}
      onMouseLeave={() =>
        setHoveredId((cur) => (cur === note.id ? null : cur))
      }
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
        setDockMenu(null);
        const maxX =
          typeof window !== 'undefined'
            ? Math.max(12, window.innerWidth - 228)
            : e.clientX;
        const maxY =
          typeof window !== 'undefined'
            ? Math.max(12, window.innerHeight - 170)
            : e.clientY;
        setCardContextMenu({
          x: Math.min(Math.max(12, e.clientX), maxX),
          y: Math.min(Math.max(12, e.clientY), maxY),
          note,
        });
      }}
      style={{
        left: note.x,
        top: note.y,
        width: NOTE_SIZE.width,
        height: NOTE_SIZE.height,
      }}
      className={`animate-card-drop absolute z-20 flex flex-col rounded-lg border p-2.5 shadow-sm ${
        isDraggingThis ? 'z-30 shadow-lg ring-1 ring-ink-950/20' : ''
      } border-card-line bg-amber-50 text-ink-900 ${isLinkSrc ? 'ring-2 ring-accent border-dashed' : ''} ${
        matchesSpot ? 'opacity-100' : 'opacity-25'
      }`}
    >
      <span
        style={{ backgroundColor: accentHex }}
        className="absolute left-3 right-3 top-0 h-[3px] rounded-b"
      />
      <div className="mb-1.5 flex items-center justify-between pt-0.5">
        <span className="font-mono text-[10px] uppercase tracking-wider text-ink-500 cursor-move">
          Analyst Note
        </span>
        <div className="flex items-center gap-1">
          {NOTE_COLOR_CYCLE.map((c) => (
            <button
              key={c}
              type="button"
              aria-label={`Set note color ${c}`}
              onClick={() =>
                setNotes((prev) =>
                  prev.map((n) =>
                    n.id === note.id ? { ...n, color: c } : n,
                  ),
                )
              }
              className={`h-2.5 w-2.5 rounded-full border ${
                note.color === c
                  ? 'border-ink-950 scale-110'
                  : 'border-transparent opacity-60'
              }`}
              style={{
                backgroundColor: NOTE_COLOR_HEX[c],
              }}
            />
          ))}
          <button
            type="button"
            onClick={() => {
              setNotes((prev) =>
                prev.filter((n) => n.id !== note.id),
              );
              setManualLinks((prev) =>
                prev.filter(
                  (ml) =>
                    ml.fromId !== note.id && ml.toId !== note.id,
                ),
              );
            }}
            className="ml-1 rounded p-0.5 text-ink-500 hover:text-danger"
            title="Delete note"
          >
            <X className="h-3 w-3" />
          </button>
        </div>
      </div>
      <textarea
        data-scrollable="true"
        value={note.text}
        onChange={(e) =>
          setNotes((prev) =>
            prev.map((n) =>
              n.id === note.id
                ? { ...n, text: e.target.value }
                : n,
            ),
          )
        }
        placeholder="Write hypothesis, observation, or date link..."
        className={`flex-1 resize-none bg-transparent text-xs leading-relaxed focus:outline-none text-ink-900 placeholder:text-ink-500`}
      />
    </div>
  );
}
