import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { ShoppingCart, Wrench, CheckCircle, AlertTriangle } from 'lucide-react';
import { ProductSummaryDTO, AdminProductDTO } from '../../product-catalog/types/product.types';
import { getProductImageFallback } from '@/utils/productImageFallback';
import { isBuilderSlotCode } from '@/features/pc-builder/constants/slotConfig';
import { usePCBuilderStore } from '@/stores/usePCBuilderStore';
import { useCartStore } from '@/stores/useCartStore';

interface ChatProductCardProps {
  product: ProductSummaryDTO | AdminProductDTO;
  /** `compact` dành cho khung chat hẹp. */
  variant?: 'page' | 'compact';
}

interface CardToast {
  tone: 'success' | 'warning';
  message: string;
}

export const ChatProductCard: React.FC<ChatProductCardProps> = ({
  product,
  variant = 'page',
}) => {
  const [toast, setToast] = useState<CardToast | null>(null);
  const isCompact = variant === 'compact';

  // Normalize product properties whether it's AdminProductDTO or ProductSummaryDTO
  const productId = product.product_id;
  const productName = product.name;
  const brand = product.brand;
  const categoryName =
    (product as any).category?.category_name || (product as any).category_name || 'Linh kiện';
  const categoryCode =
    (product as any).category?.category_code || (product as any).category_code || 'OTHER';
  const price = product.price || 0;
  const inStock =
    typeof (product as any).in_stock === 'boolean'
      ? (product as any).in_stock
      : (product as any).stock_quantity > 0;
  const benchmarkScore = (product as any).benchmark_score || 0;
  const rawSpecs = (product as any).specs || (product as any).key_specs || {};
  const imageUrl = product.image_url || getProductImageFallback(categoryCode);

  const formatVND = (val: number) => {
    return new Intl.NumberFormat('vi-VN', {
      style: 'currency',
      currency: 'VND',
    }).format(val);
  };

  const summary: ProductSummaryDTO = {
    product_id: productId,
    name: productName,
    brand,
    category_code: categoryCode,
    category_name: categoryName,
    image_url: product.image_url || '',
    price,
    in_stock: inStock,
    benchmark_score: benchmarkScore,
    key_specs: rawSpecs,
  };

  const showToast = (tone: CardToast['tone'], message: string) => {
    setToast({ tone, message });
    setTimeout(() => setToast(null), 2500);
  };

  const handleAddToCart = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!inStock) return;

    try {
      await useCartStore.getState().addItemAndSync(summary, 1);
      showToast('success', 'Đã thêm vào giỏ hàng');
    } catch (err: unknown) {
      const apiMessage = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      showToast('warning', apiMessage || 'Không thể thêm vào giỏ hàng. Vui lòng thử lại.');
    }
  };

  const handleAddToBuilder = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();

    if (!isBuilderSlotCode(categoryCode)) {
      showToast('warning', `Danh mục "${categoryName}" chưa hỗ trợ khe PC Builder.`);
      return;
    }
    usePCBuilderStore.getState().selectProduct(categoryCode, summary);
    const notice = usePCBuilderStore.getState().slotNotice;
    showToast(notice ? 'warning' : 'success', notice || `Đã đưa vào khe ${categoryCode} trong PC Builder`);
  };

  const formatSpecBadge = (key: string, value: unknown): string | null => {
    if (value === null || value === undefined || value === '') return null;

    if (Array.isArray(value)) {
      if (value.length === 0) return null;
      const joined = value.join(', ');
      if (key === 'supported_sockets') return `Socket ${joined}`;
      if (key === 'supported_memory_types') return `RAM ${joined}`;
      if (key === 'supported_form_factors') return `Main ${joined}`;
      return joined;
    }

    if (typeof value === 'boolean') {
      if (key === 'integrated_graphics') return value ? 'Có iGPU' : 'Không iGPU';
      return value ? `Có ${key.replace(/_/g, ' ')}` : null;
    }

    switch (key) {
      case 'vram_gb':
        return `${value}GB VRAM`;
      case 'length_mm':
        return `Dài ${value}mm`;
      case 'tdp_w':
        return `TDP ${value}W`;
      case 'recommended_psu_w':
        return `Nguồn ≥ ${value}W`;
      case 'socket_type':
        return `Socket ${value}`;
      case 'core_count':
        return `${value} Nhân`;
      case 'thread_count':
        return `${value} Luồng`;
      case 'capacity_gb':
        return Number(value) >= 1000 && Number(value) % 1000 === 0
          ? `${Number(value) / 1000}TB`
          : `${value}GB`;
      case 'bus_speed_mhz':
        return `${value}MHz`;
      case 'modules_per_kit':
        return Number(value) > 1 ? `Kit ${value} thanh` : `${value} thanh`;
      case 'memory_type':
      case 'ram_type':
        return String(value);
      case 'read_speed_mbps':
        return `Đọc ${value} MB/s`;
      case 'rated_wattage_w':
        return `${value}W`;
      case 'efficiency_rating':
        return String(value);
      case 'form_factor':
        return `Chuẩn ${value}`;
      case 'cooler_type': {
        const str = String(value);
        if (str === 'AIR') return 'Tản khí';
        if (str.startsWith('AIO_')) return `AIO ${str.replace('AIO_', '')}mm`;
        return str;
      }
      default: {
        if (key.endsWith('_gb')) return `${value}GB`;
        if (key.endsWith('_w')) return `${value}W`;
        if (key.endsWith('_mhz')) return `${value}MHz`;
        if (key.endsWith('_mm')) return `${value}mm`;
        return null;
      }
    }
  };

  const renderKeySpecs = () => {
    if (!rawSpecs) return null;
    const badges = Object.entries(rawSpecs)
      .map(([k, v]) => ({ key: k, label: formatSpecBadge(k, v) }))
      .filter((item): item is { key: string; label: string } => Boolean(item.label))
      .slice(0, 4);

    if (badges.length === 0) return null;

    return (
      <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
        {badges.map(({ key, label }) => (
          <span key={key} className="spec-tag">
            {label}
          </span>
        ))}
      </div>
    );
  };

  return (
    <div
      data-testid="chat-product-card"
      className={`group bg-white rounded-xl border border-slate-900/[0.08] hover:border-slate-900/[0.18] transition-colors duration-150 ease-smooth my-2.5 shadow-ink-xs relative overflow-hidden flex ${
        isCompact ? 'p-2.5 gap-2.5 items-start' : 'p-4 gap-4 flex-col sm:flex-row items-center sm:items-stretch'
      }`}
    >
      {/* Toast Notification Overlay */}
      {toast && (
        <div className="absolute top-2 inset-x-2 z-30 bg-ink-primary text-white text-xs font-medium py-2 px-3 rounded-lg shadow-ink-float flex items-center justify-center gap-1.5">
          {toast.tone === 'warning' ? (
            <AlertTriangle className="w-3.5 h-3.5 text-amber-300 flex-shrink-0" strokeWidth={1.75} />
          ) : (
            <CheckCircle className="w-3.5 h-3.5 text-[#4CC38A] flex-shrink-0" strokeWidth={1.75} />
          )}
          <span>{toast.message}</span>
        </div>
      )}

      {/* Left: Product Image Box */}
      <div
        className={`relative flex-shrink-0 bg-ink-bg rounded-lg border border-slate-900/[0.06] flex items-center justify-center overflow-hidden ${
          isCompact ? 'w-16 h-16 p-1' : 'w-28 h-28 sm:w-32 sm:h-32 p-2'
        }`}
      >
        <Link to={`/products/${productId}`} className="w-full h-full flex items-center justify-center">
          <img
            src={imageUrl}
            alt={productName}
            className="max-h-full max-w-full object-contain"
            loading="lazy"
            onError={(e) => {
              (e.target as HTMLImageElement).src = getProductImageFallback(categoryCode);
            }}
          />
        </Link>

        {!isCompact && (
          <span className="absolute top-1.5 left-1.5 bg-white/95 text-ink-secondary font-mono text-[10px] font-medium px-1.5 py-0.5 rounded-[4px] border border-slate-900/[0.08]">
            {brand}
          </span>
        )}

        {!isCompact && benchmarkScore > 0 && (
          <span className="absolute bottom-1.5 right-1.5 bg-white/95 text-ink-primary font-mono text-[10px] font-medium tabular-nums px-1.5 py-0.5 rounded-[4px] border border-slate-900/[0.08]">
            {benchmarkScore} pts
          </span>
        )}

        {!inStock && (
          <div className="absolute top-1.5 right-1.5 bg-white text-smart-red text-[10px] font-medium px-1.5 py-0.5 rounded-[4px] border border-red-200">
            Hết
          </div>
        )}
      </div>

      {/* Right: Info, Specs, Price and Action Buttons */}
      <div className="flex-1 min-w-0 flex flex-col justify-between gap-2.5 w-full">
        <div>
          <div className="text-xs text-ink-muted">{categoryName}</div>
          <Link
            to={`/products/${productId}`}
            className={`block font-medium text-ink-primary hover:text-smart-blue transition-colors duration-150 ease-smooth line-clamp-2 leading-snug mt-0.5 ${
              isCompact ? 'text-xs' : 'text-sm sm:text-base'
            }`}
            title={productName}
          >
            {productName}
          </Link>
          {!isCompact && renderKeySpecs()}
        </div>

        {/* Price & Action Buttons Bar */}
        <div className="pt-2.5 border-t border-slate-900/[0.06] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-baseline gap-2.5">
            <span className="text-base font-semibold font-mono tabular-nums text-ink-primary">
              {formatVND(price)}
            </span>
            <span
              className={`text-xs ${
                inStock ? 'text-[#16A34A]' : 'text-ink-muted'
              }`}
            >
              {inStock ? 'Còn hàng' : 'Hết hàng'}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={handleAddToCart}
              disabled={!inStock}
              className={`flex items-center justify-center gap-1.5 h-8 px-3 rounded-[8px] text-xs font-medium transition-[background-color,transform] duration-150 ease-smooth ${
                inStock
                  ? 'bg-smart-blue hover:bg-smart-blue-hover text-white active:scale-[0.98]'
                  : 'bg-ink-raised text-ink-muted cursor-not-allowed border border-slate-900/[0.06]'
              }`}
              title={inStock ? 'Thêm vào giỏ hàng' : 'Sản phẩm tạm hết hàng'}
            >
              <ShoppingCart className="w-3.5 h-3.5" strokeWidth={1.5} />
              <span>Thêm giỏ</span>
            </button>

            <button
              onClick={handleAddToBuilder}
              className="flex items-center justify-center gap-1.5 h-8 px-3 rounded-[8px] text-xs font-medium bg-ink-raised hover:bg-slate-200/80 text-ink-primary border border-slate-900/[0.08] transition-[background-color,transform] duration-150 ease-smooth active:scale-[0.98]"
              title="Đưa vào PC Builder để kiểm tra tương thích phần cứng"
            >
              <Wrench className="w-3.5 h-3.5 text-ink-secondary" strokeWidth={1.5} />
              <span>Builder</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

