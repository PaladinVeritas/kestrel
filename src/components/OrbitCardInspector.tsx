'use client';

import React from 'react';
import type {
  BoardNode,
  BridgeEntity,
  SearchLens,
  SearchRecord,
  TrailStep,
} from '@/types/search';
import type { LeadHint } from '@/lib/board/leadHints';
import { LeadDetailContent } from './LeadDetailContent';

export interface OrbitCardInspectorProps {
  node: BoardNode | null;
  step: TrailStep | null;
  isPlaced: boolean;
  pinnedIds: Set<string>;
  copiedId: string | null;
  leadHints: LeadHint[];
  isHintLinked: (hint: LeadHint) => boolean;
  onAcceptHint: (hint: LeadHint) => void;
  onTogglePlace?: () => void;
  onLocate?: () => void;
  onCopyCitation: (rec: SearchRecord) => void;
  onTogglePinRecord: (rec: SearchRecord) => void;
  onTogglePinEntity: (ent: BridgeEntity) => void;
  onBranchSearch: (
    query: string,
    lens?: SearchLens,
    opts?: {
      parentStepId?: string;
      spawnedFromNodeId?: string;
      spawnedFromLabel?: string;
      trailLabel?: string;
    },
  ) => void;
  onFilterEntityInFiles: (ent: BridgeEntity) => void;
  onClose: () => void;
}

/**
 * Lightweight floating card inspector on Orbit. Only opens when the user explicitly
 * inspects a placed record or entity card, sharing LeadDetailContent with WorkspaceSheet.
 */
export function OrbitCardInspector({
  node,
  step,
  isPlaced,
  pinnedIds,
  copiedId,
  leadHints,
  isHintLinked,
  onAcceptHint,
  onTogglePlace,
  onLocate,
  onCopyCitation,
  onTogglePinRecord,
  onTogglePinEntity,
  onBranchSearch,
  onFilterEntityInFiles,
  onClose,
}: OrbitCardInspectorProps) {
  if (!node || (node.type !== 'record' && node.type !== 'entity')) return null;

  const isPinned =
    node.type === 'record' && node.record
      ? pinnedIds.has(node.record.id)
      : node.type === 'entity' && node.entity
        ? pinnedIds.has(node.entity.id)
        : false;
  const isCopied = Boolean(node.record && copiedId === node.record.id);

  return (
    <aside
      data-scrollable="true"
      aria-label="Card Inspector"
      onMouseDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      className="animate-fade-up pointer-events-auto fixed right-3 top-3 z-30 max-h-[calc(100dvh-96px)] w-[336px] max-w-[calc(100vw-24px)] overflow-y-auto rounded-2xl border border-ink-800 bg-ink-900/[0.97] p-4 text-ink-100 shadow-2xl backdrop-blur-xl"
    >
      <LeadDetailContent
        compact
        record={node.record ?? null}
        recordIndex={node.recordIndex}
        entity={node.entity ?? null}
        step={step}
        nodeId={node.id}
        isPlaced={isPlaced}
        isPinned={isPinned}
        isCopied={isCopied}
        leadHints={leadHints}
        isHintLinked={isHintLinked}
        onAcceptHint={onAcceptHint}
        onTogglePlace={onTogglePlace}
        onLocate={onLocate}
        onCopyCitation={onCopyCitation}
        onTogglePinRecord={onTogglePinRecord}
        onTogglePinEntity={onTogglePinEntity}
        onBranchSearch={onBranchSearch}
        onSelectEntityFilter={onFilterEntityInFiles}
        onClose={onClose}
      />
    </aside>
  );
}
