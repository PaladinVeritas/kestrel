'use client';

import type { BoardDensityMode, BoardLayoutData } from '@/types/search';
import type { DossierTab } from './DossierDrawer';

export interface BoardZonesProps {
  boardLayout: BoardLayoutData;
  isPaper: boolean;
  boardDensity: BoardDensityMode;
  handleChangeDensity: (nextDensity: BoardDensityMode) => void;
  openDossier: (tab: DossierTab) => void;
}

export function BoardZones({
  boardLayout,
  isPaper,
  boardDensity,
  handleChangeDensity,
  openDossier,
}: BoardZonesProps) {
  return (
    <>
      {/* Framing Case Zones / Chronological Era Columns */}
      {boardLayout.zones.map((zone) => (
        <div
          key={zone.id}
          style={{
            left: zone.x,
            top: zone.y,
            width: zone.width,
            height: zone.height,
          }}
          className={`pointer-events-none absolute rounded-2xl border ${
            isPaper
              ? 'border-stone-300 bg-white/40'
              : 'border-hairline/75 bg-slatecard/25'
          }`}
        >
          <div
            className={`flex items-center justify-between gap-2 border-b px-3.5 py-2 ${
              isPaper ? 'border-stone-200' : 'border-hairline/60'
            }`}
          >
            <span className="truncate font-mono text-[11px] font-semibold uppercase tracking-wider text-amberlink">
              {zone.title}
            </span>
            <div className="flex shrink-0 items-center gap-2">
              {zone.subtitle && (
                <span className="font-mono text-[10px] text-zinc-500">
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
                  className="pointer-events-auto rounded-full border border-amberlink/40 bg-amberlink/10 px-2 py-0.5 font-mono text-[10px] font-medium text-amberlink hover:bg-amberlink/20"
                >
                  +{zone.hiddenRecordCount} more
                </button>
              ) : null}
            </div>
          </div>
        </div>
      ))}
    </>
  );
}
