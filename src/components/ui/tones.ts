import type { Tone } from '@/lib/draft/display';

export const toneText: Record<Tone, string> = {
  emerald: 'text-emerald',
  cyan: 'text-cyan',
  amber: 'text-amber',
  red: 'text-red',
  neutral: 'text-secondary',
};

export const toneFill: Record<Tone, string> = {
  emerald: 'bg-emerald',
  cyan: 'bg-cyan',
  amber: 'bg-amber',
  red: 'bg-red',
  neutral: 'bg-secondary',
};
