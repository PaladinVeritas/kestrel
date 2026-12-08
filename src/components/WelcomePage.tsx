import React from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  ExternalLink,
  Heart,
  ShieldCheck,
} from 'lucide-react';
import type { SponsorConfig } from '@/lib/supportConfig';
import {
  inferModeFromLens,
  WORKSPACE_MODES,
  WORKSPACE_MODE_ORDER,
} from '@/lib/modes';
import { ALL_SOURCES, sourceRunsInLens } from '@/lib/sourcesMeta';
import { sanitizeExternalUrl } from '@/lib/security';
import { KestrelMark } from './KestrelMark';
import { HomeGatewayHero } from './HomeGatewayHero';
import { MODE_ICON } from './boardIcons';

interface WelcomePageProps {
  supportUrl: string;
  supportLabel: string;
  sponsor: SponsorConfig | null;
}

const FAQS = [
  {
    q: 'Do I need an account or subscription to use Kestrel?',
    a: 'No. All 25 sources, all 4 workspace modes, multi-hop branching, exports, and BYOK integrations work directly in your browser without registration.',
  },
  {
    q: 'Do you store my searches, Case Files, or API keys?',
    a: 'No. Case Files, pinned leads, notes, and any BYOK API keys stay strictly inside your own browser localStorage — never saved in a server database.',
  },
  {
    q: 'Which AI and Search providers can I connect?',
    a: 'Connect your own keys from OpenRouter, OpenAI, DeepSeek, Groq, NanoGPT, or any HTTPS OpenAI-compatible endpoint — plus Tavily, Brave Search, Serper, and CourtListener.',
  },
  {
    q: 'How is hosting sustained?',
    a: 'Deterministic digests and browser-direct public archive sweeps keep infrastructure lean, supported by voluntary Ko-fi backers, optional provider referrals, and a single non-tracking partner placement.',
  },
];

