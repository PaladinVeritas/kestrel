import { AiProviderId } from '@/types/search';
import { RECOMMENDED_NANOGPT_MODELS } from '@/lib/sourcesMeta';
import { validateSafeOutboundUrl } from '@/lib/security';

export interface AiProviderModelPreset {
  id: string;
  label: string;
  badge?: string;
  note: string;
}

export interface AiProviderPreset {
  id: AiProviderId;
  label: string;
  shortLabel: string;
  baseUrl: string;
  keyPlaceholder: string;
  signupUrl: string;
  defaultModel: string;
  hint: string;
  recommendedModels: AiProviderModelPreset[];
}

export const AI_PROVIDER_ORDER: AiProviderId[] = [
  'openrouter',
  'openai',
  'deepseek',
  'groq',
  'nanogpt',
  'custom',
];

export const AI_PROVIDER_PRESETS: Record<AiProviderId, AiProviderPreset> = {
  openrouter: {
    id: 'openrouter',
    label: 'OpenRouter',
    shortLabel: 'OpenRouter',
    baseUrl: 'https://openrouter.ai/api/v1',
    keyPlaceholder: 'sk-or-v1-...',
    signupUrl: 'https://openrouter.ai/keys',
    defaultModel: 'deepseek/deepseek-chat-v3-0324',
    hint: 'Unified gateway for DeepSeek, Claude, GPT-4.1, and Gemini.',
    recommendedModels: [
      {
        id: 'deepseek/deepseek-chat-v3-0324',
        label: 'DeepSeek V3 (0324)',
        badge: 'Balanced',
        note: 'Fast, low-cost analytical briefings and strict JSON.',
      },
      {
        id: 'deepseek/deepseek-r1',
        label: 'DeepSeek R1',
        badge: 'Reasoning',
        note: 'Deep multi-hop reasoning across conflicting records.',
      },
      {
        id: 'anthropic/claude-3.7-sonnet',
        label: 'Claude 3.7 Sonnet',
        badge: 'Flagship',
        note: 'Sharp evidentiary synthesis and nuance.',
      },
      {
        id: 'openai/gpt-4.1-mini',
        label: 'GPT-4.1 Mini',
        badge: 'Fast',
        note: 'Low-latency factual summaries.',
      },
      {
        id: 'google/gemini-2.5-flash',
        label: 'Gemini 2.5 Flash',
        note: 'Long-context cross-source triage.',
      },
    ],
  },
  openai: {
    id: 'openai',
    label: 'OpenAI',
    shortLabel: 'OpenAI',
    baseUrl: 'https://api.openai.com/v1',
    keyPlaceholder: 'sk-proj-...',
    signupUrl: 'https://platform.openai.com/api-keys',
    defaultModel: 'gpt-4.1-mini',
    hint: 'Direct OpenAI API key.',
    recommendedModels: [
      {
        id: 'gpt-4.1-mini',
        label: 'GPT-4.1 Mini',
        badge: 'Recommended',
        note: 'Fast, affordable, high JSON reliability.',
      },
      {
        id: 'gpt-4.1',
        label: 'GPT-4.1',
        badge: 'Flagship',
        note: 'Full analytical capacity on dense dossiers.',
      },
      {
        id: 'o4-mini',
        label: 'o4-mini',
        badge: 'Reasoning',
        note: 'Step-by-step claim verification.',
      },
    ],
  },
  deepseek: {
    id: 'deepseek',
    label: 'DeepSeek',
    shortLabel: 'DeepSeek',
    baseUrl: 'https://api.deepseek.com/v1',
    keyPlaceholder: 'sk-...',
    signupUrl: 'https://platform.deepseek.com/api_keys',
    defaultModel: 'deepseek-chat',
    hint: 'Direct DeepSeek API key.',
    recommendedModels: [
      {
        id: 'deepseek-chat',
        label: 'DeepSeek Chat (V3)',
        badge: 'Recommended',
        note: 'Fast synthesis at very low token cost.',
      },
      {
        id: 'deepseek-reasoner',
        label: 'DeepSeek Reasoner (R1)',
        badge: 'Reasoning',
        note: 'Extended reasoning for complex claims.',
      },
    ],
  },
  groq: {
    id: 'groq',
    label: 'Groq',
    shortLabel: 'Groq',
    baseUrl: 'https://api.groq.com/openai/v1',
    keyPlaceholder: 'gsk_...',
    signupUrl: 'https://console.groq.com/keys',
    defaultModel: 'llama-3.3-70b-versatile',
    hint: 'Sub-second inference with free/low-cost tiers.',
    recommendedModels: [
      {
        id: 'llama-3.3-70b-versatile',
        label: 'Llama 3.3 70B Versatile',
        badge: 'Recommended',
        note: 'Sub-second analytical synthesis.',
      },
      {
        id: 'qwen-qwq-32b',
        label: 'Qwen QwQ 32B',
        badge: 'Reasoning',
        note: 'Reasoning model on Groq LPU.',
      },
    ],
  },
  nanogpt: {
    id: 'nanogpt',
    label: 'NanoGPT',
    shortLabel: 'NanoGPT',
    baseUrl: 'https://api.nano-gpt.com/api/v1',
    keyPlaceholder: 'sk-nano-...',
    signupUrl: 'https://nano-gpt.com/',
    defaultModel: 'deepseek/deepseek-v4-pro-0813',
    hint: 'Pay-per-prompt or subscription catalog on NanoGPT.',
    recommendedModels: RECOMMENDED_NANOGPT_MODELS,
  },
  custom: {
    id: 'custom',
    label: 'Custom OpenAI-Compatible',
    shortLabel: 'Custom URL',
    baseUrl: '',
    keyPlaceholder: 'sk-...',
    signupUrl: '',
    defaultModel: 'gpt-4.1-mini',
    hint: 'Any public HTTPS OpenAI-compatible /v1 endpoint.',
    recommendedModels: [],
  },
};

