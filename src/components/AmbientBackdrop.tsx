'use client';

import React from 'react';

interface AmbientBackdropProps {
  dimmed?: boolean;
  paused?: boolean;
}

/**
 * Quiet, zero-CPU architectural dot grid with a subtle top vignette.
 * Replaces continuous canvas animation loops for cleaner focus and battery life.
 */
export default function AmbientBackdrop({
  dimmed = false,
  paused = false,
}: AmbientBackdropProps) {
  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none fixed inset-0 z-0 overflow-hidden transition-opacity duration-500 ${
        paused ? 'opacity-20' : dimmed ? 'opacity-30' : 'opacity-75'
      }`}
    >
      <div
        className="absolute inset-0"
        style={{
          backgroundImage:
            'radial-gradient(rgba(148, 163, 184, 0.16) 1px, transparent 1px)',
          backgroundSize: '26px 26px',
        }}
      />
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse 68% 44% at 50% 18%, rgba(217, 155, 56, 0.045), transparent 72%)',
        }}
      />
    </div>
  );
}
