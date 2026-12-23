import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bookmark, Loader2, ShoppingCart, Trash2, Wrench, ArrowRight } from 'lucide-react';
import { personalizationService } from '@/services/personalizationService';
import { usePersonalizationStore } from '@/stores/usePersonalizationStore';
import { useCartStore } from '@/stores/useCartStore';
import { usePCBuilderStore } from '@/stores/usePCBuilderStore';
import { isBuilderSlotCode } from '@/features/pc-builder/constants/slotConfig';
import { getProductImageFallback } from '@/utils/productImageFallback';
import type { BookmarkedProductDTO } from '../types/personalization.types';

const formatVND = (price: number) =>
  new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(price);

export const BookmarksTab: React.FC = () => {
  const [items, setItems] = useState<BookmarkedProductDTO[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const toggleBookmark = usePersonalizationStore((s) => s.toggleBookmark);

  const loadBookmarks = () => {
    setIsLoading(true);
    personalizationService
      .getBookmarks(0, 50)
      .then((res) => {
        if (res.success && res.data) {
          setItems(res.data.content || []);
        }
      })
      .catch(() => {})
      .finally(() => setIsLoading(false));
  };

  useEffect(() => {
    loadBookmarks();
  }, []);

  const handleRemove = async (productId: string) => {
    try {
      await toggleBookmark(productId);
      setItems((prev) => prev.filter((it) => it.product.product_id !== productId));
    } catch {
      // ignore
    }
  };

  if (isLoading) {
    return (
      <div className="py-12 text-center text-slate-500 text-xs flex items-center justify-center gap-2">
        <Loader2 className="w-4 h-4 animate-spin" />
        <span>Đang tải danh sách sản phẩm đã lưu...</span>
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div className="py-12 text-center space-y-3 text-slate-500">
        <Bookmark className="w-10 h-10 mx-auto text-slate-300" />
        <p className="text-sm font-semibold">Bạn chưa lưu sản phẩm yêu thích nào.</p>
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
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4" data-testid="bookmarks-tab">
      {items.map(({ bookmark_id, product }) => {
        const canBuild = isBuilderSlotCode((product.category_code || '').toUpperCase());
        return (
          <div
            key={bookmark_id}
            className="rounded-xl border border-slate-200 bg-white overflow-hidden flex flex-col justify-between hover:border-slate-300 transition"
          >
            <div className="p-3.5 flex gap-3">
              <Link
                to={`/products/${product.product_id}`}
                className="w-20 h-20 rounded-lg bg-slate-50 border border-slate-100 p-1.5 flex items-center justify-center flex-shrink-0"
              >
                <img
                  src={product.image_url || getProductImageFallback(product.category_code)}
                  alt={product.name}
                  className="w-full h-full object-contain"
                />
              </Link>
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex items-start justify-between gap-2">
                  <span className="text-[11px] font-mono text-slate-500">
                    {product.brand} · {product.category_code}
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleRemove(product.product_id)}
                    aria-label="Xóa sản phẩm đã lưu"
                    className="p-1 text-slate-400 hover:text-smart-red rounded-md transition"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
                <Link
                  to={`/products/${product.product_id}`}
                  className="block text-xs font-semibold text-ink-primary hover:text-smart-blue line-clamp-2"
                >
                  {product.name}
                </Link>
                <div className="flex items-baseline justify-between gap-2 pt-1">
                  <span className="text-sm font-bold font-mono tabular-nums text-smart-red">
                    {formatVND(product.price)}
                  </span>
                  <span
                    className={`text-[11px] font-medium ${
                      product.in_stock ? 'text-emerald-600' : 'text-slate-400'
                    }`}
                  >
                    {product.in_stock ? 'Còn hàng' : 'Hết hàng'}
                  </span>
                </div>
              </div>
            </div>

            <div className="px-3.5 pb-3.5 pt-2 border-t border-slate-100 grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={!product.in_stock}
                onClick={() => void useCartStore.getState().addItemAndSync(product, 1)}
                className="h-8 px-2 rounded-lg bg-smart-blue hover:bg-smart-blue-hover disabled:bg-slate-200 disabled:text-slate-400 text-white text-xs font-medium flex items-center justify-center gap-1 transition"
              >
                <ShoppingCart className="w-3.5 h-3.5" />
                <span>Thêm giỏ</span>
              </button>
              <button
                type="button"
                disabled={!canBuild}
                onClick={() => {
                  const slotCode = (product.category_code || '').toUpperCase();
                  if (isBuilderSlotCode(slotCode)) {
                    usePCBuilderStore.getState().selectProduct(slotCode, product);
                  }
                }}
                className="h-8 px-2 rounded-lg bg-slate-100 hover:bg-slate-200 disabled:opacity-40 text-slate-800 text-xs font-medium flex items-center justify-center gap-1 transition"
              >
                <Wrench className="w-3.5 h-3.5" />
                <span>PC Builder</span>
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
};
