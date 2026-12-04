'use client';

import type { Dispatch, SetStateAction } from 'react';
import { ExternalLink, Focus, GitBranch, X } from 'lucide-react';
import { DossierTab } from './DossierDrawer';
import { sanitizeExternalUrl } from '@/lib/security';
import type { BoardNode } from '@/types/search';
import type { MobileViewTab } from './MobileTabBar';

export interface MobileCardPreviewProps {
  selectedNode: BoardNode | null;
  isPaper: boolean;
  setSelectedNodeId: Dispatch<SetStateAction<string | null>>;
  setDossierTab: Dispatch<SetStateAction<DossierTab>>;
  setMobileTab: Dispatch<SetStateAction<MobileViewTab>>;
  setIsolatedBranchId: Dispatch<SetStateAction<string | null>>;
  isolatedBranchId: string | null;
  handleBranchFromNode: (node: BoardNode) => void;
}

export function MobileCardPreview({
  selectedNode,
  isPaper,
  setSelectedNodeId,
  setDossierTab,
  setMobileTab,
  setIsolatedBranchId,
  isolatedBranchId,
  handleBranchFromNode,
}: MobileCardPreviewProps) {
  return (
    <>
      {selectedNode && (
        <div
          className={`md:hidden fixed inset-x-0 bottom-16 z-20 border-t px-3.5 py-2.5 shadow-2xl ${
            isPaper
              ? 'border-stone-300 bg-white text-zinc-900'
              : 'border-hairline bg-slatecard text-zinc-100'
          }`}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <span
                  className={`rounded border px-1.5 py-0.5 font-mono text-[9px] uppercase font-semibold ${
                    isPaper
                      ? 'border-stone-300 bg-stone-100 text-amber-800'
                      : 'border-amberlink/40 bg-obsidian text-amberlink'
                  }`}
                >
                  {selectedNode.type}
                </span>
                {selectedNode.sublabel && (
                  <span
                    className={`truncate font-mono text-[10px] ${
                      isPaper ? 'text-zinc-600' : 'text-zinc-400'
                    }`}
                  >
                    {selectedNode.sublabel}
                  </span>
                )}
              </div>
              <p className="mt-1 truncate text-xs font-semibold">
                {selectedNode.label}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setSelectedNodeId(null)}
              aria-label="Close card preview"
              className={`rounded-lg border p-1 ${
                isPaper
                  ? 'border-stone-300 bg-stone-100 text-zinc-600'
                  : 'border-hairline bg-obsidian text-zinc-400'
              }`}
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="mt-2 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                const nextTab: DossierTab =
                  selectedNode.type === 'inquiry' ? 'brief' : 'card';
                setDossierTab(nextTab);
                setMobileTab(nextTab);
              }}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-amberlink px-3 py-2 text-xs font-semibold text-obsidian"
            >
              {selectedNode.type === 'inquiry' ? 'View Brief' : 'Inspect Details'}
            </button>

            <button
              type="button"
              onClick={() =>
                setIsolatedBranchId((cur) =>
                  cur === selectedNode.id ? null : selectedNode.id,
                )
              }
              className={`inline-flex items-center gap-1 rounded-xl border px-3 py-2 text-xs font-medium ${
                isolatedBranchId === selectedNode.id
                  ? 'border-tealrecord bg-tealrecord/20 text-tealrecord'
                  : isPaper
                    ? 'border-stone-300 bg-stone-100 text-zinc-800'
                    : 'border-hairline bg-obsidian text-tealrecord'
              }`}
            >
              <Focus className="h-3.5 w-3.5" />
              {isolatedBranchId === selectedNode.id ? 'Exit Focus' : 'Focus'}
            </button>

            {sanitizeExternalUrl(selectedNode.record?.url) && (
              <a
                href={sanitizeExternalUrl(selectedNode.record?.url)}
                target="_blank"
                rel="noopener noreferrer"
                className={`inline-flex items-center gap-1 rounded-xl border px-3 py-2 text-xs font-medium ${
                  isPaper
                    ? 'border-stone-300 bg-stone-100 text-zinc-800'
                    : 'border-hairline bg-obsidian text-zinc-100'
                }`}
              >
                Open
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            )}

            <button
              type="button"
              onClick={() => handleBranchFromNode(selectedNode)}
              className={`inline-flex items-center gap-1 rounded-xl border px-3 py-2 text-xs font-medium ${
                isPaper
                  ? 'border-teal-600/40 bg-teal-50 text-teal-900'
                  : 'border-tealrecord/50 bg-obsidian text-tealrecord'
              }`}
            >
              <GitBranch className="h-3.5 w-3.5" />
              Branch
            </button>
          </div>
        </div>
      )}

      {!selectedNode && (
        isolatedBranchId ? (
          <button
            type="button"
            onClick={() => setIsolatedBranchId(null)}
            className={`md:hidden fixed bottom-[76px] left-1/2 z-20 -translate-x-1/2 inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-3.5 py-1.5 font-mono text-[11px] font-semibold shadow-lg ${
              isPaper
                ? 'border-teal-600/50 bg-teal-50 text-teal-900'
                : 'border-tealrecord bg-slatecard text-tealrecord'
            }`}
          >
            <Focus className="h-3.5 w-3.5" />
            Focused branch · Show all ×
          </button>
        ) : (
          <div
            className={`md:hidden pointer-events-none fixed bottom-[76px] left-1/2 z-20 -translate-x-1/2 whitespace-nowrap rounded-full border px-3 py-1 font-mono text-[10px] shadow-lg ${
              isPaper
                ? 'border-stone-300 bg-white text-zinc-700'
                : 'border-hairline bg-slatecard text-zinc-300'
            }`}
          >
            Tap a card to inspect · Pinch to zoom
          </div>
        )
      )}
    </>
  );
}
