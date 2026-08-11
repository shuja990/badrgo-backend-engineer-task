interface StatCardProps {
  label: string;
  value: string;
  hint?: string;
  tone?: 'default' | 'credit' | 'debit';
}

const TONE_CLASSES: Record<NonNullable<StatCardProps['tone']>, string> = {
  default: 'text-content',
  credit: 'text-credit',
  debit: 'text-debit',
};

/** Single headline figure for the dashboard. */
export function StatCard({ label, value, hint, tone = 'default' }: StatCardProps) {
  return (
    <div className="rounded-xl border border-border-subtle bg-surface p-5 shadow-sm">
      <p className="text-xs font-medium uppercase tracking-wide text-content-muted">{label}</p>
      <p className={`tabular mt-2 text-2xl font-semibold ${TONE_CLASSES[tone]}`}>{value}</p>
      {hint && <p className="mt-1 text-xs text-content-muted">{hint}</p>}
    </div>
  );
}
