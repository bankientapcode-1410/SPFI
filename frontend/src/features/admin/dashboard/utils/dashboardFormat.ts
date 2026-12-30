import type { OrderStatus } from '@/features/checkout/types/checkout.types';
import type { DashboardPeriod, SeriesGranularity } from '../types/dashboard.types';

export const DEFAULT_PERIOD: DashboardPeriod = 'THIS_MONTH';

export const PERIOD_OPTIONS: Array<{ value: DashboardPeriod; label: string; comparison: string }> = [
  { value: 'TODAY', label: 'Hôm nay', comparison: 'so với cùng giờ hôm qua' },
  { value: 'LAST_7_DAYS', label: '7 ngày qua', comparison: 'so với 7 ngày trước đó' },
  { value: 'LAST_30_DAYS', label: '30 ngày qua', comparison: 'so với 30 ngày trước đó' },
  { value: 'THIS_MONTH', label: 'Tháng này', comparison: 'so với cùng kỳ tháng trước' },
  { value: 'THIS_QUARTER', label: 'Quý này', comparison: 'so với cùng kỳ quý trước' },
  { value: 'THIS_YEAR', label: 'Năm nay', comparison: 'so với cùng kỳ năm trước' },
];

export const EMPTY_PERIOD_MESSAGE = 'Không có dữ liệu trong khoảng thời gian đã chọn';

/** Màu cố định theo trạng thái, đã kiểm tra phân biệt được với người mù màu (DD-UC8 §5.7). */
export const STATUS_COLORS: Record<OrderStatus, string> = {
  PENDING: '#eda100',
  CONFIRMED: '#1A44D8',
  SHIPPING: '#0891B2',
  DELIVERED: '#15803D',
  CANCELLED: '#DC2626',
};

export function parsePeriod(value: string | null): DashboardPeriod {
  return PERIOD_OPTIONS.find((option) => option.value === value)?.value ?? DEFAULT_PERIOD;
}

export function periodOption(period: DashboardPeriod) {
  return PERIOD_OPTIONS.find((option) => option.value === period)!;
}

export function formatNumber(value: number, maximumFractionDigits = 0): string {
  return new Intl.NumberFormat('vi-VN', { maximumFractionDigits }).format(value);
}

export function formatPercent(value: number): string {
  return `${formatNumber(value, 1)}%`;
}

/** Nhãn gọn cho trục biểu đồ: `850 N`, `20 Tr`, `1,2 Tỷ`. */
export function formatCompactVnd(value: number): string {
  if (value >= 1e9) return `${formatNumber(value / 1e9, 2)} Tỷ`;
  if (value >= 1e6) return `${formatNumber(value / 1e6, 1)} Tr`;
  if (value >= 1e3) return `${formatNumber(value / 1e3, 1)} N`;
  return formatNumber(value);
}

/** Đọc thẳng chuỗi `YYYY-MM-DD` của server, không qua `Date` để khỏi lệch múi giờ. */
export function formatDate(iso: string): string {
  const [year, month, day] = iso.slice(0, 10).split('-');
  return `${day}/${month}/${year}`;
}

export function formatTime(iso: string): string {
  return iso.slice(11, 16);
}

export function formatDateRange(from: string, to: string): string {
  return from === to ? formatDate(from) : `${formatDate(from)} – ${formatDate(to)}`;
}

/** Nhãn đầy đủ của một mốc, dùng ở ô chú thích, bảng số liệu và PDF. */
export function formatBucket(iso: string, granularity: SeriesGranularity): string {
  if (granularity === 'HOUR') return `${formatTime(iso)} ${formatDate(iso)}`;
  if (granularity === 'MONTH') return `Tháng ${formatDate(iso).slice(3)}`;
  return formatDate(iso);
}

/** Nhãn ngắn trên trục ngang. */
export function formatBucketTick(iso: string, granularity: SeriesGranularity): string {
  if (granularity === 'HOUR') return formatTime(iso);
  if (granularity === 'MONTH') return `T${Number(iso.slice(5, 7))}`;
  return formatDate(iso).slice(0, 5);
}

/** Các mức trên trục dọc: từ 0, bước tròn 1, 2, 2,5 hoặc 5 nhân lũy thừa 10, tối đa 5 khoảng. */
export function niceAxisTicks(max: number): number[] {
  if (max <= 0) return [0, 1];
  const rawStep = max / 5;
  const magnitude = 10 ** Math.floor(Math.log10(rawStep));
  const factor = [1, 2, 2.5, 5, 10].find((f) => f * magnitude >= rawStep) ?? 10;
  const step = factor * magnitude;
  return Array.from({ length: Math.ceil(max / step) + 1 }, (_, index) => index * step);
}
