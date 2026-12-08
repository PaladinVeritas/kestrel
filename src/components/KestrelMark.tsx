import React from 'react';
import { INK, TIER, TIER_DARK } from '@/lib/palette';

export interface KestrelMarkProps extends React.SVGProps<SVGSVGElement> {
  /** 'dark' for dark chrome (#FAFAFA + #2DD4BF); 'light' for white paper (#0A0A0A + #0F766E). */
  tone?: 'dark' | 'light';
}

export function KestrelMark({
  tone = 'dark',
  className = 'h-6 w-6',
  ...props
}: KestrelMarkProps) {
  const wingFill = tone === 'light' ? INK[900] : INK[50];
  const focusFill = tone === 'light' ? TIER.primary : TIER_DARK.primary;

  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden={props['aria-label'] ? undefined : true}
      className={className}
      {...props}
    >
      <path d="M3 4.5 L14.6 12 V18.5 L7.5 14 Z" fill={wingFill} />
      <path d="M29 4.5 L17.4 12 V18.5 L24.5 14 Z" fill={wingFill} />
      <path d="M16 19.5 L19.8 23.5 L16 27.5 L12.2 23.5 Z" fill={focusFill} />
    </svg>
  );
}
