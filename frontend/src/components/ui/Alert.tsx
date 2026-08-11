import type { ReactNode } from 'react';

type AlertTone = 'success' | 'error' | 'info';

const TONE_CLASSES: Record<AlertTone, string> = {
  success: 'border-success/30 bg-success-subtle text-success',
  error: 'border-danger/30 bg-danger-subtle text-danger',
  info: 'border-brand/30 bg-brand-subtle text-brand',
};

interface AlertProps {
  tone: AlertTone;
  title: string;
  children?: ReactNode;
}

export function Alert({ tone, title, children }: AlertProps) {
  return (
    <div
      // Errors are announced immediately; a success confirmation can wait for a
      // pause in speech, so it is polite rather than assertive.
      role={tone === 'error' ? 'alert' : 'status'}
      className={`rounded-lg border px-4 py-3 text-sm ${TONE_CLASSES[tone]}`}
    >
      <p className="font-medium">{title}</p>
      {children && <div className="mt-1 text-content">{children}</div>}
    </div>
  );
}
