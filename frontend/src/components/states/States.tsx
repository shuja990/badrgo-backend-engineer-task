import type { ReactNode } from 'react';
import { Button } from '@/components/ui/Button';
import { ApiError } from '@/lib/api-client';

/**
 * The three states every data view needs.
 *
 * They live together in one file so that no page can quietly implement only two
 * of them — a table that renders nothing while loading and nothing when empty
 * looks identical to a broken one.
 */

export function LoadingState({ label = 'Loading…' }: { label?: string }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex flex-col items-center justify-center gap-3 py-12 text-content-muted"
    >
      <span
        aria-hidden="true"
        className="size-6 animate-spin rounded-full border-2 border-border-strong border-t-brand"
      />
      <p className="text-sm">{label}</p>
    </div>
  );
}

interface EmptyStateProps {
  title: string;
  description?: string;
  action?: ReactNode;
}

export function EmptyState({ title, description, action }: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 py-12 text-center">
      <p className="text-sm font-medium text-content">{title}</p>
      {description && <p className="max-w-md text-sm text-content-muted">{description}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

interface ErrorStateProps {
  error: unknown;
  onRetry?: () => void;
}

export function ErrorState({ error, onRetry }: ErrorStateProps) {
  const isApiError = error instanceof ApiError;

  // "Cannot reach the API" and "the API rejected this" need different fixes, so
  // they are worth distinguishing rather than collapsing into one message.
  const title = isApiError && error.isNetworkError ? 'Cannot reach the API' : 'Something went wrong';
  const message = error instanceof Error ? error.message : 'An unexpected error occurred.';

  return (
    <div role="alert" className="flex flex-col items-center justify-center gap-3 py-12 text-center">
      <p className="text-sm font-medium text-danger">{title}</p>
      <p className="max-w-md text-sm text-content-muted">{message}</p>
      {isApiError && error.details && error.details.length > 0 && (
        <ul className="max-w-md list-inside list-disc text-left text-sm text-content-muted">
          {error.details.map((detail) => (
            <li key={detail}>{detail}</li>
          ))}
        </ul>
      )}
      {onRetry && (
        <Button variant="secondary" onClick={onRetry}>
          Try again
        </Button>
      )}
    </div>
  );
}
