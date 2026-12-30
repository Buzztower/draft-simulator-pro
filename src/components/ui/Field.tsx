import type { ComponentProps, ReactNode } from 'react';

const control =
  'block min-h-11 w-full min-w-0 rounded-sm border border-border-strong bg-surface px-3 text-base transition-colors hover:border-secondary sm:text-label aria-invalid:border-red';

export function Input({ className = '', ...props }: ComponentProps<'input'>) {
  return <input className={`${control} ${className}`} {...props} />;
}

export function Select({ className = '', ...props }: ComponentProps<'select'>) {
  return <select className={`${control} ${className}`} {...props} />;
}

export function Textarea({ className = '', ...props }: ComponentProps<'textarea'>) {
  return <textarea className={`${control} py-2.5 ${className}`} {...props} />;
}

/** A label above its control. */
export function Field({
  label,
  className = '',
  children,
}: {
  label: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <label className={`block min-w-0 ${className}`}>
      <span className="mb-1.5 block text-label font-medium text-secondary">{label}</span>
      {children}
    </label>
  );
}
