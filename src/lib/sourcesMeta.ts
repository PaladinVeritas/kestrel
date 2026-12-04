import { AppSettings, SearchLens, SourceId, SourceTier } from '@/types/search';
import type { OsintTarget } from '@/lib/osintDetect';

export interface SourceDescriptor {
  id: SourceId;
  name: string;
  tier: SourceTier;
  /**
   * Specialist modes whose question this source answers. General ('all') runs
   * every source that has no `triggers`.
   */
  modes: Exclude<SearchLens, 'all'>[];
  /** Runs in any mode when the prompt is this kind of target (e.g. a domain). */
  triggers?: OsintTarget['kind'][];
  shortDesc: string;
  requiresKey?: boolean;
  defaultEnabled: boolean;
}

export const DEFAULT_BRIEF_MODEL = 'deepseek/deepseek-v4-pro-0813';
export const DEFAULT_PLANNER_MODEL = 'deepseek/deepseek-v4.1-flash';

export const RECOMMENDED_NANOGPT_MODELS: Array<{
  id: string;
  label: string;
  badge?: string;
  note: string;
}> = [
  {
    id: 'deepseek/deepseek-v4-pro-0813',
    label: 'DeepSeek V4 Pro (0813)',
    badge: 'Recommended Default',
    note: 'Flagship subscription model for accurate synthesis & strict citation grounding.',
  },
  {
    id: 'deepseek/deepseek-v4-pro-0813:thinking',
    label: 'DeepSeek V4 Pro :thinking',
    badge: 'Deep Reasoning',
    note: 'Slower step-by-step reasoning for dense contradictory dossiers.',
  },
  {
    id: 'z-ai/glm-5.3',
    label: 'GLM 5.3',
    note: 'Strong structured JSON compliance & cross-document synthesis.',
  },
  {
    id: 'moonshotai/kimi-k2.6',
    label: 'Kimi K2.6',
    note: 'Long-context investigative analyst across many retrieved records.',
  },
  {
    id: 'qwen/qwen3.5-397b-a17b',
    label: 'Qwen 3.5 397B',
    note: 'Large open MoE model with strong historical & esoteric breadth.',
  },
  {
    id: 'deepseek/deepseek-v4.1-flash',
    label: 'DeepSeek V4.1 Flash',
    badge: 'Fast',
    note: 'Ultra-low latency briefings and query planning.',
  },
];

