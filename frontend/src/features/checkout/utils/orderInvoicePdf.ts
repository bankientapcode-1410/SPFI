import type { OrderResponseDTO } from '../types/checkout.types';
import {
  formatOrderDateTime,
  getPaymentMethodLabel,
  getPaymentStatusMeta,
} from '@/utils/orderLabels';
import {
  formatPdfVnd,
  generateAndDownloadSmartPcPdf,
  type PdfBannerNote,
  type PdfKeyValueItem,
  type PdfSummaryLine,
  type SmartPcPdfDocumentConfig,
} from '@/utils/pdf/smartPcPdf';

export function buildOrderInvoicePdfConfig(
  order: OrderResponseDTO
): SmartPcPdfDocumentConfig {
  const paymentSummary = `${getPaymentMethodLabel(order.payment_method)} (${getPaymentStatusMeta(order.payment_status).label})`;

  const infoItems: PdfKeyValueItem[] = [
    { label: 'Khách hàng', value: order.recipient_name },
    { label: 'Điện thoại', value: order.phone },
    { label: 'Địa chỉ', value: order.shipping_address, fullWidth: true },
    { label: 'Thanh toán', value: paymentSummary },
  ];

  if (order.vnp_transaction_no) {
    infoItems.push({ label: 'Mã GD VNPAY', value: order.vnp_transaction_no });
  }

  const shippingInfo = [order.shipping_carrier, order.tracking_code]
    .filter(Boolean)
    .join(' — ');
  if (shippingInfo) {
    infoItems.push({ label: 'Vận chuyển', value: shippingInfo });
  }

  if (order.note) {
    infoItems.push({ label: 'Ghi chú', value: order.note, fullWidth: true });
  }

  const banners: PdfBannerNote[] = [];
  if (order.compatibility_bypassed) {
    banners.push({
      tone: 'danger',
      text: 'Lưu ý kỹ thuật: Đơn hàng này đã được xác nhận mua lẻ với cấu hình có cảnh báo không tương thích phần cứng.',
    });
  }

  const summaryLines: PdfSummaryLine[] = [
    { label: 'Tạm tính:', value: formatPdfVnd(order.subtotal_amount) },
  ];

  if (order.shipping_fee > 0) {
    summaryLines.push({
      label: 'Phí vận chuyển:',
      value: formatPdfVnd(order.shipping_fee),
    });
  }

  if (order.discount_amount > 0) {
    const voucherSuffix = order.voucher_code ? ` (${order.voucher_code})` : '';
    summaryLines.push({
      label: `Giảm giá${voucherSuffix}:`,
      value: `-${formatPdfVnd(order.discount_amount)}`,
      emphasis: 'success',
    });
  }

  summaryLines.push({
    label: 'Tổng cộng:',
    value: formatPdfVnd(order.total_amount),
    emphasis: 'total',
  });

  return {
    filename: `Hoa-don-MTPC-${order.order_code}.pdf`,
    documentTitle: 'PHIẾU XÁC NHẬN & HÓA ĐƠN',
    subtitleLines: [
      `Mã đơn: #${order.order_code}`,
      `Ngày đặt: ${formatOrderDateTime(order.created_at)}`,
    ],
    infoItems,
    banners,
    columns: [
      { header: 'STT', width: 12, align: 'center' },
      { header: 'Linh kiện', align: 'left' },
      { header: 'SL', width: 14, align: 'center' },
      { header: 'Đơn giá', width: 32, align: 'right' },
      { header: 'Thành tiền', width: 34, align: 'right' },
    ],
    rows: order.items.map((item, idx) => [
      idx + 1,
      item.product_name,
      item.quantity,
      formatPdfVnd(item.unit_price),
      formatPdfVnd(item.line_total),
    ]),
    summaryLines,
    footerNote: 'MTPC Vietnam • Cảm ơn quý khách đã mua hàng!',
  };
}

export async function downloadOrderInvoicePdf(
  order: OrderResponseDTO
): Promise<void> {
  await generateAndDownloadSmartPcPdf(buildOrderInvoicePdfConfig(order));
}
