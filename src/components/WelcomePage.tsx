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
  ShieldCheck,
} from 'lucide-react';
import type { SponsorConfig } from '@/lib/supportConfig';
import { WORKSPACE_MODES, WORKSPACE_MODE_ORDER } from '@/lib/modes';
import { sanitizeExternalUrl } from '@/lib/security';
import { WorkspaceModeId } from '@/types/search';
import { TutorialVideoPlayer } from './TutorialVideoPlayer';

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
    a: 'No. All 26 sources, all 4 workspace modes, multi-hop branching, exports, and BYOK integrations work directly in your browser without registration.',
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
    <div className="min-h-screen bg-obsidian text-zinc-100">
      {/* Minimal Sticky Top Navigation */}
      <header className="sticky top-0 z-30 border-b border-hairline bg-obsidian md:bg-obsidian/90 md:backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <Link
            href="/"
            className="flex items-center gap-2.5 text-zinc-100 hover:text-amber-200"
          >
            <img
              src="/brand/kestrel-mark-128.png"
              alt="Kestrel"
              className="h-7 w-7 rounded-lg border border-amberlink/45 bg-obsidian object-cover"
            />
            <span className="font-mono text-xs font-bold tracking-wider">
              KESTREL
            </span>
          </Link>

          <nav className="hidden items-center gap-6 text-xs text-zinc-400 md:flex">
            <a href="#tour" className="hover:text-zinc-100">
              40s Tour
            </a>
            <a href="#modes" className="hover:text-zinc-100">
              Modes
            </a>
            <a href="#platform" className="hover:text-zinc-100">
              Platform
            </a>
            <a href="#faq" className="hover:text-zinc-100">
              FAQ
            </a>
          </nav>

          <div className="flex items-center gap-2">
            <Link
              href="/app?support=1"
              className="hidden items-center gap-1.5 rounded-lg border border-hairline bg-slatecard px-3 py-1.5 font-mono text-[11px] text-zinc-300 transition hover:border-amberlink/50 hover:text-amber-200 sm:inline-flex"
            >
              <Heart className="h-3 w-3 text-amberlink" />
              {cleanSupportLabel}
            </Link>
            <Link
              href="/app"
              className="inline-flex items-center gap-1.5 rounded-lg bg-amberlink px-3.5 py-1.5 text-xs font-semibold text-obsidian transition hover:bg-amber-400"
            >
              Launch App
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      </header>

      <main>
        {/* Hero */}
        <section className="relative overflow-hidden border-b border-hairline bg-board-grid-dark">
          <div className="mx-auto max-w-5xl px-4 py-16 text-center sm:px-6 sm:py-22">
            <div className="mx-auto mb-5 flex justify-center">
              <img
                src="/brand/kestrel-mark-256.png"
                alt="Kestrel emblem"
                className="h-16 w-16 rounded-2xl border border-amberlink/45 bg-obsidian object-cover shadow-[0_0_32px_rgba(217,155,56,0.18)] sm:h-20 sm:w-20"
              />
            </div>
            <div className="inline-flex items-center gap-2 rounded-full border border-hairline bg-slatecard px-3 py-1 font-mono text-[10px] uppercase tracking-wider text-amber-200">
              <span className="h-1.5 w-1.5 rounded-full bg-tealrecord" />
              26 Public Archives · Federated OSINT &amp; Research
            </div>

            <h1 className="mx-auto mt-5 max-w-3xl text-3xl font-semibold tracking-tight text-zinc-100 sm:text-5xl">
              Investigate beyond the front page.
            </h1>

            <p className="mx-auto mt-4 max-w-2xl text-sm leading-relaxed text-zinc-400 sm:text-base">
              Sweep FOIA releases, corporate LEI registries, RDAP &amp; CT logs,
              forums, rare archives, and live web into one interactive evidence
              whiteboard — local-first, no account required.
            </p>

            <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
              <Link
                href="/app"
                className="inline-flex items-center gap-2 rounded-xl bg-amberlink px-5 py-3 text-xs font-semibold text-obsidian shadow-lg transition hover:bg-amber-400 sm:text-sm"
              >
                Open Workbench
                <ArrowRight className="h-4 w-4" />
              </Link>
              <a
                href="#tour"
                className="inline-flex items-center gap-2 rounded-xl border border-hairline bg-slatecard px-5 py-3 text-xs font-medium text-zinc-200 transition hover:border-amberlink/50 sm:text-sm"
              >
                Watch 40s Tour
              </a>
            </div>

            <div className="mt-8 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 font-mono text-[11px] text-zinc-500">
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck className="h-3.5 w-3.5 text-tealrecord" />
                Browser-local Case Files
              </span>
              <span>•</span>
              <span>Multi-Provider BYOK</span>
              <span>•</span>
              <span>Independent &amp; Reader-Supported</span>
            </div>
          </div>
        </section>

        {/* Interactive Feature Tour Video */}
        <section id="tour" className="mx-auto max-w-5xl px-4 py-14 sm:px-6">
          <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="font-mono text-[11px] uppercase tracking-wider text-amberlink">
                40-Second Product Tour
              </p>
              <h2 className="mt-1 text-xl font-semibold tracking-tight text-zinc-100 sm:text-2xl">
                From raw query to mapped evidence graph
              </h2>
            </div>
            <p className="text-xs text-zinc-400">
              Click any chapter below the player to jump straight to a feature.
            </p>
          </div>

          <TutorialVideoPlayer />
        </section>

        {/* 4 Switchable Investigative Modes */}
        <section
          id="modes"
          className="border-t border-hairline bg-slatecard/35 py-14"
        >
          <div className="mx-auto max-w-5xl px-4 sm:px-6">
            <div className="mb-8 max-w-2xl">
              <p className="font-mono text-[11px] uppercase tracking-wider text-tealrecord">
                4 Switchable Workspace Modes
              </p>
              <h2 className="mt-1 text-xl font-semibold tracking-tight text-zinc-100 sm:text-2xl">
                One workspace, four specialized investigative pipelines
              </h2>
              <p className="mt-2 text-xs leading-relaxed text-zinc-400 sm:text-sm">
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
                    className="flex flex-col justify-between rounded-2xl border border-hairline bg-obsidian p-5 transition hover:border-amberlink/45"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <div className="inline-flex items-center gap-2">
                          <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-amberlink/40 bg-amberlink/10 text-amberlink">
                            <Icon className="h-4 w-4" />
                          </span>
                          <h3 className="text-sm font-semibold text-zinc-100">
                            {cfg.label}
                          </h3>
                        </div>
                        <span className="rounded border border-hairline bg-slatecard px-2 py-0.5 font-mono text-[10px] uppercase text-zinc-400">
                          {cfg.shortLabel}
                        </span>
                      </div>

                      <p className="mt-3 text-xs leading-relaxed text-zinc-400">
                        {cfg.tagline}
                      </p>

                      <div className="mt-3 flex flex-wrap gap-1.5">
                        {cfg.starterPrompts.slice(0, 3).map((sp) => (
                          <span
                            key={sp.title}
                            className="rounded border border-hairline bg-slatecard px-2 py-0.5 font-mono text-[10px] text-zinc-300"
                          >
                            {sp.tag}: {sp.title}
                          </span>
                        ))}
                      </div>
                    </div>

                    <div className="mt-4 border-t border-hairline/70 pt-3">
                      <Link
                        href={`/app?mode=${mid}`}
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-amberlink hover:text-amber-300"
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
        <section id="platform" className="border-t border-hairline py-14">
          <div className="mx-auto max-w-5xl px-4 sm:px-6">
            <div className="mb-8 max-w-2xl">
              <p className="font-mono text-[11px] uppercase tracking-wider text-amberlink">
                Built for Analysts
              </p>
              <h2 className="mt-1 text-xl font-semibold tracking-tight text-zinc-100 sm:text-2xl">
                Complete workbench, independently sustained.
              </h2>
              <p className="mt-2 text-xs leading-relaxed text-zinc-400 sm:text-sm">
                Every connector, canvas layout, and export is available without
                an account or subscription. Bring your own AI or search keys
                whenever you want model synthesis.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
              {/* Workbench Card */}
              <div className="flex flex-col justify-between rounded-2xl border border-tealrecord/45 bg-slatecard p-6">
                <div>
                  <div className="flex items-center justify-between">
                    <span className="text-base font-semibold text-zinc-100">
                      Kestrel Workbench
                    </span>
                    <span className="font-mono text-sm font-semibold text-tealrecord">
                      Included
                    </span>
                  </div>
                  <p className="mt-1.5 text-xs text-zinc-400">
                    Every connector, canvas layout, export, and BYOK integration
                    works right out of the box.
                  </p>

                  <ul className="mt-5 space-y-2.5 text-xs text-zinc-200">
                    <li className="flex items-start gap-2">
                      <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-tealrecord" />
                      <span>
                        <strong>All 26 Sources &amp; 4 Modes</strong> — Fast
                        &amp; Thorough sweeps, custom source toggles &amp; Deep
                        Social Dork
                      </span>
                    </li>
                    <li className="flex items-start gap-2">
                      <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-tealrecord" />
                      <span>
                        <strong>Multi-Provider BYOK</strong> — OpenRouter,
                        OpenAI, DeepSeek, Groq, NanoGPT, Custom URL + Tavily,
                        Brave, Serper, CourtListener
                      </span>
                    </li>
                    <li className="flex items-start gap-2">
                      <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-tealrecord" />
                      <span>
                        <strong>Full Whiteboard Scale</strong> — Unlimited
                        multi-hop branching, 16-card/+N expansion, Flow, Zones
                        &amp; Timeline
                      </span>
                    </li>
                    <li className="flex items-start gap-2">
                      <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-tealrecord" />
                      <span>
                        <strong>Unlimited Local Case Files</strong> &amp; 1-click{' '}
                        <code>.md</code> / <code>.json</code> dossier exports
                      </span>
                    </li>
                  </ul>
                </div>

                <Link
                  href="/app"
                  className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-amberlink px-4 py-2.5 text-xs font-semibold text-obsidian transition hover:bg-amber-400"
                >
                  Open Workbench
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>

              {/* Voluntary Support & Ethical Sponsor Slot */}
              <div className="flex flex-col justify-between rounded-2xl border border-hairline bg-slatecard p-6">
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-base font-semibold text-amber-200">
                      <Heart className="h-4 w-4 text-amberlink" />
                      Support Kestrel
                    </span>
                    <span className="font-mono text-xs text-zinc-400">
                      Independent Hosting
                    </span>
                  </div>
                  <p className="text-xs leading-relaxed text-zinc-300">
                    Kestrel is maintained independently without user tracking or
                    ad networks. Voluntary contributions and a single partner
                    placement cover server infrastructure.
                  </p>

                  {sponsor && safeSponsorUrl ? (
                    <a
                      href={safeSponsorUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center justify-between gap-3 rounded-xl border border-amberlink/35 bg-obsidian p-4 transition hover:border-amberlink"
                    >
                      <div className="min-w-0">
                        <span className="font-mono text-[10px] uppercase tracking-wider text-amberlink">
                          {sponsor.badge || 'Partner'} · {sponsor.name}
                        </span>
                        <p className="mt-1 text-xs text-zinc-300">
                          {sponsor.tagline}
                        </p>
                      </div>
                      <ExternalLink className="h-4 w-4 shrink-0 text-amberlink" />
                    </a>
                  ) : (
                    <div className="rounded-xl border border-dashed border-hairline bg-obsidian p-4 text-xs text-zinc-400">
                      <p className="font-mono text-[10px] uppercase tracking-wider text-zinc-500">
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
                    className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-xl border border-amberlink/60 bg-amberlink/15 px-4 py-2.5 text-xs font-semibold text-amber-200 transition hover:bg-amberlink/25"
                  >
                    <Heart className="h-3.5 w-3.5" />
                    {cleanSupportLabel}
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                ) : (
                  <Link
                    href="/app?support=1"
                    className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-xl border border-hairline bg-obsidian px-4 py-2.5 text-xs font-semibold text-zinc-200 transition hover:border-amberlink/60 hover:text-amber-200"
                  >
                    <Heart className="h-3.5 w-3.5 text-amberlink" />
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
          className="border-t border-hairline bg-slatecard/35 py-14"
        >
          <div className="mx-auto max-w-5xl px-4 sm:px-6">
            <h2 className="text-lg font-semibold tracking-tight text-zinc-100 sm:text-xl">
              Frequently Asked Questions
            </h2>
            <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2">
              {FAQS.map((item) => (
                <div
                  key={item.q}
                  className="rounded-xl border border-hairline bg-obsidian p-4"
                >
                  <h3 className="text-xs font-semibold text-zinc-100 sm:text-sm">
                    {item.q}
                  </h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-zinc-400">
                    {item.a}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-hairline bg-obsidian py-6">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 text-xs text-zinc-500 sm:px-6">
          <div className="flex items-center gap-2">
            <img
              src="/brand/kestrel-mark-128.png"
              alt=""
              className="h-5 w-5 rounded border border-hairline bg-obsidian object-cover"
            />
            <span className="font-mono font-semibold text-zinc-300">
              KESTREL
            </span>
            <span>· Open Investigative Whiteboard</span>
          </div>
          <div className="flex items-center gap-4">
            <a href="#tour" className="hover:text-zinc-300">
              40s Tour
            </a>
            <a href="#modes" className="hover:text-zinc-300">
              Modes
            </a>
            <a href="#platform" className="hover:text-zinc-300">
              Platform
            </a>
            <Link href="/app" className="text-amberlink hover:text-amber-300">
              Launch App →
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