export const ALL_SOURCES: SourceDescriptor[] = [
  {
    id: 'youtube',
    name: 'YouTube',
    tier: 'open_web',
    modes: [],
    shortDesc: 'Live YouTube video investigations, deep dives, podcasts & niche channels',
    defaultEnabled: true,
  },
  {
    id: 'free_web',
    name: 'Live Web',
    tier: 'open_web',
    modes: ['osint'],
    shortDesc: 'Live web & social profile search (LinkedIn, Instagram, portfolios)',
    requiresKey: false,
    defaultEnabled: true,
  },
  {
    id: 'google_news',
    name: 'Google News Press',
    tier: 'open_web',
    modes: ['osint'],
    shortDesc: 'Public regional & global press RSS mentions (native & diacritic-folded names)',
    defaultEnabled: true,
  },
  {
    id: 'wiby',
    name: 'Wiby Indie Web',
    tier: 'open_web',
    modes: ['deep'],
    shortDesc: 'Obscure, non-commercial, pre-SEO indie & esoteric personal websites',
    defaultEnabled: true,
  },
  {
    id: 'wikipedia',
    name: 'Wikipedia',
    tier: 'archive',
    modes: ['osint', 'primary', 'deep'],
    shortDesc: 'Encyclopedic baseline: who, what and when, used to anchor cross-source entities',
    defaultEnabled: true,
  },
  {
    id: 'internet_archive',
    name: 'Internet Archive',
    tier: 'archive',
    modes: ['deep'],
    shortDesc: 'Digitized books, documents, audio, video and preserved collections',
    defaultEnabled: true,
  },
  {
    id: 'open_library',
    name: 'Open Library',
    tier: 'archive',
    modes: ['deep'],
    shortDesc: 'Book catalogue: editions, authors, publishers and subjects, including out-of-print works',
    defaultEnabled: true,
  },
  {
    id: 'wikisource',
    name: 'Wikisource',
    tier: 'archive',
    modes: ['deep'],
    shortDesc: 'Transcribed public-domain source texts: laws, letters, speeches and historical documents',
    defaultEnabled: true,
  },
  {
    id: 'documentcloud',
    name: 'DocumentCloud',
    tier: 'primary',
    modes: ['primary'],
    shortDesc: 'FOIA releases, investigative journalism dumps & primary memos',
    defaultEnabled: true,
  },
  {
    id: 'federal_register',
    name: 'Federal Register',
    tier: 'primary',
    modes: ['primary'],
    shortDesc: 'US executive orders, declassification directives & federal agency notices',
    defaultEnabled: true,
  },
  {
    id: 'propublica',
    name: 'ProPublica 990s',
    tier: 'primary',
    modes: ['osint', 'primary'],
    shortDesc: 'IRS Form 990 filings for US nonprofits and foundations',
    defaultEnabled: true,
  },
  {
    id: 'sec_edgar',
    name: 'SEC EDGAR',
    tier: 'primary',
    modes: ['osint', 'primary'],
    shortDesc: 'Corporate filings, exhibits & institutional disclosures',
    defaultEnabled: true,
  },
  {
    id: 'openalex',
    name: 'OpenAlex',
    tier: 'scholarship',
    modes: [],
    shortDesc: '250M+ scholarly works with authors, institutions and citations',
    defaultEnabled: true,
  },
  {
    id: 'crossref',
    name: 'CrossRef',
    tier: 'scholarship',
    modes: [],
    shortDesc: 'DOI registry of journal articles, books, chapters and reports',
    defaultEnabled: true,
  },
  {
    id: 'gdelt',
    name: 'GDELT Global Press',
    tier: 'open_web',
    modes: ['deep'],
    shortDesc: 'Global news monitoring, including regional reporting that mainstream indexes miss',
    defaultEnabled: true,
  },
  {
    id: 'wayback',
    name: 'Wayback CDX',
    tier: 'open_web',
    modes: ['deep'],
    triggers: ['domain'],
    shortDesc: 'Vanished pages, early-web URLs & edited site snapshots',
    defaultEnabled: true,
  },
  {
    id: 'courtlistener',
    name: 'CourtListener',
    tier: 'primary',
    modes: ['primary'],
    shortDesc: 'Federal court opinions & dockets (optional free token in Settings)',
    requiresKey: true,
    defaultEnabled: true,
  },
  {
    id: 'littlesis',
    name: 'LittleSis Power Map',
    tier: 'primary',
    modes: ['osint', 'primary'],
    shortDesc: 'Public investigative database of executives, boards, donors, lobbyists & org networks',
    defaultEnabled: true,
  },
  {
    id: 'gleif',
    name: 'GLEIF Corporate LEI',
    tier: 'primary',
    modes: ['osint', 'primary'],
    shortDesc: 'Global Legal Entity Identifier registry — corporate jurisdictions, status & HQ',
    defaultEnabled: true,
  },
  {
    id: 'domain_osint',
    name: 'Domain Recon (RDAP/DNS/CT)',
    tier: 'primary',
    modes: [],
    triggers: ['domain'],
    shortDesc: 'Auto-runs on domain queries: RDAP registration, DNS TXT/MX/A & CertSpotter CT subdomains',
    defaultEnabled: true,
  },
  {
    id: 'custom',
    name: 'Custom sources',
    tier: 'archive',
    modes: ['osint', 'primary', 'deep'],
    shortDesc: 'Your own archive APIs and RSS/Atom feeds, set up below. Needs the local relay',
    defaultEnabled: true,
  },
  {
    id: 'whois',
    name: 'WHOIS (local relay)',
    tier: 'primary',
    modes: [],
    triggers: ['domain'],
    shortDesc: 'Raw registry WHOIS on domain queries; fills gaps RDAP misses (many country domains). Needs the local relay',
    defaultEnabled: true,
  },
  {
    id: 'reddit',
    name: 'Reddit (PullPush)',
    tier: 'community',
    modes: ['osint', 'deep'],
    shortDesc: 'Community discussions, investigative threads & author history via PullPush archive API',
    defaultEnabled: true,
  },
  {
    id: 'hackernews',
    name: 'Hacker News',
    tier: 'community',
    modes: ['osint'],
    shortDesc: 'Tech, infosec, startup & investigative discussions plus public user profiles',
    defaultEnabled: true,
  },
  {
    id: 'stackexchange',
    name: 'Stack Exchange',
    tier: 'community',
    modes: [],
    shortDesc: 'Expert Q&A across Security, Law, History & Skeptics communities',
    defaultEnabled: true,
  },
  {
    id: 'public_handles',
    name: 'Handle Pivot',
    tier: 'community',
    modes: ['osint'],
    triggers: ['handle'],
    shortDesc: 'Public profiles via GitHub, Bluesky, Mastodon, GitLab, Keybase proofs, HN & DEV (@handle or OSINT mode)',
    defaultEnabled: true,
  },
  {
    id: 'wikidata',
    name: 'Wikidata Entities',
    tier: 'archive',
    modes: ['osint', 'primary', 'deep'],
    shortDesc: 'Structured biographical & institutional anchors, aliases, occupations & official links',
    defaultEnabled: true,
  },
  {
    id: 'orcid',
    name: 'ORCID Researchers',
    tier: 'scholarship',
    modes: ['osint'],
    shortDesc: 'Public academic & scientific researcher registry with institutional affiliations',
    defaultEnabled: true,
  },
];

