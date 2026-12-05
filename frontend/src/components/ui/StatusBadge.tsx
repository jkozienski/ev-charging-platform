import type { ReactNode } from 'react';

export type StatusTone = 'info' | 'success' | 'warning' | 'error' | 'neutral';

export function StatusBadge({
  children,
  tone = 'neutral',
}: {
  children: ReactNode;
  tone?: StatusTone;
}) {
  return <span className={`status-badge status-badge--${tone}`}>{children}</span>;
}
