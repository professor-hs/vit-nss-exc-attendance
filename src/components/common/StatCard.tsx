import type React from 'react';

interface StatCardProps {
  label: string;
  value: React.ReactNode;
  helperText?: string;
  accent?: 'default' | 'forest' | 'muted';
}

export function StatCard({
  label,
  value,
  helperText,
  accent = 'default',
}: StatCardProps) {
  const valueColor =
    accent === 'forest' ? 'text-forest' : accent === 'muted' ? 'text-muted' : 'text-ink';

  return (
    <div className="card p-5">
      <p className="text-xs font-medium tracking-wide text-subtle">{label}</p>
      <p className={`mt-2.5 text-3xl font-semibold tracking-tight ${valueColor}`}>{value}</p>
      {helperText && <p className="mt-2 text-xs leading-relaxed text-subtle">{helperText}</p>}
    </div>
  );
}
