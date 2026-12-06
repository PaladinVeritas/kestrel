'use client';

import type { BoardLayoutData } from '@/types/search';

export interface BoardZonesProps {
  boardLayout: BoardLayoutData;
  /** Open a hop's full lead list (Matrix/Timeline "+N" button). */
  onBrowseHop: (stepId: string) => void;
  /** Focused card: its Matrix row/column and Timeline dots light up, the rest fade. */
  focusId: string | null;
}

export function BoardZones({
  boardLayout,
  onBrowseHop,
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
          className={`pointer-events-none absolute ${
            zone.ring ? '' : 'rounded-xl border border-card-line bg-ink-50/70'
          }`}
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

          {zone.title && !zone.ring && (
            <div className="flex items-center justify-between gap-2 border-b border-card-line px-3.5 py-2">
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
                      if (zone.stepId) onBrowseHop(zone.stepId);
                    }}
                    title="Open this hop's leads to place more of them"
                    className="pointer-events-auto rounded-full border border-card-line bg-card px-2 py-0.5 font-mono text-[10px] font-medium text-ink-600 hover:border-ink-400 hover:text-ink-950"
                  >
                    +{zone.hiddenRecordCount} more
                  </button>
                ) : null}
              </div>
            </div>
          )}

          {zone.ring && (
            <>
              <div
                style={{
                  left: zone.ring.cx - zone.ring.r,
                  top: zone.ring.cy - zone.ring.r,
                  width: zone.ring.r * 2,
                  height: zone.ring.r * 2,
                }}
                className="absolute rounded-full border border-dashed border-ink-300/75 bg-white/30"
              />
              {zone.title && (
                <div
                  style={{ left: zone.ring.cx, top: 8 }}
                  title={zone.ring.emptyTiersSummary}
                  className="pointer-events-auto absolute flex max-w-[92%] -translate-x-1/2 items-center gap-2 whitespace-nowrap rounded-full border border-ink-200/90 bg-white/90 px-3 py-1 shadow-[0_2px_8px_rgba(15,23,42,0.05)] backdrop-blur-sm"
                >
                  <span className="truncate text-[10.5px] font-bold uppercase tracking-[0.06em] text-ink-700">
                    {zone.title}
                  </span>
                  {zone.subtitle && (
                    <span className="shrink-0 font-mono text-[10px] text-ink-500">
                      {zone.subtitle}
                    </span>
                  )}
                </div>
              )}
            </>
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
