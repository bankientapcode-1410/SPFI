import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import type { OrderStatus } from '@/features/checkout/types/checkout.types';
import { getOrderStatusMeta } from '@/utils/orderLabels';
import type { OrderStatusCount } from '../types/dashboard.types';
import {
  EMPTY_PERIOD_MESSAGE,
  STATUS_COLORS,
  formatNumber,
  formatPercent,
} from '../utils/dashboardFormat';
import { DashboardCard, EmptyNote } from './DashboardCard';

const SIZE = 176;
const STROKE = 24;
const RADIUS = (SIZE - STROKE) / 2;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;
const GAP = 2;

interface OrderStatusDonutProps {
  total: number;
  byStatus: OrderStatusCount[];
  fromDate: string;
  toDate: string;
  className?: string;
}

export const OrderStatusDonut: React.FC<OrderStatusDonutProps> = ({
  total,
  byStatus,
  fromDate,
  toDate,
  className,
}) => {
  const [active, setActive] = useState<OrderStatus | null>(null);
  const visible = byStatus.filter((item) => item.count > 0);
  const gap = visible.length > 1 ? GAP : 0;
  const activeItem = byStatus.find((item) => item.status === active);

  let offset = 0;
  const segments = visible.map((item) => {
    const length = (item.count / total) * CIRCUMFERENCE;
    const segment = { ...item, length: Math.max(length - gap, 1), offset };
    offset += length;
    return segment;
  });

  return (
    <DashboardCard title="Trạng thái đơn hàng" className={className}>
      {total === 0 ? (
        <EmptyNote className="h-[260px]">{EMPTY_PERIOD_MESSAGE}</EmptyNote>
      ) : (
        <div className="flex flex-col items-center gap-4">
          <div className="relative" style={{ width: SIZE, height: SIZE }}>
            <svg width={SIZE} height={SIZE} aria-hidden="true" data-testid="order-status-donut">
              <g transform={`rotate(-90 ${SIZE / 2} ${SIZE / 2})`}>
                {segments.map((segment) => (
                  <circle
                    key={segment.status}
                    data-testid={`donut-${segment.status}`}
                    cx={SIZE / 2}
                    cy={SIZE / 2}
                    r={RADIUS}
                    fill="none"
                    stroke={STATUS_COLORS[segment.status]}
                    strokeWidth={STROKE}
                    strokeDasharray={`${segment.length} ${CIRCUMFERENCE - segment.length}`}
                    strokeDashoffset={-segment.offset}
                    opacity={active && active !== segment.status ? 0.35 : 1}
                    onPointerEnter={() => setActive(segment.status)}
                    onPointerLeave={() => setActive(null)}
                  />
                ))}
              </g>
            </svg>
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
              <span className="text-2xl font-medium text-ink-primary tabular-nums">
                {formatNumber(activeItem ? activeItem.count : total)}
              </span>
              <span className="max-w-[104px] text-xs text-ink-muted">
                {activeItem ? getOrderStatusMeta(activeItem.status).label : 'đơn hàng mới'}
              </span>
            </div>
          </div>

          <ul className="w-full text-xs">
            {byStatus.map((item) => (
              <li key={item.status}>
                <Link
                  to={`/admin/orders?status=${item.status}&from_date=${fromDate}&to_date=${toDate}`}
                  onPointerEnter={() => setActive(item.status)}
                  onPointerLeave={() => setActive(null)}
                  onFocus={() => setActive(item.status)}
                  onBlur={() => setActive(null)}
                  className="flex items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-ink-bg transition-colors duration-150 ease-smooth"
                >
                  <span
                    aria-hidden="true"
                    className="h-2.5 w-2.5 flex-shrink-0 rounded-[3px]"
                    style={{ backgroundColor: STATUS_COLORS[item.status] }}
                  />
                  <span className="flex-1 text-ink-secondary">{getOrderStatusMeta(item.status).label}</span>
                  <span className="font-medium text-ink-primary tabular-nums">{formatNumber(item.count)}</span>
                  <span className="w-12 text-right text-ink-muted tabular-nums">
                    {formatPercent((item.count / total) * 100)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </DashboardCard>
  );
};
