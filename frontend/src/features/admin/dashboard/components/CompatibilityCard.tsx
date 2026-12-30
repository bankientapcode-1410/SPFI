import React from 'react';
import type { TopViolation } from '../types/dashboard.types';
import { formatNumber } from '../utils/dashboardFormat';
import { DashboardCard, EmptyNote } from './DashboardCard';

export const CompatibilityCard: React.FC<{ violations: TopViolation[] }> = ({ violations }) => {
  const max = Math.max(1, ...violations.map((item) => item.count));
  return (
    <DashboardCard title="Lỗi tương thích thường gặp">
      {violations.length === 0 ? (
        <EmptyNote>Chưa ghi nhận lỗi tương thích nào</EmptyNote>
      ) : (
        <ul className="space-y-3">
          {violations.map((item) => (
            <li key={item.rule_id}>
              <div className="flex items-baseline justify-between gap-3 text-xs">
                <span className="min-w-0 truncate text-ink-primary" title={item.rule_name}>
                  {item.rule_name}
                </span>
                <span className="flex-shrink-0 text-ink-secondary tabular-nums">
                  {formatNumber(item.count)} lượt
                </span>
              </div>
              <div className="mt-1.5 h-2 rounded-r bg-ink-raised">
                <div
                  className="h-2 rounded-r bg-smart-blue"
                  style={{ width: `${(item.count / max) * 100}%` }}
                />
              </div>
            </li>
          ))}
        </ul>
      )}
    </DashboardCard>
  );
};
