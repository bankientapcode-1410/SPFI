import type { DashboardData } from '@/features/admin/dashboard/types/dashboard.types';

export function makeDashboard(overrides: Partial<DashboardData> = {}): DashboardData {
  return {
    period: 'THIS_MONTH',
    from_date: '2026-12-01',
    to_date: '2026-12-03',
    generated_at: '2026-12-03T14:05:00',
    revenue: { total: 152300000, previous_total: 120000000, growth_percent: 26.9, paid_order_count: 12 },
    revenue_series: {
      granularity: 'DAY',
      points: [
        { bucket_start: '2026-12-01T00:00:00', revenue: 100000000, order_count: 8 },
        { bucket_start: '2026-12-02T00:00:00', revenue: 0, order_count: 0 },
        { bucket_start: '2026-12-03T00:00:00', revenue: 52300000, order_count: 4 },
      ],
    },
    orders: {
      total: 20,
      by_status: [
        { status: 'PENDING', count: 3 },
        { status: 'CONFIRMED', count: 2 },
        { status: 'SHIPPING', count: 3 },
        { status: 'DELIVERED', count: 10 },
        { status: 'CANCELLED', count: 2 },
      ],
    },
    top_products: [
      {
        product_id: 'p-1',
        name: 'Intel Core i5-14600K',
        image_url: null,
        category_code: 'CPU',
        category_name: 'CPU / Vi xử lý',
        quantity_sold: 7,
        amount: 55930000,
      },
    ],
    low_stock: {
      threshold: 5,
      total: 14,
      items: [
        {
          product_id: 'p-9',
          name: 'Corsair RM850e',
          category_code: 'PSU',
          category_name: 'Nguồn',
          stock_quantity: 0,
        },
      ],
    },
    compatibility: {
      total_checks: 400,
      compatible_checks: 370,
      compatible_percent: 92.5,
      top_violations: [{ rule_id: 'r-1', rule_name: 'Socket CPU và bo mạch chủ', count: 21 }],
    },
    ...overrides,
  };
}

export function makeEmptyDashboard(overrides: Partial<DashboardData> = {}): DashboardData {
  const base = makeDashboard();
  return makeDashboard({
    revenue: { total: 0, previous_total: 0, growth_percent: null, paid_order_count: 0 },
    revenue_series: {
      granularity: 'DAY',
      points: base.revenue_series.points.map((p) => ({ ...p, revenue: 0, order_count: 0 })),
    },
    orders: { total: 0, by_status: base.orders.by_status.map((s) => ({ ...s, count: 0 })) },
    top_products: [],
    low_stock: { threshold: 5, total: 0, items: [] },
    compatibility: { total_checks: 0, compatible_checks: 0, compatible_percent: null, top_violations: [] },
    ...overrides,
  });
}
