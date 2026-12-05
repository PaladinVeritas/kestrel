'use client';

import React, { useState } from 'react';
import {
  Check,
  Eye,
  EyeOff,
  Loader2,
  RefreshCw,
  RotateCcw,
  Save,
  Sparkles,
} from 'lucide-react';
import {
  AiProviderId,
  AppSettings,
  FreeWebProvider,
  NanoGptModelInfo,
} from '@/types/search';
import type { ReferralUrls } from '@/lib/supportConfig';
import { DEFAULT_APP_SETTINGS } from '@/lib/sourcesMeta';
import {
  AI_PROVIDER_ORDER,
  AI_PROVIDER_PRESETS,
  detectProviderFromKeyPrefix,
  normalizeAiProvider,
} from '@/lib/aiProviders';
import { sanitizeExternalUrl } from '@/lib/security';
import { RailSection } from './RailSection';

const FREE_WEB_PROVIDERS: Array<{
  id: FreeWebProvider;
  label: string;
  hint: string;
  signupUrl?: string;
}> = [
  {
    id: 'tavily',
    label: 'Tavily (1,000 searches/mo free — Recommended)',
    hint: 'Clean AI-ready web snippets & forum/blog coverage. Free key at app.tavily.com',
    signupUrl: 'https://app.tavily.com/',
  },
  {
    id: 'brave',
    label: 'Brave Search API (2,000 searches/mo free)',
    hint: 'Independent web index outside Google/Bing. Free tier at api-dashboard.search.brave.com',
    signupUrl: 'https://api-dashboard.search.brave.com/',
  },
  {
    id: 'serper',
    label: 'Serper.dev (2,500 free Google SERP queries)',
    hint: 'Fast Google web index API — best for LinkedIn, Instagram, portfolios & local People OSINT. Key at serper.dev',
    signupUrl: 'https://serper.dev/',
  },
  {
    id: 'none',
    label: 'Use Built-in / Archives Only',
    hint: 'Uses built-in Live Web & archive APIs without a personal web API key.',
  },
];

interface RailEnginesPanelProps {
  settings: AppSettings;
  draft: AppSettings;
  setDraft: React.Dispatch<React.SetStateAction<AppSettings>>;
  onSaveSettings: (next: AppSettings) => void;
  hasServerCourtListener: boolean;
  hasServerFreeWeb: boolean;
  referrals?: ReferralUrls;
}

