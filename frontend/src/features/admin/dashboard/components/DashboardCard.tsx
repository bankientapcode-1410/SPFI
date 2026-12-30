import React from 'react';

interface DashboardCardProps {
  title: string;
  action?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}

export const DashboardCard: React.FC<DashboardCardProps> = ({
  title,
  action,
  className = '',
  children,
}) => (
  <section
    aria-label={title}
    className={`bg-white rounded-xl border border-slate-900/[0.08] shadow-ink-xs p-5 min-w-0 ${className}`}
  >
    <div className="flex items-center justify-between gap-3 mb-4">
      <h2 className="text-sm font-medium text-ink-primary">{title}</h2>
      {action}
    </div>
    {children}
  </section>
);

export const EmptyNote: React.FC<{ children: React.ReactNode; className?: string }> = ({
  children,
  className = 'min-h-[120px]',
}) => (
  <div className={`flex items-center justify-center text-center text-sm text-ink-muted ${className}`}>
    <p>{children}</p>
  </div>
);
