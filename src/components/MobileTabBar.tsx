'use client';

import type { Dispatch, SetStateAction } from 'react';
import { Clock, FileText, Network, Table2, Vault } from 'lucide-react';
import type { BoardLayoutData, InvestigationResponse, TrailStep, WorkspaceSheetTab } from '@/types/search';

export type MobileViewTab = 'board' | WorkspaceSheetTab;

export interface MobileTabBarProps {
  activeResponse: InvestigationResponse;
  activeStep: TrailStep | null;
  synthesizingStepIds: Set<string>;
  filesCount: number;
  datedCount: number;
  mobileTab: MobileViewTab;
  setMobileTab: Dispatch<SetStateAction<MobileViewTab>>;
  focusStep: (stepId: string, layoutOverride?: BoardLayoutData | undefined) => void;
}

export function MobileTabBar({
  activeResponse,
  activeStep,
  synthesizingStepIds,
  filesCount,
  datedCount,
  mobileTab,
  setMobileTab,
  focusStep,
}: MobileTabBarProps) {
  return (
    <nav
      aria-label="Mobile Investigation Views"
      className="md:hidden fixed inset-x-0 bottom-0 z-30 grid h-16 grid-cols-5 border-t border-ink-line bg-ink-900 px-1 text-ink-400"
    >
      {(
        [
          {
            id: 'board',
            label: 'Orbit',
            icon: Network,
            badge: null,
          },
          {
            id: 'files',
            label: 'Files',
            icon: Table2,
            badge: `${filesCount}`,
          },
          {
            id: 'timeline',
            label: 'Time',
            icon: Clock,
            badge: datedCount > 0 ? `${datedCount}` : null,
          },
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
            id: 'vaults',
            label: 'Vaults',
            icon: Vault,
            badge: `${activeResponse.deepLinks.length}`,
          },
        ] as const
      ).map((tab) => {
        const Icon = tab.icon;
        const active = mobileTab === tab.id;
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
              <span className="absolute top-0 h-0.5 w-8 rounded-full bg-accent" />
            )}
            <div
              className={`flex w-full flex-col items-center justify-center gap-0.5 rounded-xl py-1 transition ${
                active
                  ? 'bg-ink-950 text-ink-50 font-semibold'
                  : 'text-ink-400 hover:text-ink-200'
              }`}
            >
              <div className="relative flex items-center gap-1">
                <Icon className="h-4 w-4" />
                {tab.badge && (
                  <span
                    className={`rounded-full px-1 py-0.5 font-mono text-[8.5px] ${
                      active
                        ? 'border border-accent/40 bg-ink-900 text-accent'
                        : 'bg-ink-950 text-ink-300'
                    }`}
                  >
                    {tab.badge}
                  </span>
                )}
              </div>
              <span className="text-[9.5px] tracking-tight">{tab.label}</span>
            </div>
          </button>
        );
      })}
    </nav>
  );
}
