'use client';

import type { Dispatch, SetStateAction } from 'react';
import { Bookmark, BookOpen, ExternalLink, Focus, GitBranch, Search, Trash2 } from 'lucide-react';
import { sanitizeExternalUrl } from '@/lib/security';
import type { BoardManualLink, BoardNode, BoardNoteCard, BridgeEntity, SearchLens, SearchRecord, TrailStep } from '@/types/search';
import type { DossierTab } from './DossierDrawer';

export interface CardContextMenuState {
  x: number;
  y: number;
  node?: BoardNode;
  note?: BoardNoteCard;
}

export interface CardContextMenuProps {
  cardContextMenu: CardContextMenuState;
  isPaper: boolean;
  handleBranchFromNode: (node: BoardNode) => void;
  handleCustomBranchFromNode: (node: BoardNode) => void;
  setIsolatedBranchId: Dispatch<SetStateAction<string | null>>;
  setCardContextMenu: Dispatch<SetStateAction<CardContextMenuState | null>>;
  isolatedBranchId: string | null;
  setSelectedNodeId: Dispatch<SetStateAction<string | null>>;
  openDossier: (tab: DossierTab) => void;
  handleTogglePinRecord: (record: SearchRecord) => Promise<void>;
  pinnedIds: Set<string>;
  handleTogglePinEntity: (entity: BridgeEntity) => Promise<void>;
  executeSearchBoard: (queryText: string, chosenLens?: SearchLens, options?: { mode?: "branch" | "new" | undefined; parentStepId?: string | undefined; spawnedFromNodeId?: string | undefined; spawnedFromLabel?: string | undefined; trailLabel?: string | undefined; } | undefined) => Promise<void>;
  lens: SearchLens;
  activeStep: TrailStep | null;
  setNotes: Dispatch<SetStateAction<BoardNoteCard[]>>;
  setManualLinks: Dispatch<SetStateAction<BoardManualLink[]>>;
}

