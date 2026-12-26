import React from 'react';
import { Search, RotateCcw, X, ArrowUpDown } from 'lucide-react';
import type {
  AdminOrderFilterCriteria,
  AdminOrderSort,
} from '../types/adminOrder.types';
import type {
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
} from '@/features/checkout/types/checkout.types';

interface OrderFilterBarProps {
  searchInput: string;
  onSearchInputChange: (value: string) => void;
  criteria: AdminOrderFilterCriteria;
  filteredUserName?: string | null;
  onChange: (updates: Partial<AdminOrderFilterCriteria>) => void;
  onClearUserFilter: () => void;
  onReset: () => void;
}

const SORT_OPTIONS: Array<{ value: AdminOrderSort; label: string }> = [
  { value: 'newest', label: 'Mới nhất' },
  { value: 'oldest', label: 'Cũ nhất' },
  { value: 'price_asc', label: 'Giá tăng dần' },
  { value: 'price_desc', label: 'Giá giảm dần' },
];

export const OrderFilterBar: React.FC<OrderFilterBarProps> = ({
  searchInput,
  onSearchInputChange,
  criteria,
  filteredUserName,
  onChange,
  onClearUserFilter,
  onReset,
}) => {
  const hasActiveChips = Boolean(criteria.user_id || criteria.refund_attention);

  return (
    <div className="bg-white rounded-xl border border-slate-900/[0.08] p-4 shadow-ink-xs space-y-3">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3">
        <div className="relative lg:col-span-4">
          <Search className="w-4 h-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            aria-label="Tìm kiếm đơn hàng"
            value={searchInput}
            onChange={(e) => onSearchInputChange(e.target.value)}
            placeholder="Mã đơn, tên, SĐT, email..."
            className="w-full pl-9 pr-3 py-2 text-xs sm:text-sm border border-slate-900/[0.1] rounded-lg focus:border-smart-blue focus:outline-none"
          />
        </div>

        <select
          aria-label="Trạng thái đơn hàng"
          value={criteria.status || ''}
          onChange={(e) =>
            onChange({ status: e.target.value as OrderStatus | '', page: 0 })
          }
          className="lg:col-span-2 px-3 py-2 text-xs sm:text-sm border border-slate-900/[0.1] rounded-lg bg-white focus:border-smart-blue focus:outline-none"
        >
          <option value="">Tất cả trạng thái</option>
          <option value="PENDING">Chờ xác nhận</option>
          <option value="CONFIRMED">Đã xác nhận</option>
          <option value="SHIPPING">Đang giao hàng</option>
          <option value="DELIVERED">Giao thành công</option>
          <option value="CANCELLED">Đã hủy</option>
        </select>

        <select
          aria-label="Trạng thái thanh toán"
          value={criteria.payment_status || ''}
          onChange={(e) =>
            onChange({
              payment_status: e.target.value as PaymentStatus | '',
              page: 0,
            })
          }
          className="lg:col-span-2 px-3 py-2 text-xs sm:text-sm border border-slate-900/[0.1] rounded-lg bg-white focus:border-smart-blue focus:outline-none"
        >
          <option value="">Mọi thanh toán</option>
          <option value="UNPAID">Chưa thanh toán</option>
          <option value="PAID">Đã thanh toán</option>
          <option value="REFUNDED">Hoàn tiền</option>
        </select>

        <select
          aria-label="Phương thức thanh toán"
          value={criteria.payment_method || ''}
          onChange={(e) =>
            onChange({
              payment_method: e.target.value as PaymentMethod | '',
              page: 0,
            })
          }
          className="lg:col-span-2 px-3 py-2 text-xs sm:text-sm border border-slate-900/[0.1] rounded-lg bg-white focus:border-smart-blue focus:outline-none"
        >
          <option value="">Mọi phương thức</option>
          <option value="COD">Thanh toán khi nhận hàng</option>
          <option value="TRANSFER">Chuyển khoản VNPAY-QR</option>
          <option value="CARD">Thẻ ngân hàng</option>
          <option value="EWALLET">Ví điện tử</option>
          <option value="INSTALLMENT">Trả góp</option>
        </select>

        <div className="relative lg:col-span-2 flex items-center gap-1.5">
          <div className="relative flex-1">
            <select
              aria-label="Sắp xếp đơn hàng"
              value={criteria.sort || 'newest'}
              onChange={(e) =>
                onChange({ sort: e.target.value as AdminOrderSort, page: 0 })
              }
              className="w-full appearance-none px-3 pr-7 py-2 text-xs sm:text-sm border border-slate-900/[0.1] rounded-lg bg-white focus:border-smart-blue focus:outline-none"
            >
              {SORT_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
            <ArrowUpDown className="w-3.5 h-3.5 text-ink-muted pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" />
          </div>
          <button
            type="button"
            onClick={onReset}
            title="Đặt lại bộ lọc"
            aria-label="Đặt lại bộ lọc"
            className="p-2 rounded-lg border border-slate-900/[0.1] hover:bg-ink-bg text-ink-secondary transition"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <label className="inline-flex items-center gap-1.5 text-ink-secondary">
            <span>Từ ngày</span>
            <input
              type="date"
              value={criteria.from_date || ''}
              onChange={(e) => onChange({ from_date: e.target.value, page: 0 })}
              className="px-2.5 py-1.5 border border-slate-900/[0.1] rounded-lg text-xs text-ink-primary focus:border-smart-blue focus:outline-none"
            />
          </label>
          <label className="inline-flex items-center gap-1.5 text-ink-secondary">
            <span>Đến ngày</span>
            <input
              type="date"
              value={criteria.to_date || ''}
              onChange={(e) => onChange({ to_date: e.target.value, page: 0 })}
              className="px-2.5 py-1.5 border border-slate-900/[0.1] rounded-lg text-xs text-ink-primary focus:border-smart-blue focus:outline-none"
            />
          </label>
        </div>

        {hasActiveChips && (
          <div className="flex flex-wrap items-center gap-2">
            {criteria.user_id && (
              <span
                data-testid="order-user-filter-chip"
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-blue-50 border border-blue-200 text-smart-blue text-xs font-semibold"
              >
                <span>
                  {filteredUserName
                    ? `Đơn của ${filteredUserName}`
                    : 'Đơn của một khách hàng'}
                </span>
                <button
                  type="button"
                  onClick={onClearUserFilter}
                  aria-label="Bỏ lọc theo khách hàng"
                  className="hover:text-blue-900"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </span>
            )}
            {criteria.refund_attention && (
              <span
                data-testid="order-refund-filter-chip"
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-50 border border-amber-300 text-amber-800 text-xs font-semibold"
              >
                <span>Cần hoàn tiền</span>
                <button
                  type="button"
                  onClick={() => onChange({ refund_attention: false, page: 0 })}
                  aria-label="Bỏ lọc cần hoàn tiền"
                  className="hover:text-amber-950"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </span>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
