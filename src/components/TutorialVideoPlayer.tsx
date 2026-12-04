'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Maximize2, Pause, Play, RotateCcw } from 'lucide-react';

interface TourChapter {
  id: string;
  index: string;
  label: string;
  title: string;
  start: number;
  end: number;
}

const TOUR_CHAPTERS: TourChapter[] = [
  {
    id: 'modes',
    index: '01',
    label: 'Modes',
    title: '4 Switchable Investigative Modes',
    start: 0,
    end: 7,
  },
  {
    id: 'sweep',
    index: '02',
    label: 'Sweep',
    title: '26-Source Federated Board',
    start: 7,
    end: 15,
  },
  {
    id: 'digest',
    index: '03',
    label: 'Digest',
    title: 'Deterministic Evidence Digest',
    start: 15,
    end: 23,
  },
  {
    id: 'branching',
    index: '04',
    label: 'Branching',
    title: 'Multi-Hop Branching & Focus',
    start: 23,
    end: 31,
  },
  {
    id: 'pro',
    index: '05',
    label: 'BYOK & Export',
    title: 'Free Multi-Provider BYOK & Exports',
    start: 31,
    end: 40,
  },
];

const TOTAL_DURATION_FALLBACK = 40;

function formatClock(sec: number): string {
  const whole = Math.max(0, Math.floor(sec));
  const m = Math.floor(whole / 60);
  const s = whole % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function TutorialVideoPlayer() {
  const containerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);

  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(TOTAL_DURATION_FALLBACK);
  const [hasStarted, setHasStarted] = useState(false);

  const activeChapterIndex = Math.max(
    0,
    TOUR_CHAPTERS.findIndex(
      (ch, idx) =>
        currentTime >= ch.start &&
        (currentTime < ch.end || idx === TOUR_CHAPTERS.length - 1),
    ),
  );
  const activeChapter = TOUR_CHAPTERS[activeChapterIndex] ?? TOUR_CHAPTERS[0];

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!prefersReducedMotion) {
      video
        .play()
        .then(() => {
          setPlaying(true);
          setHasStarted(true);
        })
        .catch(() => {
          setPlaying(false);
        });
    }
  }, []);

  const togglePlay = () => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) {
      video
        .play()
        .then(() => {
          setPlaying(true);
          setHasStarted(true);
        })
        .catch(() => {});
    } else {
      video.pause();
      setPlaying(false);
    }
  };

  const jumpToChapter = (chapter: TourChapter) => {
    const video = videoRef.current;
    if (!video) return;
    video.currentTime = chapter.start + 0.05;
    setCurrentTime(chapter.start + 0.05);
    setHasStarted(true);
    video
      .play()
      .then(() => setPlaying(true))
      .catch(() => {});
  };

  const handleScrub = (e: React.MouseEvent<HTMLDivElement>) => {
    const video = videoRef.current;
    if (!video || duration <= 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    const targetTime = ratio * duration;
    video.currentTime = targetTime;
    setCurrentTime(targetTime);
  };

  const handleFullscreen = () => {
    const target = containerRef.current ?? videoRef.current;
    if (!target) return;
    if (document.fullscreenElement) {
      void document.exitFullscreen();
    } else if (target.requestFullscreen) {
      void target.requestFullscreen();
    }
  };

  const progressPct =
    duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

  return (
    <div
      ref={containerRef}
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.code === 'Space') {
          e.preventDefault();
          togglePlay();
        }
      }}
      aria-label="Kestrel 40-second interactive feature tour video"
      className="overflow-hidden rounded-2xl border border-hairline bg-slatecard shadow-2xl outline-none focus-visible:border-amberlink/60"
    >
      {/* Top Status Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline bg-obsidian px-4 py-2.5 text-xs">
        <div className="flex items-center gap-2 min-w-0">
          <span className="h-2 w-2 shrink-0 rounded-full bg-amberlink" />
          <span className="font-mono text-[11px] font-semibold text-amberlink">
            {activeChapter.index} / 0{TOUR_CHAPTERS.length}
          </span>
          <span className="truncate font-medium text-zinc-200">
            {activeChapter.title}
          </span>
        </div>
        <span className="font-mono text-[11px] text-zinc-400">
          {formatClock(currentTime)} / {formatClock(duration)}
        </span>
      </div>

      {/* 16:9 Live UI Capture Canvas */}
      <div className="relative aspect-video w-full bg-obsidian">
        <video
          ref={videoRef}
          src="/demo/kestrel-tour.mp4"
          poster="/demo/kestrel-tour-poster.jpg"
          muted
          playsInline
          loop
          preload="metadata"
          onClick={togglePlay}
          onPlay={() => {
            setPlaying(true);
            setHasStarted(true);
          }}
          onPause={() => setPlaying(false)}
          onLoadedMetadata={(e) => {
            const d = e.currentTarget.duration;
            if (Number.isFinite(d) && d > 0) setDuration(d);
          }}
          onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
          className="h-full w-full cursor-pointer object-cover"
        />

        {(!playing || !hasStarted) && (
          <button
            type="button"
            onClick={togglePlay}
            aria-label="Play feature tour"
            className="absolute inset-0 flex items-center justify-center bg-black/35 transition hover:bg-black/25"
          >
            <span className="inline-flex items-center gap-2.5 rounded-full border border-amberlink/60 bg-obsidian px-5 py-2.5 text-xs font-semibold text-amber-200 shadow-xl">
              <Play className="h-4 w-4 fill-current text-amberlink" />
              Watch 40s Live Tour
            </span>
          </button>
        )}
      </div>

      {/* Scrubbable Progress Bar + Transport Controls */}
      <div className="border-t border-hairline bg-obsidian px-4 py-2.5 space-y-2.5">
        <div
          role="slider"
          aria-label="Video progress"
          aria-valuemin={0}
          aria-valuemax={Math.round(duration)}
          aria-valuenow={Math.round(currentTime)}
          tabIndex={0}
          onClick={handleScrub}
          className="relative h-2 w-full cursor-pointer overflow-hidden rounded-full bg-slatecard"
        >
          <div
            style={{ width: `${progressPct}%` }}
            className="h-full bg-amberlink transition-[width] duration-100"
          />
          {TOUR_CHAPTERS.slice(1).map((ch) => {
            const leftPct = duration > 0 ? (ch.start / duration) * 100 : 0;
            return (
              <span
                key={ch.id}
                style={{ left: `${leftPct}%` }}
                className="pointer-events-none absolute top-0 bottom-0 w-px bg-obsidian"
              />
            );
          })}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={togglePlay}
              className="inline-flex items-center gap-1.5 rounded-lg border border-hairline bg-slatecard px-2.5 py-1 text-xs font-medium text-zinc-200 hover:border-amberlink/50"
            >
              {playing ? (
                <>
                  <Pause className="h-3.5 w-3.5 text-amberlink" />
                  Pause
                </>
              ) : (
                <>
                  <Play className="h-3.5 w-3.5 text-amberlink" />
                  Play
                </>
              )}
            </button>
            <button
              type="button"
              onClick={() => jumpToChapter(TOUR_CHAPTERS[0])}
              title="Restart tour"
              className="inline-flex items-center gap-1 rounded-lg border border-hairline bg-slatecard px-2 py-1 text-xs text-zinc-400 hover:text-zinc-200"
            >
              <RotateCcw className="h-3 w-3" />
              <span className="hidden sm:inline">Restart</span>
            </button>
          </div>

          <button
            type="button"
            onClick={handleFullscreen}
            title="Toggle fullscreen"
            className="inline-flex items-center gap-1 rounded-lg border border-hairline bg-slatecard px-2.5 py-1 text-xs text-zinc-300 hover:border-amberlink/50"
          >
            <Maximize2 className="h-3 w-3" />
            <span className="hidden sm:inline">Fullscreen</span>
          </button>
        </div>

        {/* 5 Interactive Chapters */}
        <div className="flex gap-1.5 overflow-x-auto no-scrollbar pt-0.5 sm:grid sm:grid-cols-5 sm:overflow-visible">
          {TOUR_CHAPTERS.map((ch, idx) => {
            const active = idx === activeChapterIndex;
            return (
              <button
                key={ch.id}
                type="button"
                onClick={() => jumpToChapter(ch)}
                className={`shrink-0 rounded-xl border px-3 py-2 text-left transition ${
                  active
                    ? 'border-amberlink/70 bg-amberlink/10 text-amber-200'
                    : 'border-hairline bg-slatecard text-zinc-400 hover:border-zinc-600 hover:text-zinc-200'
                }`}
              >
                <div className="flex items-center justify-between gap-2 font-mono text-[10px]">
                  <span className={active ? 'text-amberlink' : 'text-zinc-500'}>
                    {ch.index}
                  </span>
                  <span className="text-zinc-500">{formatClock(ch.start)}</span>
                </div>
                <p className="mt-0.5 truncate text-xs font-semibold">
                  {ch.label}
                </p>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
