import type { Config } from 'tailwindcss';
import { ACCENT, BOARD_LINE, CARD_BG, CARD_LINE, CARD_LINE_HOVER, CHROME_LINE, INK, PAPER, SIGNAL, SIGNAL_DARK, STATUS, STATUS_DARK, TIER, TIER_DARK } from './src/lib/palette';

const tierTokens = Object.fromEntries(
  (Object.keys(TIER) as (keyof typeof TIER)[]).flatMap((k) => [
    [k, TIER[k]],
    [`${k}-dark`, TIER_DARK[k]],
  ]),
);

const config: Config = {
  content: [
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
    './src/lib/**/*.{ts,tsx}',
  ],
  theme: {
    extend: {
      colors: {
        ink: { ...INK, line: CHROME_LINE },
        paper: PAPER,
        card: { DEFAULT: CARD_BG, line: CARD_LINE, hover: CARD_LINE_HOVER },
        accent: ACCENT,
        line: BOARD_LINE,
        tier: tierTokens,
        signal: { DEFAULT: SIGNAL, dark: SIGNAL_DARK },
        ok: { DEFAULT: STATUS.ok, dark: STATUS_DARK.ok },
        warn: { DEFAULT: STATUS.warn, dark: STATUS_DARK.warn },
        danger: { DEFAULT: STATUS.danger, dark: STATUS_DARK.danger },
      },
      fontFamily: {
        sans: ['var(--font-sans)', 'IBM Plex Sans', 'Segoe UI', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['var(--font-mono)', 'JetBrains Mono', 'Cascadia Mono', 'Consolas', 'ui-monospace', 'SFMono-Regular', 'monospace'],
        board: ['var(--font-board)', 'Plus Jakarta Sans', 'var(--font-sans)', 'system-ui', 'sans-serif'],
      },
    },
  },
  plugins: [],
};

export default config;
