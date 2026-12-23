import React from 'react';
import { Link } from 'react-router-dom';
import { Minus, Plus, Trash2, AlertTriangle } from 'lucide-react';
import type { StoredCartItem } from '@/stores/useCartStore';
import { getProductImageFallback } from '@/utils/productImageFallback';

export interface CartItemRowProps {
  item: StoredCartItem;
  isViolating?: boolean;
  onToggleSelect: (productId: string, selected: boolean) => void;
  onUpdateQuantity: (productId: string, nextQty: number) => void;
  onRemove: (productId: string) => void;
}

const formatVND = (amount: number) =>
  new Intl.NumberFormat('vi-VN', {
    style: 'currency',
    currency: 'VND',
  }).format(amount);

export const CartItemRow: React.FC<CartItemRowProps> = ({
  item,
  isViolating = false,
  onToggleSelect,
  onUpdateQuantity,
  onRemove,
}) => {
  const isAvailable = item.is_available !== false;
  const stockInsufficient =
    Boolean(item.stock_insufficient) ||
    (isAvailable && item.available_stock >= 0 && item.quantity > item.available_stock);
  const isSelected = item.is_selected !== false;

  return (
    <div
      data-testid={`cart-item-row-${item.product_id}`}
      className={`bg-white rounded-2xl border p-4 transition flex flex-col sm:flex-row sm:items-center gap-4 ${
        !isAvailable
          ? 'border-slate-200 bg-slate-50/80 opacity-75'
          : stockInsufficient || isViolating
            ? 'border-red-300 ring-1 ring-red-100 bg-red-50/20'
            : 'border-slate-200 hover:border-smart-blue/40'
      }`}
    >
      <div className="flex items-start sm:items-center gap-3 flex-1 min-w-0">
        <input
          type="checkbox"
          aria-label={`Chọn ${item.name}`}
          checked={isSelected && isAvailable}
          disabled={!isAvailable}
          onChange={(e) => onToggleSelect(item.product_id, e.target.checked)}
          className="mt-2 sm:mt-0 w-4 h-4 rounded border-slate-300 text-smart-blue focus:ring-smart-blue cursor-pointer"
        />

        <Link
          to={`/products/${item.product_id}`}
          className="w-20 h-20 rounded-xl bg-slate-50 border border-slate-200 p-2 flex-shrink-0 flex items-center justify-center overflow-hidden"
        >
          <img
            src={item.image_url || getProductImageFallback(item.category_code)}
            alt={item.name}
            className="w-full h-full object-contain"
            onError={(e) => {
              (e.target as HTMLImageElement).src = getProductImageFallback(
                item.category_code
              );
            }}
          />
        </Link>

        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-md bg-blue-50 text-smart-blue border border-blue-100">
              {item.category_name || item.category_code}
            </span>
            {item.brand && (
              <span className="text-[11px] font-bold text-slate-500 uppercase">
                {item.brand}
              </span>
            )}
            {isViolating && (
              <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-md bg-red-100 text-smart-red">
                <AlertTriangle className="w-3 h-3" />
                Xung đột tương thích
              </span>
            )}
          </div>

          <Link
            to={`/products/${item.product_id}`}
            className="block font-bold text-sm text-slate-900 hover:text-smart-blue transition line-clamp-2"
          >
            {item.name}
          </Link>

          <div className="text-xs text-slate-500">
            Đơn giá:{' '}
            <span className="font-bold text-slate-700">
              {formatVND(item.unit_price)}
            </span>
          </div>

          {!isAvailable && (
            <div className="inline-flex items-center gap-1 text-xs font-semibold text-smart-red bg-red-50 px-2.5 py-1 rounded-lg">
              <AlertTriangle className="w-3.5 h-3.5" />
              <span>{item.unavailable_reason || 'Sản phẩm đã ngừng kinh doanh'}</span>
            </div>
          )}

          {isAvailable && stockInsufficient && (
            <div className="inline-flex items-center gap-1 text-xs font-semibold text-smart-red bg-red-50 px-2.5 py-1 rounded-lg">
              <AlertTriangle className="w-3.5 h-3.5" />
              <span>
                {item.available_stock <= 0
                  ? 'Sản phẩm tạm hết hàng trong kho'
                  : `Chỉ còn ${item.available_stock} sản phẩm trong kho`}
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Stepper + Line Total + Remove */}
      <div className="flex items-center justify-between sm:justify-end gap-4 pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-100">
        <div className="flex items-center border border-slate-200 rounded-xl bg-slate-50 overflow-hidden">
          <button
            type="button"
            aria-label={`Giảm số lượng ${item.name}`}
            disabled={!isAvailable || item.quantity <= 1}
            onClick={() => onUpdateQuantity(item.product_id, item.quantity - 1)}
            className="px-2.5 py-1.5 text-slate-600 hover:bg-slate-200/70 disabled:opacity-40 transition"
          >
            <Minus className="w-3.5 h-3.5" />
          </button>
          <span
            data-testid={`cart-item-qty-${item.product_id}`}
            className="w-9 text-center text-xs font-extrabold text-slate-800"
          >
            {item.quantity}
          </span>
          <button
            type="button"
            aria-label={`Tăng số lượng ${item.name}`}
            disabled={!isAvailable || item.quantity >= 16}
            onClick={() => onUpdateQuantity(item.product_id, item.quantity + 1)}
            className="px-2.5 py-1.5 text-slate-600 hover:bg-slate-200/70 disabled:opacity-40 transition"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="text-right min-w-[110px]">
          <div className="text-sm font-black text-smart-blue">
            {formatVND(item.line_total)}
          </div>
          {isAvailable && (
            <div className="text-[11px] text-slate-400">
              Còn {item.available_stock} SP
            </div>
          )}
        </div>

        <button
          type="button"
          aria-label={`Xóa ${item.name}`}
          onClick={() => onRemove(item.product_id)}
          className="p-2 text-slate-400 hover:text-smart-red hover:bg-red-50 rounded-xl transition"
          title="Xóa khỏi giỏ hàng"
        >
          <Trash2 className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};
