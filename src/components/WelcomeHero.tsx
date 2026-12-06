import React from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  BookOpen,
  FileText,
  GraduationCap,
  Landmark,
  MessagesSquare,
  Radar,
  ShieldCheck,
} from 'lucide-react';
import { ALL_SOURCES, TIER_META } from '@/lib/sourcesMeta';
import type { SourceTier } from '@/types/search';

const PIPELINE_STEPS = [
  { title: 'Prompt', caption: 'org · @handle · domain' },
  { title: 'Sweep', caption: '25 public sources' },
  { title: 'Merge & rank', caption: 'dedupe · corroborate' },
  { title: 'Bridge entities', caption: 'cross-source links' },
  { title: 'Evidence board', caption: 'tier pods · quick-peek · lanes' },
] as const;

const STEP_SECONDS = 2;

const TIER_TILES: { tier: SourceTier; icon: React.ComponentType<{ className?: string }> }[] = [
  { tier: 'primary', icon: Landmark },
  { tier: 'archive', icon: BookOpen },
  { tier: 'scholarship', icon: GraduationCap },
  { tier: 'community', icon: MessagesSquare },
  { tier: 'open_web', icon: Radar },
];

function tierCount(tier: SourceTier): number {
  return ALL_SOURCES.filter((s) => s.tier === tier).length;
}

const TILE_CLASS =
  'group flex h-full flex-col justify-between gap-6 rounded-xl border border-ink-line bg-ink-950/70 p-4 backdrop-blur-sm transition duration-300 hover:-translate-y-1 hover:border-tier-primary-dark/60 hover:shadow-[0_0_32px_rgba(45,212,191,0.18)]';

export function WelcomeHero() {
  return (
    <section className="relative overflow-hidden border-b border-ink-line bg-welcome-glow">
      <div
        aria-hidden="true"
        className="welcome-glow-layer animate-glow-drift pointer-events-none absolute -inset-[10%]"
      />

      <div className="relative mx-auto max-w-6xl px-4 pb-14 pt-16 sm:px-6 sm:pt-20">
        <div className="grid grid-cols-1 items-center gap-12 lg:grid-cols-[1.05fr_1fr]">
          {/* Left: headline + CTAs */}
          <div className="animate-fade-up">
            <div className="inline-flex items-center gap-2 rounded-full border border-ink-line bg-ink-900/80 px-3 py-1 font-mono text-[10px] uppercase tracking-wider text-ink-200">
              <span className="h-1.5 w-1.5 rounded-full bg-tier-primary-dark" />
              25 Public Archives · Federated OSINT &amp; Research
            </div>

            <h1 className="mt-5 text-4xl font-semibold leading-[1.05] tracking-tight text-ink-50 sm:text-6xl">
              Investigate{' '}
              <span className="bg-gradient-to-r from-tier-primary-dark to-ok-dark bg-clip-text text-transparent">
                beyond the front
              </span>{' '}
              page.
            </h1>

            <p className="mt-5 max-w-xl text-sm leading-relaxed text-ink-300 sm:text-base">
              Sweep FOIA releases, corporate LEI registries, RDAP &amp; CT logs,
              forums, rare archives, and live web into one interactive evidence
              whiteboard — local-first, no account required.
            </p>

            <div className="mt-7 flex flex-wrap items-center gap-3">
              <Link
                href="/app"
                className="inline-flex items-center gap-2 rounded-lg bg-gradient-to-r from-tier-primary-dark to-ok-dark px-5 py-3 text-xs font-semibold text-ink-950 shadow-[0_0_24px_rgba(45,212,191,0.3)] transition hover:brightness-110 sm:text-sm"
              >
                Open Workbench
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>

            <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-2 font-mono text-[11px] text-ink-500">
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck className="h-3.5 w-3.5 text-ok-dark" />
                Browser-local Case Files
              </span>
              <span>•</span>
              <span>Multi-Provider BYOK</span>
              <span>•</span>
              <span>Independent &amp; Reader-Supported</span>
            </div>
          </div>

          {/* Right: slanted pipeline staircase with walking highlight */}
          <div
            aria-label="How a Kestrel sweep works"
            className="relative hidden sm:block"
          >
            <ol className="relative mx-auto flex max-w-md flex-col gap-3 lg:max-w-none">
              {PIPELINE_STEPS.map((step, i) => (
                <li
                  key={step.title}
                  className="relative"
                  style={{ marginLeft: `${i * 9}%` }}
                >
                  {i > 0 && (
                    <span
                      aria-hidden="true"
                      style={{ animationDelay: `${i * STEP_SECONDS}s` }}
                      className="animate-connector-trace absolute -top-3 left-8 h-3 w-px bg-tier-primary-dark"
                    />
                  )}
                  <div
                    style={{ animationDelay: `${i * STEP_SECONDS}s` }}
                    className="animate-step-pulse w-56 -skew-x-12 rounded-md border border-ink-line bg-ink-900/60 px-5 py-3 backdrop-blur-sm"
                  >
                    <div className="skew-x-12">
                      <p className="flex items-center gap-2 text-sm font-medium text-ink-100">
                        <span className="font-mono text-[10px] text-tier-primary-dark">
                          {String(i + 1).padStart(2, '0')}
                        </span>
                        {step.title}
                      </p>
                      <p className="mt-0.5 font-mono text-[10px] text-ink-400">
                        {step.caption}
                      </p>
                    </div>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </div>

        {/* Tier tiles */}
        <div className="mt-14 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
          {TIER_TILES.map(({ tier, icon: Icon }, i) => (
            <div
              key={tier}
              className="animate-fade-up"
              style={{ animationDelay: `${200 + i * 80}ms` }}
            >
              <Link href="/app" className={TILE_CLASS}>
                <Icon
                  className={`h-6 w-6 ${TIER_META[tier].colorClass} transition group-hover:scale-110`}
                />
                <div>
                  <p className="text-xs font-medium text-ink-100">
                    {TIER_META[tier].label}
                  </p>
                  <p className="mt-0.5 font-mono text-[10px] text-ink-500">
                    {tierCount(tier)} sources
                  </p>
                </div>
              </Link>
            </div>
          ))}
          <div
            className="animate-fade-up"
            style={{ animationDelay: `${200 + TIER_TILES.length * 80}ms` }}
          >
            <Link href="/app" className={TILE_CLASS}>
              <FileText className="h-6 w-6 text-ink-50 transition group-hover:scale-110" />
              <div>
                <p className="text-xs font-medium text-ink-100">Deep Vaults</p>
                <p className="mt-0.5 font-mono text-[10px] text-ink-500">
                  one-click launchers
                </p>
              </div>
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
