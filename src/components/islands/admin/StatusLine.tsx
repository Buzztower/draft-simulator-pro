import type { Status } from './api';

/** Always mounted, so screen readers hear each change. */
export function StatusLine({
  status,
  className = '',
}: {
  status: Status | null;
  className?: string;
}) {
  return (
    <p
      role="status"
      className={`text-label whitespace-pre-line ${status?.tone === 'bad' ? 'text-red' : 'text-emerald'} ${className}`}
    >
      {status?.text}
    </p>
  );
}
