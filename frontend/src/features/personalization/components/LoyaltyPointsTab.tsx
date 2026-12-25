import React, { useEffect, useState } from 'react';
import {
  Award,
  ArrowUpRight,
  Loader2,
  ArrowDownLeft,
  Sparkles,
  SlidersHorizontal,
} from 'lucide-react';
import { personalizationService } from '@/services/personalizationService';
import type {
  LoyaltySummaryDTO,
  LoyaltyTransactionDTO,
  LoyaltyTxType,
  MemberTier,
} from '../types/personalization.types';

const TIER_STYLES: Record<
  MemberTier,
  { label: string; cardCls: string; badgeCls: string; barCls: string }
> = {
  SILVER: {
    label: 'Hạng Bạc (Silver)',
    cardCls: 'bg-gradient-to-br from-slate-50 to-slate-100 border-slate-200',
    badgeCls: 'bg-slate-200 text-slate-800',
    barCls: 'bg-slate-600',
  },
  GOLD: {
    label: 'Hạng Vàng (Gold)',
    cardCls: 'bg-gradient-to-br from-amber-50 to-yellow-50 border-amber-200',
    badgeCls: 'bg-amber-200/80 text-amber-900',
    barCls: 'bg-amber-500',
  },
  PLATINUM: {
    label: 'Hạng Bạch kim (Platinum)',
    cardCls: 'bg-gradient-to-br from-indigo-50 to-blue-50 border-indigo-200',
    badgeCls: 'bg-indigo-600 text-white',
    barCls: 'bg-indigo-600',
  },
};

const TX_STYLES: Record<
  LoyaltyTxType,
  { label: string; badgeCls: string; Icon: typeof ArrowUpRight }
> = {
  EARN_ORDER: {
    label: 'Tích điểm',
    badgeCls: 'bg-emerald-50 text-emerald-700',
    Icon: ArrowUpRight,
  },
  REVERSAL_CANCEL: {
    label: 'Hoàn hủy',
    badgeCls: 'bg-red-50 text-smart-red',
    Icon: ArrowDownLeft,
  },
  ADJUSTMENT: {
    label: 'Điều chỉnh',
    badgeCls: 'bg-slate-100 text-slate-700',
    Icon: SlidersHorizontal,
  },
};

const formatVND = (amount: number) =>
  new Intl.NumberFormat('vi-VN', {
    style: 'currency',
    currency: 'VND',
  }).format(amount);