export function normalizeAiProvider(raw?: string | null): AiProviderId {
  const cleaned = raw?.trim().toLowerCase();
  if (
    cleaned === 'openrouter' ||
    cleaned === 'openai' ||
    cleaned === 'deepseek' ||
    cleaned === 'groq' ||
    cleaned === 'nanogpt' ||
    cleaned === 'custom'
  ) {
    return cleaned;
  }
  return 'openrouter';
}

export function detectProviderFromKeyPrefix(rawKey: string): AiProviderId | null {
  const k = rawKey.trim();
  if (!k) return null;
  if (k.startsWith('sk-nano')) return 'nanogpt';
  if (k.startsWith('sk-or-')) return 'openrouter';
  if (k.startsWith('gsk_')) return 'groq';
  return null;
}

export function resolveByokAiEndpoint(
  provider: AiProviderId,
  customBaseUrl?: string,
):
  | { ok: true; provider: AiProviderId; baseUrl: string }
  | { ok: false; reason: string } {
  if (provider !== 'custom') {
    const preset = AI_PROVIDER_PRESETS[provider];
    return { ok: true, provider, baseUrl: preset.baseUrl };
  }

  const trimmed = (customBaseUrl ?? '').trim();
  if (!trimmed) {
    return {
      ok: false,
      reason: 'Custom AI Base URL is required when Custom provider is selected.',
    };
  }

  const check = validateSafeOutboundUrl(trimmed, { allowLocalDev: false });
  if (!check.ok) {
    return { ok: false, reason: `Rejected Custom AI Base URL: ${check.reason}` };
  }
  if (!check.url.startsWith('https://')) {
    return { ok: false, reason: 'Rejected Custom AI Base URL: HTTPS is required' };
  }

  return {
    ok: true,
    provider: 'custom',
    baseUrl: check.url.replace(/\/chat\/completions$/i, '').replace(/\/+$/, ''),
  };
}
