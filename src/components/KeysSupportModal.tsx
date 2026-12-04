'use client';

import React, { useEffect, useState } from 'react';
import {
  ExternalLink,
  Heart,
  KeyRound,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  AI_PROVIDER_ORDER,
  AI_PROVIDER_PRESETS,
  detectProviderFromKeyPrefix,
} from '@/lib/aiProviders';
import type { PublicSupportConfig } from '@/lib/supportConfig';
import { sanitizeExternalUrl } from '@/lib/security';
import { AiProviderId } from '@/types/search';

export type ModalTab = 'byok' | 'support';

interface KeysSupportModalProps {
  isOpen: boolean;
  initialTab?: ModalTab;
  onClose: () => void;
  supportConfig: PublicSupportConfig | null;
  aiProvider: AiProviderId;
  aiBaseUrl: string;
  currentAiKey: string;
  currentAiModel: string;
  onSaveByokConfig: (patch: {
    aiProvider: AiProviderId;
    aiBaseUrl: string;
    nanogptApiKey: string;
    nanogptModel: string;
  }) => void;
}

export function KeysSupportModal({
  isOpen,
  initialTab = 'byok',
  onClose,
  supportConfig,
  aiProvider,
  aiBaseUrl,
  currentAiKey,
  currentAiModel,
  onSaveByokConfig,
}: KeysSupportModalProps) {
  const [tab, setTab] = useState<ModalTab>(initialTab);
  const [providerDraft, setProviderDraft] = useState<AiProviderId>(aiProvider);
  const [baseUrlDraft, setBaseUrlDraft] = useState(aiBaseUrl);
  const [keyDraft, setKeyDraft] = useState(currentAiKey);
  const [modelDraft, setModelDraft] = useState(currentAiModel);
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    setProviderDraft(aiProvider);
    setBaseUrlDraft(aiBaseUrl);
    setKeyDraft(currentAiKey);
    setModelDraft(currentAiModel);
  }, [aiProvider, aiBaseUrl, currentAiKey, currentAiModel, isOpen]);

  useEffect(() => {
    if (isOpen) {
      setTab(initialTab);
      setErrorMsg('');
      setStatusMsg('');
    }
  }, [isOpen, initialTab]);

  // Handle Escape here (capture phase) so the board's global Escape handler
  // doesn't also close the dossier or deselect the card behind the modal.
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopImmediatePropagation();
      onClose();
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const supportUrl = sanitizeExternalUrl(supportConfig?.supportUrl);
  const supportLabel =
    supportConfig?.supportLabel?.trim() || 'Support Kestrel';
  const sponsor = supportConfig?.sponsor ?? null;
  const activePreset = AI_PROVIDER_PRESETS[providerDraft];

  const referralSignupUrl = sanitizeExternalUrl(
    (providerDraft === 'nanogpt'
      ? supportConfig?.referrals?.nanogpt
      : providerDraft === 'openrouter'
        ? supportConfig?.referrals?.openrouter
        : '') || activePreset.signupUrl,
  );

  const handleProviderChange = (nextProvider: AiProviderId) => {
    setProviderDraft(nextProvider);
    const nextPreset = AI_PROVIDER_PRESETS[nextProvider];
    if (nextPreset.defaultModel) {
      setModelDraft(nextPreset.defaultModel);
    }
  };

  const handleSaveByok = (e: React.FormEvent) => {
    e.preventDefault();
    if (providerDraft === 'custom' && !baseUrlDraft.trim()) {
      setErrorMsg('Enter an HTTPS Base URL for your Custom AI provider.');
      return;
    }
    onSaveByokConfig({
      aiProvider: providerDraft,
      aiBaseUrl: providerDraft === 'custom' ? baseUrlDraft.trim() : '',
      nanogptApiKey: keyDraft.trim(),
      nanogptModel:
        modelDraft.trim() || activePreset.defaultModel || 'gpt-4.1-mini',
    });
    setErrorMsg('');
    setStatusMsg(
      keyDraft.trim()
        ? `${activePreset.shortLabel} API key saved in browser localStorage. AI Briefs active.`
        : 'Cleared personal AI key.',
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Kestrel API Keys and Support"
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[90dvh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-hairline bg-slatecard text-zinc-100 shadow-2xl"
      >
        <div className="flex shrink-0 items-center justify-between border-b border-hairline px-5 py-3.5">
          <div>
            <h2 className="text-sm font-semibold text-zinc-100">
              BYOK API Keys &amp; Support
            </h2>
            <p className="font-mono text-[11px] text-zinc-400">
              Status:{' '}
              <span className="font-semibold text-tealrecord">
                Full Workbench · Browser-Local Keys
              </span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-lg border border-hairline bg-obsidian p-1.5 text-zinc-400 hover:text-zinc-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* 2 Tabs: BYOK AI Keys | Support Kestrel */}
        <div className="grid shrink-0 grid-cols-2 border-b border-hairline bg-obsidian px-4 pt-2 text-xs">
          <button
            type="button"
            onClick={() => {
              setTab('byok');
              setErrorMsg('');
              setStatusMsg('');
            }}
            className={`inline-flex items-center justify-center gap-1.5 border-b-2 py-2 font-medium transition ${
              tab === 'byok'
                ? 'border-amberlink text-amber-200'
                : 'border-transparent text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <KeyRound className="h-3.5 w-3.5" />
            BYOK AI Keys
          </button>

          <button
            type="button"
            onClick={() => {
              setTab('support');
              setErrorMsg('');
              setStatusMsg('');
            }}
            className={`inline-flex items-center justify-center gap-1.5 border-b-2 py-2 font-medium transition ${
              tab === 'support'
                ? 'border-amberlink text-amber-200'
                : 'border-transparent text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Heart className="h-3.5 w-3.5" />
            Support Kestrel
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5 text-xs">
          {tab === 'byok' && (
            <form onSubmit={handleSaveByok} className="space-y-3">
              <p className="leading-relaxed text-zinc-300">
                Plug in your own API key (free BYOK) for{' '}
                <strong className="text-zinc-100">
                  AI Query Planning, Grounded Briefs &amp; Fact-Checks
                </strong>
                . Keys stay strictly inside your browser&apos;s{' '}
                <code className="font-mono text-amber-200">localStorage</code>.
              </p>

              <div className="space-y-1.5">
                <label className="block font-mono text-[10px] uppercase tracking-wider text-zinc-400">
                  AI Provider
                </label>
                <select
                  value={providerDraft}
                  onChange={(e) =>
                    handleProviderChange(e.target.value as AiProviderId)
                  }
                  className="w-full rounded-lg border border-hairline bg-obsidian px-3 py-2 text-xs text-zinc-100 outline-none focus:border-amberlink"
                >
                  {AI_PROVIDER_ORDER.map((pid) => (
                    <option key={pid} value={pid}>
                      {AI_PROVIDER_PRESETS[pid].label}
                    </option>
                  ))}
                </select>
              </div>

              {providerDraft === 'custom' && (
                <div className="space-y-1.5">
                  <label className="block font-mono text-[10px] uppercase tracking-wider text-zinc-400">
                    OpenAI-Compatible Base URL
                  </label>
                  <input
                    type="url"
                    value={baseUrlDraft}
                    onChange={(e) => setBaseUrlDraft(e.target.value)}
                    placeholder="https://api.example.com/v1"
                    className="w-full rounded-lg border border-hairline bg-obsidian px-3 py-2 font-mono text-xs text-zinc-100 outline-none focus:border-amberlink"
                  />
                </div>
              )}

              <div className="space-y-1.5">
                <label className="block font-mono text-[10px] uppercase tracking-wider text-zinc-400">
                  API Key ({activePreset.shortLabel})
                </label>
                <input
                  type="password"
                  value={keyDraft}
                  onChange={(e) => {
                    const val = e.target.value;
                    setKeyDraft(val);
                    const detected = detectProviderFromKeyPrefix(val);
                    if (
                      detected &&
                      providerDraft !== 'custom' &&
                      detected !== providerDraft
                    ) {
                      setProviderDraft(detected);
                      const nextPreset = AI_PROVIDER_PRESETS[detected];
                      if (nextPreset.defaultModel) {
                        setModelDraft(nextPreset.defaultModel);
                      }
                    }
                  }}
                  placeholder={activePreset.keyPlaceholder}
                  className="w-full rounded-lg border border-hairline bg-obsidian px-3 py-2 font-mono text-xs text-zinc-100 outline-none focus:border-amberlink"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block font-mono text-[10px] uppercase tracking-wider text-zinc-400">
                  Model ID
                </label>
                <input
                  type="text"
                  value={modelDraft}
                  onChange={(e) => setModelDraft(e.target.value)}
                  placeholder={activePreset.defaultModel || 'model-id'}
                  className="w-full rounded-lg border border-hairline bg-obsidian px-3 py-2 font-mono text-xs text-zinc-100 outline-none focus:border-amberlink"
                />
              </div>

              <div className="flex items-center justify-between gap-2 pt-1">
                {referralSignupUrl ? (
                  <a
                    href={referralSignupUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[11px] text-tealrecord hover:underline"
                  >
                    Get {activePreset.shortLabel} key{' '}
                    <ExternalLink className="h-3 w-3" />
                  </a>
                ) : (
                  <span className="text-[11px] text-zinc-500">
                    {activePreset.hint}
                  </span>
                )}
                <button
                  type="submit"
                  className="rounded-lg bg-amberlink px-4 py-2 text-xs font-semibold text-obsidian hover:bg-amber-400"
                >
                  Save AI Config
                </button>
              </div>
              <p className="border-t border-hairline pt-2.5 text-[11px] text-zinc-500">
                Web Search (Tavily / Brave / Serper), 3-Pass Deep Social Dork,
                and CourtListener tokens are also unlocked in Command Rail →
                Engines.
              </p>
            </form>
          )}

          {tab === 'support' && (
            <div className="space-y-4">
              <div className="space-y-2 rounded-xl border border-hairline bg-obsidian p-4">
                <div className="flex items-center gap-2 text-tealrecord">
                  <ShieldCheck className="h-4 w-4 shrink-0" />
                  <h3 className="font-semibold text-zinc-100">
                    Independent Research Infrastructure
                  </h3>
                </div>
                <p className="leading-relaxed text-zinc-400">
                  All 26 connectors, all 4 modes, multi-hop branching, exports,
                  and BYOK integrations work without an account or
                  subscription. Voluntary support and partner placements cover
                  hosting and maintenance.
                </p>

                {supportUrl ? (
                  <a
                    href={supportUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-2 inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-amberlink px-4 py-2.5 text-xs font-semibold text-obsidian hover:bg-amber-400"
                  >
                    <Heart className="h-3.5 w-3.5" />
                    {supportLabel}
                    <ExternalLink className="h-3 w-3" />
                  </a>
                ) : (
                  <p className="font-mono text-[11px] text-zinc-500">
                    Tip link opening soon — thank you for using and sharing
                    Kestrel.
                  </p>
                )}
              </div>

              {sponsor && sanitizeExternalUrl(sponsor.url) && (
                <a
                  href={sanitizeExternalUrl(sponsor.url)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center justify-between gap-3 rounded-xl border border-hairline bg-obsidian p-3.5 transition hover:border-amberlink/50"
                >
                  <div className="min-w-0">
                    <span className="font-mono text-[10px] uppercase tracking-wider text-amberlink">
                      {sponsor.badge || 'Partner'} · {sponsor.name}
                    </span>
                    <p className="mt-0.5 truncate text-xs text-zinc-300">
                      {sponsor.tagline}
                    </p>
                  </div>
                  <ExternalLink className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
                </a>
              )}

            </div>
          )}

          {errorMsg && (
            <p className="rounded-lg border border-roselore/40 bg-roselore/10 px-3 py-2 text-[11px] text-rose-200">
              {errorMsg}
            </p>
          )}
          {statusMsg && (
            <p className="rounded-lg border border-tealrecord/40 bg-tealrecord/10 px-3 py-2 text-[11px] text-teal-200">
              {statusMsg}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
