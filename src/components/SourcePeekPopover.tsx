'use client';

import type { DragEvent } from 'react';
import { ArrowUpRight, Check, FileText, GripVertical, Plus, X } from 'lucide-react';
import type { CardRect } from '@/lib/board/connectorPath';
import { LEAD_DRAG_TYPE } from '@/lib/board/orbitLayout';
import type { ViewportState } from '@/lib/board/viewport';
import { sanitizeExternalUrl } from '@/lib/security';
import type { PodDirection, SearchRecord, SourceId } from '@/types/search';
import { SOURCE_ICON } from './boardIcons';

export interface SourcePeekRecordItem {
  record: SearchRecord;
  globalIndex: number;
}

export interface SourcePeekPopoverProps {
  stepId: string;
  sourceId?: SourceId;
  sourceName: string;
  tierColor: string;
  items: SourcePeekRecordItem[];
  podRect: CardRect;
  podDirection?: PodDirection;
  hubRect?: CardRect;
  placedLeadRects?: CardRect[];
  viewport: ViewportState;
  hostSize: { width: number; height: number };
  isLeadPlaced: (recordId: string) => boolean;
  onTogglePlace: (record: SearchRecord) => void;
  onPlaceTop: (count: number) => void;
  onOpenInDossier: () => void;
  onClose: () => void;
}

const POPOVER_W = 324;
const MARGIN = 16;
const GAP = 14;

