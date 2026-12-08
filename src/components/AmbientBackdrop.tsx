'use client';

import React from 'react';

interface AmbientBackdropProps {
  dimmed?: boolean;
  paused?: boolean;
}

/**
 * Quiet, zero-CPU architectural 64px hairline grid with soft radial edge mask
 * matching the Intelligence Dossier gateway.
 */
export default function AmbientBackdrop({
  dimmed = false,
  paused = false,
}: AmbientBackdropProps) {
  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none fixed inset-0 z-0 overflow-hidden bg-[#050507] transition-opacity duration-500 ${
        paused ? 'opacity-20' : dimmed ? 'opacity-30' : 'opacity-100'
      }`}
    >
      <div className="bg-dossier-grid absolute inset-0" />
    </div>
  );
}
