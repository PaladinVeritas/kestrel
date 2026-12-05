'use client';

import type { Dispatch, SetStateAction } from 'react';
import { AlertTriangle, Link2, X } from 'lucide-react';
import type { TrailStep } from '@/types/search';

export interface LinkModeBannerProps {
  trail: TrailStep[];
  linkSourceId: string | null;
  setLinkMode: Dispatch<SetStateAction<boolean>>;
  setLinkSourceId: Dispatch<SetStateAction<string | null>>;
  errorMsg: string;
  isHeroState: boolean;
  setErrorMsg: Dispatch<SetStateAction<string>>;
}

export function LinkModeBanner({
  trail,
  linkSourceId,
  setLinkMode,
  setLinkSourceId,
  errorMsg,
  isHeroState,
  setErrorMsg,
}: LinkModeBannerProps) {
  return (
    <>
      {(
        <div
          className={`pointer-events-none absolute left-1/2 ${
            trail.length > 1 ? 'top-[140px]' : 'top-[104px]'
          } md:top-16 z-30 -translate-x-1/2`}
        >
          <div className="pointer-events-auto flex items-center gap-2 rounded-full border border-ink-200/60 bg-ink-900 md:bg-ink-900/95 px-4 py-1.5 text-xs text-ink-200 shadow-xl md:backdrop-blur-md">
            <Link2 className="h-3.5 w-3.5" />
            <span>
              {linkSourceId
                ? 'Now click a target card or note to complete link'
                : 'Click a source card or note to start linking'}
            </span>
            <button
              type="button"
              onClick={() => {
                setLinkMode(false);
                setLinkSourceId(null);
              }}
              className="ml-1 rounded p-0.5 text-ink-400 hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {errorMsg && !isHeroState && (
        <div className="pointer-events-auto absolute left-3 right-3 top-[104px] z-30 flex items-center gap-2 rounded-xl border border-danger-dark/50 bg-ink-900 px-3 py-2 text-xs text-ink-50 md:right-auto md:top-20 md:max-w-md">
          <AlertTriangle className="h-4 w-4 shrink-0 text-danger-dark" />
          <span>{errorMsg}</span>
          <button
            type="button"
            onClick={() => setErrorMsg('')}
            className="ml-auto text-danger-dark hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </>
  );
}
