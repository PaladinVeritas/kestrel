'use client';

import type { Dispatch, MouseEvent as ReactMouseEvent, SetStateAction } from 'react';
import { X } from 'lucide-react';
import type { BoardManualLink, BoardNoteCard } from '@/types/search';
import type { CardContextMenuState } from './CardContextMenu';
import type { DockMenu } from './BoardDock';

export const NOTE_COLOR_CYCLE: BoardNoteCard['color'][] = [
  'slate',
  'amber',
  'teal',
  'violet',
];

const NOTE_COLOR_HEX: Record<BoardNoteCard['color'], string> = {
  slate: '#64748b',
  amber: '#d99b38',
  teal: '#3ba89c',
  violet: '#9b7ede',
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
  isPaper: boolean;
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
  isPaper,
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
      className={`animate-card-drop absolute z-20 flex flex-col rounded-xl border p-2.5 shadow-xl ${
        isDraggingThis ? 'z-30 ring-2 ring-amberlink/50' : ''
      } ${
        isPaper
          ? 'border-stone-300 bg-white text-zinc-900'
          : 'border-hairline bg-slateelevated text-zinc-100'
      } ${isLinkSrc ? 'ring-2 ring-tealrecord border-dashed' : ''} ${
        matchesSpot ? 'opacity-100' : 'opacity-25'
      }`}
    >
      <span
        style={{ backgroundColor: accentHex }}
        className="absolute left-3 right-3 top-0 h-[3px] rounded-b"
      />
      <div className="mb-1.5 flex items-center justify-between pt-0.5">
        <span className="font-mono text-[10px] uppercase tracking-wider text-zinc-400 cursor-move">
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
                  ? isPaper
                    ? 'border-zinc-900 scale-110'
                    : 'border-white scale-110'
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
            className="ml-1 rounded p-0.5 text-zinc-400 hover:text-roselore"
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
        className={`flex-1 resize-none bg-transparent text-xs leading-relaxed focus:outline-none ${
          isPaper
            ? 'text-zinc-800 placeholder:text-zinc-400'
            : 'text-zinc-200 placeholder:text-zinc-500'
        }`}
      />
    </div>
  );
}
