import React from 'react';
import { Link } from 'react-router-dom';
import { formatOrderVnd } from '@/utils/orderLabels';
import { getProductImageFallback } from '@/utils/productImageFallback';
import type { TopProduct } from '../types/dashboard.types';
import { EMPTY_PERIOD_MESSAGE, formatNumber } from '../utils/dashboardFormat';
import { DashboardCard, EmptyNote } from './DashboardCard';

export const productAdminUrl = (productId: string) =>
  `/admin/products?product_id=${encodeURIComponent(productId)}`;

export const TopProductsCard: React.FC<{ products: TopProduct[] }> = ({ products }) => (
  <DashboardCard title="Linh kiện bán chạy">
    {products.length === 0 ? (
      <EmptyNote>{EMPTY_PERIOD_MESSAGE}</EmptyNote>
    ) : (
      <ol className="divide-y divide-slate-900/[0.06]">
        {products.map((product, index) => {
          const fallback = getProductImageFallback(product.category_code);
          return (
            <li key={product.product_id}>
              <Link
                to={productAdminUrl(product.product_id)}
                className="flex items-center gap-3 rounded-lg px-2 py-2.5 hover:bg-ink-bg transition-colors duration-150 ease-smooth"
              >
                <span className="w-4 text-xs text-ink-muted tabular-nums">{index + 1}</span>
                <img
                  src={product.image_url || fallback}
                  alt=""
                  onError={(event) => {
                    const image = event.currentTarget;
                    if (image.getAttribute('src') !== fallback) image.src = fallback;
                  }}
                  className="h-10 w-10 flex-shrink-0 rounded-lg border border-slate-900/[0.08] bg-white object-contain"
                />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm text-ink-primary">{product.name}</span>
                  <span className="block text-xs text-ink-muted">{product.category_name}</span>
                </span>
                <span className="text-right tabular-nums">
                  <span className="block text-sm font-medium text-ink-primary">
                    {formatNumber(product.quantity_sold)} đã bán
                  </span>
                  <span className="block text-xs text-ink-muted">{formatOrderVnd(product.amount)}</span>
                </span>
              </Link>
            </li>
          );
        })}
      </ol>
    )}
  </DashboardCard>
);
