'use client';

import type { Dispatch, RefObject, SetStateAction } from 'react';
import type { SearchLens, SourceId, WorkspaceModeId } from '@/types/search';
import type { PublicSupportConfig } from '@/lib/supportConfig';
import type { ModeStarterPrompt, WorkspaceModeConfig } from '@/lib/modes';
import type { OsintTarget } from '@/lib/osintDetect';
import { DEFAULT_ENABLED_SOURCES } from '@/lib/sourcesMeta';
import { DossierSearchGateway } from './DossierSearchGateway';

export interface HeroEntryProps {
  loading: boolean;
  activeModeConfig: WorkspaceModeConfig;
  executeSearchBoard: (
    queryText: string,
    chosenLens?: SearchLens,
    options?: {
      mode?: 'branch' | 'new' | undefined;
      parentStepId?: string | undefined;
      spawnedFromNodeId?: string | undefined;
      spawnedFromLabel?: string | undefined;
      trailLabel?: string | undefined;
    },
  ) => Promise<void>;
  prompt: string;
  lens: SearchLens;
  searchInputRef: RefObject<HTMLInputElement | null>;
  setPrompt: Dispatch<SetStateAction<string>>;
  detectedOsintTarget: OsintTarget | null;
  handleSelectWorkspaceMode: (nextMode: WorkspaceModeId) => void;
  workspaceMode: WorkspaceModeId;
  enabledSources?: Record<SourceId, boolean>;
  errorMsg: string;
  supportConfig: PublicSupportConfig | null;
}

export function HeroEntry({
  loading,
  activeModeConfig,
  executeSearchBoard,
  prompt,
  lens,
  searchInputRef,
  setPrompt,
  detectedOsintTarget,
  handleSelectWorkspaceMode,
  workspaceMode,
  enabledSources = DEFAULT_ENABLED_SOURCES,
  errorMsg,
  supportConfig,
}: HeroEntryProps) {
  const handleSelectStarter = (item: ModeStarterPrompt) => {
    void executeSearchBoard(item.prompt, item.lens, {
      mode: 'new',
      trailLabel: item.title,
    });
  };

  return (
    <div className="pointer-events-auto absolute inset-0 z-10 flex items-start justify-center overflow-y-auto bg-[#050507] px-4 pb-10 pt-20 sm:items-center sm:px-6 sm:py-16 md:bg-transparent">
      <div
        aria-hidden="true"
        className="bg-dossier-vignette pointer-events-none absolute inset-0 hidden md:block"
      />
      <DossierSearchGateway
        prompt={prompt}
        onPromptChange={(val) => setPrompt(val)}
        workspaceMode={workspaceMode}
        onSelectWorkspaceMode={handleSelectWorkspaceMode}
        activeModeConfig={activeModeConfig}
        lens={lens}
        detectedOsintTarget={detectedOsintTarget}
        enabledSources={enabledSources}
        loading={loading}
        errorMsg={errorMsg}
        searchInputRef={searchInputRef}
        onSubmit={(q) => void executeSearchBoard(q, lens, { mode: 'new' })}
        onSelectStarter={handleSelectStarter}
        sponsor={supportConfig?.sponsor ?? null}
      />
    </div>
  );
}
