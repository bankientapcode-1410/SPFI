import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AlertCircle, Minus, RefreshCw, TrendingDown, TrendingUp } from 'lucide-react';
import { LoadErrorNotice } from '@/components/LoadErrorNotice';
import { extractErrorMessage } from '@/services/authService';
import { dashboardService } from '@/services/dashboardService';
import { isCanceledError } from '@/services/mockAuthDb';
import { formatOrderVnd } from '@/utils/orderLabels';
import { CompatibilityCard } from '../components/CompatibilityCard';
import { DashboardReportModal } from '../components/DashboardReportModal';
import { ExportReportMenu } from '../components/ExportReportMenu';
import { LowStockCard } from '../components/LowStockCard';
import { OrderStatusDonut } from '../components/OrderStatusDonut';
import { RevenueLineChart } from '../components/RevenueLineChart';
import { TopProductsCard } from '../components/TopProductsCard';
import type { DashboardData } from '../types/dashboard.types';
import {
  PERIOD_OPTIONS,
  formatDateRange,
  formatNumber,
  formatPercent,
  formatTime,
  parsePeriod,
  periodOption,
} from '../utils/dashboardFormat';

const REFRESH_MS = 60_000;

const StatCard: React.FC<{ label: string; value: string; children?: React.ReactNode }> = ({
  label,
  value,
  children,
}) => (
  <section
    aria-label={label}
    className="min-w-0 rounded-xl border border-slate-900/[0.08] bg-white p-4 shadow-ink-xs"
  >
    <span className="block text-xs text-ink-muted">{label}</span>
    <p className="mt-1 truncate text-2xl font-medium leading-tight text-ink-primary tabular-nums" title={value}>
      {value}
    </p>
    {children && <div className="mt-1.5 text-xs text-ink-secondary">{children}</div>}
  </section>
);

const Growth: React.FC<{ data: DashboardData }> = ({ data }) => {
  const percent = data.revenue.growth_percent;
  if (percent === null) return <span>Kỳ trước chưa có doanh thu</span>;
  const Icon = percent > 0 ? TrendingUp : percent < 0 ? TrendingDown : Minus;
  const color = percent > 0 ? 'text-emerald-700' : percent < 0 ? 'text-smart-red' : 'text-ink-muted';
  return (
    <span className="inline-flex flex-wrap items-center gap-x-1.5">
      <span className={`inline-flex items-center gap-1 font-medium tabular-nums ${color}`}>
        <Icon className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
        {percent > 0 ? '+' : ''}
        {formatPercent(percent)}
      </span>
      <span>{periodOption(data.period).comparison}</span>
    </span>
  );
};

const LoadingSkeleton: React.FC = () => (
  <div role="status" aria-label="Đang tải số liệu" className="animate-pulse space-y-4">
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
      {[0, 1, 2, 3].map((key) => (
        <div key={key} className="h-[104px] rounded-xl bg-ink-raised" />
      ))}
    </div>
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
      <div className="h-[340px] rounded-xl bg-ink-raised lg:col-span-2" />
      <div className="h-[340px] rounded-xl bg-ink-raised" />
    </div>
  </div>
);

function saveBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  // Đợi trình duyệt bắt đầu tải rồi mới thu hồi.
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const AdminDashboardPage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const period = parsePeriod(searchParams.get('period'));

  const [data, setData] = useState<DashboardData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isExporting, setIsExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [reportData, setReportData] = useState<DashboardData | null>(null);

  const requestRef = useRef<AbortController | null>(null);

  const load = useCallback(async () => {
    requestRef.current?.abort();
    const controller = new AbortController();
    requestRef.current = controller;
    setIsLoading(true);
    try {
      const res = await dashboardService.getDashboard(period, controller.signal);
      if (requestRef.current !== controller) return;
      setData(res.data);
      setLoadError(null);
    } catch (err) {
      if (requestRef.current !== controller || isCanceledError(err)) return;
      setLoadError(extractErrorMessage(err, 'Không thể tải số liệu thống kê'));
    } finally {
      if (requestRef.current === controller) {
        requestRef.current = null;
        setIsLoading(false);
      }
    }
  }, [period]);

  useEffect(() => {
    setLoadError(null);
    setExportError(null);
    void load();
    const timer = window.setInterval(() => {
      // Lần tải trước chưa xong thì chờ, không hủy để tải lại từ đầu.
      if (document.visibilityState === 'visible' && !requestRef.current) void load();
    }, REFRESH_MS);
    return () => {
      window.clearInterval(timer);
      requestRef.current?.abort();
      requestRef.current = null;
    };
  }, [load]);

  const handleExportExcel = async () => {
    setIsExporting(true);
    setExportError(null);
    try {
      const { blob, filename } = await dashboardService.exportExcel(period);
      saveBlob(blob, filename);
    } catch (err) {
      setExportError(extractErrorMessage(err, 'Không thể tạo file báo cáo'));
    } finally {
      setIsExporting(false);
    }
  };

  const isCurrent = data?.period === period;
  // Tải lỗi khi vừa đổi kỳ: không hiện số của kỳ khác.
  const shown = data && (isCurrent || !loadError) ? data : null;

  return (
    <div className="mx-auto max-w-7xl space-y-5 px-4 py-8">
      <h1 className="text-2xl font-medium tracking-[-0.015em] text-ink-primary">
        Dashboard &amp; Thống kê
      </h1>

      <div className="flex flex-wrap items-center gap-3">
        <div
          role="group"
          aria-label="Khoảng thời gian"
          className="flex flex-wrap gap-1 rounded-[10px] border border-slate-900/[0.08] bg-white p-1"
        >
          {PERIOD_OPTIONS.map((option) => (
            <button
              key={option.value}
              type="button"
              aria-pressed={option.value === period}
              onClick={() => setSearchParams({ period: option.value }, { replace: true })}
              className={`h-7 whitespace-nowrap rounded-[7px] px-3 text-xs font-medium transition-colors duration-150 ease-smooth ${
                option.value === period
                  ? 'bg-smart-blue text-white'
                  : 'text-ink-secondary hover:bg-ink-bg hover:text-ink-primary'
              }`}
            >
              {option.label}
            </button>
          ))}
        </div>

        {shown && isCurrent && (
          <p className="text-xs text-ink-muted tabular-nums">
            {formatDateRange(shown.from_date, shown.to_date)} · Cập nhật lúc {formatTime(shown.generated_at)}
          </p>
        )}

        <div className="ml-auto flex items-center gap-2">
          <button
            type="button"
            onClick={() => void load()}
            disabled={isLoading}
            className="inline-flex h-9 items-center gap-2 rounded-[10px] border border-slate-900/[0.08] bg-white px-3.5 text-xs font-medium text-ink-primary hover:bg-ink-bg transition-colors duration-150 ease-smooth disabled:opacity-50"
          >
            <RefreshCw className={`h-4 w-4 ${isLoading ? 'animate-spin' : ''}`} strokeWidth={1.5} />
            <span>Làm mới</span>
          </button>
          <ExportReportMenu
            disabled={!isCurrent}
            isExporting={isExporting}
            onExportExcel={() => void handleExportExcel()}
            onOpenPdf={() => setReportData(data)}
          />
        </div>
      </div>

      {exportError && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-medium text-smart-red"
        >
          <AlertCircle className="h-4 w-4 flex-shrink-0" strokeWidth={1.5} />
          <span>{exportError}</span>
        </div>
      )}

      {loadError && (
        <LoadErrorNotice
          variant={shown ? 'inline' : 'card'}
          message={loadError}
          onRetry={() => void load()}
        />
      )}

      {!shown && !loadError && <LoadingSkeleton />}

      {shown && (
        <div
          aria-busy={isLoading}
          className={`space-y-4 transition-opacity duration-150 ease-smooth ${isCurrent ? '' : 'opacity-50'}`}
        >
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard label="Doanh thu" value={formatOrderVnd(shown.revenue.total)}>
              <Growth data={shown} />
            </StatCard>
            <StatCard label="Đơn đã thanh toán" value={formatNumber(shown.revenue.paid_order_count)} />
            <StatCard label="Đơn hàng mới" value={formatNumber(shown.orders.total)} />
            <StatCard
              label="Tỷ lệ tương thích"
              value={
                shown.compatibility.compatible_percent === null
                  ? '—'
                  : formatPercent(shown.compatibility.compatible_percent)
              }
            >
              {shown.compatibility.total_checks === 0
                ? 'Chưa có lượt kiểm tra'
                : `${formatNumber(shown.compatibility.compatible_checks)}/${formatNumber(shown.compatibility.total_checks)} lượt kiểm tra`}
            </StatCard>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <RevenueLineChart
              className="lg:col-span-2"
              points={shown.revenue_series.points}
              granularity={shown.revenue_series.granularity}
            />
            <OrderStatusDonut
              total={shown.orders.total}
              byStatus={shown.orders.by_status}
              fromDate={shown.from_date}
              toDate={shown.to_date}
            />
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <TopProductsCard products={shown.top_products} />
            <LowStockCard lowStock={shown.low_stock} />
          </div>

          <CompatibilityCard violations={shown.compatibility.top_violations} />
        </div>
      )}

      {reportData && (
        <DashboardReportModal data={reportData} onClose={() => setReportData(null)} />
      )}
    </div>
  );
};
