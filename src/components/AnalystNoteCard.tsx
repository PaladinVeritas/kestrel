'use client';

import type { Dispatch, MouseEvent as ReactMouseEvent, SetStateAction } from 'react';
import { X } from 'lucide-react';
import type { BoardManualLink, BoardNoteCard } from '@/types/search';
import type { CardContextMenuState } from './CardContextMenu';
import type { DockMenu } from './BoardDock';
import { SIGNAL_DARK, TIER_DARK } from '@/lib/palette';

export const NOTE_COLOR_CYCLE: BoardNoteCard['color'][] = [
  'slate',
  'amber',
  'teal',
  'violet',
];

const NOTE_COLOR_HEX: Record<BoardNoteCard['color'], string> = {
  slate: '#94A3B8',
  amber: SIGNAL_DARK,
  teal: TIER_DARK.primary,
  violet: TIER_DARK.archive,
};

const NOTE_SURFACE_CLASS: Record<BoardNoteCard['color'], string> = {
  slate: 'border-slate-400/30 bg-[#11141C]/92',
  amber: 'border-amber-400/30 bg-[#22180C]/90',
  teal: 'border-teal-400/32 bg-[#0A1B1B]/90',
  violet: 'border-violet-400/32 bg-[#181026]/90',
};

export const NOTE_SIZE = { width: 236, height: 142 };

export interface AnalystNoteCardProps {
  hasSpotlight: boolean;
  spotlightMatchIds: Set<string>;
  note: BoardNoteCard;
  linkSourceId: string | null;
  draggingId: string | null;
  handleCardMouseDown: (e: ReactMouseEvent, kind: 'node' | 'note', id: string) => void;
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
  const surfaceClass = NOTE_SURFACE_CLASS[note.color] ?? NOTE_SURFACE_CLASS.slate;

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
      className={`animate-card-drop absolute z-20 flex flex-col rounded-[13px] border p-2.5 text-ink-100 shadow-[0_12px_32px_rgba(0,0,0,0.52)] backdrop-blur-md transition-[background-color,border-color,opacity,transform] duration-200 ${surfaceClass} ${
        isDraggingThis ? 'z-30 ring-1 ring-white/25' : 'hover:-translate-y-px'
      } ${isLinkSrc ? 'ring-2 ring-accent border-dashed' : ''} ${
        matchesSpot ? 'opacity-100' : 'opacity-25'
      }`}
    >
      <span
        style={{ backgroundColor: accentHex }}
        className="absolute left-3.5 right-3.5 top-0 h-[2.5px] rounded-b"
      />
      <div className="mb-1.5 flex items-center justify-between pt-0.5">
        <span className="cursor-move font-mono text-[9.5px] font-semibold uppercase tracking-[0.08em] text-[#94A3B8]">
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
              className={`h-2.5 w-2.5 rounded-full border transition-transform ${
                note.color === c
                  ? 'scale-115 border-white opacity-100'
                  : 'border-transparent opacity-55 hover:opacity-90'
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
            className="ml-1 rounded p-0.5 text-[#8E95A4] transition hover:text-danger-dark"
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
        className="flex-1 resize-none bg-transparent text-xs leading-relaxed text-ink-100 placeholder:text-[#71717A] focus:outline-none"
      />
    </div>
  );
}
