'use client';

import type { DragEvent } from 'react';
import { ArrowUpRight, Check, GripVertical, Plus, X } from 'lucide-react';
import type { CardRect } from '@/lib/board/connectorPath';
import { LEAD_DRAG_TYPE } from '@/lib/board/orbitLayout';
import type { ViewportState } from '@/lib/board/viewport';
import { sanitizeExternalUrl } from '@/lib/security';
import type { SearchRecord } from '@/types/search';

export interface SourcePeekRecordItem {
  record: SearchRecord;
  globalIndex: number;
}

export interface SourcePeekPopoverProps {
  stepId: string;
  sourceName: string;
  tierColor: string;
  items: SourcePeekRecordItem[];
  podRect: CardRect;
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

const POPOVER_W = 320;
const MARGIN = 16;
const GAP = 12;

export function SourcePeekPopover({
  stepId,
  sourceName,
  tierColor,
  items,
  podRect,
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
  const width = Math.min(POPOVER_W, Math.max(240, hostSize.width - MARGIN * 2));
  const estHeight = Math.min(416, 92 + Math.max(1, items.length) * 74);

  const podLeft = podRect.x * viewport.zoom + viewport.x;
  const podRight = (podRect.x + podRect.width) * viewport.zoom + viewport.x;
  const podTop = podRect.y * viewport.zoom + viewport.y;
  const podCenterX = (podLeft + podRight) / 2;

  const hubCenterX = hubRect
    ? (hubRect.x + hubRect.width / 2) * viewport.zoom + viewport.x
    : podCenterX;

  const rightX = podRight + GAP;
  const leftX = podLeft - width - GAP;
  const maxX = Math.max(MARGIN, hostSize.width - width - MARGIN);
  const rightFits = rightX <= maxX;
  const leftFits = leftX >= MARGIN;

  // Choose left or right side opposite placed leads / Inquiry Hub center.
  let preferRight = true;
  if (podCenterX < hubCenterX - 20) {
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

  let rawLeft = preferRight ? rightX : leftX;
  if (preferRight && !rightFits && leftFits) rawLeft = leftX;
  else if (!preferRight && !leftFits && rightFits) rawLeft = rightX;

  const left = Math.round(Math.min(Math.max(MARGIN, rawLeft), maxX));
  const minTop = hostSize.height > 480 ? 64 : MARGIN;
  const maxTop = Math.max(minTop, hostSize.height - estHeight - MARGIN);
  const top = Math.round(Math.min(Math.max(minTop, podTop - 4), maxTop));

  const unplacedCount = items.filter(({ record }) => !isLeadPlaced(record.id)).length;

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
        borderColor: `${tierColor}59`,
        boxShadow: `0 18px 46px rgba(15, 23, 42, 0.16), 0 0 0 1px ${tierColor}18`,
      }}
      className="animate-ghost-in pointer-events-auto absolute z-40 overflow-hidden rounded-2xl border bg-white/[0.98] text-ink-900 backdrop-blur-md"
    >
      {/* Header */}
      <div
        style={{
          background: `linear-gradient(180deg, ${tierColor}10, rgba(255, 255, 255, 0))`,
        }}
        className="flex items-center justify-between gap-2 border-b border-ink-200/80 px-3 py-2.5"
      >
        <div className="flex min-w-0 items-center gap-1.5">
          <span
            style={{ backgroundColor: tierColor }}
            className="h-2.5 w-2.5 shrink-0 rounded-full"
          />
          <span className="truncate text-xs font-bold text-ink-950" title={sourceName}>
            {sourceName}
          </span>
          <span
            style={{
              backgroundColor: `${tierColor}1A`,
              color: tierColor,
            }}
            className="shrink-0 whitespace-nowrap rounded-full px-1.5 py-0.5 font-mono text-[10px] font-semibold"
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
                backgroundColor: `${tierColor}12`,
                color: tierColor,
              }}
              className="whitespace-nowrap rounded-lg border px-2 py-0.5 font-mono text-[10px] font-semibold transition hover:opacity-90"
            >
              Place top {Math.min(3, unplacedCount)}
            </button>
          )}
          <button
            type="button"
            aria-label="Close source preview"
            onClick={onClose}
            className="rounded-lg p-1 text-ink-500 transition-colors hover:bg-ink-100 hover:text-ink-950"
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
                      borderColor: `${tierColor}66`,
                      backgroundColor: `${tierColor}08`,
                    }
                  : undefined
              }
              className={`group flex cursor-grab items-start justify-between gap-2 rounded-xl border p-2 transition-colors active:cursor-grabbing ${
                placed
                  ? ''
                  : 'border-ink-200/80 bg-white hover:border-ink-300 hover:bg-ink-50/60'
              }`}
            >
              <div className="flex min-w-0 flex-1 items-start gap-1">
                <span
                  title="Drag onto board"
                  className="mt-0.5 shrink-0 text-ink-300 group-hover:text-ink-500"
                >
                  <GripVertical className="h-3.5 w-3.5" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-start gap-1">
                    <p className="line-clamp-2 text-[11px] font-semibold leading-snug text-ink-900">
                      <span className="mr-1 font-mono text-[10px] font-semibold text-ink-500">
                        [{globalIndex}]
                      </span>
                      {record.title}
                    </p>
                  </div>
                  {dateSnippet && (
                    <p className="mt-0.5 line-clamp-1 text-[10px] leading-tight text-ink-500">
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
                    className="rounded-md p-1 text-ink-400 transition-colors hover:bg-ink-100 hover:text-ink-900"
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
                  className={`inline-flex items-center gap-0.5 whitespace-nowrap rounded-lg border px-2 py-1 font-mono text-[10px] font-semibold transition ${
                    placed
                      ? 'text-white shadow-sm hover:opacity-90'
                      : 'border-ink-300 bg-ink-50 text-ink-800 hover:border-ink-500 hover:bg-white'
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
      <div className="flex items-center justify-between gap-2 border-t border-ink-200/80 bg-ink-50 px-3 py-2">
        <span className="font-mono text-[9.5px] text-ink-500">
          Drag any row onto board
        </span>
        <button
          type="button"
          onClick={onOpenInDossier}
          style={{ color: tierColor }}
          className="text-[10.5px] font-semibold hover:underline"
        >
          Open in Dossier →
        </button>
      </div>
    </div>
  );
}