export function CardContextMenu({
  cardContextMenu,
  isPaper,
  handleBranchFromNode,
  handleCustomBranchFromNode,
  setIsolatedBranchId,
  setCardContextMenu,
  isolatedBranchId,
  setSelectedNodeId,
  openDossier,
  handleTogglePinRecord,
  pinnedIds,
  handleTogglePinEntity,
  executeSearchBoard,
  lens,
  activeStep,
  setNotes,
  setManualLinks,
}: CardContextMenuProps) {
  return (
    <>
      {(
        <div
          data-card-context-menu="true"
          onClick={(e) => e.stopPropagation()}
          style={{
            left: cardContextMenu.x,
            top: cardContextMenu.y,
          }}
          className={`fixed z-50 w-[216px] overflow-hidden rounded-2xl border p-1.5 shadow-2xl ${
            isPaper
              ? 'border-stone-300 bg-white text-zinc-900'
              : 'border-hairline bg-slatecard text-zinc-100'
          }`}
        >
          {cardContextMenu.node && (
            <>
              <div
                className={`mb-1 flex items-center justify-between gap-2 border-b px-2.5 py-1.5 ${
                  isPaper ? 'border-stone-200' : 'border-hairline/70'
                }`}
              >
                <span className="truncate text-[11px] font-semibold">
                  {cardContextMenu.node.label}
                </span>
                <span className="shrink-0 rounded bg-amberlink/15 px-1.5 py-0.5 font-mono text-[9px] uppercase text-amberlink">
                  {cardContextMenu.node.type}
                </span>
              </div>

              {cardContextMenu.node.type !== 'inquiry' && (
                <button
                  type="button"
                  onClick={() => handleBranchFromNode(cardContextMenu.node!)}
                  className={`flex w-full items-center gap-2 rounded-xl px-2.5 py-1.5 text-left text-xs font-medium text-tealrecord ${
                    isPaper ? 'hover:bg-stone-100' : 'hover:bg-obsidian'
                  }`}
                >
                  <GitBranch className="h-3.5 w-3.5 shrink-0" />
                  <span>Branch from this card</span>
                </button>
              )}

              <button
                type="button"
                onClick={() =>
                  handleCustomBranchFromNode(cardContextMenu.node!)
                }
                className={`flex w-full items-center gap-2 rounded-xl px-2.5 py-1.5 text-left text-xs ${
                  isPaper ? 'hover:bg-stone-100' : 'hover:bg-obsidian'
                }`}
              >
                <Search className="h-3.5 w-3.5 shrink-0 text-amberlink" />
                <span>Branch custom query…</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  const nid = cardContextMenu.node!.id;
                  setIsolatedBranchId((cur) => (cur === nid ? null : nid));
                  setCardContextMenu(null);
                }}
                className={`flex w-full items-center gap-2 rounded-xl px-2.5 py-1.5 text-left text-xs ${
                  isPaper ? 'hover:bg-stone-100' : 'hover:bg-obsidian'
                }`}
              >
                <Focus className="h-3.5 w-3.5 shrink-0 text-tealrecord" />
                <span>
                  {isolatedBranchId === cardContextMenu.node.id
                    ? 'Exit Branch Focus'
                    : 'Focus Thread'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  const n = cardContextMenu.node!;
                  setSelectedNodeId(n.id);
                  openDossier(n.type === 'inquiry' ? 'brief' : 'card');
                  setCardContextMenu(null);
                }}
                className={`flex w-full items-center gap-2 rounded-xl px-2.5 py-1.5 text-left text-xs ${
                  isPaper ? 'hover:bg-stone-100' : 'hover:bg-obsidian'
                }`}
              >
                <BookOpen className="h-3.5 w-3.5 shrink-0 text-amberlink" />
                <span>
                  {cardContextMenu.node.type === 'inquiry'
                    ? 'View Brief'
                    : 'Inspect Details'}
                </span>
              </button>

              {cardContextMenu.node.record && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      void handleTogglePinRecord(
                        cardContextMenu.node!.record!,
                      );
                      setCardContextMenu(null);
                    }}
                    className={`flex w-full items-center gap-2 rounded-xl px-2.5 py-1.5 text-left text-xs ${
                      isPaper ? 'hover:bg-stone-100' : 'hover:bg-obsidian'
                    }`}
                  >
                    <Bookmark className="h-3.5 w-3.5 shrink-0 text-amberlink" />
                    <span>
                      {pinnedIds.has(cardContextMenu.node.record.id)
                        ? 'Unpin from Case'
                        : 'Pin to Case File'}
                    </span>
                  </button>
                  {sanitizeExternalUrl(cardContextMenu.node.record.url) && (
                    <a
                      href={sanitizeExternalUrl(cardContextMenu.node.record.url)}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => setCardContextMenu(null)}
                      className={`flex w-full items-center gap-2 rounded-xl px-2.5 py-1.5 text-left text-xs ${
                        isPaper ? 'hover:bg-stone-100' : 'hover:bg-obsidian'
                      }`}
                    >
                      <ExternalLink className="h-3.5 w-3.5 shrink-0 text-amberlink" />
                      <span>Open Source ↗</span>
                    </a>
                  )}
                </>
              )}

              {cardContextMenu.node.entity && (
                <button
                  type="button"
                  onClick={() => {
                    void handleTogglePinEntity(
                      cardContextMenu.node!.entity!,
                    );
                    setCardContextMenu(null);
                  }}
                  className={`flex w-full items-center gap-2 rounded-xl px-2.5 py-1.5 text-left text-xs ${
                    isPaper ? 'hover:bg-stone-100' : 'hover:bg-obsidian'
                  }`}
                >
                  <Bookmark className="h-3.5 w-3.5 shrink-0 text-amberlink" />
                  <span>
                    {pinnedIds.has(cardContextMenu.node.entity.id)
                      ? 'Unpin Entity'
                      : 'Pin Entity to Case'}
                  </span>
                </button>
              )}
            </>
          )}

          {cardContextMenu.note && (
            <>
              <div
                className={`mb-1 flex items-center justify-between gap-2 border-b px-2.5 py-1.5 ${
                  isPaper ? 'border-stone-200' : 'border-hairline/70'
                }`}
              >
                <span className="truncate font-mono text-[10px] uppercase text-zinc-400">
                  Analyst Note
                </span>
              </div>
              <button
                type="button"
                disabled={cardContextMenu.note.text.trim().length < 2}
                onClick={() => {
                  const noteText = cardContextMenu.note!.text.trim();
                  if (noteText.length < 2) return;
                  const shortLabel =
                    noteText.length > 30
                      ? `${noteText.slice(0, 29)}…`
                      : noteText;
                  setCardContextMenu(null);
                  void executeSearchBoard(noteText, lens, {
                    mode: 'branch',
                    parentStepId: activeStep?.id,
                    spawnedFromNodeId: activeStep
                      ? `inq:${activeStep.id}`
                      : undefined,
                    spawnedFromLabel: shortLabel,
                    trailLabel: shortLabel,
                  });
                }}
                className={`flex w-full items-center gap-2 rounded-xl px-2.5 py-1.5 text-left text-xs font-medium text-tealrecord disabled:opacity-40 ${
                  isPaper ? 'hover:bg-stone-100' : 'hover:bg-obsidian'
                }`}
              >
                <GitBranch className="h-3.5 w-3.5 shrink-0" />
                <span>Branch from note text</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const noteId = cardContextMenu.note!.id;
                  setNotes((prev) => prev.filter((n) => n.id !== noteId));
                  setManualLinks((prev) =>
                    prev.filter(
                      (ml) => ml.fromId !== noteId && ml.toId !== noteId,
                    ),
                  );
                  setCardContextMenu(null);
                }}
                className={`flex w-full items-center gap-2 rounded-xl px-2.5 py-1.5 text-left text-xs text-roselore ${
                  isPaper ? 'hover:bg-stone-100' : 'hover:bg-obsidian'
                }`}
              >
                <Trash2 className="h-3.5 w-3.5 shrink-0" />
                <span>Delete Note</span>
              </button>
            </>
          )}
        </div>
      )}
    </>
  );
}
