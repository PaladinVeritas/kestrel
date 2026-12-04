import { CaseFile, PinnedItem } from '@/types/search';

const LOCAL_CASES_STORAGE_KEY = 'darksearch_cases_v1';

function createDefaultCase(): CaseFile {
  const now = new Date().toISOString();
  return {
    id: 'case-default',
    name: 'Active Investigation',
    description: 'Private browser dossier for pinned archives & bridge leads.',
    notes: '',
    items: [],
    createdAt: now,
    updatedAt: now,
  };
}

export function loadLocalCases(): CaseFile[] {
  if (typeof window === 'undefined') return [createDefaultCase()];
  try {
    const raw = localStorage.getItem(LOCAL_CASES_STORAGE_KEY);
    if (!raw) {
      const initial = [createDefaultCase()];
      localStorage.setItem(LOCAL_CASES_STORAGE_KEY, JSON.stringify(initial));
      return initial;
    }
    const parsed = JSON.parse(raw) as unknown;
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed as CaseFile[];
    }
  } catch {
    // Ignore storage errors and return fresh local dossier
  }
  return [createDefaultCase()];
}

function saveLocalCases(cases: CaseFile[]): CaseFile[] {
  const normalized = cases.length > 0 ? cases : [createDefaultCase()];
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(LOCAL_CASES_STORAGE_KEY, JSON.stringify(normalized));
    } catch {
      // Ignore quota / private mode storage errors
    }
  }
  return normalized;
}

export function createLocalCase(name: string, description = ''): {
  caseFile: CaseFile;
  cases: CaseFile[];
} {
  const existing = loadLocalCases();
  const now = new Date().toISOString();
  const caseFile: CaseFile = {
    id: `case-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    name: name.trim() || 'Untitled Case',
    description: description.trim(),
    notes: '',
    items: [],
    createdAt: now,
    updatedAt: now,
  };
  const cases = saveLocalCases([caseFile, ...existing]);
  return { caseFile, cases };
}

export function updateLocalCase(
  caseId: string,
  patch: { name?: string; description?: string; notes?: string },
): CaseFile[] {
  const existing = loadLocalCases();
  const now = new Date().toISOString();
  const updated = existing.map((c) => {
    if (c.id !== caseId) return c;
    return {
      ...c,
      name:
        typeof patch.name === 'string' && patch.name.trim()
          ? patch.name.trim()
          : c.name,
      description:
        typeof patch.description === 'string'
          ? patch.description.trim()
          : c.description,
      notes: typeof patch.notes === 'string' ? patch.notes : c.notes,
      updatedAt: now,
    };
  });
  return saveLocalCases(updated);
}

export function togglePinLocalCase(
  caseId: string,
  item: Omit<PinnedItem, 'pinnedAt'>,
): { cases: CaseFile[]; pinned: boolean } {
  const existing = loadLocalCases();
  const target = existing.find((c) => c.id === caseId) ?? existing[0];
  const now = new Date().toISOString();
  let pinned = false;

  const updated = existing.map((c) => {
    if (c.id !== target.id) return c;
    const idx = c.items.findIndex((i) => i.id === item.id);
    if (idx >= 0) {
      pinned = false;
      return {
        ...c,
        items: c.items.filter((i) => i.id !== item.id),
        updatedAt: now,
      };
    }
    pinned = true;
    return {
      ...c,
      items: [{ ...item, pinnedAt: now }, ...c.items],
      updatedAt: now,
    };
  });

  return { cases: saveLocalCases(updated), pinned };
}

export function removeLocalCaseItem(
  caseId: string,
  itemId: string,
): CaseFile[] {
  const existing = loadLocalCases();
  const now = new Date().toISOString();
  const updated = existing.map((c) =>
    c.id === caseId
      ? {
          ...c,
          items: c.items.filter((i) => i.id !== itemId),
          updatedAt: now,
        }
      : c,
  );
  return saveLocalCases(updated);
}

export function deleteLocalCase(caseId: string): CaseFile[] {
  const existing = loadLocalCases();
  const remaining = existing.filter((c) => c.id !== caseId);
  return saveLocalCases(remaining);
}