export function WelcomePage({
  supportUrl,
  supportLabel,
  sponsor,
}: WelcomePageProps) {
  const safeSupportUrl = sanitizeExternalUrl(supportUrl);
  const safeSponsorUrl = sponsor ? sanitizeExternalUrl(sponsor.url) : '';
  const cleanSupportLabel = supportLabel?.trim() || 'Support Kestrel';

  return (
    <div className="min-h-screen bg-[#050507] text-ink-100">
      <main>
        {/* Above-the-Fold 1-Hop Intelligence Dossier Search Gateway */}
        <HomeGatewayHero sponsor={sponsor} />

        {/* Dedicated Orbit Workflow Showcase */}
        <section id="walkthrough" className="bg-[#050507] py-16">
          <div className="mx-auto max-w-5xl px-4 sm:px-6">
            <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
              <div className="max-w-2xl">
                <p className="font-mono text-[10.5px] uppercase tracking-[0.18em] text-tier-primary-dark">
                  01 · Orbit Workflow Walkthrough
                </p>
                <h2 className="mt-1.5 text-xl font-semibold tracking-tight text-ink-50 sm:text-2xl">
                  See a live investigation unfold on the board
                </h2>
                <p className="mt-2 text-xs leading-relaxed text-[#8E8E9A] sm:text-sm">
                  One sweep builds a 3-ring constellation with inline source
                  quick-peek, ghost link previews, multi-hop branching, and
                  on-demand Organizer, Timeline, Digest, and Vault sheets.
                </p>
              </div>
              <Link
                href="/app?q=cloudflare.com&mode=osint"
                className="inline-flex items-center gap-1.5 rounded-md border border-tier-primary-dark/45 bg-tier-primary-dark/10 px-3.5 py-2 font-mono text-[11px] font-semibold text-tier-primary-dark transition hover:bg-tier-primary-dark hover:text-[#050507]"
              >
                Run live example
                <ArrowUpRight className="h-3.5 w-3.5" />
              </Link>
            </div>

            <div className="overflow-hidden rounded-lg border border-[#22222A] bg-[#0A0A0D]">
              <div className="flex items-center justify-between gap-3 border-b border-[#1E1E26] bg-[#08080B] px-4 py-2.5">
                <div className="flex items-center gap-2">
                  <span className="h-2 w-2 rounded-full bg-[#2B2B34]" />
                  <span className="h-2 w-2 rounded-full bg-[#2B2B34]" />
                  <span className="h-2 w-2 rounded-full bg-[#2B2B34]" />
                  <span className="ml-2 font-mono text-[11px] text-[#7D7D88]">
                    kestrel · /app — 3-ring Orbit &amp; workspace dock
                  </span>
                </div>
                <span className="hidden rounded border border-tier-primary-dark/35 bg-tier-primary-dark/10 px-2 py-0.5 font-mono text-[9.5px] uppercase tracking-wider text-tier-primary-dark sm:inline-block">
                  7-step tour
                </span>
              </div>

              <img
                src="/demo/kestrel-showcase.gif"
                alt="Kestrel 7-step walkthrough: Home Gateway, 3-ring Constellation Orbit depth toggle, Source Quick-Peek and star placement, Ghost Link previews, multi-hop branching, File Organizer and Chronology Timeline spotlight, and Evidence Digest with Deep Vaults"
                width={1120}
                height={660}
                loading="lazy"
                decoding="async"
                className="block h-auto w-full bg-[#050507]"
              />
            </div>

            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {[
                {
                  num: '01',
                  title: '3-Ring Constellation',
                  desc: 'Inquiry Hub orbited by Tier Medallions, Source Orbs, and Ring-3 Lead Stars with Icons / Sources / Stars depth control.',
                },
                {
                  num: '02',
                  title: 'Quick-Peek & Star Placement',
                  desc: 'Inspect leads inline beside any source orb and place key records onto the canvas with contextual dock actions.',
                },
                {
                  num: '03',
                  title: 'Ghost Links & Multi-Hop Trails',
                  desc: 'Preview corroborated connections before committing links and branch outward into connected multi-hop constellations.',
                },
                {
                  num: '04',
                  title: 'Organizer, Timeline & Digest',
                  desc: 'Open the hideable File Organizer, Chronology Era Scrubber, zero-AI Evidence Digest, and Deep Vaults from the bottom dock.',
                },
              ].map((step) => (
                <div
                  key={step.num}
                  className="rounded-md border border-[#1E1E26] bg-[#0A0A0D] px-3.5 py-3"
                >
                  <p className="flex items-center gap-2 text-xs font-semibold text-ink-100">
                    <span className="font-mono text-[10px] text-tier-primary-dark">
                      {step.num}
                    </span>
                    {step.title}
                  </p>
                  <p className="mt-1 text-[11px] leading-relaxed text-[#8A8A96]">
                    {step.desc}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* 4 Switchable Investigative Modes */}
        <section
          id="modes"
          className="border-t border-[#1A1A21] bg-[#07070A] py-16"
        >
          <div className="mx-auto max-w-5xl px-4 sm:px-6">
            <div className="mb-8 max-w-2xl">
              <p className="font-mono text-[10.5px] uppercase tracking-[0.18em] text-tier-primary-dark">
                02 · 4 Switchable Modes
              </p>
              <h2 className="mt-1.5 text-xl font-semibold tracking-tight text-ink-50 sm:text-2xl">
                One workspace, four specialized investigative pipelines
              </h2>
              <p className="mt-2 text-xs leading-relaxed text-[#8E8E9A] sm:text-sm">
                Switch modes in one click to focus active connectors, starter
                leads, Evidence Digest telemetry, and Deep Vault priority.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              {WORKSPACE_MODE_ORDER.map((mid) => {
                const cfg = WORKSPACE_MODES[mid];
                const Icon = MODE_ICON[mid];
                const sourceCount = ALL_SOURCES.filter((s) =>
                  sourceRunsInLens(s, cfg.defaultLens, null),
                ).length;

                return (
                  <div
                    key={mid}
                    className="flex flex-col justify-between rounded-md border border-[#1F1F28] bg-[#0A0A0D] p-5 transition hover:border-[#32323F]"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <div className="inline-flex items-center gap-2.5">
                          <span className="flex h-8 w-8 items-center justify-center rounded-md border border-[#262630] bg-[#0E0E13] text-tier-primary-dark">
                            <Icon className="h-4 w-4" />
                          </span>
                          <h3 className="text-sm font-semibold text-ink-50">
                            {cfg.label}
                          </h3>
                        </div>
                        <span className="rounded border border-[#23232D] bg-[#0E0E13] px-2 py-0.5 font-mono text-[10px] text-[#8E8E9A]">
                          {sourceCount} sources
                        </span>
                      </div>

                      <p className="mt-3 text-xs leading-relaxed text-[#8E8E9A]">
                        {cfg.tagline}
                      </p>

                      <div className="mt-3.5 flex flex-wrap gap-1.5">
                        {cfg.starterPrompts.slice(0, 3).map((sp) => {
                          const targetMode = inferModeFromLens(sp.lens);
                          const href = `/app?q=${encodeURIComponent(sp.prompt)}&mode=${targetMode}`;
                          return (
                            <Link
                              key={sp.title}
                              href={href}
                              className="inline-flex items-center gap-1.5 rounded border border-[#1E1E26] bg-[#07070A] px-2 py-1 font-mono text-[10px] text-ink-300 transition hover:border-tier-primary-dark/45 hover:text-ink-50"
                            >
                              <span className="uppercase tracking-wider text-[#666672]">
                                {sp.tag}
                              </span>
                              <span>{sp.title}</span>
                            </Link>
                          );
                        })}
                      </div>
                    </div>

                    <div className="mt-4 border-t border-[#1A1A22] pt-3">
                      <Link
                        href={`/app?mode=${mid}`}
                        className="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold text-tier-primary-dark transition hover:gap-2.5"
                      >
                        Open {cfg.shortLabel} Mode
                        <ArrowRight className="h-3.5 w-3.5" />
                      </Link>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Platform & Support */}
        <section id="platform" className="border-t border-[#1A1A21] bg-[#050507] py-16">
          <div className="mx-auto max-w-5xl px-4 sm:px-6">
            <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
              <div className="max-w-2xl">
                <p className="font-mono text-[10.5px] uppercase tracking-[0.18em] text-tier-primary-dark">
                  03 · Built for Analysts
                </p>
                <h2 className="mt-1.5 text-xl font-semibold tracking-tight text-ink-50 sm:text-2xl">
                  Complete workbench, local-first &amp; independently sustained.
                </h2>
                <p className="mt-2 text-xs leading-relaxed text-[#8E8E9A] sm:text-sm">
                  Every connector, canvas layout, and export is available without
                  an account or subscription. Bring your own AI or search keys
                  whenever you want model synthesis.
                </p>
              </div>
              <div className="inline-flex items-center gap-2 font-mono text-[10.5px] text-[#7D7D88]">
                <ShieldCheck className="h-3.5 w-3.5 text-tier-primary-dark" />
                <span>Zero server-side user storage</span>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {/* Workbench Card */}
              <div className="flex flex-col justify-between rounded-md border border-[#24242E] bg-[#0A0A0D] p-6">
                <div>
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold text-ink-50">
                      Kestrel Workbench
                    </span>
                    <span className="rounded border border-tier-primary-dark/35 bg-tier-primary-dark/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-tier-primary-dark">
                      Open Access
                    </span>
                  </div>
                  <p className="mt-1.5 text-xs text-[#8E8E9A]">
                    Every connector, canvas layout, export, and BYOK integration
                    works right out of the box.
                  </p>

                  <ul className="mt-5 space-y-2.5 text-xs text-ink-200">
                    <li className="flex items-start gap-2">
                      <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-tier-primary-dark" />
                      <span>
                        <strong>All 25 Sources &amp; 4 Modes</strong> — Fast
                        &amp; Thorough sweeps, per-source toggles &amp; Deep
                        Social Dork
                      </span>
                    </li>
                    <li className="flex items-start gap-2">
                      <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-tier-primary-dark" />
                      <span>
                        <strong>Multi-Provider BYOK</strong> — OpenRouter,
                        OpenAI, DeepSeek, Groq, NanoGPT, Custom URL + Tavily,
                        Brave, Serper, CourtListener
                      </span>
                    </li>
                    <li className="flex items-start gap-2">
                      <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-tier-primary-dark" />
                      <span>
                        <strong>Full Whiteboard Scale</strong> — Unlimited
                        multi-hop branching, Tier-Grouped Radial Pods with inline
                        source quick-peek, structured Orbit lanes, File Organizer &amp; Timeline addons
                      </span>
                    </li>
                    <li className="flex items-start gap-2">
                      <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-tier-primary-dark" />
                      <span>
                        <strong>Unlimited Local Case Files</strong> &amp; 1-click{' '}
                        <code>.md</code> / <code>.json</code> dossier exports
                      </span>
                    </li>
                  </ul>
                </div>

                <Link
                  href="/app"
                  className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-md border border-tier-primary-dark/45 bg-tier-primary-dark/12 px-4 py-2.5 font-mono text-xs font-semibold text-tier-primary-dark transition hover:bg-tier-primary-dark hover:text-[#050507]"
                >
                  Open Workbench
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>

              {/* Voluntary Support & Ethical Sponsor Slot */}
              <div className="flex flex-col justify-between rounded-md border border-[#1E1E26] bg-[#0A0A0D] p-6">
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-ink-50">
                      <Heart className="h-3.5 w-3.5 text-tier-primary-dark" />
                      Support Kestrel
                    </span>
                    <span className="font-mono text-[10.5px] text-[#7D7D88]">
                      Independent Hosting
                    </span>
                  </div>
                  <p className="text-xs leading-relaxed text-[#9A9AA4]">
                    Kestrel is maintained independently without user tracking or
                    ad networks. Voluntary contributions and a single partner
                    placement cover server infrastructure.
                  </p>

                  {sponsor && safeSponsorUrl ? (
                    <a
                      href={safeSponsorUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center justify-between gap-3 rounded-md border border-[#2A2A35] bg-[#07070A] p-4 transition hover:border-tier-primary-dark/50"
                    >
                      <div className="min-w-0">
                        <span className="font-mono text-[10px] uppercase tracking-wider text-tier-primary-dark">
                          {sponsor.badge || 'Partner'} · {sponsor.name}
                        </span>
                        <p className="mt-1 text-xs text-ink-300">
                          {sponsor.tagline}
                        </p>
                      </div>
                      <ExternalLink className="h-4 w-4 shrink-0 text-ink-300" />
                    </a>
                  ) : (
                    <div className="rounded-md border border-dashed border-[#24242E] bg-[#07070A] p-4 text-xs text-[#8E8E9A]">
                      <p className="font-mono text-[10px] uppercase tracking-wider text-[#666672]">
                        Ethical Sponsor Slot
                      </p>
                      <p className="mt-1 leading-relaxed">
                        One quiet, tracker-free placement for aligned OSINT,
                        privacy, or developer tools — configured at runtime with
                        zero ad networks.
                      </p>
                    </div>
                  )}
                </div>

                {safeSupportUrl ? (
                  <a
                    href={safeSupportUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-md border border-[#2A2A34] bg-[#111116] px-4 py-2.5 font-mono text-xs font-semibold text-ink-100 transition hover:border-ink-400 hover:text-ink-50"
                  >
                    <Heart className="h-3.5 w-3.5" />
                    {cleanSupportLabel}
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                ) : (
                  <Link
                    href="/app?support=1"
                    className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-md border border-[#2A2A34] bg-[#111116] px-4 py-2.5 font-mono text-xs font-semibold text-ink-200 transition hover:border-ink-400 hover:text-ink-50"
                  >
                    <Heart className="h-3.5 w-3.5 text-tier-primary-dark" />
                    Support &amp; BYOK Guide
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* Micro-FAQ */}
        <section
          id="faq"
          className="border-t border-[#1A1A21] bg-[#07070A] py-16"
        >
          <div className="mx-auto max-w-5xl px-4 sm:px-6">
            <p className="font-mono text-[10.5px] uppercase tracking-[0.18em] text-tier-primary-dark">
              04 · FAQ
            </p>
            <h2 className="mt-1.5 text-lg font-semibold tracking-tight text-ink-50 sm:text-xl">
              Frequently Asked Questions
            </h2>
            <div className="mt-6 grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              {FAQS.map((item) => (
                <div
                  key={item.q}
                  className="rounded-md border border-[#1E1E26] bg-[#0A0A0D] p-4"
                >
                  <h3 className="text-xs font-semibold text-ink-100 sm:text-sm">
                    {item.q}
                  </h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-[#8E8E9A]">
                    {item.a}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-[#1A1A21] bg-[#050507] py-6">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 text-xs text-[#6E6E78] sm:px-6">
          <div className="flex items-center gap-2">
            <KestrelMark className="h-4 w-4 shrink-0" />
            <span className="font-mono font-semibold tracking-[0.16em] text-ink-300">
              KESTREL
            </span>
            <span>· Open Investigative Whiteboard</span>
          </div>
          <div className="flex items-center gap-4 font-mono text-[11px]">
            <a href="#walkthrough" className="transition hover:text-ink-200">
              Walkthrough
            </a>
            <a href="#modes" className="transition hover:text-ink-200">
              Modes
            </a>
            <a href="#platform" className="transition hover:text-ink-200">
              Platform
            </a>
            <Link href="/app" className="text-tier-primary-dark transition hover:brightness-110">
              Workbench →
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
