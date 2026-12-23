import React from 'react';
import { Printer, X } from 'lucide-react';
import type { OrderResponseDTO } from '../types/checkout.types';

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
  if (!isOpen) return null;

  return (
    <div
      data-testid="order-print-invoice-modal"
      className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto print:bg-white print:p-0"
    >
      <div className="bg-white rounded-3xl border border-slate-200 max-w-3xl w-full p-6 sm:p-8 space-y-6 shadow-2xl print:shadow-none print:border-none">
        <div className="flex items-center justify-between border-b border-slate-200 pb-4 print:hidden">
          <h3 className="text-base font-black text-smart-navy">
            Phiếu Xác Nhận & Hóa Đơn Đơn Hàng #{order.order_code}
          </h3>
          <div className="flex items-center gap-2">
            <button
              type="button"
              data-testid="order-print-trigger-btn"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-smart-blue hover:bg-blue-700 text-white text-xs font-bold transition"
            >
              <Printer className="w-4 h-4" />
              <span>In hóa đơn</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Đóng cửa sổ in"
              className="p-2 rounded-xl text-slate-400 hover:bg-slate-100"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="space-y-4 text-xs sm:text-sm text-slate-700">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <div className="text-xl font-black text-smart-navy">
                Smart<span className="text-smart-blue">PC</span> Vietnam
              </div>
              <div className="text-xs text-slate-500">
                Hotline: 1900 8899 • Bảo hành 36T 1 đổi 1 tận nơi
              </div>
            </div>
            <div className="text-left sm:text-right">
              <div className="font-black text-smart-navy">
                Mã đơn: #{order.order_code}
              </div>
              <div className="text-xs text-slate-500">
                Ngày đặt: {order.created_at}
              </div>
            </div>
          </div>

          <div className="bg-slate-50 rounded-xl border border-slate-200 p-3.5 grid grid-cols-1 sm:grid-cols-2 gap-2">
            <div>
              <strong>Khách hàng:</strong> {order.recipient_name}
            </div>
            <div>
              <strong>Điện thoại:</strong> {order.phone}
            </div>
            <div className="sm:col-span-2">
              <strong>Địa chỉ:</strong> {order.shipping_address}
            </div>
          </div>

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
                  <td className="p-2.5 border border-slate-200 text-center">
                    {item.quantity}
                  </td>
                  <td className="p-2.5 border border-slate-200 text-right">
                    {formatVND(item.unit_price)}
                  </td>
                  <td className="p-2.5 border border-slate-200 text-right font-bold">
                    {formatVND(item.line_total)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="text-right space-y-1">
            <div>Tạm tính: {formatVND(order.subtotal_amount)}</div>
            {order.discount_amount > 0 && (
              <div className="text-emerald-700">
                Giảm giá ({order.voucher_code}): -
                {formatVND(order.discount_amount)}
              </div>
            )}
            <div className="text-lg font-black text-smart-red">
              Tổng cộng: {formatVND(order.total_amount)}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
