import React from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  Check,
  Compass,
  ExternalLink,
  FileText,
  Globe,
  Heart,
  Layers,
} from 'lucide-react';
import type { SponsorConfig } from '@/lib/supportConfig';
import { WORKSPACE_MODES, WORKSPACE_MODE_ORDER } from '@/lib/modes';
import { sanitizeExternalUrl } from '@/lib/security';
import { WorkspaceModeId } from '@/types/search';
import { WelcomeHero } from './WelcomeHero';

interface WelcomePageProps {
  supportUrl: string;
  supportLabel: string;
  sponsor: SponsorConfig | null;
}

const MODE_ICONS: Record<
  WorkspaceModeId,
  React.ComponentType<{ className?: string }>
> = {
  general: Compass,
  osint: Globe,
  foia: FileText,
  forensics: Layers,
};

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
    <div className="min-h-screen bg-ink-950 text-ink-100">
      {/* Minimal Sticky Top Navigation */}
      <header className="sticky top-0 z-30 border-b border-ink-line bg-ink-950 md:bg-ink-950/90 md:backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <Link
            href="/"
            className="flex items-center gap-2.5 text-ink-100 hover:text-ink-50"
          >
            <img
              src="/brand/kestrel-mark-128.png"
              alt="Kestrel"
              className="h-7 w-7 rounded-lg border border-ink-50/45 bg-ink-950 object-cover"
            />
            <span className="font-mono text-xs font-bold tracking-wider">
              KESTREL
            </span>
          </Link>

          <nav className="hidden items-center divide-x divide-ink-line rounded-lg border border-ink-line bg-ink-950/60 text-xs text-ink-300 md:flex">
            {[
              ['#walkthrough', 'Walkthrough'],
              ['#modes', 'Modes'],
              ['#platform', 'Platform'],
              ['#faq', 'FAQ'],
            ].map(([href, label]) => (
              <a
                key={href}
                href={href}
                className="px-3.5 py-1.5 transition hover:text-ink-50"
              >
                {label}
              </a>
            ))}
          </nav>

          <div className="flex items-center gap-2">
            <Link
              href="/app?support=1"
              className="hidden items-center gap-1.5 rounded-lg border border-ink-line bg-ink-900 px-3 py-1.5 font-mono text-[11px] text-ink-300 transition hover:border-ink-50/50 hover:text-ink-50 sm:inline-flex"
            >
              <Heart className="h-3 w-3 text-ink-50" />
              {cleanSupportLabel}
            </Link>
            <Link
              href="/app"
              className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-tier-primary-dark to-ok-dark px-3.5 py-1.5 text-xs font-semibold text-ink-950 transition hover:brightness-110"
            >
              Launch App
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      </header>

      <main>
        <WelcomeHero />

        {/* Dedicated Orbit Workflow Showcase */}
        <section id="walkthrough" className="bg-ink-950 py-14">
          <div className="mx-auto max-w-5xl px-4 sm:px-6">
            <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
              <div className="max-w-2xl">
                <p className="font-mono text-[11px] uppercase tracking-wider text-tier-primary-dark">
                  Orbit Workflow Walkthrough
                </p>
                <h2 className="mt-1 text-xl font-semibold tracking-tight text-ink-100 sm:text-2xl">
                  See a live investigation unfold on the board
                </h2>
                <p className="mt-2 text-xs leading-relaxed text-ink-400 sm:text-sm">
                  One sweep builds tier-grouped radial pods with inline source
                  quick-peek, deterministic outward lanes, ghost link previews,
                  and multi-hop branching.
                </p>
              </div>
              <Link
                href="/app"
                className="inline-flex items-center gap-1.5 rounded-lg border border-tier-primary-dark/40 bg-tier-primary-dark/10 px-3.5 py-2 text-xs font-semibold text-tier-primary-dark transition hover:border-tier-primary-dark/70 hover:bg-tier-primary-dark/15"
              >
                Try it live
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>

            <div className="overflow-hidden rounded-2xl border border-ink-line bg-ink-900 shadow-[0_0_48px_rgba(45,212,191,0.10)]">
              <div className="flex items-center justify-between gap-3 border-b border-ink-line bg-ink-900/90 px-4 py-2.5">
                <div className="flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-full bg-ink-700" />
                  <span className="h-2.5 w-2.5 rounded-full bg-ink-700" />
                  <span className="h-2.5 w-2.5 rounded-full bg-ink-700" />
                  <span className="ml-2 font-mono text-[11px] text-ink-400">
                    kestrel · /app — Orbit evidence board
                  </span>
                </div>
                <span className="hidden rounded border border-tier-primary-dark/35 bg-tier-primary-dark/10 px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider text-tier-primary-dark sm:inline-block">
                  5-step preview
                </span>
              </div>

              <img
                src="/demo/kestrel-orbit-workflow.gif"
                alt="Kestrel Orbit evidence board 5-step walkthrough showing tier-grouped radial pods, inline source quick-peek, lead placement into outward lanes, ghost link previews, and multi-hop branching"
                width={1024}
                height={624}
                loading="lazy"
                decoding="async"
                className="block h-auto w-full bg-ink-950"
              />
            </div>

            <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {[
                {
                  num: '01',
                  title: 'Tier-Grouped Pods',
                  desc: 'Five radial pods with full source names and quiet sources tucked away.',
                },
                {
                  num: '02',
                  title: 'Quick-Peek & Dossier',
                  desc: 'Inspect leads inline beside each pod or open the docked Dossier drawer.',
                },
                {
                  num: '03',
                  title: 'Outward Lanes',
                  desc: 'Place or drag leads onto structured, non-overlapping lanes as you build.',
                },
                {
                  num: '04',
                  title: 'Ghost Links & Branch',
                  desc: 'Preview corroborated links before connecting and branch outward per hop.',
                },
              ].map((step) => (
                <div
                  key={step.num}
                  className="rounded-xl border border-ink-line bg-ink-900/50 px-3.5 py-3"
                >
                  <p className="flex items-center gap-2 text-xs font-semibold text-ink-100">
                    <span className="font-mono text-[10px] text-tier-primary-dark">
                      {step.num}
                    </span>
                    {step.title}
                  </p>
                  <p className="mt-1 text-[11px] leading-relaxed text-ink-400">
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
          className="border-t border-ink-line bg-ink-900/35 py-14"
        >
          <div className="mx-auto max-w-5xl px-4 sm:px-6">
            <div className="mb-8 max-w-2xl">
              <p className="font-mono text-[11px] uppercase tracking-wider text-tier-primary-dark">
                4 Switchable Workspace Modes
              </p>
              <h2 className="mt-1 text-xl font-semibold tracking-tight text-ink-100 sm:text-2xl">
                One workspace, four specialized investigative pipelines
              </h2>
              <p className="mt-2 text-xs leading-relaxed text-ink-400 sm:text-sm">
                Switch modes in one click to adapt default lenses, starter leads,
                Evidence Digest telemetry, and Deep Vault priority.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {WORKSPACE_MODE_ORDER.map((mid) => {
                const cfg = WORKSPACE_MODES[mid];
                const Icon = MODE_ICONS[mid];
                return (
                  <div
                    key={mid}
                    className="flex flex-col justify-between rounded-2xl border border-ink-line bg-ink-950 p-5 transition duration-300 hover:-translate-y-0.5 hover:border-tier-primary-dark/50 hover:shadow-[0_0_28px_rgba(45,212,191,0.12)]"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <div className="inline-flex items-center gap-2">
                          <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-tier-primary-dark/40 bg-tier-primary-dark/10 text-tier-primary-dark">
                            <Icon className="h-4 w-4" />
                          </span>
                          <h3 className="text-sm font-semibold text-ink-100">
                            {cfg.label}
                          </h3>
                        </div>
                        <span className="rounded border border-tier-primary-dark/35 bg-tier-primary-dark/10 px-2 py-0.5 font-mono text-[9px] uppercase tracking-wider text-tier-primary-dark">
                          {cfg.shortLabel}
                        </span>
                      </div>

                      <p className="mt-3 text-xs leading-relaxed text-ink-400">
                        {cfg.tagline}
                      </p>

                      <div className="mt-3 flex flex-wrap gap-1.5">
                        {cfg.starterPrompts.slice(0, 3).map((sp) => (
                          <span
                            key={sp.title}
                            className="rounded border border-ink-line bg-ink-900 px-2 py-0.5 font-mono text-[10px] text-ink-300"
                          >
                            <span className="uppercase tracking-wider text-ink-500">{sp.tag}</span> {sp.title}
                          </span>
                        ))}
                      </div>
                    </div>

                    <div className="mt-4 border-t border-ink-line/70 pt-3">
                      <Link
                        href={`/app?mode=${mid}`}
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-tier-primary-dark transition hover:gap-2.5"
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
        <section id="platform" className="border-t border-ink-line py-14">
          <div className="mx-auto max-w-5xl px-4 sm:px-6">
            <div className="mb-8 max-w-2xl">
              <p className="font-mono text-[11px] uppercase tracking-wider text-tier-primary-dark">
                Built for Analysts
              </p>
              <h2 className="mt-1 text-xl font-semibold tracking-tight text-ink-100 sm:text-2xl">
                Complete workbench, independently sustained.
              </h2>
              <p className="mt-2 text-xs leading-relaxed text-ink-400 sm:text-sm">
                Every connector, canvas layout, and export is available without
                an account or subscription. Bring your own AI or search keys
                whenever you want model synthesis.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
              {/* Workbench Card */}
              <div className="flex flex-col justify-between rounded-2xl border border-ink-200/45 bg-ink-900 p-6">
                <div>
                  <div className="flex items-center justify-between">
                    <span className="text-base font-semibold text-ink-100">
                      Kestrel Workbench
                    </span>
                    <span className="font-mono text-sm font-semibold text-ink-200">
                      Included
                    </span>
                  </div>
                  <p className="mt-1.5 text-xs text-ink-400">
                    Every connector, canvas layout, export, and BYOK integration
                    works right out of the box.
                  </p>

                  <ul className="mt-5 space-y-2.5 text-xs text-ink-200">
                    <li className="flex items-start gap-2">
                      <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ok-dark" />
                      <span>
                        <strong>All 25 Sources &amp; 4 Modes</strong> — Fast
                        &amp; Thorough sweeps, per-source toggles &amp; Deep
                        Social Dork
                      </span>
                    </li>
                    <li className="flex items-start gap-2">
                      <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ok-dark" />
                      <span>
                        <strong>Multi-Provider BYOK</strong> — OpenRouter,
                        OpenAI, DeepSeek, Groq, NanoGPT, Custom URL + Tavily,
                        Brave, Serper, CourtListener
                      </span>
                    </li>
                    <li className="flex items-start gap-2">
                      <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ok-dark" />
                      <span>
                        <strong>Full Whiteboard Scale</strong> — Unlimited
                        multi-hop branching, Tier-Grouped Radial Pods with inline
                        source quick-peek, structured Orbit lanes, Matrix &amp; Timeline
                      </span>
                    </li>
                    <li className="flex items-start gap-2">
                      <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ok-dark" />
                      <span>
                        <strong>Unlimited Local Case Files</strong> &amp; 1-click{' '}
                        <code>.md</code> / <code>.json</code> dossier exports
                      </span>
                    </li>
                  </ul>
                </div>

                <Link
                  href="/app"
                  className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-ink-50 px-4 py-2.5 text-xs font-semibold text-ink-950 transition hover:bg-ink-200"
                >
                  Open Workbench
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>

              {/* Voluntary Support & Ethical Sponsor Slot */}
              <div className="flex flex-col justify-between rounded-2xl border border-ink-line bg-ink-900 p-6">
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-base font-semibold text-ink-50">
                      <Heart className="h-4 w-4 text-ink-50" />
                      Support Kestrel
                    </span>
                    <span className="font-mono text-xs text-ink-400">
                      Independent Hosting
                    </span>
                  </div>
                  <p className="text-xs leading-relaxed text-ink-300">
                    Kestrel is maintained independently without user tracking or
                    ad networks. Voluntary contributions and a single partner
                    placement cover server infrastructure.
                  </p>

                  {sponsor && safeSponsorUrl ? (
                    <a
                      href={safeSponsorUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center justify-between gap-3 rounded-xl border border-ink-50/35 bg-ink-950 p-4 transition hover:border-ink-50"
                    >
                      <div className="min-w-0">
                        <span className="font-mono text-[10px] uppercase tracking-wider text-ink-50">
                          {sponsor.badge || 'Partner'} · {sponsor.name}
                        </span>
                        <p className="mt-1 text-xs text-ink-300">
                          {sponsor.tagline}
                        </p>
                      </div>
                      <ExternalLink className="h-4 w-4 shrink-0 text-ink-50" />
                    </a>
                  ) : (
                    <div className="rounded-xl border border-dashed border-ink-line bg-ink-950 p-4 text-xs text-ink-400">
                      <p className="font-mono text-[10px] uppercase tracking-wider text-ink-500">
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
                    className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-xl border border-ink-50/60 bg-ink-50/15 px-4 py-2.5 text-xs font-semibold text-ink-50 transition hover:bg-ink-50/25"
                  >
                    <Heart className="h-3.5 w-3.5" />
                    {cleanSupportLabel}
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                ) : (
                  <Link
                    href="/app?support=1"
                    className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-xl border border-ink-line bg-ink-950 px-4 py-2.5 text-xs font-semibold text-ink-200 transition hover:border-ink-50/60 hover:text-ink-50"
                  >
                    <Heart className="h-3.5 w-3.5 text-ink-50" />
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
          className="border-t border-ink-line bg-ink-900/35 py-14"
        >
          <div className="mx-auto max-w-5xl px-4 sm:px-6">
            <h2 className="text-lg font-semibold tracking-tight text-ink-100 sm:text-xl">
              Frequently Asked Questions
            </h2>
            <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2">
              {FAQS.map((item) => (
                <div
                  key={item.q}
                  className="rounded-xl border border-ink-line bg-ink-950 p-4"
                >
                  <h3 className="text-xs font-semibold text-ink-100 sm:text-sm">
                    {item.q}
                  </h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-ink-400">
                    {item.a}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-ink-line bg-ink-950 py-6">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 text-xs text-ink-500 sm:px-6">
          <div className="flex items-center gap-2">
            <img
              src="/brand/kestrel-mark-128.png"
              alt=""
              className="h-5 w-5 rounded border border-ink-line bg-ink-950 object-cover"
            />
            <span className="font-mono font-semibold text-ink-300">
              KESTREL
            </span>
            <span>· Open Investigative Whiteboard</span>
          </div>
          <div className="flex items-center gap-4">
            <a href="#walkthrough" className="hover:text-ink-300">
              Walkthrough
            </a>
            <a href="#modes" className="hover:text-ink-300">
              Modes
            </a>
            <a href="#platform" className="hover:text-ink-300">
              Platform
            </a>
            <Link href="/app" className="text-tier-primary-dark hover:brightness-110">
              Launch App →
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
