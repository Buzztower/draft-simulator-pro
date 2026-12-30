/** The renderer cannot read CSS variables. theme.test.ts keeps these equal to tokens.css. */
export const color = {
  canvas: '#0b0e14',
  surface: '#121722',
  elevated: '#1a2130',
  border: '#263042',
  'border-strong': '#384661',
  primary: '#f3f6fa',
  secondary: '#94a3b8',
  emerald: '#10b981',
  amber: '#f59e0b',
  red: '#ef4444',
  cyan: '#38bdf8',
  offense: '#8fb0d6',
  defense: '#c9a2c6',
  special: '#b8b58c',
} as const;

export const display = 'Barlow Condensed';
export const sans = 'DM Sans';
export const mono = 'JetBrains Mono';

export const CARD = { width: 1200, height: 630 };
