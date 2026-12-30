import type { OrderStatus } from '@/features/checkout/types/checkout.types';

export type DashboardPeriod =
  | 'TODAY'
  | 'LAST_7_DAYS'
  | 'LAST_30_DAYS'
  | 'THIS_MONTH'
  | 'THIS_QUARTER'
  | 'THIS_YEAR';

export type SeriesGranularity = 'HOUR' | 'DAY' | 'MONTH';

export interface RevenuePoint {
  bucket_start: string;
  revenue: number;
  order_count: number;
}

export interface OrderStatusCount {
  status: OrderStatus;
  count: number;
}

export interface TopProduct {
  product_id: string;
  name: string;
  image_url: string | null;
  category_code: string;
  category_name: string;
  quantity_sold: number;
  amount: number;
}

export interface LowStockProduct {
  product_id: string;
  name: string;
  category_code: string;
  category_name: string;
  stock_quantity: number;
}

export interface TopViolation {
  rule_id: string;
  rule_name: string;
  count: number;
}

export interface DashboardData {
  period: DashboardPeriod;
  from_date: string;
  to_date: string;
  generated_at: string;
  revenue: {
    total: number;
    previous_total: number;
    growth_percent: number | null;
    paid_order_count: number;
  };
  revenue_series: { granularity: SeriesGranularity; points: RevenuePoint[] };
  orders: { total: number; by_status: OrderStatusCount[] };
  top_products: TopProduct[];
  low_stock: { threshold: number; total: number; items: LowStockProduct[] };
  compatibility: {
    total_checks: number;
    compatible_checks: number;
    compatible_percent: number | null;
    top_violations: TopViolation[];
  };
}