// General runs everything that needs no target; a specialist mode runs only the
// sources that answer its question; target tools run whenever the target appears.
export function sourceRunsInLens(
  meta: SourceDescriptor,
  lens: SearchLens,
  osintTarget: Pick<OsintTarget, 'kind'> | null,
): boolean {
  if (osintTarget && meta.triggers?.includes(osintTarget.kind)) return true;
  if (lens === 'all') return !meta.triggers;
  return meta.modes.includes(lens);
}

export const DEFAULT_ENABLED_SOURCES: Record<SourceId, boolean> = ALL_SOURCES.reduce(
  (acc, item) => {
    acc[item.id] = item.defaultEnabled;
    return acc;
  },
  {} as Record<SourceId, boolean>,
);

export const DEFAULT_APP_SETTINGS: AppSettings = {
  aiProvider: 'openrouter',
  aiBaseUrl: '',
  nanogptApiKey: '',
  nanogptModel: 'deepseek/deepseek-chat-v3-0324',
  freeWebProvider: 'tavily',
  freeWebApiKey: '',
  searxngUrl: '',
  courtlistenerToken: '',
  useAiPlanner: true,
  useAiSynthesis: true,
  deepSocialDork: false,
  sweepSpeed: 'fast',
  clientDirectFetch: true,
  relayEnabled: false,
  enabledSources: { ...DEFAULT_ENABLED_SOURCES },
};

export const TIER_META: Record<
  SourceTier,
  { label: string; colorClass: string; dotClass: string; badgeClass: string }
> = {
  primary: {
    label: 'Primary Record',
    colorClass: 'text-tealrecord',
    dotClass: 'bg-tealrecord',
    badgeClass: 'border-tealrecord/35 bg-tealrecord/10 text-tealrecord',
  },
  community: {
    label: 'Community & Forums',
    colorClass: 'text-orange-400',
    dotClass: 'bg-orange-400',
    badgeClass: 'border-orange-400/35 bg-orange-400/10 text-orange-300',
  },
  archive: {
    label: 'Rare Archive',
    colorClass: 'text-violetarchive',
    dotClass: 'bg-violetarchive',
    badgeClass: 'border-violetarchive/35 bg-violetarchive/10 text-violetarchive',
  },
  scholarship: {
    label: 'Hidden Scholarship',
    colorClass: 'text-sky-400',
    dotClass: 'bg-sky-400',
    badgeClass: 'border-sky-400/35 bg-sky-400/10 text-sky-300',
  },
  open_web: {
    label: 'Deep / Fringe Web',
    colorClass: 'text-amberlink',
    dotClass: 'bg-amberlink',
    badgeClass: 'border-amberlink/35 bg-amberlink/10 text-amberlink',
  },
};
