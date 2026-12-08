'use client';

import type { BoardLayoutData } from '@/types/search';

export interface BoardZonesProps {
  boardLayout: BoardLayoutData;
}

function splitHopTitle(title: string): { badge: string | null; query: string } {
  const sep = ' · ';
  const idx = title.indexOf(sep);
  if (idx > 0 && title.startsWith('HOP #')) {
    return {
      badge: title.slice(0, idx),
      query: title.slice(idx + sep.length),
    };
  }
  return { badge: null, query: title };
}

/** Renders concentric dark obsidian orbital rings and a dynamic outer-crown Hop pill. */
export function BoardZones({ boardLayout }: BoardZonesProps) {
  return (
    <>
      {boardLayout.zones.map((zone) => {
        const ring = zone.ring;
        const pad = 40;
        const maxR = ring ? Math.max(ring.r, ring.r2 ?? 0, ring.r3 ?? 0) : 0;
        const size = ring ? (maxR + pad) * 2 : 0;
        const mid = ring ? maxR + pad : 0;
        const { badge, query } = zone.title ? splitHopTitle(zone.title) : { badge: null, query: '' };
        const crownTitle = [zone.subtitle, ring?.emptyTiersSummary].filter(Boolean).join(' · ') || undefined;

        return (
          <div
            key={zone.id}
            style={{
              left: zone.x,
              top: zone.y,
              width: zone.width,
              height: zone.height,
            }}
            className="pointer-events-none absolute"
          >
            {ring && (
              <>
                <svg
                  style={{
                    left: ring.cx - mid,
                    top: ring.cy - mid,
                    width: size,
                    height: size,
                    overflow: 'visible',
                  }}
                  viewBox={`0 0 ${size} ${size}`}
                  className="pointer-events-none absolute"
                  aria-hidden="true"
                >
                  {/* Ring 1: Tier Icon Medallions */}
                  <circle
                    cx={mid}
                    cy={mid}
                    r={ring.r}
                    fill="none"
                    stroke="rgba(255, 255, 255, 0.08)"
                    strokeWidth={1}
                    strokeDasharray="3 5"
                  />
                  {/* Ring 2: Circular Source Orbs */}
                  {ring.r2 !== undefined && (
                    <circle
                      cx={mid}
                      cy={mid}
                      r={ring.r2}
                      fill="none"
                      stroke="rgba(255, 255, 255, 0.045)"
                      strokeWidth={1}
                    />
                  )}
                  {/* Ring 3: Concentric Lead Stars */}
                  {ring.r3 !== undefined && (
                    <circle
                      cx={mid}
                      cy={mid}
                      r={ring.r3}
                      fill="none"
                      stroke="rgba(255, 255, 255, 0.03)"
                      strokeWidth={1}
                      strokeDasharray="2 7"
                    />
                  )}
                </svg>

                {zone.title && (
                  <div
                    style={{ left: ring.cx, top: 8 }}
                    title={crownTitle}
                    className="pointer-events-auto absolute flex max-w-[92%] -translate-x-1/2 items-center gap-2 whitespace-nowrap rounded-full border border-white/[0.09] bg-[#0C0E14]/90 py-1 pl-1.5 pr-3.5 shadow-[0_8px_24px_rgba(0,0,0,0.48),inset_0_1px_0_rgba(255,255,255,0.05)] backdrop-blur-md"
                  >
                    {badge && (
                      <span className="shrink-0 rounded-full border border-tier-primary-dark/30 bg-tier-primary-dark/15 px-2 py-0.5 font-mono text-[9.5px] font-bold tracking-[0.08em] text-tier-primary-dark">
                        {badge}
                      </span>
                    )}
                    <span className="truncate text-[11px] font-bold uppercase tracking-[0.055em] text-ink-50">
                      {query}
                    </span>
                  </div>
                )}
              </>
            )}
          </div>
        );
      })}
    </>
  );
}