export function SourcePeekPopover({
  stepId,
  sourceId,
  sourceName,
  tierColor,
  items,
  podRect,
  podDirection,
  hubRect,
  placedLeadRects = [],
  viewport,
  hostSize,
  isLeadPlaced,
  onTogglePlace,
  onPlaceTop,
  onOpenInDossier,
  onClose,
}: SourcePeekPopoverProps) {
  const width = Math.min(POPOVER_W, Math.max(248, hostSize.width - MARGIN * 2));
  const estHeight = Math.min(416, 98 + Math.max(1, items.length) * 74);

  const podLeft = podRect.x * viewport.zoom + viewport.x;
  const podRight = (podRect.x + podRect.width) * viewport.zoom + viewport.x;
  const podTop = podRect.y * viewport.zoom + viewport.y;
  const podBottom = (podRect.y + podRect.height) * viewport.zoom + viewport.y;
  const podCenterX = (podLeft + podRight) / 2;

  const hubCenterX = hubRect
    ? (hubRect.x + hubRect.width / 2) * viewport.zoom + viewport.x
    : podCenterX;

  const rightX = podRight + GAP;
  const leftX = podLeft - width - GAP;
  const maxX = Math.max(MARGIN, hostSize.width - width - MARGIN);
  const minTop = hostSize.height > 480 ? 64 : MARGIN;
  const bottomClearance = hostSize.height > 540 ? 136 : MARGIN;
  const maxTop = Math.max(minTop, hostSize.height - estHeight - bottomClearance);

  let rawLeft: number;
  let rawTop: number;

  if (podDirection === 'top') {
    rawLeft = podCenterX - width / 2;
    const aboveTop = podTop - estHeight - GAP;
    if (aboveTop >= minTop) {
      rawTop = aboveTop;
    } else {
      rawTop = Math.min(maxTop, podBottom + GAP);
    }
  } else if (podDirection === 'bottom') {
    rawLeft = podCenterX - width / 2;
    const belowTop = podBottom + GAP;
    if (belowTop <= maxTop) {
      rawTop = belowTop;
    } else {
      rawTop = Math.max(minTop, podTop - estHeight - GAP);
    }
  } else {
    let preferRight = true;
    if (podDirection === 'left') {
      preferRight = false;
    } else if (podDirection === 'right') {
      preferRight = true;
    } else if (podCenterX < hubCenterX - 20) {
      preferRight = false;
    } else if (podCenterX > hubCenterX + 20) {
      preferRight = true;
    } else if (placedLeadRects.length > 0) {
      const avgLeadCenterX =
        placedLeadRects.reduce(
          (sum, r) => sum + (r.x + r.width / 2) * viewport.zoom + viewport.x,
          0,
        ) / placedLeadRects.length;
      preferRight = avgLeadCenterX < podCenterX;
    } else {
      preferRight = hostSize.width - podRight >= podLeft;
    }

    const rightFits = rightX <= maxX;
    const leftFits = leftX >= MARGIN;
    rawLeft = preferRight ? rightX : leftX;
    if (preferRight && !rightFits && leftFits) rawLeft = leftX;
    else if (!preferRight && !leftFits && rightFits) rawLeft = rightX;
    rawTop = podTop - 16;
  }

  const left = Math.round(Math.min(Math.max(MARGIN, rawLeft), maxX));
  const top = Math.round(Math.min(Math.max(minTop, rawTop), maxTop));

  const unplacedCount = items.filter(({ record }) => !isLeadPlaced(record.id)).length;
  const HeaderIcon = sourceId ? SOURCE_ICON[sourceId] ?? FileText : FileText;

  const handleDragStart = (rec: SearchRecord, e: DragEvent) => {
    e.stopPropagation();
    e.dataTransfer.setData(
      LEAD_DRAG_TYPE,
      JSON.stringify({ stepId, recordId: rec.id }),
    );
    e.dataTransfer.effectAllowed = 'copy';
  };

  return (
    <div
      role="dialog"
      aria-label={`${sourceName} leads`}
      data-scrollable="true"
      onMouseDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      onTouchStart={(e) => e.stopPropagation()}
      style={{
        left,
        top,
        width,
        borderColor: `${tierColor}55`,
        boxShadow: `0 24px 60px rgba(0, 0, 0, 0.72), 0 0 0 1px ${tierColor}18, inset 0 1px 0 rgba(255, 255, 255, 0.06)`,
      }}
      className="animate-ghost-in pointer-events-auto absolute z-40 overflow-hidden rounded-2xl border bg-[#0D1017]/[0.96] text-ink-100 backdrop-blur-xl"
    >
      {/* Top tier accent hairline */}
      <div style={{ backgroundColor: tierColor }} className="h-[2px] w-full" />

      {/* Header */}
      <div
        style={{
          background: `linear-gradient(180deg, ${tierColor}18, rgba(13, 16, 23, 0))`,
        }}
        className="flex items-center justify-between gap-2 border-b border-white/[0.08] px-3 py-2.5"
      >
        <div className="flex min-w-0 items-center gap-2">
          <span style={{ color: tierColor }} className="shrink-0">
            <HeaderIcon className="h-3.5 w-3.5" strokeWidth={2} />
          </span>
          <span className="truncate text-xs font-bold text-white" title={sourceName}>
            {sourceName}
          </span>
          <span
            style={{
              backgroundColor: `${tierColor}22`,
              color: tierColor,
            }}
            className="shrink-0 whitespace-nowrap rounded-full px-1.5 py-0.5 font-mono text-[10px] font-semibold tabular-nums"
          >
            {items.length} lead{items.length === 1 ? '' : 's'}
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {unplacedCount >= 2 && (
            <button
              type="button"
              onClick={() => onPlaceTop(Math.min(3, unplacedCount))}
              style={{
                borderColor: `${tierColor}55`,
                backgroundColor: `${tierColor}18`,
                color: tierColor,
              }}
              className="whitespace-nowrap rounded-lg border px-2 py-0.5 font-mono text-[10px] font-semibold transition hover:brightness-110"
            >
              Place top {Math.min(3, unplacedCount)}
            </button>
          )}
          <button
            type="button"
            aria-label="Close source preview"
            onClick={onClose}
            className="rounded-lg p-1 text-[#8E95A4] transition-colors hover:bg-white/[0.08] hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Scrollable Ranked Lead List */}
      <div
        data-scrollable="true"
        className="max-h-[320px] space-y-1.5 overflow-y-auto p-2"
      >
        {items.map(({ record, globalIndex }) => {
          const placed = isLeadPlaced(record.id);
          const safeHref = sanitizeExternalUrl(record.url);
          const dateSnippet = [
            record.date ? record.date.slice(0, 10) : '',
            record.snippet?.trim() || '',
          ]
            .filter(Boolean)
            .join(' · ');

          return (
            <div
              key={record.id}
              draggable
              onDragStart={(e) => handleDragStart(record, e)}
              style={
                placed
                  ? {
                      borderColor: `${tierColor}55`,
                      backgroundColor: `${tierColor}12`,
                    }
                  : undefined
              }
              className={`group flex cursor-grab items-start justify-between gap-2 rounded-xl border p-2 transition-colors active:cursor-grabbing ${
                placed
                  ? ''
                  : 'border-white/[0.08] bg-white/[0.025] hover:border-white/[0.16] hover:bg-white/[0.05]'
              }`}
            >
              <div className="flex min-w-0 flex-1 items-start gap-1">
                <span
                  title="Drag onto board"
                  className="mt-0.5 shrink-0 text-ink-600 group-hover:text-ink-400"
                >
                  <GripVertical className="h-3.5 w-3.5" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-start gap-1">
                    <p className="line-clamp-2 text-[11px] font-semibold leading-snug text-ink-50">
                      <span className="mr-1 font-mono text-[10px] font-semibold text-[#8E95A4]">
                        [{globalIndex}]
                      </span>
                      {record.title}
                    </p>
                  </div>
                  {dateSnippet && (
                    <p className="mt-0.5 line-clamp-1 text-[10px] leading-tight text-[#8E95A4]">
                      {dateSnippet}
                    </p>
                  )}
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-1 pt-0.5">
                {safeHref && (
                  <a
                    href={safeHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    title="Open source URL"
                    onMouseDown={(e) => e.stopPropagation()}
                    onClick={(e) => e.stopPropagation()}
                    className="rounded-md p-1 text-[#8E95A4] transition-colors hover:bg-white/[0.08] hover:text-white"
                  >
                    <ArrowUpRight className="h-3 w-3" />
                  </a>
                )}
                <button
                  type="button"
                  onMouseDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    onTogglePlace(record);
                  }}
                  style={
                    placed
                      ? {
                          backgroundColor: tierColor,
                          borderColor: tierColor,
                        }
                      : undefined
                  }
                  className={`inline-flex items-center gap-0.5 whitespace-nowrap rounded-lg border px-2 py-1 font-mono text-[10px] transition ${
                    placed
                      ? 'font-bold text-[#06070A] shadow-sm hover:brightness-110'
                      : 'border-white/[0.14] bg-white/[0.05] font-semibold text-ink-100 hover:border-white/30 hover:bg-white/[0.1]'
                  }`}
                >
                  {placed ? (
                    <>
                      Placed <Check className="h-3 w-3" />
                    </>
                  ) : (
                    <>
                      <Plus className="h-3 w-3" /> Place
                    </>
                  )}
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Footer */}
      <div className="flex items-center justify-between gap-2 border-t border-white/[0.08] bg-white/[0.02] px-3 py-2">
        <span className="font-mono text-[9.5px] text-ink-500">
          Drag any row onto board
        </span>
        <button
          type="button"
          onClick={onOpenInDossier}
          style={{ color: tierColor }}
          className="text-[10.5px] font-semibold hover:underline"
        >
          Open in Files →
        </button>
      </div>
    </div>
  );
}