export function RailEnginesPanel({
  settings,
  draft,
  setDraft,
  onSaveSettings,
  hasServerCourtListener,
  hasServerFreeWeb,
  referrals,
}: RailEnginesPanelProps) {
  const [showNanoKey, setShowNanoKey] = useState(false);
  const [showWebKey, setShowWebKey] = useState(false);
  const [models, setModels] = useState<NanoGptModelInfo[]>([]);
  const [modelScope, setModelScope] = useState<'subscription' | 'all'>('subscription');
  const [modelFilter, setModelFilter] = useState('');
  const [loadingModels, setLoadingModels] = useState(false);
  const [modelsError, setModelsError] = useState('');
  const [settingsSavedToast, setSettingsSavedToast] = useState(false);

  const handleFetchModels = async (scope: 'subscription' | 'all' = modelScope) => {
    const providerId = normalizeAiProvider(draft.aiProvider);
    setLoadingModels(true);
    setModelsError('');
    try {
      const res = await fetch('/api/models', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-ai-provider': providerId,
          ...(providerId === 'custom' && draft.aiBaseUrl?.trim()
            ? { 'x-ai-base-url': draft.aiBaseUrl.trim() }
            : {}),
          ...(draft.nanogptApiKey.trim()
            ? {
                'x-ai-key': draft.nanogptApiKey.trim(),
                'x-nanogpt-key': draft.nanogptApiKey.trim(),
              }
            : {}),
        },
        body: JSON.stringify({ scope }),
      });
      const data = (await res.json()) as {
        models?: NanoGptModelInfo[];
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error || 'Failed to load models');
      }
      setModels(data.models ?? []);
    } catch (err) {
      setModelsError(
        err instanceof Error ? err.message : 'Unable to fetch models'
      );
    } finally {
      setLoadingModels(false);
    }
  };

  const filteredModels = models.filter((m) => {
    if (!modelFilter.trim()) return true;
    const q = modelFilter.toLowerCase();
    return (
      m.id.toLowerCase().includes(q) ||
      (m.name && m.name.toLowerCase().includes(q))
    );
  });

  const handleSaveEngineSettings = () => {
    onSaveSettings({
      ...draft,
      enabledSources: settings.enabledSources,
    });
    setSettingsSavedToast(true);
    setTimeout(() => setSettingsSavedToast(false), 1800);
  };

  const handleResetDefaults = () => {
    setDraft(DEFAULT_APP_SETTINGS);
    onSaveSettings(DEFAULT_APP_SETTINGS);
    setSettingsSavedToast(true);
    setTimeout(() => setSettingsSavedToast(false), 1800);
  };

  const activeAiProvider = normalizeAiProvider(draft.aiProvider);
  const activeAiPreset = AI_PROVIDER_PRESETS[activeAiProvider];

  const activeProviderMeta =
    FREE_WEB_PROVIDERS.find((p) => p.id === draft.freeWebProvider) ??
    FREE_WEB_PROVIDERS[0];
  const activeNanoReady = Boolean(draft.nanogptApiKey.trim());

  return (
    <div className="space-y-3">
      <RailSection
        title="AI (your key)"
        summary={
          activeNanoReady
            ? [
                activeAiPreset.shortLabel,
                draft.useAiPlanner ? 'Planner' : null,
                draft.useAiSynthesis ? 'Brief' : null,
              ]
                .filter(Boolean)
                .join(' · ')
            : 'No key'
        }
        defaultOpen
      >
        <div className="space-y-2 text-xs">
          <label className="flex cursor-pointer items-center justify-between gap-2 text-ink-300">
            <span>Query planner</span>
            <input
              type="checkbox"
              checked={draft.useAiPlanner}
              onChange={(e) =>
                setDraft((prev) => ({
                  ...prev,
                  useAiPlanner: e.target.checked,
                }))
              }
              className="h-3.5 w-3.5 accent-accent"
            />
          </label>
          <label className="flex cursor-pointer items-center justify-between gap-2 text-ink-300">
            <span>Detective brief</span>
            <input
              type="checkbox"
              checked={draft.useAiSynthesis}
              onChange={(e) =>
                setDraft((prev) => ({
                  ...prev,
                  useAiSynthesis: e.target.checked,
                }))
              }
              className="h-3.5 w-3.5 accent-accent"
            />
          </label>
            <div className="space-y-2 border-t border-ink-line pt-2">
              <div className="flex items-center justify-between">
                <label className="text-[11px] font-medium text-ink-300">
                  AI Provider (BYOK)
                </label>
                {(() => {
                  const href = sanitizeExternalUrl(
                    (activeAiProvider === 'nanogpt'
                      ? referrals?.nanogpt
                      : activeAiProvider === 'openrouter'
                        ? referrals?.openrouter
                        : '') || activeAiPreset.signupUrl,
                  );
                  return href ? (
                    <a
                      href={href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[10px] text-ink-200 hover:underline"
                    >
                      Get key ↗
                    </a>
                  ) : null;
                })()}
              </div>
                  <select
                    value={activeAiProvider}
                    onChange={(e) => {
                      const nextProv = e.target.value as AiProviderId;
                      const nextPreset = AI_PROVIDER_PRESETS[nextProv];
                      setModels([]);
                      setModelsError('');
                      setDraft((prev) => ({
                        ...prev,
                        aiProvider: nextProv,
                        nanogptModel:
                          nextPreset.defaultModel || prev.nanogptModel,
                      }));
                    }}
                    className="w-full rounded-lg border border-ink-line bg-ink-900 px-2.5 py-1.5 text-xs text-ink-100 outline-none focus:border-ink-50"
                  >
                    {AI_PROVIDER_ORDER.map((pid) => (
                      <option key={pid} value={pid}>
                        {AI_PROVIDER_PRESETS[pid].label}
                      </option>
                    ))}
                  </select>

                  {activeAiProvider === 'custom' && (
                    <input
                      type="url"
                      value={draft.aiBaseUrl ?? ''}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          aiBaseUrl: e.target.value,
                        }))
                      }
                      placeholder="https://api.example.com/v1"
                      className="w-full rounded-lg border border-ink-line bg-ink-900 px-3 py-1.5 font-mono text-xs text-ink-100 outline-none focus:border-ink-50"
                    />
                  )}

                  <div className="relative">
                    <input
                      type={showNanoKey ? 'text' : 'password'}
                      value={draft.nanogptApiKey}
                      onChange={(e) => {
                        const val = e.target.value;
                        const detected =
                          detectProviderFromKeyPrefix(val);
                        setDraft((prev) => {
                          const curProv = normalizeAiProvider(
                            prev.aiProvider,
                          );
                          if (
                            detected &&
                            curProv !== 'custom' &&
                            detected !== curProv
                          ) {
                            setModels([]);
                            setModelsError('');
                            return {
                              ...prev,
                              nanogptApiKey: val,
                              aiProvider: detected,
                              nanogptModel:
                                AI_PROVIDER_PRESETS[detected]
                                  .defaultModel || prev.nanogptModel,
                            };
                          }
                          return {
                            ...prev,
                            nanogptApiKey: val,
                          };
                        });
                      }}
                      placeholder={activeAiPreset.keyPlaceholder}
                      className="w-full rounded-lg border border-ink-line bg-ink-900 px-3 py-1.5 pr-9 font-mono text-xs text-ink-100 outline-none focus:border-ink-50"
                    />
                    <button
                      type="button"
                      onClick={() => setShowNanoKey((s) => !s)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-ink-400 hover:text-ink-200"
                    >
                      {showNanoKey ? (
                        <EyeOff className="h-3.5 w-3.5" />
                      ) : (
                        <Eye className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </div>

                  {Boolean(draft.nanogptApiKey.trim()) && (
                    <div className="space-y-2 pt-1">
                      <label className="block text-[11px] font-medium text-ink-400">
                        Model ID
                      </label>
                      <input
                        type="text"
                        value={draft.nanogptModel}
                        onChange={(e) =>
                          setDraft((prev) => ({
                            ...prev,
                            nanogptModel: e.target.value,
                          }))
                        }
                        className="w-full rounded-lg border border-ink-line bg-ink-900 px-2.5 py-1.5 font-mono text-xs text-ink-100 outline-none focus:border-ink-50"
                      />
                      {activeAiPreset.recommendedModels.length > 0 && (
                        <div className="grid grid-cols-1 gap-1.5">
                          {activeAiPreset.recommendedModels.map(
                            (preset) => {
                              const active =
                                draft.nanogptModel === preset.id;
                              return (
                                <button
                                  key={preset.id}
                                  type="button"
                                  onClick={() =>
                                    setDraft((prev) => ({
                                      ...prev,
                                      nanogptModel: preset.id,
                                    }))
                                  }
                                  className={`rounded-lg border px-2.5 py-1.5 text-left transition ${
                                    active
                                      ? 'border-accent/50 bg-accent/10 text-ink-50'
                                      : 'border-ink-line bg-ink-900 md:bg-ink-900/70 text-ink-300 hover:border-ink-600'
                                  }`}
                                >
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="text-[11px] font-semibold">
                                      {preset.label}
                                    </span>
                                    {preset.badge && (
                                      <span className="rounded bg-ink-50/20 px-1.5 py-0.5 text-[9px] text-ink-50">
                                        {preset.badge}
                                      </span>
                                    )}
                                  </div>
                                  <p className="mt-0.5 font-mono text-[10px] text-ink-500 truncate">
                                    {preset.id}
                                  </p>
                                </button>
                              );
                            },
                          )}
                        </div>
                      )}
                      <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                        {activeAiProvider === 'nanogpt' && (
                          <button
                            type="button"
                            disabled={loadingModels}
                            onClick={() => {
                              setModelScope('subscription');
                              void handleFetchModels('subscription');
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-ink-line bg-ink-900 px-2.5 py-1 text-[11px] font-medium text-ink-200 hover:border-ink-50 disabled:opacity-50"
                          >
                            {loadingModels &&
                            modelScope === 'subscription' ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : (
                              <RefreshCw className="h-3 w-3" />
                            )}
                            Subscription Models
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={loadingModels}
                          onClick={() => {
                            setModelScope('all');
                            void handleFetchModels('all');
                          }}
                          className="inline-flex items-center gap-1 rounded-lg border border-ink-line bg-ink-900 px-2.5 py-1 text-[11px] font-medium text-ink-300 hover:border-ink-600 disabled:opacity-50"
                        >
                          {loadingModels && modelScope === 'all' ? (
                            <Loader2 className="h-3 w-3 animate-spin" />
                          ) : (
                            <Sparkles className="h-3 w-3" />
                          )}
                          Browse Provider Models
                        </button>
                      </div>
                      {modelsError && (
                        <p className="text-[11px] text-danger-dark">
                          {modelsError}
                        </p>
                      )}
                      {models.length > 0 && (
                        <div className="space-y-1.5">
                          <input
                            type="text"
                            value={modelFilter}
                            onChange={(e) =>
                              setModelFilter(e.target.value)
                            }
                            placeholder={`Filter ${models.length} models...`}
                            className="w-full rounded-lg border border-ink-line bg-ink-900 px-2.5 py-1 text-xs text-ink-200 outline-none focus:border-ink-50"
                          />
                          <div className="max-h-36 overflow-y-auto rounded-lg border border-ink-line bg-ink-900 p-1">
                            {filteredModels.slice(0, 60).map((m) => (
                              <button
                                key={m.id}
                                type="button"
                                onClick={() =>
                                  setDraft((prev) => ({
                                    ...prev,
                                    nanogptModel: m.id,
                                  }))
                                }
                                className={`flex w-full items-center justify-between rounded px-2 py-1 text-left font-mono text-[11px] ${
                                  draft.nanogptModel === m.id
                                    ? 'bg-ink-50/20 text-ink-50'
                                    : 'text-ink-300 hover:bg-ink-950'
                                }`}
                              >
                                <span className="truncate">{m.id}</span>
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
        </div>
      </RailSection>

      <RailSection
        title="Web search"
        summary={
          draft.freeWebProvider === 'none' || draft.freeWebProvider === 'searxng'
            ? hasServerFreeWeb
              ? 'Built-in'
              : 'Archives only'
            : `${activeProviderMeta.id}${draft.freeWebApiKey.trim() ? '' : ' · no key'}`
        }
      >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-[11px] font-medium text-ink-300">
                      Custom Web Search Engine
                    </label>
                    <div className="flex items-center gap-2">
                      {(() => {
                        const wHref = sanitizeExternalUrl(
                          (activeProviderMeta.id === 'tavily'
                            ? referrals?.tavily
                            : activeProviderMeta.id === 'serper'
                              ? referrals?.serper
                              : activeProviderMeta.id === 'brave'
                                ? referrals?.brave
                                : '') || activeProviderMeta.signupUrl,
                        );
                        return wHref ? (
                          <a
                            href={wHref}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-[10px] text-ink-50 hover:underline"
                          >
                            Get key ↗
                          </a>
                        ) : null;
                      })()}
                      {hasServerFreeWeb && (
                        <span className="text-[10px] text-ink-200">
                          Built-in active
                        </span>
                      )}
                    </div>
                  </div>
                  <select
                    value={
                      draft.freeWebProvider === 'searxng'
                        ? 'none'
                        : draft.freeWebProvider
                    }
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        freeWebProvider: e.target
                          .value as FreeWebProvider,
                      }))
                    }
                    className="w-full rounded-lg border border-ink-line bg-ink-900 px-2.5 py-1.5 text-xs text-ink-100 outline-none focus:border-ink-200"
                  >
                    {FREE_WEB_PROVIDERS.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.label}
                      </option>
                    ))}
                  </select>

                  {draft.freeWebProvider !== 'none' &&
                    draft.freeWebProvider !== 'searxng' && (
                      <div className="relative">
                        <input
                          type={showWebKey ? 'text' : 'password'}
                          value={draft.freeWebApiKey}
                          onChange={(e) =>
                            setDraft((prev) => ({
                              ...prev,
                              freeWebApiKey: e.target.value,
                            }))
                          }
                          placeholder={`${activeProviderMeta.id} API key`}
                          className="w-full rounded-lg border border-ink-line bg-ink-900 px-3 py-1.5 pr-9 font-mono text-xs text-ink-100 outline-none focus:border-ink-200"
                        />
                        <button
                          type="button"
                          onClick={() => setShowWebKey((s) => !s)}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-ink-400 hover:text-ink-200"
                        >
                          {showWebKey ? (
                            <EyeOff className="h-3.5 w-3.5" />
                          ) : (
                            <Eye className="h-3.5 w-3.5" />
                          )}
                        </button>
                      </div>
                    )}

                  {draft.freeWebProvider !== 'none' && (
                    <label className="flex cursor-pointer items-center justify-between gap-2 text-[11px] text-ink-300">
                      <span>3-Pass Deep Social Dork (People OSINT)</span>
                      <input
                        type="checkbox"
                        checked={Boolean(draft.deepSocialDork)}
                        onChange={(e) =>
                          setDraft((prev) => ({
                            ...prev,
                            deepSocialDork: e.target.checked,
                          }))
                        }
                        className="h-3.5 w-3.5 accent-accent"
                      />
                    </label>
                  )}
                </div>

      </RailSection>

      <RailSection
        title="Court records"
        summary={
          draft.courtlistenerToken.trim()
            ? 'Token set'
            : hasServerCourtListener
              ? 'Built-in'
              : 'No token'
        }
      >
                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <label className="text-[11px] font-medium text-ink-300">
                      CourtListener Token
                    </label>
                    {hasServerCourtListener && (
                      <span className="text-[10px] text-ink-200">
                        Built-in active
                      </span>
                    )}
                  </div>
                  <input
                    type="password"
                    value={draft.courtlistenerToken}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        courtlistenerToken: e.target.value,
                      }))
                    }
                    placeholder="Optional free federal court token..."
                    className="w-full rounded-lg border border-ink-line bg-ink-900 px-3 py-1.5 font-mono text-xs text-ink-100 outline-none focus:border-ink-50"
                  />
                </div>
      </RailSection>

          {/* Actions */}
          <div className="flex items-center justify-between gap-2 pt-1">
            <button
              type="button"
              onClick={handleResetDefaults}
              className="inline-flex items-center gap-1 rounded-lg border border-ink-line px-2.5 py-1.5 text-xs text-ink-400 hover:bg-ink-950 hover:text-ink-200"
            >
              <RotateCcw className="h-3 w-3" />
              Reset
            </button>
            <button
              type="button"
              onClick={handleSaveEngineSettings}
              className="inline-flex items-center gap-1.5 rounded-lg bg-ink-50 px-4 py-1.5 text-xs font-semibold text-ink-950 hover:bg-ink-200"
            >
              {settingsSavedToast ? (
                <>
                  <Check className="h-3.5 w-3.5" />
                  Saved
                </>
              ) : (
                <>
                  <Save className="h-3.5 w-3.5" />
                  Save Engines
                </>
              )}
            </button>
          </div>
    </div>
  );
}
