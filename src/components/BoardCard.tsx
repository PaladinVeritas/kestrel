'use client';

import { useState, type Dispatch, type MouseEvent as ReactMouseEvent, type RefObject, type SetStateAction } from 'react';
import { Bookmark, Check, ChevronRight, Copy, GitBranch, Info, X } from 'lucide-react';
import { sanitizeExternalUrl } from '@/lib/security';
import type { CardRect } from '@/lib/board/connectorPath';
import type {
  BoardNode,
  BridgeEntity,
  SearchRecord,
  SourceId,
  TierPodQuietSource,
  WorthPullingChip,
} from '@/types/search';
import type { DossierTab } from './DossierDrawer';
import type { CardContextMenuState } from './CardContextMenu';
import type { DockMenu } from './BoardDock';
import type { BranchLineageResult } from '@/lib/board/branchLineage';

const QUIET_REASON_TEXT: Record<TierPodQuietSource['reason'], string> = {
  empty: 'searched, no results',
  filtered: 'results judged off-target',
  error: 'request failed',
};

const QUIET_REASON_SHORT: Record<TierPodQuietSource['reason'], string> = {
  empty: 'no results',
  filtered: 'filtered',
  error: 'failed',
};

export interface BoardCardProps {
  cardRectMap: Map<string, CardRect>;
  node: BoardNode;
  selectedNodeId: string | null;
  isolatedBranchId: string | null;
  linkSourceId: string | null;
  nodeMatchesTier: (node: BoardNode) => boolean;
  hasSpotlight: boolean;
  spotlightMatchIds: Set<string>;
  spotlightQuery?: string;
  branchLineage: BranchLineageResult | null;
  draggingId: string | null;
  handleCardMouseDown: (e: ReactMouseEvent, kind: 'node' | 'note', id: string) => void;
  wasCardDraggedRef?: RefObject<boolean>;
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
  /** Orbit source pill: open that source's ranked leads. */
  openSourceLeads: (node: BoardNode) => void;
  /** Orbit Tier Pod: open quick-peek popover for a source pill inside the pod. */
  onSelectPodSource?: (node: BoardNode, sourceId: SourceId) => void;
  /** Orbit Tier Pod: click tier header to open Dossier filtered to that tier. */
  onOpenTierInDossier?: (node: BoardNode) => void;
  /** Orbit Inquiry Hub: click a Worth Pulling chip to filter leads in Dossier. */
  onPullChip?: (stepId: string, chip: WorthPullingChip) => void;
  /** Currently open Source Quick-Peek target for highlighting the active pill & pod. */
  activePeekSource?: { podNodeId: string; sourceId: SourceId } | null;
  /** Orbit only: send a placed lead back to its source list. */
  onRemoveFromBoard?: (node: BoardNode) => void;
  /** Placed lead: suggested connections the user hasn't linked yet. */
  unlinkedHintCount?: number;
  /** This card's proposed links are showing on the canvas. */
  hintsOpen?: boolean;
  onToggleHints?: (node: BoardNode) => void;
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
  spotlightQuery,
  branchLineage,
  draggingId,
  handleCardMouseDown,
  wasCardDraggedRef,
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
  openSourceLeads,
  onSelectPodSource,
  onOpenTierInDossier,
  onPullChip,
  activePeekSource,
  onRemoveFromBoard,
  unlinkedHintCount,
  hintsOpen,
  onToggleHints,
  handleBranchFromNode,
  handleTogglePinEntity,
  pinnedIds,
  handleTogglePinRecord,
  handleCopyCitation,
  copiedId,
}: BoardCardProps) {
  const [quietOpen, setQuietOpen] = useState(false);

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
  const isTierPod = node.type === 'source' && Boolean(node.podSources);
  const isPodPeekActive = isTierPod && activePeekSource?.podNodeId === node.id;
  const isPillNode = node.type === 'source' || node.type === 'entity';
  // Matrix column heads and the short record rows of Matrix and Timeline.
  const isVerticalName = node.type === 'entity' && node.width < 80;
  const isCompactRecord = node.type === 'record' && node.height < 60;

  const spotQ = spotlightQuery?.trim().toLowerCase() ?? '';
  const quietErrCount = (node.podQuietSources ?? []).filter((q) => q.reason === 'error').length;

  const cardBase = isTierPod
    ? 'border-ink-200/90 bg-white/95 backdrop-blur-sm text-ink-900 shadow-[0_4px_16px_rgba(15,23,42,0.06)] hover:border-ink-300 hover:shadow-[0_8px_22px_rgba(15,23,42,0.09)]'
    : 'border-ink-200/80 bg-white/95 text-ink-900 shadow-[0_2px_10px_rgba(15,23,42,0.06)] hover:border-card-hover hover:shadow-[0_6px_18px_rgba(15,23,42,0.10)]';

  const subMuted = 'text-ink-500';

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
        if (wasCardDraggedRef?.current) return;
        if (linkMode) return;
        if (e.shiftKey) {
          setSelectedNodeId(node.id);
          setIsolatedBranchId((cur) =>
            cur === node.id ? null : node.id,
          );
          return;
        }
        if (node.type === 'source' && !isTierPod) {
          openSourceLeads(node);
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
        borderColor: isPodPeekActive && !isSelected ? `${node.color}88` : undefined,
        boxShadow: isPodPeekActive && !isSelected ? `0 8px 26px ${node.color}24` : undefined,
        animationDelay: freshStepIds.has(node.stepId)
          ? `${Math.min(idx * 16, 240)}ms`
          : undefined,
      }}
      className={`group animate-card-drop absolute z-10 cursor-pointer border [contain:layout_style] ${
        isVerticalName
          ? 'rounded-lg px-1 py-2'
          : isTierPod
            ? 'rounded-2xl px-3 py-2.5'
            : isPillNode
              ? 'rounded-xl px-2.5 py-1.5'
              : isCompactRecord
                ? 'rounded-xl px-2.5 py-1.5'
                : node.type === 'inquiry'
                  ? 'rounded-2xl p-3'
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
          className="absolute bottom-2.5 left-0 top-2.5 w-[3px] rounded-r"
        />
      )}

      {/* UNIFIED INQUIRY HUB */}
      {node.type === 'inquiry' && (
        <span
          title={`Hop ${node.clusterIndex + 1}`}
          className="absolute -left-2.5 -top-2.5 flex h-6 w-6 items-center justify-center rounded-full bg-ink-950 font-mono text-[11px] font-semibold text-ink-50 shadow-sm ring-2 ring-white"
        >
          {node.clusterIndex + 1}
        </span>
      )}
      {node.type === 'inquiry' && (
        <div className="flex flex-col justify-between gap-1 pl-2">
          <div className="flex items-center justify-between gap-2">
            <span className="rounded bg-tier-primary/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-tier-primary">
              INQUIRY
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                title="Branch a follow-up search from this inquiry"
                onMouseDown={(e) => e.stopPropagation()}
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
                onMouseDown={(e) => e.stopPropagation()}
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
          <p className="line-clamp-2 text-[13px] font-bold leading-snug text-ink-950">
            {node.label}
          </p>
          <p className={`font-mono text-[10px] ${subMuted}`}>
            {node.sublabel}
          </p>

          {node.worthPulling && node.worthPulling.length > 0 && (
            <div className="mt-1.5 border-t border-ink-200/80 pt-1.5">
              <span className="mb-1 block font-mono text-[8.5px] font-semibold uppercase tracking-[0.08em] text-ink-400">
                Worth pulling
              </span>
              <div className="flex flex-wrap gap-1">
                {node.worthPulling.map((chip) => (
                  <button
                    key={chip.id}
                    type="button"
                    title={`${chip.title}. Show those leads.`}
                    onMouseDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      onPullChip?.(node.stepId, chip);
                    }}
                    className={`rounded-full border border-ink-300/80 bg-ink-50 px-2 py-0.5 text-[10px] font-medium text-ink-700 transition hover:border-ink-500 hover:bg-white hover:text-ink-950 ${
                      chip.kind === 'identifier' ? 'font-mono' : ''
                    }`}
                  >
                    {chip.label}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* SCULPTED TIER POD (Orbit) */}
      {isTierPod && node.podSources && (
        <div className="flex flex-col">
          <div
            role="button"
            tabIndex={0}
            title={`Open ${node.label} leads in Dossier`}
            onClick={(e) => {
              if (wasCardDraggedRef?.current) return;
              e.stopPropagation();
              if (linkMode) return;
              if (e.shiftKey) {
                setSelectedNodeId(node.id);
                setIsolatedBranchId((cur) => (cur === node.id ? null : node.id));
                return;
              }
              onOpenTierInDossier?.(node);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                e.stopPropagation();
                onOpenTierInDossier?.(node);
              }
            }}
            className="-mx-1 mb-1.5 flex cursor-pointer items-center justify-between gap-2 rounded-lg border-b border-ink-900/[0.06] px-1.5 pb-1.5 pt-0.5 transition-colors hover:bg-ink-900/[0.04]"
          >
            <div className="flex min-w-0 items-center gap-1.5">
              <span
                style={{ backgroundColor: node.color }}
                className="h-2.5 w-2.5 shrink-0 rounded-full"
              />
              <span className="truncate text-[10.5px] font-bold uppercase tracking-[0.05em] text-ink-800">
                {node.label}
              </span>
            </div>
            <span className="shrink-0 whitespace-nowrap rounded-full bg-ink-900/[0.055] px-2 py-0.5 font-mono text-[10px] font-semibold text-ink-600">
              {node.count ?? 0} lead{node.count === 1 ? '' : 's'}
            </span>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {node.podSources.map((src) => {
              const isPillSelected =
                activePeekSource?.podNodeId === node.id &&
                activePeekSource.sourceId === src.sourceId;
              const pillSpotMatch =
                spotQ.length > 0 && src.sourceName.toLowerCase().includes(spotQ);
              return (
                <button
                  key={src.sourceId}
                  type="button"
                  title={`Peek ${src.sourceName} (${src.count} lead${src.count === 1 ? '' : 's'})`}
                  onMouseDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (linkMode) return;
                    onSelectPodSource?.(node, src.sourceId);
                  }}
                  style={
                    isPillSelected
                      ? {
                          backgroundColor: node.color,
                          borderColor: node.color,
                          boxShadow: `0 4px 12px ${node.color}40`,
                        }
                      : undefined
                  }
                  className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-1 text-[11px] font-semibold leading-tight transition-all ${
                    isPillSelected
                      ? 'text-white'
                      : pillSpotMatch
                        ? 'border-accent bg-accent/10 text-ink-950 ring-1 ring-accent/40'
                        : 'border-slate-200 bg-white text-ink-900 shadow-[0_1px_2px_rgba(15,23,42,0.04)] hover:border-ink-400 hover:bg-ink-50'
                  }`}
                >
                  {src.placedCount > 0 && (
                    <span
                      title={`${src.placedCount} placed on board`}
                      style={{
                        backgroundColor: isPillSelected ? '#FFFFFF' : '#2DD4BF',
                      }}
                      className="h-1.5 w-1.5 shrink-0 rounded-full"
                    />
                  )}
                  <span>{src.sourceName}</span>
                  <span
                    className={`rounded-full px-1.5 font-mono text-[10px] font-semibold ${
                      isPillSelected
                        ? 'bg-white/20 text-white'
                        : 'bg-slate-100 text-ink-600'
                    }`}
                  >
                    {src.count}
                  </span>
                </button>
              );
            })}
          </div>

          {node.podQuietSources && node.podQuietSources.length > 0 && (
            <div className="mt-2 border-t border-dashed border-ink-900/10 pt-1.5">
              <button
                type="button"
                onMouseDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  setQuietOpen((v) => !v);
                }}
                className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 font-mono text-[9.5px] transition-colors ${
                  quietOpen
                    ? 'bg-ink-900/[0.06] text-ink-800'
                    : 'text-ink-500 hover:bg-ink-900/[0.04] hover:text-ink-800'
                }`}
              >
                <span>+{node.podQuietSources.length} quiet</span>
                {quietErrCount > 0 && (
                  <span className="text-warn">· {quietErrCount} err</span>
                )}
                <span>{quietOpen ? '▾' : '▸'}</span>
              </button>
              {quietOpen && (
                <div className="mt-1.5 flex flex-wrap gap-1">
                  {node.podQuietSources.map((qs) => (
                    <span
                      key={qs.sourceId}
                      title={`${qs.sourceName}: ${QUIET_REASON_TEXT[qs.reason]}`}
                      className={`rounded-full border border-dashed px-2 py-0.5 font-mono text-[9.5px] ${
                        qs.reason === 'error'
                          ? 'border-warn/45 bg-warn/5 text-warn'
                          : 'border-ink-300 bg-ink-50 text-ink-500'
                      }`}
                    >
                      {qs.sourceName} · {QUIET_REASON_SHORT[qs.reason]}
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* LEGACY SINGLE-SOURCE PILL CHIP FALLBACK */}
      {node.type === 'source' && !isTierPod && (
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
          <button
            type="button"
            title={`Open ${node.label}'s leads`}
            onClick={(e) => {
              e.stopPropagation();
              openSourceLeads(node);
            }}
            className={`shrink-0 rounded-lg p-1 hover:bg-ink-100 ${subMuted}`}
          >
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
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
              {sanitizeExternalUrl(node.record.url) && (
                <a
                  href={sanitizeExternalUrl(node.record.url)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-mono text-[10px] text-ink-600 hover:text-ink-950"
                >
                  ↗
                </a>
              )}
            </span>
          </div>
        </div>
      )}

      {/* EVIDENCE RECORD CARD */}
      {node.type === 'record' && node.record && !isCompactRecord && (
        <div className="flex flex-col justify-between gap-1.5 pl-2">
          <div className="flex items-center justify-between gap-1.5">
            <div className="flex min-w-0 items-center gap-1">
              <span className="rounded bg-ink-100 px-1 font-mono text-[10px] font-semibold text-ink-600">
                [{node.recordIndex}]
              </span>
              <span
                className={`truncate font-mono text-[10px] ${subMuted}`}
              >
                {node.record.sourceName}
              </span>
            </div>
            <span className="flex shrink-0 items-center gap-1">
              {node.record.date && (
                <span className={`font-mono text-[9px] ${subMuted}`}>
                  {node.record.date.slice(0, 10)}
                </span>
              )}
              {onRemoveFromBoard && (
                <button
                  type="button"
                  title="Take off board (stays in its source list)"
                  onClick={(e) => {
                    e.stopPropagation();
                    onRemoveFromBoard(node);
                  }}
                  className={`rounded p-0.5 transition-opacity duration-150 ${subMuted} hover:bg-ink-100 hover:text-ink-950 ${
                    isSelected
                      ? 'opacity-100'
                      : 'opacity-100 md:opacity-0 md:group-hover:opacity-100 md:focus-visible:opacity-100'
                  }`}
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </span>
          </div>

          <p className="line-clamp-2 text-[11px] font-semibold leading-snug">
            {node.record.title}
          </p>

          <div className="flex items-center justify-between gap-1 whitespace-nowrap pt-0.5">
            <span className="flex shrink-0 items-center gap-1.5">
              {unlinkedHintCount !== undefined && unlinkedHintCount > 0 && onToggleHints && (
                <button
                  type="button"
                  title={
                    hintsOpen
                      ? 'Hide proposed links'
                      : 'Show leads that might connect to this one. Your call.'
                  }
                  onClick={(e) => {
                    e.stopPropagation();
                    onToggleHints(node);
                  }}
                  className={`shrink-0 whitespace-nowrap rounded-full border px-1.5 py-px font-mono text-[10px] font-semibold ${
                    hintsOpen
                      ? 'border-accent bg-accent text-white'
                      : 'border-accent/40 bg-accent/10 text-accent hover:bg-accent/20'
                  }`}
                >
                  {unlinkedHintCount} link{unlinkedHintCount === 1 ? '' : 's'}
                </button>
              )}
              {sanitizeExternalUrl(node.record.url) && (
                <a
                  href={sanitizeExternalUrl(node.record.url)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex shrink-0 items-center gap-0.5 whitespace-nowrap font-mono text-[10px] text-ink-600 underline-offset-2 hover:text-ink-950 hover:underline"
                >
                  Open ↗
                </a>
              )}
            </span>
            <div
              className={`flex shrink-0 items-center gap-0.5 transition-opacity duration-150 ${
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
                title="Details"
                className={`rounded p-0.5 ${subMuted} hover:text-ink-950`}
              >
                <Info className="h-3 w-3" />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
