import React from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle } from 'lucide-react';
import type { DashboardData } from '../types/dashboard.types';
import { formatNumber } from '../utils/dashboardFormat';
import { DashboardCard, EmptyNote } from './DashboardCard';
import { productAdminUrl } from './TopProductsCard';

export const LowStockCard: React.FC<{ lowStock: DashboardData['low_stock'] }> = ({ lowStock }) => (
  <DashboardCard
    title="Sắp hết hàng"
    action={
      lowStock.total > 0 ? (
        <span className="inline-flex items-center gap-1 text-xs text-ink-secondary">
          <AlertTriangle className="h-3.5 w-3.5 text-amber-600" strokeWidth={1.5} />
          {formatNumber(lowStock.total)} sản phẩm còn từ {lowStock.threshold} trở xuống
        </span>
      ) : undefined
    }
  >
    {lowStock.items.length === 0 ? (
      <EmptyNote>Không có sản phẩm nào sắp hết hàng</EmptyNote>
    ) : (
      <ul className="max-h-[320px] divide-y divide-slate-900/[0.06] overflow-y-auto">
        {lowStock.items.map((product) => (
          <li key={product.product_id}>
            <Link
              to={productAdminUrl(product.product_id)}
              className="flex items-center gap-3 rounded-lg px-2 py-2 hover:bg-ink-bg transition-colors duration-150 ease-smooth"
            >
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm text-ink-primary">{product.name}</span>
                <span className="block text-xs text-ink-muted">{product.category_name}</span>
              </span>
              <span
                className={`text-xs font-medium tabular-nums ${
                  product.stock_quantity === 0 ? 'text-smart-red' : 'text-amber-700'
                }`}
              >
                {product.stock_quantity === 0 ? 'Hết hàng' : `Còn ${product.stock_quantity}`}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    )}
  </DashboardCard>
);
