import { useCallback, useState } from 'react';
import type {
  BridgeEntity,
  SourceId,
  WorkspaceSheetSize,
  WorkspaceSheetTab,
} from '@/types/search';

/** Manages the unified Workspace Sheet visibility, active tab, Full/Peek size, and unread brief indicator. */
export function useWorkspaceSheet() {
  const [activeSheetTab, setActiveSheetTab] = useState<WorkspaceSheetTab | null>(null);
  const [sheetSize, setSheetSize] = useState<WorkspaceSheetSize>('full');
  const [briefUnread, setBriefUnread] = useState(false);

  const openSheet = useCallback((tab: WorkspaceSheetTab, size?: WorkspaceSheetSize) => {
    setActiveSheetTab(tab);
    if (size) setSheetSize(size);
    if (tab === 'brief') setBriefUnread(false);
  }, []);

  const toggleSheetTab = useCallback((tab: WorkspaceSheetTab) => {
    setActiveSheetTab((cur) => {
      if (cur === tab) return null;
      if (tab === 'brief') setBriefUnread(false);
      return tab;
    });
  }, []);

  const hideSheet = useCallback(() => {
    setActiveSheetTab(null);
  }, []);

  const toggleSheetSize = useCallback(() => {
    setSheetSize((s) => (s === 'full' ? 'peek' : 'full'));
  }, []);

  return {
    activeSheetTab,
    setActiveSheetTab,
    sheetSize,
    setSheetSize,
    briefUnread,
    setBriefUnread,
    openSheet,
    toggleSheetTab,
    hideSheet,
    toggleSheetSize,
  };
}

/** Filters shared between Orbit pods/chips and the File Organizer table. */
export function useDossierFilters() {
  const [dossierSourceFilter, setDossierSourceFilter] = useState<SourceId | 'all'>('all');
  const [dossierEntityFilter, setDossierEntityFilter] = useState<BridgeEntity | null>(null);
  const [dossierRecordIdFilter, setDossierRecordIdFilter] = useState<{
    label: string;
    ids: Set<string>;
  } | null>(null);

  const resetDossierFilters = useCallback(() => {
    setDossierSourceFilter('all');
    setDossierEntityFilter(null);
    setDossierRecordIdFilter(null);
  }, []);

  const filterDossierBySource = useCallback((sid: SourceId | 'all') => {
    setDossierSourceFilter(sid);
    setDossierEntityFilter(null);
    setDossierRecordIdFilter(null);
  }, []);

  return {
    dossierSourceFilter,
    setDossierSourceFilter,
    dossierEntityFilter,
    setDossierEntityFilter,
    dossierRecordIdFilter,
    setDossierRecordIdFilter,
    resetDossierFilters,
    filterDossierBySource,
  };
}
