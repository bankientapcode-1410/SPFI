import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Sparkles,
  Loader2,
  ShoppingCart,
  Wrench,
  Bookmark,
  ArrowRight,
} from 'lucide-react';
import { personalizationService } from '@/services/personalizationService';
import { useCartStore } from '@/stores/useCartStore';
import { usePCBuilderStore } from '@/stores/usePCBuilderStore';
import { usePersonalizationStore } from '@/stores/usePersonalizationStore';
import { isBuilderSlotCode } from '@/features/pc-builder/constants/slotConfig';
import { getProductImageFallback } from '@/utils/productImageFallback';
import type { RecommendationsResponseDTO } from '../types/personalization.types';

const formatVND = (price: number) =>
  new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(price);

export const ForYouRecommendationsTab: React.FC = () => {
  const [data, setData] = useState<RecommendationsResponseDTO | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const bookmarkedIds = usePersonalizationStore((s) => s.bookmarkedIds);
  const toggleBookmark = usePersonalizationStore((s) => s.toggleBookmark);

  useEffect(() => {
    let cancelled = false;
    setIsLoading(true);
    personalizationService
      .getRecommendations(12)
      .then((res) => {
        if (!cancelled && res.success && res.data) {
          setData(res.data);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (isLoading) {
    return (
      <div className="py-12 text-center text-slate-500 text-xs flex items-center justify-center gap-2">
        <Loader2 className="w-4 h-4 animate-spin" />
        <span>Đang tổng hợp gợi ý phù hợp với bạn...</span>
      </div>
    );
  }

  if (!data || data.items.length === 0) {
    return (
      <div className="py-12 text-center space-y-3 text-slate-500">
        <Sparkles className="w-10 h-10 mx-auto text-slate-300" />
        <p className="text-sm font-semibold">Chưa có gợi ý phù hợp lúc này.</p>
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

  const { purchased, bookmarked, watched } = data.signal_counts;

  return (
    <div className="space-y-5" data-testid="for-you-recommendations-tab">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="inline-flex items-center gap-1.5 font-semibold text-smart-blue bg-blue-50 border border-blue-200 px-2.5 py-1 rounded-full">
            <Sparkles className="w-3.5 h-3.5" />
            <span>
              {data.is_personalized ? 'Cá nhân hóa cho bạn' : 'Gợi ý phổ biến'}
            </span>
          </span>
          <span className="text-slate-500 font-medium">
            {purchased} đã mua · {bookmarked} đã lưu · {watched} đã xem
          </span>
        </div>

        {!data.is_personalized && (
          <Link
            to="/products"
            className="text-xs font-semibold text-smart-blue hover:underline"
          >
            Xem thêm sản phẩm để nhận gợi ý sát hơn
          </Link>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {data.items.map(({ product, reason_text }) => {
          const isSaved = bookmarkedIds.has(product.product_id);
          const slotCode = (product.category_code || '').toUpperCase();
          const canBuild = isBuilderSlotCode(slotCode);

          return (
            <div
              key={product.product_id}
              className="rounded-xl border border-slate-200 bg-white overflow-hidden flex flex-col justify-between hover:border-smart-blue/40 transition"
            >
              <div className="p-3.5 space-y-2.5">
                <div className="relative aspect-[4/3] bg-slate-50 rounded-lg border border-slate-100 p-2 flex items-center justify-center overflow-hidden">
                  <Link
                    to={`/products/${product.product_id}`}
                    className="w-full h-full flex items-center justify-center"
                  >
                    <img
                      src={product.image_url || getProductImageFallback(product.category_code)}
                      alt={product.name}
                      className="w-full h-full object-contain"
                    />
                  </Link>
                  <button
                    type="button"
                    onClick={() => void toggleBookmark(product.product_id)}
                    aria-label={isSaved ? 'Bỏ lưu sản phẩm' : 'Lưu sản phẩm'}
                    className={`absolute top-2 right-2 w-7 h-7 rounded-full border flex items-center justify-center transition ${
                      isSaved
                        ? 'bg-blue-50 border-blue-200 text-smart-blue'
                        : 'bg-white border-slate-200 text-slate-400 hover:text-smart-blue'
                    }`}
                  >
                    <Bookmark className={`w-3.5 h-3.5 ${isSaved ? 'fill-smart-blue' : ''}`} />
                  </button>
                </div>

                <span className="inline-block text-[11px] font-medium px-2 py-0.5 rounded-full bg-blue-50 text-smart-blue line-clamp-1">
                  {reason_text}
                </span>

                <Link
                  to={`/products/${product.product_id}`}
                  className="block text-xs font-semibold text-ink-primary hover:text-smart-blue line-clamp-2 leading-snug"
                >
                  {product.name}
                </Link>

                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-sm font-bold font-mono tabular-nums text-smart-red">
                    {formatVND(product.price)}
                  </span>
                  <span className="text-[11px] text-slate-500">{product.brand}</span>
                </div>
              </div>

              <div className="px-3.5 pb-3.5 pt-2 border-t border-slate-100 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={!product.in_stock}
                  onClick={() => void useCartStore.getState().addItemAndSync(product, 1)}
                  className="h-8 px-2 rounded-lg bg-smart-blue hover:bg-smart-blue-hover disabled:bg-slate-200 text-white text-xs font-medium flex items-center justify-center gap-1 transition"
                >
                  <ShoppingCart className="w-3.5 h-3.5" />
                  <span>Thêm giỏ</span>
                </button>
                <button
                  type="button"
                  disabled={!canBuild}
                  onClick={() => {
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
    </div>
  );
};
