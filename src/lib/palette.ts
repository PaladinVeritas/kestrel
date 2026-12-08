// Single source of truth for UI colour. Imported by tailwind.config.ts and by
// code that paints SVG/inline colours, so it must stay import-free and isomorphic.
// Each accent has a board shade (on white) and a `Dark` shade (on black chrome);
// both clear WCAG 4.5:1 against their surface.

export const INK = {
  50: '#FAFAFA',
  100: '#F5F5F5',
  200: '#E5E5E5',
  300: '#D4D4D4',
  400: '#A3A3A3',
  500: '#737373',
  600: '#525252',
  700: '#404040',
  800: '#262626',
  850: '#141414',
  900: '#0A0A0A',
  950: '#000000',
} as const;

export const PAPER = '#FFFFFF';
export const BOARD_LINE = INK[300];
export const CHROME_LINE = INK[800];

export const TIER = {
  primary: '#0F766E',
  scholarship: '#1D4ED8',
  archive: '#6D28D9',
  community: '#BE185D',
  open_web: '#C2410C',
} as const;

export const TIER_DARK = {
  primary: '#2DD4BF',
  scholarship: '#60A5FA',
  archive: '#A78BFA',
  community: '#F472B6',
  open_web: '#FB923C',
} as const;

/** Bridge entities, hops/trails and cross-hop edges. */
export const SIGNAL = '#B45309';
export const SIGNAL_DARK = '#FBBF24';

export const STATUS = { ok: '#15803D', warn: '#B45309', danger: '#DC2626' } as const;
export const STATUS_DARK = { ok: '#4ADE80', warn: '#FBBF24', danger: '#F87171' } as const;

/** Deep obsidian board canvas; chrome around it stays dark. */
export const BOARD_BG = '#06070A';
export const CARD_BG = '#0E1016';
export const CARD_LINE = INK[800];
export const CARD_LINE_HOVER = INK[600];
export const ACCENT = TIER_DARK.primary;
