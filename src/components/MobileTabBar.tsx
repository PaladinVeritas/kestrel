'use client';

import type { Dispatch, SetStateAction } from 'react';
import { FileText, Layers, Network, Vault } from 'lucide-react';
import type { BoardLayoutData, InvestigationResponse, TrailStep } from '@/types/search';

export type MobileViewTab = 'brief' | 'evidence' | 'board' | 'vaults' | 'card';

export interface MobileTabBarProps {
  activeResponse: InvestigationResponse;
  isPaper: boolean;
  activeStep: TrailStep | null;
  synthesizingStepIds: Set<string>;
  mobileTab: MobileViewTab;
  setMobileTab: Dispatch<SetStateAction<MobileViewTab>>;
  focusStep: (stepId: string, layoutOverride?: BoardLayoutData | undefined) => void;
}

export function MobileTabBar({
  activeResponse,
  isPaper,
  activeStep,
  synthesizingStepIds,
  mobileTab,
  setMobileTab,
  focusStep,
}: MobileTabBarProps) {
  return (
    <>
      {(
        <nav
          aria-label="Mobile Investigation Views"
          className={`md:hidden fixed inset-x-0 bottom-0 z-30 grid h-16 grid-cols-4 border-t px-1.5 ${
            isPaper
              ? 'border-stone-300 bg-white text-zinc-700'
              : 'border-hairline bg-slatecard text-zinc-400'
          }`}
        >
          {(
            [
              {
                id: 'brief',
                label: 'Brief',
                icon: FileText,
                badge: activeResponse.synthesis
                  ? 'AI'
                  : activeStep && synthesizingStepIds.has(activeStep.id)
                    ? 'AI…'
                    : null,
              },
              {
                id: 'evidence',
                label: 'Leads',
                icon: Layers,
                badge: `${activeResponse.records.length}`,
              },
              {
                id: 'board',
                label: 'Board',
                icon: Network,
                badge: null,
              },
              {
                id: 'vaults',
                label: 'Vaults',
                icon: Vault,
                badge: `${activeResponse.deepLinks.length}`,
              },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active =
              mobileTab === tab.id ||
              (mobileTab === 'card' && tab.id === 'board');
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setMobileTab(tab.id);
                  if (tab.id === 'board' && activeStep) {
                    setTimeout(() => focusStep(activeStep.id), 40);
                  }
                }}
                className="relative flex items-center justify-center px-0.5 py-1.5 transition"
              >
                {active && (
                  <span className="absolute top-0 h-0.5 w-10 rounded-full bg-amberlink" />
                )}
                <div
                  className={`flex w-full flex-col items-center justify-center gap-0.5 rounded-xl py-1 transition ${
                    active
                      ? isPaper
                        ? 'bg-stone-100 text-amber-800 font-semibold'
                        : 'bg-obsidian text-amber-300 font-semibold'
                      : isPaper
                        ? 'text-zinc-600 hover:text-zinc-900'
                        : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <div className="relative flex items-center gap-1">
                    <Icon className="h-4 w-4" />
                    {tab.badge && (
                      <span
                        className={`rounded-full px-1.5 py-0.5 font-mono text-[9px] ${
                          active
                            ? isPaper
                              ? 'bg-amber-200 text-amber-900'
                              : 'bg-slatecard text-amber-300 border border-amberlink/40'
                            : isPaper
                              ? 'bg-stone-200 text-zinc-700'
                              : 'bg-obsidian text-zinc-300'
                        }`}
                      >
                        {tab.badge}
                      </span>
                    )}
                  </div>
                  <span className="text-[10px] tracking-tight">{tab.label}</span>
                </div>
              </button>
            );
          })}
        </nav>
      )}
    </>
  );
}
