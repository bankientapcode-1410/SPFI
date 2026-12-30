import { getOrderStatusMeta } from '@/utils/orderLabels';
import {
  formatPdfVnd,
  generateAndDownloadSmartPcPdf,
  type PdfTableSection,
  type SmartPcPdfDocumentConfig,
} from '@/utils/pdf/smartPcPdf';
import type { DashboardData } from '../types/dashboard.types';
import {
  formatBucket,
  formatDate,
  formatDateRange,
  formatNumber,
  formatPercent,
  formatTime,
  periodOption,
} from './dashboardFormat';

function buildSections(data: DashboardData): PdfTableSection[] {
  const sections: PdfTableSection[] = [
    {
      title: 'Trạng thái đơn hàng mới',
      columns: [
        { header: 'Trạng thái', align: 'left' },
        { header: 'Số đơn', width: 34, align: 'right' },
      ],
      rows: data.orders.total === 0
        ? []
        : data.orders.by_status.map((item) => [
            getOrderStatusMeta(item.status).label,
            formatNumber(item.count),
          ]),
    },
    {
      title: 'Linh kiện bán chạy',
      columns: [
        { header: 'Sản phẩm', align: 'left' },
        { header: 'Danh mục', width: 40, align: 'left' },
        { header: 'Số lượng', width: 22, align: 'right' },
        { header: 'Tiền hàng', width: 34, align: 'right' },
      ],
      rows: data.top_products.map((item) => [
        item.name,
        item.category_name,
        formatNumber(item.quantity_sold),
        formatPdfVnd(item.amount),
      ]),
    },
    {
      title:
        data.low_stock.total > data.low_stock.items.length
          ? `Sắp hết hàng (${data.low_stock.items.length} trong ${formatNumber(data.low_stock.total)} sản phẩm)`
          : 'Sắp hết hàng',
      columns: [
        { header: 'Sản phẩm', align: 'left' },
        { header: 'Danh mục', width: 40, align: 'left' },
        { header: 'Tồn kho', width: 34, align: 'right' },
      ],
      rows: data.low_stock.items.map((item) => [
        item.name,
        item.category_name,
        formatNumber(item.stock_quantity),
      ]),
    },
    {
      title: 'Lỗi tương thích thường gặp',
      columns: [
        { header: 'Lỗi', align: 'left' },
        { header: 'Số lượt', width: 34, align: 'right' },
      ],
      rows: data.compatibility.top_violations.map((item) => [
        item.rule_name,
        formatNumber(item.count),
      ]),
    },
  ];
  return sections.filter((section) => section.rows.length > 0);
}

export function buildDashboardPdfConfig(data: DashboardData): SmartPcPdfDocumentConfig {
  const { revenue, revenue_series: series, compatibility } = data;
  const growth =
    revenue.growth_percent === null
      ? 'Kỳ trước chưa có doanh thu'
      : `${revenue.growth_percent > 0 ? '+' : ''}${formatPercent(revenue.growth_percent)}`;

  return {
    filename: `Bao-cao-MTPC-${data.from_date}_${data.to_date}.pdf`,
    documentTitle: 'BÁO CÁO DOANH THU & ĐƠN HÀNG',
    subtitleLines: [
      `${periodOption(data.period).label}: ${formatDateRange(data.from_date, data.to_date)}`,
      `Lập lúc: ${formatTime(data.generated_at)} ${formatDate(data.generated_at)}`,
    ],
    infoItems: [
      { label: 'Doanh thu', value: formatPdfVnd(revenue.total) },
      { label: 'Doanh thu kỳ trước', value: formatPdfVnd(revenue.previous_total) },
      { label: 'Tăng trưởng', value: growth },
      { label: 'Đơn đã thanh toán', value: formatNumber(revenue.paid_order_count) },
      { label: 'Đơn hàng mới', value: formatNumber(data.orders.total) },
      {
        label: 'Tỷ lệ tương thích',
        value:
          compatibility.compatible_percent === null
            ? 'Chưa có lượt kiểm tra'
            : `${formatPercent(compatibility.compatible_percent)} (${formatNumber(compatibility.compatible_checks)}/${formatNumber(compatibility.total_checks)} lượt kiểm tra)`,
      },
    ],
    tableTitle: 'Doanh thu theo thời gian',
    columns: [
      { header: 'Thời gian', align: 'left' },
      { header: 'Số đơn', width: 34, align: 'right' },
      { header: 'Doanh thu', width: 50, align: 'right' },
    ],
    rows: series.points.map((point) => [
      formatBucket(point.bucket_start, series.granularity),
      formatNumber(point.order_count),
      formatPdfVnd(point.revenue),
    ]),
    sections: buildSections(data),
    summaryLines: [
      { label: 'Tổng doanh thu:', value: formatPdfVnd(revenue.total), emphasis: 'total' },
    ],
    footerNote: 'MTPC Vietnam • Báo cáo nội bộ',
  };
}

export async function downloadDashboardPdf(config: SmartPcPdfDocumentConfig): Promise<void> {
  await generateAndDownloadSmartPcPdf(config);
}
