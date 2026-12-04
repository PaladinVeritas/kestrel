import { DeepLink, SearchLens, WorkspaceModeId } from '@/types/search';

export interface ModeStarterPrompt {
  title: string;
  prompt: string;
  lens: SearchLens;
  tag: string;
}

export interface WorkspaceModeConfig {
  id: WorkspaceModeId;
  label: string;
  shortLabel: string;
  defaultLens: SearchLens;
  tagline: string;
  searchPlaceholder: string;
  starterPrompts: ModeStarterPrompt[];
  vaultOrder: DeepLink['category'][];
}

export const WORKSPACE_MODE_ORDER: WorkspaceModeId[] = [
  'general',
  'osint',
  'foia',
  'forensics',
];

export const WORKSPACE_MODES: Record<WorkspaceModeId, WorkspaceModeConfig> = {
  general: {
    id: 'general',
    label: 'General Research',
    shortLabel: 'General',
    defaultLens: 'all',
    tagline:
      'What is known about this? Searches every source.',
    searchPlaceholder: 'Investigate any topic, entity, @handle, or domain.com…',
    starterPrompts: [
      {
        title: 'bellingcat.com',
        prompt: 'bellingcat.com',
        lens: 'osint',
        tag: 'Domain',
      },
      {
        title: 'Palantir Technologies',
        prompt: 'Palantir Technologies',
        lens: 'osint',
        tag: 'Org',
      },
      {
        title: '@torvalds',
        prompt: '@torvalds',
        lens: 'osint',
        tag: 'Handle',
      },
      {
        title: 'Project Stargate FOIA',
        prompt: 'Project Stargate FOIA funding',
        lens: 'primary',
        tag: 'FOIA',
      },
    ],
    vaultOrder: ['osint', 'foia', 'legal', 'archive', 'esoteric'],
  },
  osint: {
    id: 'osint',
    label: 'OSINT & Recon',
    shortLabel: 'OSINT',
    defaultLens: 'osint',
    tagline:
      'Who or what is behind this name, handle or domain?',
    searchPlaceholder: 'Enter domain.com, @handle, person name, or org…',
    starterPrompts: [
      {
        title: 'cloudflare.com',
        prompt: 'cloudflare.com',
        lens: 'osint',
        tag: 'Domain',
      },
      {
        title: '@bellingcat',
        prompt: '@bellingcat',
        lens: 'osint',
        tag: 'Handle',
      },
      {
        title: 'BlackRock Inc',
        prompt: 'BlackRock',
        lens: 'osint',
        tag: 'LEI / Power',
      },
      {
        title: 'signal.org',
        prompt: 'signal.org',
        lens: 'osint',
        tag: 'Recon',
      },
    ],
    vaultOrder: ['osint', 'legal', 'foia', 'archive', 'esoteric'],
  },
  foia: {
    id: 'foia',
    label: 'FOIA & Corporate',
    shortLabel: 'FOIA',
    defaultLens: 'primary',
    tagline:
      'What does the official record say?',
    searchPlaceholder: 'Search agencies, foundations, filings, or programs…',
    starterPrompts: [
      {
        title: 'MKUltra FOIA',
        prompt: 'MKUltra',
        lens: 'primary',
        tag: 'DocumentCloud',
      },
      {
        title: 'Rand Corporation',
        prompt: 'Rand Corporation',
        lens: 'primary',
        tag: '990 / Think Tank',
      },
      {
        title: 'Anduril Industries',
        prompt: 'Anduril Industries',
        lens: 'primary',
        tag: 'Filings',
      },
      {
        title: 'Executive Order 14110',
        prompt: 'Executive Order 14110',
        lens: 'primary',
        tag: 'Federal Reg',
      },
    ],
    vaultOrder: ['foia', 'legal', 'osint', 'archive', 'esoteric'],
  },
  forensics: {
    id: 'forensics',
    label: 'Deleted & Deep Web',
    shortLabel: 'Deleted Web',
    defaultLens: 'deep',
    tagline:
      'What used to exist, or was never indexed?',
    searchPlaceholder: 'Probe vanished sites, rare editions, or historical press…',
    starterPrompts: [
      {
        title: 'wikileaks.org',
        prompt: 'wikileaks.org',
        lens: 'deep',
        tag: 'Wayback',
      },
      {
        title: 'John Dee Monas',
        prompt: 'John Dee Monas Hieroglyphica',
        lens: 'deep',
        tag: 'Rare Text',
      },
      {
        title: 'Nag Hammadi',
        prompt: 'Nag Hammadi',
        lens: 'deep',
        tag: 'Manuscript',
      },
      {
        title: 'geocities archive',
        prompt: 'geocities.com',
        lens: 'deep',
        tag: 'Early Web',
      },
    ],
    vaultOrder: ['archive', 'esoteric', 'foia', 'osint', 'legal'],
  },
};

export function normalizeWorkspaceMode(raw?: string | null): WorkspaceModeId {
  const cleaned = raw?.trim().toLowerCase();
  if (
    cleaned === 'general' ||
    cleaned === 'osint' ||
    cleaned === 'foia' ||
    cleaned === 'forensics'
  ) {
    return cleaned;
  }
  return 'general';
}

// Accepts untrusted input (request bodies, old snapshots). The retired
// 'esoteric' lens was merged into 'deep'.
export function normalizeLens(raw: unknown): SearchLens {
  if (raw === 'osint' || raw === 'primary' || raw === 'deep') return raw;
  if (raw === 'esoteric') return 'deep';
  return 'all';
}

export function inferModeFromLens(lens: SearchLens): WorkspaceModeId {
  if (lens === 'osint') return 'osint';
  if (lens === 'primary') return 'foia';
  if (lens === 'deep') return 'forensics';
  return 'general';
}
