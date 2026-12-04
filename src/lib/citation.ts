import type { SearchRecord } from '@/types/search';

/** Copies a one-line citation; resolves false when clipboard access is denied. */
export async function copyCitation(rec: SearchRecord): Promise<boolean> {
  const text = `"${rec.title}" (${rec.sourceName}${
    rec.date ? `, ${rec.date}` : ''
  }) — ${rec.url}`;
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
