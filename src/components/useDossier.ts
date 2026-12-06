import { useCallback, useState } from 'react';
import { BridgeEntity, SourceId } from '@/types/search';
import type { DossierTab } from './DossierDrawer';
import type { TimelineBucket } from './TimelineStrip';

/** Whether the right-hand dossier drawer is open, which tab it shows, and the "new brief" dot. */
export function useDossierPanel() {
  const [dossierOpen, setDossierOpen] = useState(false);
  const [dossierExpandedSplit, setDossierExpandedSplit] = useState(false);
  const [dossierTab, setDossierTab] = useState<DossierTab>('brief');
  const [briefUnread, setBriefUnread] = useState(false);

  const showDossier = useCallback((tab: DossierTab) => {
    setDossierTab(tab);
    setDossierOpen(true);
    setBriefUnread(false);
  }, []);

  // Updater form so callers inside long-lived listeners never see a stale `open`.
  const toggleDossierOpen = useCallback((showBriefOnOpen: boolean) => {
    setDossierOpen((prev) => {
      const next = !prev;
      if (next) {
        setBriefUnread(false);
        if (showBriefOnOpen) setDossierTab('brief');
      }
      return next;
    });
  }, []);

  // The brief can only be unread while the drawer is closed, so closing clears it too.
  const closeDossier = useCallback(() => {
    setDossierOpen(false);
    setBriefUnread(false);
  }, []);

  /** The card tab needs a selected card; fall back to the brief when the selection goes. */
  const showBriefIfCard = useCallback(() => {
    setDossierTab((tab) => (tab === 'card' ? 'brief' : tab));
  }, []);

  const toggleDossierExpandedSplit = useCallback(() => {
    setDossierExpandedSplit((v) => !v);
  }, []);

  return {
    dossierOpen,
    dossierTab,
    setDossierTab,
    dossierExpandedSplit,
    toggleDossierExpandedSplit,
    briefUnread,
    setBriefUnread,
    showDossier,
    toggleDossierOpen,
    closeDossier,
    showBriefIfCard,
  };
}

/** The evidence list's source / entity / year filters and the highlighted record. */
export function useDossierFilters() {
  const [dossierSourceFilter, setDossierSourceFilter] = useState<SourceId | 'all'>('all');
  const [dossierEntityFilter, setDossierEntityFilter] = useState<BridgeEntity | null>(null);
  const [dossierYearFilter, setDossierYearFilter] = useState<TimelineBucket | null>(null);
  const [highlightedRecordIndex, setHighlightedRecordIndex] = useState<number | null>(null);
  // A shared identifier ("Worth pulling" chip): the records that carry it.
  const [dossierRecordIdFilter, setDossierRecordIdFilter] = useState<{
    label: string;
    ids: Set<string>;
  } | null>(null);

  const resetDossierFilters = useCallback(() => {
    setDossierSourceFilter('all');
    setDossierEntityFilter(null);
    setDossierYearFilter(null);
    setDossierRecordIdFilter(null);
    setHighlightedRecordIndex(null);
  }, []);

  const filterDossierBySource = useCallback((sid: SourceId | 'all') => {
    setDossierSourceFilter(sid);
    setDossierEntityFilter(null);
    setDossierYearFilter(null);
    setDossierRecordIdFilter(null);
  }, []);

  return {
    dossierSourceFilter,
    setDossierSourceFilter,
    dossierEntityFilter,
    setDossierEntityFilter,
    dossierRecordIdFilter,
    setDossierRecordIdFilter,
    dossierYearFilter,
    setDossierYearFilter,
    highlightedRecordIndex,
    setHighlightedRecordIndex,
    resetDossierFilters,
    filterDossierBySource,
  };
}
