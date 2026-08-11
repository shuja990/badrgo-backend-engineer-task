import type { ReactNode } from 'react';

interface DataTableProps {
  headers: { label: string; align?: 'left' | 'right' }[];
  children: ReactNode;
  caption?: string;
}

/**
 * Table shell with a horizontal scroll container.
 *
 * Financial tables have many columns; letting the table scroll inside its own
 * box keeps the page itself from scrolling sideways on a phone.
 */
export function DataTable({ headers, children, caption }: DataTableProps) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-3xl border-collapse text-sm">
        {caption && <caption className="sr-only">{caption}</caption>}
        <thead>
          <tr className="border-b border-border-subtle">
            {headers.map((header) => (
              <th
                key={header.label}
                scope="col"
                className={`px-3 py-2.5 text-xs font-semibold uppercase tracking-wide text-content-muted ${
                  header.align === 'right' ? 'text-right' : 'text-left'
                }`}
              >
                {header.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-border-subtle">{children}</tbody>
      </table>
    </div>
  );
}

export function TableCell({
  children,
  align = 'left',
  className = '',
}: {
  children: ReactNode;
  align?: 'left' | 'right';
  className?: string;
}) {
  return (
    <td
      className={`px-3 py-3 text-content ${align === 'right' ? 'text-right' : 'text-left'} ${className}`}
    >
      {children}
    </td>
  );
}
