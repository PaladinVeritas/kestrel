import { AppSettings, WorkspaceModeId } from '@/types/search';
import { DEFAULT_APP_SETTINGS } from '@/lib/sourcesMeta';
import {
  AI_PROVIDER_PRESETS,
  detectProviderFromKeyPrefix,
  normalizeAiProvider,
} from '@/lib/aiProviders';
import { normalizeWorkspaceMode } from '@/lib/modes';

const SETTINGS_STORAGE_KEY = 'darksearch_settings_v1';
const HISTORY_STORAGE_KEY = 'darksearch_history_v1';
const MODE_STORAGE_KEY = 'darksearch_workspace_mode_v1';

function readItem(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeItem(key: string, value: string | null): void {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // Ignore quota / private-browsing storage errors
  }
}

/** Saved settings merged over the defaults, or null when none (or corrupt). */
export function loadSettings(): AppSettings | null {
  try {
    const saved = readItem(SETTINGS_STORAGE_KEY);
    const rawParsed: unknown = saved ? JSON.parse(saved) : null;
    if (!rawParsed || typeof rawParsed !== 'object') return null;
    // Drop fields whose type differs from the defaults (e.g. a null key).
    const parsed = Object.fromEntries(
      Object.entries(rawParsed).filter(([key, value]) => {
        const fallback = (DEFAULT_APP_SETTINGS as unknown as Record<string, unknown>)[key];
        return fallback === undefined || typeof value === typeof fallback;
      }),
    ) as Partial<AppSettings>;
    const prefixProv = parsed.nanogptApiKey
      ? detectProviderFromKeyPrefix(parsed.nanogptApiKey)
      : null;
    const explicitProv = parsed.aiProvider
      ? normalizeAiProvider(parsed.aiProvider)
      : null;
    const migratedProvider =
      explicitProv === 'custom'
        ? 'custom'
        : prefixProv ??
          explicitProv ??
          DEFAULT_APP_SETTINGS.aiProvider ??
          'openrouter';
    const rawSavedModel = parsed.nanogptModel?.trim() || '';
    const wrongOpenRouterModel =
      migratedProvider !== 'openrouter' &&
      rawSavedModel === AI_PROVIDER_PRESETS.openrouter.defaultModel;
    return {
      ...DEFAULT_APP_SETTINGS,
      ...parsed,
      aiProvider: migratedProvider,
      aiBaseUrl: parsed.aiBaseUrl ?? '',
      nanogptModel:
        rawSavedModel && !wrongOpenRouterModel
          ? rawSavedModel
          : AI_PROVIDER_PRESETS[migratedProvider].defaultModel ||
            DEFAULT_APP_SETTINGS.nanogptModel,
      clientDirectFetch: parsed.clientDirectFetch !== false,
      enabledSources: {
        ...DEFAULT_APP_SETTINGS.enabledSources,
        ...(parsed.enabledSources ?? {}),
      },
    };
  } catch {
    return null;
  }
}

export function saveSettings(settings: AppSettings): void {
  writeItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
}

export function loadWorkspaceMode(): WorkspaceModeId | null {
  const saved = readItem(MODE_STORAGE_KEY);
  return saved ? normalizeWorkspaceMode(saved) : null;
}

export function saveWorkspaceMode(mode: WorkspaceModeId): void {
  writeItem(MODE_STORAGE_KEY, mode);
}

export function loadRecentPrompts(): string[] {
  try {
    const parsed: unknown = JSON.parse(readItem(HISTORY_STORAGE_KEY) || '[]');
    return Array.isArray(parsed)
      ? parsed.filter((x): x is string => typeof x === 'string')
      : [];
  } catch {
    return [];
  }
}

export function saveRecentPrompts(prompts: string[] | null): void {
  writeItem(HISTORY_STORAGE_KEY, prompts ? JSON.stringify(prompts) : null);
}
