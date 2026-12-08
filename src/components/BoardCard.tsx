'use client';

import { useState, type Dispatch, type MouseEvent as ReactMouseEvent, type RefObject, type SetStateAction } from 'react';
import { FileText, GitBranch, Globe } from 'lucide-react';
import type { CardRect } from '@/lib/board/connectorPath';
import type {
  BoardNode,
  SourceId,
  TierPodQuietSource,
  WorthPullingChip,
} from '@/types/search';
import type { CardContextMenuState } from './CardContextMenu';
import type { DockMenu } from './BoardDock';
import type { BranchLineageResult } from '@/lib/board/branchLineage';
import { SOURCE_ICON, TIER_ICON, TIER_SHORT_LABEL } from './boardIcons';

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
  onInspectNode: (node: BoardNode) => void;
  setDockMenu: Dispatch<SetStateAction<DockMenu>>;
  setCardContextMenu: Dispatch<SetStateAction<CardContextMenuState | null>>;
  freshStepIds: Set<string>;
  idx: number;
  handleCustomBranchFromNode: (node: BoardNode) => void;
  /** Open quick-peek popover for a circular source orb. */
  onSelectPodSource?: (node: BoardNode, sourceId: SourceId) => void;
  /** Toggle collapsing/expanding a Tier Medallion's radial branches. */
  onToggleTierCollapse?: (node: BoardNode) => void;
  /** Open Files filtered to a tier. */
  onOpenTierInFiles?: (node: BoardNode) => void;
  /** Inquiry Core: click a Worth Pulling chip to filter leads in Files. */
  onPullChip?: (stepId: string, chip: WorthPullingChip) => void;
  /** Currently open Source Quick-Peek target for highlighting the active orb. */
  activePeekSource?: { podNodeId: string; leafNodeId?: string; sourceId: SourceId } | null;
  /** Placed lead: suggested connections the user hasn't linked yet. */
  unlinkedHintCount?: number;
  /** Non-blocking floating preview card on Lead Star hover. */
  onHoverLeadStar?: (node: BoardNode, rect: DOMRect) => void;
  onLeaveLeadStar?: (nodeId: string) => void;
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
  onInspectNode,
  setDockMenu,
  setCardContextMenu,
  freshStepIds,
  idx,
  handleCustomBranchFromNode,
  onSelectPodSource,
  onToggleTierCollapse,
  onOpenTierInFiles,
  onPullChip,
  activePeekSource,
  unlinkedHintCount,
  onHoverLeadStar,
  onLeaveLeadStar,
}: BoardCardProps) {
  const [quietOpen, setQuietOpen] = useState(false);

  const rect = cardRectMap.get(node.id);
  if (!rect) return null;

  const isSelected = selectedNodeId === node.id;
  const isIsolatedRoot = isolatedBranchId === node.id;
  const isLinkSrc = linkSourceId === node.id;
  const matchesTier = nodeMatchesTier(node);
  const matchesSpot = !hasSpotlight || spotlightMatchIds.has(node.id);
  const matchesFocus = !branchLineage || branchLineage.nodeIds.has(node.id);
  const dimmed = !(matchesTier && matchesSpot && matchesFocus);
  const isDraggingThis = draggingId === node.id;

  const isTierMedallion = node.type === 'source' && Boolean(node.podSources);
  const isSourceOrb = node.type === 'source_leaf' && Boolean(node.sourceId);

  const isSourcePeekActive =
    isSourceOrb &&
    Boolean(activePeekSource) &&
    activePeekSource?.sourceId === node.sourceId &&
    (activePeekSource?.leafNodeId === node.id || activePeekSource?.podNodeId === node.parentPodId);

  const isTierPeekActive = isTierMedallion && activePeekSource?.podNodeId === node.id;

  const spotQ = spotlightQuery?.trim().toLowerCase() ?? '';
  const sourceSpotMatch =
    isSourceOrb && spotQ.length > 0 && node.label.toLowerCase().includes(spotQ);

  const quietErrCount = (node.podQuietSources ?? []).filter((q) => q.reason === 'error').length;

  const onHoverEnter = () => {
    if (draggingId) return;
    if (hoverTimerRef.current) clearTimeout(hoverTimerRef.current);
    hoverTimerRef.current = setTimeout(() => {
      setHoveredId(node.id);
    }, 45);
  };

  const onHoverLeave = () => {
    if (hoverTimerRef.current) {
      clearTimeout(hoverTimerRef.current);
      hoverTimerRef.current = null;
    }
    setHoveredId((cur) => (cur === node.id ? null : cur));
  };

  const onCardContextMenu = (e: ReactMouseEvent) => {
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
  };

  const dimClass = dimmed
    ? isolatedBranchId
      ? 'opacity-[0.08] pointer-events-none'
      : 'opacity-[0.22]'
    : 'opacity-100';

  // =========================================================================
  // 1. RING 1: CIRCULAR TIER ICON MEDALLION (46x46)
  // =========================================================================
  if (isTierMedallion) {
    const TierIcon = node.tier ? TIER_ICON[node.tier] : Globe;
    const shortLabel = node.tier ? TIER_SHORT_LABEL[node.tier] : node.label;
    const collapsed = Boolean(node.podCollapsed);

    return (
      <div
        key={node.id}
        data-board-card="true"
        onMouseDown={(e) => handleCardMouseDown(e, 'node', node.id)}
        onMouseEnter={onHoverEnter}
        onMouseLeave={onHoverLeave}
        onContextMenu={onCardContextMenu}
        style={{
          left: rect.x,
          top: rect.y,
          width: rect.width,
          height: rect.height,
          animationDelay: freshStepIds.has(node.stepId)
            ? `${Math.min(idx * 16, 220)}ms`
            : undefined,
        }}
        className={`animate-card-drop pointer-events-none absolute z-10 flex flex-col items-center transition-opacity duration-200 ${dimClass}`}
      >
        <button
          type="button"
          title={`${node.label} (${node.count ?? 0} leads) — Click for Dock actions · Double-click to ${collapsed ? 'expand' : 'collapse'}`}
          onClick={(e) => {
            e.stopPropagation();
            if (wasCardDraggedRef?.current) return;
            if (linkMode) return;
            if (e.shiftKey) {
              setSelectedNodeId(node.id);
              setIsolatedBranchId((cur) => (cur === node.id ? null : node.id));
              return;
            }
            setSelectedNodeId((cur) => (cur === node.id ? null : node.id));
          }}
          onDoubleClick={(e) => {
            e.stopPropagation();
            if (!linkMode) {
              setSelectedNodeId(node.id);
              onToggleTierCollapse?.(node);
            }
          }}
          style={{
            color: node.color,
            borderColor:
              isSelected || isIsolatedRoot || isTierPeekActive
                ? node.color
                : `${node.color}88`,
            boxShadow:
              isSelected || isIsolatedRoot || isTierPeekActive
                ? `0 0 0 3px ${node.color}33, 0 0 32px ${node.color}55, 0 10px 24px rgba(0,0,0,0.65)`
                : `0 0 24px ${node.color}28, 0 8px 20px rgba(0,0,0,0.6), inset 0 0 14px ${node.color}18`,
          }}
          className={`pointer-events-auto relative flex h-[46px] w-[46px] cursor-pointer items-center justify-center rounded-full border-[1.5px] bg-[radial-gradient(circle_at_35%_28%,rgba(255,255,255,0.1),rgba(11,13,20,0.96)_72%)] transition-all duration-200 hover:scale-[1.1] ${
            collapsed || isLinkSrc ? 'border-dashed' : ''
          }`}
        >
          <TierIcon className="h-[19px] w-[19px]" strokeWidth={1.9} />
          <span
            style={{
              color: node.color,
              borderColor: `${node.color}55`,
            }}
            className="absolute -right-[7px] -top-[5px] flex h-[17px] min-w-[19px] items-center justify-center rounded-full border bg-[#080A0F] px-1 font-mono text-[9px] font-bold tabular-nums shadow-[0_2px_8px_rgba(0,0,0,0.65)]"
          >
            {node.count ?? 0}
          </span>
        </button>

        {/* Borderless floating micro-label + collapsed pips + quiet trigger */}
        <div
          onMouseDown={(e) => e.stopPropagation()}
          className="pointer-events-auto absolute left-1/2 top-[51px] flex -translate-x-1/2 flex-col items-center gap-0.5 whitespace-nowrap"
        >
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              if (linkMode) return;
              onOpenTierInFiles?.(node);
            }}
            title={`Open ${node.label} leads in Files`}
            style={{ color: `${node.color}EB` }}
            className="rounded-full bg-[#06070A]/88 px-2 py-0.5 text-[9.5px] font-bold uppercase tracking-[0.09em] transition hover:bg-[#0D1017] hover:underline"
          >
            {shortLabel}
          </button>

          {(collapsed || (node.podQuietSources && node.podQuietSources.length > 0)) && (
            <div className="flex items-center gap-1.5">
              {collapsed && node.podSources && (
                <span
                  title={`${node.podSources.length} source${node.podSources.length === 1 ? '' : 's'} hidden — double-click medallion or use Dock to expand`}
                  className="inline-flex items-center gap-1 rounded-full bg-[#06070A]/85 px-1.5 py-0.5"
                >
                  {node.podSources.slice(0, 6).map((s) => (
                    <span
                      key={s.sourceId}
                      style={{ backgroundColor: node.color }}
                      className="h-1.5 w-1.5 rounded-full opacity-85"
                    />
                  ))}
                </span>
              )}

              {node.podQuietSources && node.podQuietSources.length > 0 && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setQuietOpen((v) => !v);
                  }}
                  className={`inline-flex items-center gap-1 rounded-full border border-dashed px-1.5 py-px font-mono text-[8.5px] transition ${
                    quietErrCount > 0
                      ? 'border-signal-dark/40 bg-[#06070A]/90 text-signal-dark hover:border-signal-dark/70'
                      : 'border-white/15 bg-[#06070A]/90 text-ink-400 hover:border-white/30 hover:text-ink-200'
                  }`}
                >
                  <span>+{node.podQuietSources.length} quiet</span>
                  {quietErrCount > 0 && <span>· {quietErrCount} err</span>}
                </button>
              )}
            </div>
          )}

          {quietOpen && node.podQuietSources && node.podQuietSources.length > 0 && (
            <div
              onClick={(e) => e.stopPropagation()}
              className="animate-ghost-in absolute left-1/2 top-[calc(100%+6px)] z-30 flex min-w-[180px] max-w-[260px] -translate-x-1/2 flex-wrap justify-center gap-1 rounded-xl border border-white/15 bg-[#0C0E14]/95 p-2 shadow-[0_14px_36px_rgba(0,0,0,0.72)] backdrop-blur-md"
            >
              {node.podQuietSources.map((qs) => (
                <span
                  key={qs.sourceId}
                  title={`${qs.sourceName}: ${QUIET_REASON_TEXT[qs.reason]}`}
                  className={`rounded-full border border-dashed px-2 py-0.5 font-mono text-[9px] ${
                    qs.reason === 'error'
                      ? 'border-signal-dark/45 bg-signal-dark/10 text-signal-dark'
                      : 'border-white/15 bg-white/[0.03] text-ink-400'
                  }`}
                >
                  {qs.sourceName} · {QUIET_REASON_SHORT[qs.reason]}
                </span>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  // =========================================================================
  // 2. RING 2: CIRCULAR SOURCE ICON NODE (36x36)
  // =========================================================================
  if (isSourceOrb && node.sourceId) {
    const SourceIcon = SOURCE_ICON[node.sourceId] ?? FileText;
    const placedCount = node.placedCount ?? 0;
    const highlighted = isSelected || isIsolatedRoot || isSourcePeekActive || sourceSpotMatch;

    return (
      <div
        key={node.id}
        data-board-card="true"
        onMouseDown={(e) => handleCardMouseDown(e, 'node', node.id)}
        onMouseEnter={onHoverEnter}
        onMouseLeave={onHoverLeave}
        onContextMenu={onCardContextMenu}
        style={{
          left: rect.x,
          top: rect.y,
          width: rect.width,
          height: rect.height,
          animationDelay: freshStepIds.has(node.stepId)
            ? `${Math.min(idx * 14, 240)}ms`
            : undefined,
        }}
        className={`group/src animate-card-drop pointer-events-none absolute z-10 flex flex-col items-center transition-opacity duration-200 ${dimClass}`}
      >
        <button
          type="button"
          title={`${node.label} (${node.count ?? 0} lead${node.count === 1 ? '' : 's'}) — Click to Peek & select in Dock · Double-click for Files`}
          onClick={(e) => {
            e.stopPropagation();
            if (wasCardDraggedRef?.current) return;
            if (linkMode) return;
            if (e.shiftKey) {
              setSelectedNodeId(node.id);
              setIsolatedBranchId((cur) => (cur === node.id ? null : node.id));
              return;
            }
            setSelectedNodeId(node.id);
            onSelectPodSource?.(node, node.sourceId!);
          }}
          onDoubleClick={(e) => {
            e.stopPropagation();
            if (!linkMode) {
              setSelectedNodeId(node.id);
              onInspectNode(node);
            }
          }}
          style={{
            color: highlighted && isSourcePeekActive ? '#06070A' : node.color,
            background:
              highlighted && isSourcePeekActive
                ? node.color
                : undefined,
            borderColor: highlighted ? node.color : `${node.color}66`,
            boxShadow: highlighted
              ? `0 0 0 3px ${node.color}33, 0 0 24px ${node.color}55, 0 8px 18px rgba(0,0,0,0.6)`
              : `0 0 18px ${node.color}1E, 0 6px 16px rgba(0,0,0,0.55)`,
          }}
          className={`pointer-events-auto relative flex h-[36px] w-[36px] cursor-pointer items-center justify-center rounded-full border-[1.5px] bg-[radial-gradient(circle_at_35%_28%,rgba(255,255,255,0.1),rgba(11,13,20,0.96)_72%)] transition-all duration-200 hover:scale-[1.1] ${
            isLinkSrc ? 'border-dashed ring-2 ring-accent' : ''
          }`}
        >
          <SourceIcon className="h-[15px] w-[15px]" strokeWidth={1.95} />
          <span
            style={{
              color: node.color,
              borderColor: `${node.color}4A`,
            }}
            className="absolute -right-[7px] -top-[5px] flex h-[17px] min-w-[19px] items-center justify-center rounded-full border bg-[#080A0F] px-1 font-mono text-[9px] font-bold tabular-nums shadow-[0_2px_8px_rgba(0,0,0,0.65)]"
          >
            {node.count ?? 0}
          </span>
          {placedCount > 0 && (
            <span
              title={`${placedCount} placed as Lead Star${placedCount === 1 ? '' : 's'}`}
              className="absolute -bottom-[1px] -left-[2px] h-2 w-2 rounded-full border-[1.5px] border-[#06070A] bg-[#2DD4BF] shadow-[0_0_8px_rgba(45,212,191,0.85)]"
            />
          )}
        </button>

        {/* Borderless floating source name */}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            if (linkMode) return;
            setSelectedNodeId(node.id);
            onSelectPodSource?.(node, node.sourceId!);
          }}
          title={node.label}
          className={`pointer-events-auto absolute left-1/2 top-[41px] max-w-[114px] -translate-x-1/2 truncate rounded-full bg-[#06070A]/85 px-1.5 py-0.5 text-[10px] font-semibold transition ${
            highlighted ? 'text-white' : 'text-[#CBD5E1] group-hover/src:text-white'
          }`}
        >
          {node.label}
        </button>
      </div>
    );
  }

  // =========================================================================
  // 3. RING 3+: CIRCULAR LEAD STAR NODE (32x32 + BORDERLESS MICRO-LABEL)
  // =========================================================================
  if (node.type === 'record' && node.record) {
    const active = isSelected || isIsolatedRoot;

    return (
      <div
        key={node.id}
        data-board-card="true"
        onMouseDown={(e) => handleCardMouseDown(e, 'node', node.id)}
        onContextMenu={onCardContextMenu}
        style={{
          left: rect.x,
          top: rect.y,
          width: rect.width,
          height: rect.height,
          animationDelay: freshStepIds.has(node.stepId)
            ? `${Math.min(idx * 12, 240)}ms`
            : undefined,
        }}
        className={`group/star animate-card-drop pointer-events-none absolute z-10 flex flex-col items-center transition-opacity duration-200 ${dimClass}`}
      >
        <button
          type="button"
          onMouseEnter={(e) => {
            onHoverEnter();
            onHoverLeadStar?.(node, e.currentTarget.getBoundingClientRect());
          }}
          onMouseLeave={() => {
            onHoverLeave();
            onLeaveLeadStar?.(node.id);
          }}
          onClick={(e) => {
            e.stopPropagation();
            if (wasCardDraggedRef?.current) return;
            if (linkMode) return;
            if (e.shiftKey) {
              setSelectedNodeId(node.id);
              setIsolatedBranchId((cur) => (cur === node.id ? null : node.id));
              return;
            }
            setSelectedNodeId((cur) => (cur === node.id ? null : node.id));
          }}
          onDoubleClick={(e) => {
            e.stopPropagation();
            if (!linkMode) {
              setSelectedNodeId(node.id);
              onInspectNode(node);
            }
          }}
          style={{
            color: active ? '#06070A' : node.color,
            background: active
              ? node.color
              : 'radial-gradient(circle at 35% 30%, rgba(255,255,255,0.09), rgba(11,14,21,0.96) 72%)',
            borderColor: active ? node.color : `${node.color}62`,
            boxShadow: active
              ? `0 0 0 4px ${node.color}30, 0 0 26px ${node.color}66`
              : `0 0 16px ${node.color}1C, 0 5px 14px rgba(0,0,0,0.55)`,
          }}
          className={`pointer-events-auto relative flex h-[32px] w-[32px] cursor-pointer items-center justify-center rounded-full border-[1.5px] transition-all duration-200 hover:scale-[1.12] ${
            isLinkSrc ? 'border-dashed ring-2 ring-accent' : ''
          }`}
        >
          <span className="font-mono text-[10px] font-bold tabular-nums tracking-[-0.02em]">
            {node.recordIndex}
          </span>
          {unlinkedHintCount !== undefined && unlinkedHintCount > 0 && (
            <span
              title={`${unlinkedHintCount} proposed link${unlinkedHintCount === 1 ? '' : 's'} — select star to view in Dock`}
              className="absolute -right-[6px] -top-[5px] flex h-[16px] min-w-[17px] items-center justify-center rounded-full border border-accent/65 bg-[#0F2726] px-1 font-mono text-[8.5px] font-bold text-accent shadow-[0_0_10px_rgba(45,212,191,0.35)]"
            >
              {unlinkedHintCount}
            </span>
          )}
        </button>

        {/* Borderless 2-line floating micro-label (zero inline buttons!) */}
        <button
          type="button"
          onMouseEnter={(e) => {
            onHoverEnter();
            onHoverLeadStar?.(node, e.currentTarget.getBoundingClientRect());
          }}
          onMouseLeave={() => {
            onHoverLeave();
            onLeaveLeadStar?.(node.id);
          }}
          onClick={(e) => {
            e.stopPropagation();
            if (linkMode) return;
            setSelectedNodeId((cur) => (cur === node.id ? null : node.id));
          }}
          onDoubleClick={(e) => {
            e.stopPropagation();
            if (!linkMode) {
              setSelectedNodeId(node.id);
              onInspectNode(node);
            }
          }}
          className={`pointer-events-auto absolute left-1/2 top-[37px] line-clamp-2 w-[104px] -translate-x-1/2 rounded-md bg-[#06070A]/80 px-1 py-0.5 text-center text-[9.5px] font-medium leading-tight transition ${
            active ? 'text-white' : 'text-[#B4BCCB] group-hover/star:text-white'
          }`}
        >
          {node.record.title}
        </button>
      </div>
    );
  }

  // =========================================================================
  // 4. RING 0: SCULPTED OBSIDIAN INQUIRY CORE
  // =========================================================================
  return (
    <div
      key={node.id}
      data-board-card="true"
      onMouseDown={(e) => handleCardMouseDown(e, 'node', node.id)}
      onMouseEnter={onHoverEnter}
      onMouseLeave={onHoverLeave}
      onClick={(e) => {
        e.stopPropagation();
        if (wasCardDraggedRef?.current) return;
        if (linkMode) return;
        if (e.shiftKey) {
          setSelectedNodeId(node.id);
          setIsolatedBranchId((cur) => (cur === node.id ? null : node.id));
          return;
        }
        setSelectedNodeId(node.id);
      }}
      onDoubleClick={(e) => {
        e.stopPropagation();
        if (!linkMode) {
          setSelectedNodeId(node.id);
          onInspectNode(node);
        }
      }}
      onContextMenu={onCardContextMenu}
      style={{
        left: rect.x,
        top: rect.y,
        width: rect.width,
        minHeight: rect.height,
        animationDelay: freshStepIds.has(node.stepId)
          ? `${Math.min(idx * 16, 240)}ms`
          : undefined,
      }}
      className={`group animate-card-drop absolute z-10 cursor-pointer rounded-[18px] border border-tier-primary-dark/30 bg-gradient-to-b from-[#131720]/95 to-[#0B0D13]/97 px-3.5 py-3 text-ink-50 shadow-[0_0_0_1px_rgba(45,212,191,0.08),0_0_46px_rgba(45,212,191,0.11),0_20px_50px_rgba(0,0,0,0.65),inset_0_1px_0_rgba(255,255,255,0.08)] backdrop-blur-md hover:border-tier-primary-dark/55 hover:shadow-[0_0_0_1px_rgba(45,212,191,0.18),0_0_54px_rgba(45,212,191,0.18),0_24px_56px_rgba(0,0,0,0.72)] [contain:layout_style] ${
        isDraggingThis
          ? 'z-30 ring-1 ring-white/25'
          : draggingId === null
            ? 'transition-[transform,opacity,box-shadow,border-color] duration-200 hover:-translate-y-[1.5px]'
            : ''
      } ${
        isIsolatedRoot
          ? 'ring-2 ring-offset-2 ring-offset-[#06070A] ring-accent border-accent'
          : isSelected
            ? 'ring-2 ring-accent border-accent'
            : isLinkSrc
              ? 'ring-2 ring-accent border-accent border-dashed'
              : ''
      } ${dimClass}`}
    >
      <span
        aria-hidden="true"
        className="pointer-events-none absolute left-5 right-5 top-0 h-[2px] rounded-b-full bg-gradient-to-r from-transparent via-tier-primary-dark/90 to-signal-dark/70"
      />
      <span
        title={`Hop ${node.clusterIndex + 1}`}
        className="absolute -left-2.5 -top-2.5 flex h-6 w-6 items-center justify-center rounded-full border-[1.5px] border-tier-primary-dark/65 bg-[#0B0D13] font-mono text-[11px] font-bold text-tier-primary-dark shadow-[0_0_0_3px_#06070A,0_0_14px_rgba(45,212,191,0.3)]"
      >
        {node.clusterIndex + 1}
      </span>

      <div className="flex flex-col justify-between gap-1">
        <div className="flex items-center justify-between gap-2">
          <span className="rounded-md border border-tier-primary-dark/25 bg-tier-primary-dark/12 px-1.5 py-0.5 font-mono text-[9.5px] font-bold tracking-[0.06em] text-tier-primary-dark">
            INQUIRY
          </span>
          <button
            type="button"
            title="Branch a follow-up search from this inquiry"
            onMouseDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              handleCustomBranchFromNode(node);
            }}
            className="inline-flex items-center gap-1 rounded-[7px] border border-white/[0.12] bg-white/[0.04] px-2 py-0.5 font-mono text-[10px] text-ink-300 transition hover:border-tier-primary-dark/50 hover:bg-tier-primary-dark/12 hover:text-white"
          >
            <GitBranch className="h-2.5 w-2.5" />
            Branch
          </button>
        </div>

        <p className="mt-0.5 line-clamp-2 text-[14.5px] font-bold leading-snug tracking-[-0.015em] text-white">
          {node.label}
        </p>
        <p className="font-mono text-[10px] tabular-nums text-[#8E95A4]">
          {node.sublabel}
        </p>

        {node.worthPulling && node.worthPulling.length > 0 && (
          <div className="mt-2 border-t border-white/[0.08] pt-2">
            <span className="mb-1.5 block font-mono text-[8.5px] font-semibold uppercase tracking-[0.1em] text-ink-500">
              Worth pulling
            </span>
            <div className="flex flex-wrap gap-1">
              {node.worthPulling.map((chip) => (
                <button
                  key={chip.id}
                  type="button"
                  title={`${chip.title}. Filter in Files.`}
                  onMouseDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    onPullChip?.(node.stepId, chip);
                  }}
                  className={`rounded-full border border-white/[0.11] bg-white/[0.045] px-2 py-0.5 text-[10px] font-medium text-ink-200 transition hover:border-tier-primary-dark/50 hover:bg-tier-primary-dark/15 hover:text-white ${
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
    </div>
  );
}
