'use client';

import type { Dispatch, SetStateAction } from 'react';
import type { BoardDensityMode, BoardLayoutData } from '@/types/search';
import type { DossierTab } from './DossierDrawer';

export interface BoardZonesProps {
  boardLayout: BoardLayoutData;
  boardDensity: BoardDensityMode;
  handleChangeDensity: (nextDensity: BoardDensityMode) => void;
  openDossier: (tab: DossierTab) => void;
  collapsedSources: Set<string>;
  setCollapsedSources: Dispatch<SetStateAction<Set<string>>>;
  /** Focused card: its Matrix row/column and Timeline dots light up, the rest fade. */
  focusId: string | null;
}

export function BoardZones({
  boardLayout,
  boardDensity,
  handleChangeDensity,
  openDossier,
  collapsedSources,
  setCollapsedSources,
  focusId,
}: BoardZonesProps) {
  const focusOnGrid =
    focusId !== null &&
    boardLayout.zones.some((z) =>
      z.cells?.some((c) => c.entityId === focusId || c.recordId === focusId),
    );
  return (
    <>
      {/* Hop zones, Matrix bands, Timeline axis and lanes */}
      {boardLayout.zones.map((zone) => (
        <div
          key={zone.id}
          style={{
            left: zone.x,
            top: zone.y,
            width: zone.width,
            height: zone.height,
          }}
          className={`pointer-events-none absolute rounded-xl border border-card-line bg-ink-50/70`}
        >
          {zone.rows?.map((row, i) => (
            <div
              key={row.recordId}
              style={{ top: row.y, height: row.height }}
              className={`absolute inset-x-2 rounded-md ${
                focusId === row.recordId
                  ? 'bg-accent/10'
                  : i % 2 === 1
                    ? 'bg-ink-100/60'
                    : ''
              }`}
            />
          ))}
          {zone.columns?.map((col) => (
            <div
              key={col.entityId}
              style={{ left: col.x, top: zone.rows?.[0]?.y ?? 0, bottom: 12 }}
              className={`absolute ${
                focusId === col.entityId ? 'w-0.5 bg-accent/50' : 'w-px bg-ink-200'
              }`}
            />
          ))}
          {zone.cells?.map((cell) => {
            const lit = cell.entityId === focusId || cell.recordId === focusId;
            return (
              <span
                key={`${cell.entityId}:${cell.recordId}`}
                style={{ left: cell.x - 4, top: cell.y - 4, backgroundColor: cell.color }}
                className={`absolute h-2 w-2 rounded-full transition-opacity ${
                  !focusOnGrid || lit ? 'opacity-100' : 'opacity-20'
                } ${lit ? 'ring-2 ring-accent/40' : ''}`}
              />
            );
          })}

          {zone.title && (
          <div
            className={`flex items-center justify-between gap-2 border-b px-3.5 py-2 border-card-line`}
          >
            <span className="truncate font-mono text-[11px] font-semibold uppercase tracking-wider text-ink-600">
              {zone.title}
            </span>
            <div className="flex shrink-0 items-center gap-2">
              {zone.subtitle && (
                <span className="font-mono text-[10px] text-ink-500">
                  {zone.subtitle}
                </span>
              )}
              {zone.hiddenRecordCount && zone.hiddenRecordCount > 0 ? (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    if (boardDensity === 'compact') {
                      handleChangeDensity('expanded');
                    } else {
                      openDossier('evidence');
                    }
                  }}
                  title={
                    boardDensity === 'compact'
                      ? 'Expand board to show up to 16 leads per hop'
                      : 'Browse all leads in Dossier drawer'
                  }
                  className="pointer-events-auto rounded-full border border-card-line bg-card px-2 py-0.5 font-mono text-[10px] font-medium text-ink-600 hover:border-ink-400 hover:text-ink-950"
                >
                  +{zone.hiddenRecordCount} more
                </button>
              ) : null}
            </div>
          </div>
          )}

          {/* Threads has no source cards: hide or show a source's leads here. */}
          {zone.sources && zone.sources.length > 0 && (
            <div className="flex flex-wrap gap-1.5 px-3.5 pt-2">
              {zone.sources.map((src) => {
                const hidden = collapsedSources.has(src.key);
                return (
                  <button
                    key={src.key}
                    type="button"
                    title={hidden ? `Show ${src.name} leads` : `Hide ${src.name} leads`}
                    aria-pressed={!hidden}
                    onClick={(e) => {
                      e.stopPropagation();
                      setCollapsedSources((prev) => {
                        const next = new Set(prev);
                        if (next.has(src.key)) next.delete(src.key);
                        else next.add(src.key);
                        return next;
                      });
                    }}
                    className={`pointer-events-auto inline-flex items-center gap-1 rounded-full border border-card-line bg-card px-2 py-0.5 font-mono text-[10px] hover:border-ink-400 ${
                      hidden ? 'text-ink-400 line-through' : 'text-ink-700'
                    }`}
                  >
                    <span
                      style={{ backgroundColor: src.color }}
                      className={`h-1.5 w-1.5 rounded-full ${hidden ? 'opacity-40' : ''}`}
                    />
                    {src.name} · {src.count}
                  </button>
                );
              })}
            </div>
          )}

          {zone.labels?.map((label) => (
            <span
              key={`${label.x}:${label.y}`}
              style={{ left: label.x, top: label.y }}
              className="absolute font-mono text-[10px] font-semibold uppercase tracking-wider text-ink-500"
            >
              {label.text}
            </span>
          ))}
        </div>
      ))}
    </>
  );
}
