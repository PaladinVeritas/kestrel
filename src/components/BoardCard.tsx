'use client';

import type { Dispatch, MouseEvent as ReactMouseEvent, RefObject, SetStateAction } from 'react';
import { Bookmark, Check, ChevronDown, ChevronRight, Copy, GitBranch } from 'lucide-react';
import { sanitizeExternalUrl } from '@/lib/security';
import type { CardRect } from '@/lib/board/connectorPath';
import type { BoardDensityMode, BoardNode, BridgeEntity, SearchRecord } from '@/types/search';
import type { DossierTab } from './DossierDrawer';
import type { CardContextMenuState } from './CardContextMenu';
import type { DockMenu } from './BoardDock';
import type { BranchLineageResult } from '@/lib/board/branchLineage';

export interface BoardCardProps {
  cardRectMap: Map<string, CardRect>;
  node: BoardNode;
  selectedNodeId: string | null;
  isolatedBranchId: string | null;
  linkSourceId: string | null;
  nodeMatchesTier: (node: BoardNode) => boolean;
  hasSpotlight: boolean;
  spotlightMatchIds: Set<string>;
  branchLineage: BranchLineageResult | null;
  draggingId: string | null;
  onBoardSourceCounts: Map<string, number>;
  handleCardMouseDown: (e: ReactMouseEvent, kind: "node" | "note", id: string) => void;
  hoverTimerRef: RefObject<ReturnType<typeof setTimeout> | null>;
  setHoveredId: Dispatch<SetStateAction<string | null>>;
  linkMode: boolean;
  setSelectedNodeId: Dispatch<SetStateAction<string | null>>;
  setIsolatedBranchId: Dispatch<SetStateAction<string | null>>;
  openDossier: (tab: DossierTab) => void;
  setDockMenu: Dispatch<SetStateAction<DockMenu>>;
  setCardContextMenu: Dispatch<SetStateAction<CardContextMenuState | null>>;
  freshStepIds: Set<string>;
  idx: number;
  handleCustomBranchFromNode: (node: BoardNode) => void;
  boardDensity: BoardDensityMode;
  collapsedSources: Set<string>;
  expandedSources: Set<string>;
  setExpandedSources: Dispatch<SetStateAction<Set<string>>>;
  setCollapsedSources: Dispatch<SetStateAction<Set<string>>>;
  handleBranchFromNode: (node: BoardNode) => void;
  handleTogglePinEntity: (entity: BridgeEntity) => Promise<void>;
  pinnedIds: Set<string>;
  handleTogglePinRecord: (record: SearchRecord) => Promise<void>;
  handleCopyCitation: (rec: SearchRecord) => Promise<void>;
  copiedId: string | null;
}

