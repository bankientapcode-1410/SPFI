import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Sparkles, ArrowRight } from 'lucide-react';
import { useAuthStore } from '@/stores/useAuthStore';
import { personalizationService } from '@/services/personalizationService';
import { getProductImageFallback } from '@/utils/productImageFallback';
import type { RecommendedProductDTO } from '../types/personalization.types';

const formatVND = (price: number) =>
  new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(price);

export const PersonalizedRecommendationsStrip: React.FC = () => {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const [items, setItems] = useState<RecommendedProductDTO[]>([]);

  useEffect(() => {
    if (!isAuthenticated) {
      setItems([]);
      return;
    }
    let cancelled = false;
    personalizationService
      .getRecommendations(4)
      .then((res) => {
        if (!cancelled && res.success && res.data?.items) {
          setItems(res.data.items);
        }
      })
      .catch(() => {
        if (!cancelled) setItems([]);
      });
    return () => {
      cancelled = true;
    };
  }, [isAuthenticated]);

  if (!isAuthenticated || items.length === 0) {
    return null;
  }

  return (
    <section
      data-testid="personalized-recommendations-strip"
      className="bg-white border border-slate-900/[0.08] rounded-2xl p-5 shadow-ink-xs space-y-4"
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-lg bg-blue-50 text-smart-blue flex items-center justify-center">
            <Sparkles className="w-4 h-4" strokeWidth={1.75} />
          </div>
          <h2 className="text-base font-semibold text-ink-primary">
            Gợi ý dành riêng cho bạn
          </h2>
        </div>

        <Link
          to="/account?tab=for-you"
          className="inline-flex items-center gap-1 text-xs font-semibold text-smart-blue hover:text-blue-800 whitespace-nowrap"
        >
          <span>Xem tất cả gợi ý</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </Link>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        {items.slice(0, 4).map(({ product, reason_text }) => (
          <Link
            key={product.product_id}
            to={`/products/${product.product_id}`}
            className="group rounded-xl border border-slate-200 hover:border-smart-blue/50 bg-slate-50/50 hover:bg-white p-3 flex flex-col gap-2.5 transition"
          >
            <div className="aspect-[4/3] bg-white rounded-lg border border-slate-100 p-2 flex items-center justify-center overflow-hidden">
              <img
                src={product.image_url || getProductImageFallback(product.category_code)}
                alt={product.name}
                className="w-full h-full object-contain group-hover:scale-[1.03] transition-transform"
              />
            </div>
            <div className="space-y-1 flex-1">
              <span className="inline-block text-[11px] font-medium px-2 py-0.5 rounded-full bg-blue-50 text-smart-blue line-clamp-1">
                {reason_text}
              </span>
              <h3 className="text-xs font-semibold text-ink-primary group-hover:text-smart-blue line-clamp-2 leading-snug">
                {product.name}
              </h3>
            </div>
            <div className="text-sm font-bold font-mono tabular-nums text-smart-red">
              {formatVND(product.price)}
            </div>
          </Link>
        ))}
      </div>
    </section>
  );
};
