import React from 'react';
import type { OrderResponseDTO } from '../types/checkout.types';
import { PrintPreviewModal } from '@/components/PrintPreviewModal';
import { downloadOrderInvoicePdf } from '../utils/orderInvoicePdf';
import {
  formatOrderDateTime,
  getPaymentMethodLabel,
  getPaymentStatusMeta,
} from '@/utils/orderLabels';

export interface OrderPrintInvoiceModalProps {
  isOpen: boolean;
  order: OrderResponseDTO;
  onClose: () => void;
}

const formatVND = (amount: number) =>
  new Intl.NumberFormat('vi-VN', {
    style: 'currency',
    currency: 'VND',
  }).format(amount);

export const OrderPrintInvoiceModal: React.FC<OrderPrintInvoiceModalProps> = ({
  isOpen,
  order,
  onClose,
}) => {
  const paymentSummary = `${getPaymentMethodLabel(order.payment_method)} (${getPaymentStatusMeta(order.payment_status).label})`;

  return (
    <PrintPreviewModal
      isOpen={isOpen}
      title={`Phiếu Xác Nhận & Hóa Đơn Đơn Hàng #${order.order_code}`}
      printButtonLabel="Tải xuống PDF"
      closeAriaLabel="Đóng cửa sổ in"
      documentTitle={`Hoa-don-MTPC-${order.order_code}`}
      titleId="order-print-invoice-title"
      maxWidthClassName="max-w-3xl"
      modalTestId="order-print-invoice-modal"
      printButtonTestId="order-print-trigger-btn"
      closeButtonTestId="order-print-close-btn"
      onDownloadPdf={() => downloadOrderInvoicePdf(order)}
      onClose={onClose}
    >
      <div className="space-y-4 text-xs sm:text-sm text-slate-700">
        <div className="print-avoid-break flex flex-col sm:flex-row print:flex-row sm:items-center print:items-center justify-between gap-2 pb-4 border-b-2 border-slate-200">
          <div>
            <div className="text-xl font-black text-smart-navy">
              MT<span className="text-smart-blue">PC</span> Vietnam
            </div>
            <div className="text-xs text-slate-500">
              Hotline: 1900 8899 • Bảo hành 36T 1 đổi 1 tận nơi
            </div>
          </div>
          <div className="text-left sm:text-right print:text-right">
            <h2
              id="order-print-invoice-title"
              className="font-black text-smart-navy"
            >
              Mã đơn: #{order.order_code}
            </h2>
            <div className="text-xs text-slate-500">
              Ngày đặt: {formatOrderDateTime(order.created_at)}
            </div>
          </div>
        </div>

        <div className="print-avoid-break bg-slate-50 rounded-xl border border-slate-200 p-3.5 grid grid-cols-1 sm:grid-cols-2 print:grid-cols-2 gap-2">
          <div>
            <strong>Khách hàng:</strong> {order.recipient_name}
          </div>
          <div>
            <strong>Điện thoại:</strong> {order.phone}
          </div>
          <div className="sm:col-span-2 print:col-span-2">
            <strong>Địa chỉ:</strong> {order.shipping_address}
          </div>
          <div>
            <strong>Thanh toán:</strong> {paymentSummary}
          </div>
          {order.vnp_transaction_no && (
            <div>
              <strong>Mã GD VNPAY:</strong> {order.vnp_transaction_no}
            </div>
          )}
        </div>

        <div className="overflow-x-auto print:overflow-visible">
          <table className="w-full border-collapse text-xs sm:text-sm">
            <thead>
              <tr className="bg-slate-100 text-slate-700">
                <th className="p-2.5 text-left border border-slate-200">
                  Linh kiện
                </th>
                <th className="p-2.5 text-center border border-slate-200">
                  SL
                </th>
                <th className="p-2.5 text-right border border-slate-200">
                  Đơn giá
                </th>
                <th className="p-2.5 text-right border border-slate-200">
                  Thành tiền
                </th>
              </tr>
            </thead>
            <tbody>
              {order.items.map((item) => (
                <tr key={item.order_detail_id}>
                  <td className="p-2.5 border border-slate-200 font-semibold">
                    {item.product_name}
                  </td>
                  <td className="p-2.5 border border-slate-200 text-center tabular-nums">
                    {item.quantity}
                  </td>
                  <td className="p-2.5 border border-slate-200 text-right tabular-nums">
                    {formatVND(item.unit_price)}
                  </td>
                  <td className="p-2.5 border border-slate-200 text-right font-bold tabular-nums">
                    {formatVND(item.line_total)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="print-avoid-break text-right space-y-1 pt-1">
          <div>Tạm tính: {formatVND(order.subtotal_amount)}</div>
          {order.shipping_fee > 0 && (
            <div>Phí vận chuyển: {formatVND(order.shipping_fee)}</div>
          )}
          {order.discount_amount > 0 && (
            <div className="text-emerald-700">
              Giảm giá{order.voucher_code ? ` (${order.voucher_code})` : ''}: -
              {formatVND(order.discount_amount)}
            </div>
          )}
          <div className="text-lg font-black text-smart-red">
            Tổng cộng: {formatVND(order.total_amount)}
          </div>
        </div>
      </div>
    </PrintPreviewModal>
  );
};