export function BoardCard({
  cardRectMap,
  node,
  selectedNodeId,
  isolatedBranchId,
  linkSourceId,
  nodeMatchesTier,
  hasSpotlight,
  spotlightMatchIds,
  branchLineage,
  draggingId,
  onBoardSourceCounts,
  handleCardMouseDown,
  hoverTimerRef,
  setHoveredId,
  linkMode,
  setSelectedNodeId,
  setIsolatedBranchId,
  openDossier,
  setDockMenu,
  setCardContextMenu,
  freshStepIds,
  idx,
  handleCustomBranchFromNode,
  boardDensity,
  collapsedSources,
  expandedSources,
  setExpandedSources,
  setCollapsedSources,
  handleBranchFromNode,
  handleTogglePinEntity,
  pinnedIds,
  handleTogglePinRecord,
  handleCopyCitation,
  copiedId,
}: BoardCardProps) {
  const rect = cardRectMap.get(node.id);
  if (!rect) return null;

  const isSelected = selectedNodeId === node.id;
  const isIsolatedRoot = isolatedBranchId === node.id;
  const isLinkSrc = linkSourceId === node.id;
  const matchesTier = nodeMatchesTier(node);
  const matchesSpot =
    !hasSpotlight || spotlightMatchIds.has(node.id);
  const matchesFocus =
    !branchLineage || branchLineage.nodeIds.has(node.id);
  const dimmed = !(matchesTier && matchesSpot && matchesFocus);
  const isDraggingThis = draggingId === node.id;
  const isPillNode =
    node.type === 'source' || node.type === 'entity';
  // Matrix column heads and the short record rows of Matrix and Timeline.
  const isVerticalName = node.type === 'entity' && node.width < 80;
  const isCompactRecord = node.type === 'record' && node.height < 60;

  const cardBase = 'border-card-line bg-card text-ink-900 hover:border-card-hover';

  const subMuted = 'text-ink-500';

  const onBoardForSource =
    node.type === 'source'
      ? (onBoardSourceCounts.get(node.id) ?? 0)
      : 0;
  const hiddenForSource =
    node.type === 'source'
      ? Math.max(0, (node.count ?? 0) - onBoardForSource)
      : 0;

  return (
    <div
      key={node.id}
      data-board-card="true"
      onMouseDown={(e) => handleCardMouseDown(e, 'node', node.id)}
      onMouseEnter={() => {
        if (draggingId) return;
        if (hoverTimerRef.current) clearTimeout(hoverTimerRef.current);
        hoverTimerRef.current = setTimeout(() => {
          setHoveredId(node.id);
        }, 60);
      }}
      onMouseLeave={() => {
        if (hoverTimerRef.current) {
          clearTimeout(hoverTimerRef.current);
          hoverTimerRef.current = null;
        }
        setHoveredId((cur) => (cur === node.id ? null : cur));
      }}
      onClick={(e) => {
        e.stopPropagation();
        if (linkMode) return;
        if (e.shiftKey) {
          setSelectedNodeId(node.id);
          setIsolatedBranchId((cur) =>
            cur === node.id ? null : node.id,
          );
          return;
        }
        setSelectedNodeId(node.id);
      }}
      onDoubleClick={(e) => {
        e.stopPropagation();
        if (!linkMode) {
          setSelectedNodeId(node.id);
          openDossier(
            node.type === 'inquiry' ? 'brief' : 'card',
          );
        }
      }}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
        setDockMenu(null);
        setSelectedNodeId(node.id);
        const maxX =
          typeof window !== 'undefined'
            ? Math.max(12, window.innerWidth - 228)
            : e.clientX;
        const maxY =
          typeof window !== 'undefined'
            ? Math.max(12, window.innerHeight - 250)
            : e.clientY;
        setCardContextMenu({
          x: Math.min(Math.max(12, e.clientX), maxX),
          y: Math.min(Math.max(12, e.clientY), maxY),
          node,
        });
      }}
      style={{
        left: rect.x,
        top: rect.y,
        width: rect.width,
        minHeight: rect.height,
        animationDelay: freshStepIds.has(node.stepId)
          ? `${Math.min(idx * 16, 240)}ms`
          : undefined,
      }}
      className={`group animate-card-drop absolute z-10 cursor-pointer border [contain:layout_style] ${
        isVerticalName
          ? 'rounded-lg px-1 py-2'
          : isPillNode
            ? 'rounded-xl px-3 py-2'
            : isCompactRecord
              ? 'rounded-xl px-2.5 py-1.5'
              : 'rounded-xl p-2.5'
      } ${
        isDraggingThis
          ? 'z-30 shadow-lg ring-1 ring-ink-950/20'
          : draggingId === null
            ? 'transition-[opacity,box-shadow,border-color] duration-200'
            : ''
      } ${cardBase} ${
        isIsolatedRoot
          ? 'ring-2 ring-offset-2 ring-offset-white ring-accent border-accent'
          : isSelected
            ? 'ring-2 ring-accent border-accent'
            : isLinkSrc
              ? 'ring-2 ring-accent border-accent border-dashed'
              : ''
      } ${
        dimmed
          ? isolatedBranchId
            ? 'opacity-[0.07] pointer-events-none'
            : 'opacity-25'
          : 'opacity-100'
      }`}
    >
      {/* Left provenance accent (bar on large cards, sleek dot on pills) */}
      {!isPillNode && (
        <span
          style={{ backgroundColor: node.color }}
          className="absolute bottom-2 left-0 top-2 w-[3px] rounded-r"
        />
      )}

      {/* INQUIRY CARD */}
      {node.type === 'inquiry' && (
        <span
          title={`Hop ${node.clusterIndex + 1}`}
          className="absolute -left-3 -top-3 flex h-6 w-6 items-center justify-center rounded-full bg-ink-950 font-mono text-[11px] font-semibold text-ink-50 shadow-sm ring-2 ring-white"
        >
          {node.clusterIndex + 1}
        </span>
      )}
      {node.type === 'inquiry' && (
        <div className="pl-2 flex flex-col justify-between gap-1">
          <div className="flex items-center justify-between gap-2">
            <span className="rounded bg-tier-primary/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-tier-primary">
              INQUIRY
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                title="Branch a follow-up search from this inquiry"
                onClick={(e) => {
                  e.stopPropagation();
                  handleCustomBranchFromNode(node);
                }}
                className="inline-flex items-center gap-1 rounded border border-card-line px-1.5 py-0.5 font-mono text-[10px] text-ink-600 hover:border-ink-400 hover:text-ink-950"
              >
                <GitBranch className="h-2.5 w-2.5" />
                Branch
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setSelectedNodeId(node.id);
                  openDossier('brief');
                }}
                className="rounded border border-card-line px-1.5 py-0.5 font-mono text-[10px] text-ink-600 hover:border-ink-400 hover:text-ink-950"
              >
                Brief
              </button>
            </div>
          </div>
          <p className="line-clamp-2 text-xs font-semibold leading-snug">
            {node.label}
          </p>
          <p className={`font-mono text-[10px] ${subMuted}`}>
            {node.sublabel}
          </p>
        </div>
      )}

      {/* SOURCE PILL CHIP */}
      {node.type === 'source' && (
        <div className="flex items-center justify-between gap-1.5">
          <div className="flex min-w-0 items-center gap-2">
            <span
              style={{ backgroundColor: node.color }}
              className="h-2.5 w-2.5 shrink-0 rounded-full"
            />
            <div className="min-w-0">
              <p className="truncate text-[11px] font-semibold leading-tight">
                {node.label}
              </p>
              <p className={`font-mono text-[10px] leading-tight ${subMuted}`}>
                {node.sublabel}
              </p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-0.5">
            {boardDensity === 'compact' &&
              !collapsedSources.has(node.id) &&
              (expandedSources.has(node.id) ? (
                <button
                  type="button"
                  title={`Collapse extra leads from ${node.label} back to compact view`}
                  onClick={(e) => {
                    e.stopPropagation();
                    setExpandedSources((prev) => {
                      const next = new Set(prev);
                      next.delete(node.id);
                      return next;
                    });
                  }}
                  className="rounded-full border border-card-line bg-ink-100 px-1.5 py-0.5 font-mono text-[9px] font-semibold text-ink-600 hover:border-ink-400 hover:text-ink-950"
                >
                  −
                </button>
              ) : (
                hiddenForSource > 0 && (
                  <button
                    type="button"
                    title={`Show ${Math.min(hiddenForSource, 6)} more leads from ${node.label}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      setExpandedSources((prev) => {
                        const next = new Set(prev);
                        next.add(node.id);
                        return next;
                      });
                    }}
                    className="rounded-full border border-ink-500 bg-card px-1.5 py-0.5 font-mono text-[9px] font-semibold text-ink-900 hover:bg-ink-100"
                  >
                    +{hiddenForSource}
                  </button>
                )
              ))}
            <button
              type="button"
              title={
                collapsedSources.has(node.id)
                  ? 'Show source records on board'
                  : 'Hide source records on board'
              }
              onClick={() => {
                setCollapsedSources((prev) => {
                  const next = new Set(prev);
                  if (next.has(node.id)) next.delete(node.id);
                  else next.add(node.id);
                  return next;
                });
              }}
              className={`rounded-lg p-1 hover:bg-ink-100 ${subMuted}`}
            >
              {collapsedSources.has(node.id) ? (
                <ChevronRight className="h-3.5 w-3.5" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" />
              )}
            </button>
          </div>
        </div>
      )}

      {isVerticalName && node.entity && (
        <div
          title={`${node.entity.name} · ${node.sublabel ?? ''}`}
          className="flex flex-col items-center gap-1.5"
        >
          <span
            style={{ backgroundColor: node.color }}
            className="h-2 w-2 shrink-0 rounded-full"
          />
          <span
            style={{ writingMode: 'vertical-rl' }}
            className="max-h-[120px] rotate-180 overflow-hidden text-ellipsis whitespace-nowrap text-[11px] font-semibold leading-none"
          >
            {node.entity.name}
          </span>
        </div>
      )}

      {/* BRIDGE ENTITY PILL */}
      {node.type === 'entity' && node.entity && !isVerticalName && (
        <div className="flex items-center justify-between gap-1.5">
          <div className="flex min-w-0 items-center gap-2">
            <span
              style={{ backgroundColor: node.color }}
              className="h-2.5 w-2.5 shrink-0 rounded-full"
            />
            <div className="min-w-0">
              <p className="truncate text-[11px] font-semibold leading-tight">
                {node.entity.name}
              </p>
              <p
                title={node.sublabel}
                className={`truncate font-mono text-[9px] leading-tight ${subMuted}`}
              >
                {node.sublabel ??
                  `${node.entity.sourceCount} src · ${node.entity.recordIds.length} rec`}
              </p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-0.5">
            <button
              type="button"
              title="Branch investigation from this entity"
              onClick={(e) => {
                e.stopPropagation();
                handleBranchFromNode(node);
              }}
              className="inline-flex items-center rounded-lg bg-ink-100 p-1 text-ink-600 hover:bg-ink-200 hover:text-ink-950"
            >
              <GitBranch className="h-3 w-3" />
            </button>
            <button
              type="button"
              title="Pin entity to active Case File"
              onClick={() =>
                void handleTogglePinEntity(node.entity!)
              }
              className={`rounded-lg p-1 ${
                pinnedIds.has(node.entity.id)
                  ? 'text-signal'
                  : `${subMuted} hover:text-ink-950`
              }`}
            >
              <Bookmark className="h-3 w-3" />
            </button>
          </div>
        </div>
      )}

      {isCompactRecord && node.record && (
        <div className="flex min-w-0 flex-col gap-0.5 pl-2">
          <p title={node.record.title} className="truncate text-[11px] font-semibold leading-snug">
            {node.record.title}
          </p>
          <div className="flex items-center justify-between gap-1.5">
            <span
              title={node.sublabel}
              className={`truncate font-mono text-[9px] ${subMuted}`}
            >
              [{node.recordIndex}] {node.sublabel}
            </span>
            <span className="flex shrink-0 items-center gap-1">
              {node.hopIndexes && node.hopIndexes.length > 1 && (
                <span
                  title={`Found in hops ${node.hopIndexes.map((h) => h + 1).join(', ')}`}
                  className="rounded bg-ink-100 px-1 font-mono text-[9px] font-semibold text-ink-600"
                >
                  H{node.hopIndexes.map((h) => h + 1).join('·')}
                </span>
              )}
              <a
                href={sanitizeExternalUrl(node.record.url) || '#'}
                target="_blank"
                rel="noopener noreferrer"
                className="font-mono text-[10px] text-ink-600 hover:text-ink-950"
              >
                ↗
              </a>
            </span>
          </div>
        </div>
      )}

      {/* EVIDENCE RECORD CARD */}
      {node.type === 'record' && node.record && !isCompactRecord && (
        <div className="pl-2 flex flex-col justify-between gap-1.5">
          <div className="flex items-center justify-between gap-1.5">
            <div className="flex items-center gap-1 min-w-0">
              <span className="rounded bg-ink-100 px-1 font-mono text-[10px] font-semibold text-ink-600">
                [{node.recordIndex}]
              </span>
              <span
                className={`truncate font-mono text-[10px] ${subMuted}`}
              >
                {node.record.sourceName}
              </span>
            </div>
            {node.record.date && (
              <span className={`font-mono text-[9px] ${subMuted}`}>
                {node.record.date.slice(0, 10)}
              </span>
            )}
          </div>

          <p className="line-clamp-2 text-[11px] font-semibold leading-snug">
            {node.record.title}
          </p>

          <div className="flex items-center justify-between gap-1 pt-0.5">
            <a
              href={sanitizeExternalUrl(node.record.url) || '#'}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-0.5 font-mono text-[10px] text-ink-600 underline-offset-2 hover:text-ink-950 hover:underline"
            >
              Open ↗
            </a>
            <div
              className={`flex items-center gap-1 transition-opacity duration-150 ${
                isSelected
                  ? 'opacity-100'
                  : 'opacity-100 md:opacity-0 md:group-hover:opacity-100 md:focus-within:opacity-100'
              }`}
            >
              <button
                type="button"
                title="Branch follow-up search from this card"
                onClick={(e) => {
                  e.stopPropagation();
                  handleBranchFromNode(node);
                }}
                className="inline-flex items-center gap-0.5 rounded px-1 py-0.5 font-mono text-[10px] text-ink-600 hover:bg-ink-100 hover:text-ink-950"
              >
                <GitBranch className="h-3 w-3" />
              </button>
              <button
                type="button"
                title="Pin evidence to Case File"
                onClick={() =>
                  void handleTogglePinRecord(node.record!)
                }
                className={`rounded p-0.5 ${
                  pinnedIds.has(node.record.id)
                    ? 'text-signal'
                    : `${subMuted} hover:text-ink-950`
                }`}
              >
                <Bookmark className="h-3 w-3" />
              </button>
              <button
                type="button"
                title="Copy citation"
                onClick={() =>
                  void handleCopyCitation(node.record!)
                }
                className={`rounded p-0.5 ${subMuted} hover:text-ink-950`}
              >
                {copiedId === node.record.id ? (
                  <Check className="h-3 w-3 text-ok" />
                ) : (
                  <Copy className="h-3 w-3" />
                )}
              </button>
              <button
                type="button"
                onClick={() => {
                  setSelectedNodeId(node.id);
                  openDossier('card');
                }}
                className={`rounded px-1 font-mono text-[10px] ${subMuted} hover:text-ink-950`}
              >
                Details
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
