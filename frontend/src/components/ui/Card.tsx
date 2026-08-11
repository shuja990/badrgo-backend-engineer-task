import type { ReactNode } from 'react';

interface CardProps {
  title?: string;
  description?: string;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
}

/** Standard panel used for every section, so spacing and borders stay uniform. */
export function Card({ title, description, actions, children, className = '' }: CardProps) {
  return (
    <section
      className={`rounded-xl border border-border-subtle bg-surface shadow-sm ${className}`}
    >
      {(title || actions) && (
        <header className="flex flex-wrap items-start justify-between gap-3 border-b border-border-subtle px-5 py-4">
          <div>
            {title && <h2 className="text-base font-semibold text-content">{title}</h2>}
            {description && <p className="mt-1 text-sm text-content-muted">{description}</p>}
          </div>
          {actions && <div className="flex items-center gap-2">{actions}</div>}
        </header>
      )}
      <div className="p-5">{children}</div>
    </section>
  );
}
