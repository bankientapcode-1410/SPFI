import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Clock, Eye, Loader2, ShoppingCart, Trash2, ArrowRight } from 'lucide-react';
import { personalizationService } from '@/services/personalizationService';
import { useCartStore } from '@/stores/useCartStore';
import { getProductImageFallback } from '@/utils/productImageFallback';
import type { WatchHistoryItemDTO } from '../types/personalization.types';

const formatVND = (price: number) =>
  new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(price);

export const WatchHistoryTab: React.FC = () => {
  const [items, setItems] = useState<WatchHistoryItemDTO[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [confirmClear, setConfirmClear] = useState(false);

  const loadHistory = () => {
    setIsLoading(true);
    personalizationService
      .getWatchHistory(0, 50)
      .then((res) => {
        if (res.success && res.data) {
          setItems(res.data.content || []);
        }
      })
      .catch(() => {})
      .finally(() => setIsLoading(false));
  };

  useEffect(() => {
    loadHistory();
  }, []);

  const handleRemoveOne = async (productId: string) => {
    try {
      await personalizationService.removeWatchItem(productId);
      setItems((prev) => prev.filter((it) => it.product.product_id !== productId));
    } catch {
      // ignore
    }
  };

  const handleClearAll = async () => {
    try {
      await personalizationService.clearWatchHistory();
      setItems([]);
      setConfirmClear(false);
    } catch {
      // ignore
    }
  };

  if (isLoading) {
    return (
      <div className="py-12 text-center text-slate-500 text-xs flex items-center justify-center gap-2">
        <Loader2 className="w-4 h-4 animate-spin" />
        <span>Đang tải lịch sử sản phẩm đã xem...</span>
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div className="py-12 text-center space-y-3 text-slate-500">
        <Clock className="w-10 h-10 mx-auto text-slate-300" />
        <p className="text-sm font-semibold">Lịch sử xem của bạn đang trống.</p>
        <Link
          to="/products"
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-smart-blue text-white text-xs font-bold hover:bg-blue-700 transition"
        >
          <span>Khám phá linh kiện</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-4" data-testid="watch-history-tab">
      <div className="flex items-center justify-between gap-3">
        <span className="text-xs text-slate-500">
          Hiển thị <strong>{items.length}</strong> sản phẩm xem gần đây (tối đa 100).
        </span>
        {confirmClear ? (
          <div className="flex items-center gap-2">
            <span className="text-xs text-smart-red font-semibold">Xác nhận xóa tất cả?</span>
            <button
              type="button"
              onClick={() => void handleClearAll()}
              className="px-3 py-1 rounded-lg bg-smart-red text-white text-xs font-bold"
            >
              Xóa
            </button>
            <button
              type="button"
              onClick={() => setConfirmClear(false)}
              className="px-3 py-1 rounded-lg border border-slate-200 text-xs font-semibold"
            >
              Hủy
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setConfirmClear(true)}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-smart-red transition"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Xóa toàn bộ lịch sử xem</span>
          </button>
        )}
      </div>

      <div className="space-y-2.5">
        {items.map(({ watch_id, product, view_count, last_viewed_at }) => (
          <div
            key={watch_id}
            className="p-3.5 rounded-xl border border-slate-200 bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:border-slate-300 transition"
          >
            <div className="flex items-center gap-3 min-w-0">
              <Link
                to={`/products/${product.product_id}`}
                className="w-16 h-16 rounded-lg bg-slate-50 border border-slate-100 p-1 flex items-center justify-center flex-shrink-0"
              >
                <img
                  src={product.image_url || getProductImageFallback(product.category_code)}
                  alt={product.name}
                  className="w-full h-full object-contain"
                />
              </Link>
              <div className="min-w-0 space-y-1">
                <Link
                  to={`/products/${product.product_id}`}
                  className="block text-sm font-semibold text-ink-primary hover:text-smart-blue truncate"
                >
                  {product.name}
                </Link>
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                  <span className="font-mono font-bold text-smart-red">
                    {formatVND(product.price)}
                  </span>
                  <span>·</span>
                  <span className="inline-flex items-center gap-1">
                    <Eye className="w-3.5 h-3.5" />
                    <span>Đã xem {view_count} lần</span>
                  </span>
                  <span>·</span>
                  <span className="font-mono text-[11px]">
                    {last_viewed_at?.replace('T', ' ')}
                  </span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 flex-shrink-0">
              <button
                type="button"
                disabled={!product.in_stock}
                onClick={() => void useCartStore.getState().addItemAndSync(product, 1)}
                className="h-8 px-3 rounded-lg bg-smart-blue hover:bg-smart-blue-hover disabled:bg-slate-200 disabled:text-slate-400 text-white text-xs font-medium inline-flex items-center gap-1.5 transition"
              >
                <ShoppingCart className="w-3.5 h-3.5" />
                <span>Thêm giỏ</span>
              </button>
              <button
                type="button"
                onClick={() => void handleRemoveOne(product.product_id)}
                aria-label="Xóa khỏi lịch sử xem"
                className="h-8 w-8 rounded-lg border border-slate-200 hover:border-red-200 hover:bg-red-50 text-slate-400 hover:text-smart-red flex items-center justify-center transition"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