export const LoyaltyPointsTab: React.FC = () => {
  const [summary, setSummary] = useState<LoyaltySummaryDTO | null>(null);
  const [transactions, setTransactions] = useState<LoyaltyTransactionDTO[]>([]);
  const [page, setPage] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setIsLoading(true);
    Promise.all([
      personalizationService.getLoyaltySummary(),
      personalizationService.getLoyaltyTransactions(page, 10),
    ])
      .then(([sumRes, txRes]) => {
        if (cancelled) return;
        if (sumRes.success && sumRes.data) {
          setSummary(sumRes.data);
        }
        if (txRes.success && txRes.data) {
          setTransactions(txRes.data.content || []);
          setTotalPages(Math.max(1, txRes.data.total_pages || 1));
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [page]);

  if (isLoading) {
    return (
      <div className="py-12 text-center text-slate-500 text-xs flex items-center justify-center gap-2">
        <Loader2 className="w-4 h-4 animate-spin" />
        <span>Đang tải điểm thưởng &amp; hạng thành viên...</span>
      </div>
    );
  }

  if (!summary) {
    return (
      <div className="py-10 text-center text-sm text-slate-500">
        Không thể tải dữ liệu điểm thưởng lúc này.
      </div>
    );
  }

  const tierStyle = TIER_STYLES[summary.member_tier] || TIER_STYLES.SILVER;

  return (
    <div className="space-y-6" data-testid="loyalty-points-tab">
      {/* Tier Card */}
      <div className={`rounded-2xl border p-6 space-y-4 ${tierStyle.cardCls}`}>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <span
              className={`inline-flex items-center gap-1.5 text-xs font-bold px-3 py-1 rounded-full ${tierStyle.badgeCls}`}
            >
              <Award className="w-3.5 h-3.5" />
              <span>{tierStyle.label}</span>
            </span>
            <div className="pt-1 flex items-baseline gap-2">
              <span
                data-testid="loyalty-points-balance"
                className="text-3xl font-black font-mono tabular-nums text-ink-primary"
              >
                {summary.loyalty_points.toLocaleString('vi-VN')}
              </span>
              <span className="text-sm font-semibold text-slate-600">
                điểm SmartPC
              </span>
            </div>
          </div>

          <div className="text-left sm:text-right space-y-0.5">
            <span className="text-xs text-slate-500 block">
              Tổng chi tiêu tích lũy
            </span>
            <span className="text-lg font-bold font-mono tabular-nums text-ink-primary">
              {formatVND(summary.lifetime_spent_vnd)}
            </span>
          </div>
        </div>

        {/* Progress bar */}
        <div className="space-y-1.5">
          <div className="flex justify-between text-xs font-semibold text-slate-700">
            {summary.next_tier ? (
              <span>
                Còn{' '}
                <strong className="font-mono tabular-nums">
                  {summary.points_to_next_tier.toLocaleString('vi-VN')}
                </strong>{' '}
                điểm để lên hạng <strong>{summary.next_tier}</strong>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-indigo-700">
                <Sparkles className="w-3.5 h-3.5" />
                <span>Bạn đang ở hạng cao nhất</span>
              </span>
            )}
            <span className="font-mono tabular-nums">
              {summary.progress_percent}%
            </span>
          </div>
          <div className="w-full h-2.5 bg-white/80 rounded-full overflow-hidden border border-slate-200/70">
            <div
              className={`h-full rounded-full transition-all duration-300 ${tierStyle.barCls}`}
              style={{ width: `${Math.min(100, Math.max(0, summary.progress_percent))}%` }}
            />
          </div>
        </div>
      </div>

      {/* Earn rate explanation */}
      <div className="bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-xs text-slate-600 leading-relaxed">
        Tích <strong>1 điểm</strong> cho mỗi <strong>{formatVND(summary.earn_rate_vnd_per_point)}</strong> giá trị đơn hàng · Silver (0–499) · Gold (500–1.999) · Platinum (2.000+).
      </div>

      {/* Transactions Ledger */}
      <div className="space-y-3">
        <h3 className="text-sm font-bold text-ink-primary">
          Lịch sử giao dịch điểm thưởng
        </h3>

        {transactions.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-xl">
            Chưa có giao dịch điểm thưởng nào. Hoàn tất đơn hàng đầu tiên để bắt đầu tích điểm!
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200">
                <tr>
                  <th className="px-4 py-2.5">Thời gian</th>
                  <th className="px-4 py-2.5">Loại</th>
                  <th className="px-4 py-2.5">Mô tả</th>
                  <th className="px-4 py-2.5 text-right">Giá trị đơn</th>
                  <th className="px-4 py-2.5 text-right">Biến động</th>
                  <th className="px-4 py-2.5 text-right">Số dư</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {transactions.map((tx) => {
                  const isGain = tx.points_delta >= 0;
                  const txStyle = TX_STYLES[tx.tx_type];
                  const TxIcon = txStyle.Icon;
                  return (
                    <tr key={tx.tx_id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 whitespace-nowrap text-slate-500 font-mono">
                        {tx.created_at?.replace('T', ' ')}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-semibold ${txStyle.badgeCls}`}
                        >
                          <TxIcon className="w-3 h-3" />
                          <span>{txStyle.label}</span>
                        </span>
                      </td>
                      <td className="px-4 py-3 text-slate-700">{tx.description}</td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                        {formatVND(tx.order_amount_vnd)}
                      </td>
                      <td
                        className={`px-4 py-3 text-right font-mono font-bold tabular-nums whitespace-nowrap ${
                          isGain ? 'text-emerald-600' : 'text-smart-red'
                        }`}
                      >
                        {isGain ? '+' : ''}
                        {tx.points_delta.toLocaleString('vi-VN')}
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums text-ink-primary whitespace-nowrap">
                        {tx.balance_after.toLocaleString('vi-VN')}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {totalPages > 1 && (
          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              disabled={page <= 0}
              onClick={() => setPage((p) => Math.max(0, p - 1))}
              className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold disabled:opacity-40"
            >
              Trước
            </button>
            <span className="text-xs text-slate-600 font-mono">
              {page + 1} / {totalPages}
            </span>
            <button
              type="button"
              disabled={page >= totalPages - 1}
              onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
              className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold disabled:opacity-40"
            >
              Sau
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
