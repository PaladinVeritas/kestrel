'use client';

import React, { useMemo, useState } from 'react';
import { ExternalLink, Search, X } from 'lucide-react';
import type { DeepLink, InvestigationResponse, WorkspaceModeId } from '@/types/search';
import { WORKSPACE_MODES } from '@/lib/modes';
import { sanitizeExternalUrl } from '@/lib/security';

const VAULT_GROUP_ORDER: DeepLink['category'][] = [
  'osint',
  'foia',
  'legal',
  'esoteric',
  'archive',
];

const VAULT_GROUP_LABELS: Record<DeepLink['category'], string> = {
  osint: 'OSINT, People & Registries',
  esoteric: 'Esoteric & Sacred Texts',
  foia: 'FOIA, Intelligence & Leaks',
  legal: 'Court Dockets & Legal',
  archive: 'Community, Video & Web Archives',
};

export interface SheetVaultsPanelProps {
  response: InvestigationResponse;
  workspaceMode: WorkspaceModeId;
}

export function SheetVaultsPanel({
  response,
  workspaceMode,
}: SheetVaultsPanelProps) {
  const [query, setQuery] = useState('');

  const filteredLinks = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return response.deepLinks;
    return response.deepLinks.filter(
      (l) =>
        l.name.toLowerCase().includes(q) ||
        l.description.toLowerCase().includes(q) ||
        l.category.toLowerCase().includes(q),
    );
  }, [response.deepLinks, query]);

  const order = WORKSPACE_MODES[workspaceMode]?.vaultOrder ?? VAULT_GROUP_ORDER;

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-ink-800/80 px-4 py-2.5">
        <div className="relative min-w-[180px] flex-1 max-w-sm">
          <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-ink-500" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter deep vaults..."
            className="w-full rounded-lg border border-ink-800 bg-ink-950 py-1.5 pl-8 pr-7 text-xs text-ink-100 placeholder:text-ink-500 focus:border-accent/60 focus:outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="absolute right-2 top-1.5 text-ink-500 hover:text-ink-200"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
        <span className="font-mono text-[10.5px] text-ink-400">
          Pre-loaded for{' '}
          <span className="text-ink-100">{response.queryPlan.coreQuery}</span>
        </span>
      </div>

      <div data-scrollable="true" className="flex-1 overflow-y-auto p-4">
        <div className="mx-auto max-w-6xl space-y-5">
          {order.map((cat) => {
            const groupLinks = filteredLinks.filter((l) => l.category === cat);
            if (groupLinks.length === 0) return null;
            return (
              <section key={cat} className="space-y-2">
                <h4 className="font-mono text-[10.5px] uppercase tracking-wider text-ink-400">
                  {VAULT_GROUP_LABELS[cat]} · {groupLinks.length}
                </h4>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {groupLinks.map((link) => {
                    const safeHref = sanitizeExternalUrl(link.url);
                    if (!safeHref) return null;
                    return (
                      <a
                        key={link.id}
                        href={safeHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="group flex flex-col justify-between rounded-xl border border-ink-800 bg-ink-950/75 p-3 transition hover:border-accent/55 hover:bg-ink-850"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-ink-100 group-hover:text-accent">
                            {link.name}
                          </span>
                          <ExternalLink className="h-3.5 w-3.5 shrink-0 text-ink-500 group-hover:text-accent" />
                        </div>
                        <p className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-ink-400">
                          {link.description}
                        </p>
                      </a>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      </div>
    </div>
  );
}
