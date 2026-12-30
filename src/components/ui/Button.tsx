import type { ComponentProps } from 'react';

const variants = {
  primary: 'bg-emerald text-canvas border-emerald hover:bg-primary hover:border-primary',
  secondary: 'bg-elevated text-primary border-border-strong hover:bg-hover hover:border-secondary',
  trade: 'bg-surface text-amber border-amber/60 hover:bg-hover hover:border-amber',
  /** For a solid accent background, such as the bar when it is your pick. */
  onAccent: 'bg-canvas text-primary border-canvas hover:bg-hover',
  quiet: 'text-secondary border-transparent hover:bg-hover hover:text-primary',
};

export interface ButtonProps extends ComponentProps<'button'> {
  variant?: keyof typeof variants;
}

export function Button({ variant = 'secondary', className = '', ...props }: ButtonProps) {
  return (
    <button
      type="button"
      className={`inline-flex min-h-11 min-w-11 items-center justify-center rounded-sm border px-4 text-label font-semibold whitespace-nowrap transition-colors disabled:pointer-events-none disabled:border-border disabled:bg-surface disabled:text-muted ${variants[variant]} ${className}`}
      {...props}
    />
  );
}
