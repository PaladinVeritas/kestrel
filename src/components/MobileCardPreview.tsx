'use client';

import type { Dispatch, SetStateAction } from 'react';
import { ExternalLink, Focus, GitBranch, X } from 'lucide-react';
import { DossierTab } from './DossierDrawer';
import { sanitizeExternalUrl } from '@/lib/security';
import type { BoardNode } from '@/types/search';
import type { MobileViewTab } from './MobileTabBar';

export interface MobileCardPreviewProps {
  selectedNode: BoardNode | null;
  setSelectedNodeId: Dispatch<SetStateAction<string | null>>;
  setDossierTab: Dispatch<SetStateAction<DossierTab>>;
  setMobileTab: Dispatch<SetStateAction<MobileViewTab>>;
  setIsolatedBranchId: Dispatch<SetStateAction<string | null>>;
  isolatedBranchId: string | null;
  handleBranchFromNode: (node: BoardNode) => void;
}

export function MobileCardPreview({
  selectedNode,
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
          className={`md:hidden fixed inset-x-0 bottom-16 z-20 border-t px-3.5 py-2.5 shadow-2xl border-ink-line bg-ink-900 text-ink-100`}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <span
                  className={`rounded border px-1.5 py-0.5 font-mono text-[9px] uppercase font-semibold border-ink-50/40 bg-ink-950 text-ink-50`}
                >
                  {selectedNode.type}
                </span>
                {selectedNode.sublabel && (
                  <span
                    className={`truncate font-mono text-[10px] text-ink-400`}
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
              className={`rounded-lg border p-1 border-ink-line bg-ink-950 text-ink-400`}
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
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-tier-primary-dark to-ok-dark px-3 py-2 text-xs font-semibold text-ink-950"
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
                  ? 'border-ink-200 bg-ink-200/20 text-ink-200'
                  : 'border-ink-line bg-ink-950 text-ink-200'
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
                className={`inline-flex items-center gap-1 rounded-xl border px-3 py-2 text-xs font-medium border-ink-line bg-ink-950 text-ink-100`}
              >
                Open
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            )}

            <button
              type="button"
              onClick={() => handleBranchFromNode(selectedNode)}
              className={`inline-flex items-center gap-1 rounded-xl border px-3 py-2 text-xs font-medium border-ink-200/50 bg-ink-950 text-ink-200`}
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
            className={`md:hidden fixed bottom-[76px] left-1/2 z-20 -translate-x-1/2 inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-3.5 py-1.5 font-mono text-[11px] font-semibold shadow-lg border-ink-200 bg-ink-900 text-ink-200`}
          >
            <Focus className="h-3.5 w-3.5" />
            Focused branch · Show all ×
          </button>
        ) : (
          <div
            className={`md:hidden pointer-events-none fixed bottom-[76px] left-1/2 z-20 -translate-x-1/2 whitespace-nowrap rounded-full border px-3 py-1 font-mono text-[10px] shadow-lg border-ink-line bg-ink-900 text-ink-300`}
          >
            Tap a card to inspect · Pinch to zoom
          </div>
        )
      )}
    </>
  );
}
