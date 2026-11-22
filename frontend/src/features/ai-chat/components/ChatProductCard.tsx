import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { ShoppingCart, Wrench, Flame, CheckCircle, AlertTriangle } from 'lucide-react';
import { ProductSummaryDTO, AdminProductDTO } from '../../product-catalog/types/product.types';
import { getProductImageFallback } from '@/utils/productImageFallback';

interface ChatProductCardProps {
  product: ProductSummaryDTO | AdminProductDTO;
  onAddToCart?: (product: any) => void;
  onAddToBuilder?: (product: any) => void;
}

export const ChatProductCard: React.FC<ChatProductCardProps> = ({
  product,
  onAddToCart,
  onAddToBuilder,
}) => {
  const [toastMessage, setToastMessage] = useState<string | null>(null);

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

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 2500);
  };

  const handleAddToCart = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!inStock) return;

    if (onAddToCart) {
      onAddToCart(product);
    } else {
      showToast('Đã thêm sản phẩm vào giỏ hàng!');
    }
  };

  const handleAddToBuilder = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();

    if (onAddToBuilder) {
      onAddToBuilder(product);
    } else {
      showToast(`Đã thêm vào cấu hình PC Builder (${categoryCode})!`);
    }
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
      <div className="flex flex-wrap items-center gap-1.5 mt-1">
        {badges.map(({ key, label }) => (
          <span
            key={key}
            className="inline-flex items-center bg-slate-100 text-slate-700 text-[11px] font-medium px-2 py-0.5 rounded-md border border-slate-200/80"
          >
            {label}
          </span>
        ))}
      </div>
    );
  };

  return (
    <div className="group bg-white rounded-2xl border border-blue-200/80 hover:border-smart-blue/60 hover:shadow-md transition-all duration-300 p-3.5 sm:p-4 my-2.5 shadow-2xs relative overflow-hidden flex flex-col sm:flex-row items-center sm:items-stretch gap-4">
      {/* Toast Notification Overlay */}
      {toastMessage && (
        <div className="absolute top-2 inset-x-2 z-30 bg-smart-navy/95 text-white text-xs font-semibold py-2 px-3 rounded-xl shadow-lg flex items-center justify-center gap-1.5 animate-in fade-in slide-in-from-top-2">
          <CheckCircle className="w-3.5 h-3.5 text-emerald-400" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Left: Product Image Box with Brand & Benchmark Badges */}
      <div className="relative w-28 h-28 sm:w-32 sm:h-32 flex-shrink-0 bg-slate-50 rounded-xl p-2 border border-slate-100 flex items-center justify-center overflow-hidden">
        <Link to={`/products/${productId}`} className="w-full h-full flex items-center justify-center">
          <img
            src={imageUrl}
            alt={productName}
            className="max-h-full max-w-full object-contain group-hover:scale-105 transition-transform duration-300"
            loading="lazy"
            onError={(e) => {
              (e.target as HTMLImageElement).src = getProductImageFallback(categoryCode);
            }}
          />
        </Link>

        {/* Brand Tag (Top Left) */}
        <span className="absolute top-1.5 left-1.5 bg-white/90 backdrop-blur-sm text-slate-800 text-[9px] font-extrabold px-1.5 py-0.5 rounded border border-slate-200/80 shadow-2xs uppercase tracking-wider">
          {brand}
        </span>

        {/* Benchmark Score (Bottom Right) */}
        {benchmarkScore > 0 && (
          <span className="absolute bottom-1.5 right-1.5 bg-amber-500/95 backdrop-blur-sm text-white text-[9px] font-black px-1.5 py-0.5 rounded shadow-2xs flex items-center gap-0.5">
            <Flame className="w-2.5 h-2.5 fill-white" />
            {benchmarkScore} pts
          </span>
        )}

        {/* Out of stock tag */}
        {!inStock && (
          <div className="absolute top-1.5 right-1.5 bg-smart-red text-white text-[9px] font-black px-1.5 py-0.5 rounded shadow-2xs uppercase flex items-center gap-0.5">
            <AlertTriangle className="w-2.5 h-2.5" />
            Hết
          </div>
        )}
      </div>

      {/* Right: Info, Specs, Price and Action Buttons */}
      <div className="flex-1 min-w-0 flex flex-col justify-between space-y-2.5 w-full">
        <div>
          <div className="text-[10px] font-bold text-smart-blue uppercase tracking-wider">
            {categoryName}
          </div>
          <Link
            to={`/products/${productId}`}
            className="block font-bold text-sm sm:text-base text-slate-800 hover:text-smart-blue transition-colors line-clamp-2 leading-snug mt-0.5"
            title={productName}
          >
            {productName}
          </Link>
          {renderKeySpecs()}
        </div>

        {/* Price & Action Buttons Bar */}
        <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-baseline gap-2">
            <span className="text-base sm:text-lg font-black text-smart-blue">
              {formatVND(price)}
            </span>
            <span
              className={`text-[11px] font-bold px-2 py-0.5 rounded-md border ${
                inStock
                  ? 'text-emerald-700 bg-emerald-50 border-emerald-200'
                  : 'text-slate-400 bg-slate-50 border-slate-200'
              }`}
            >
              {inStock ? 'Còn hàng' : 'Hết hàng'}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={handleAddToCart}
              disabled={!inStock}
              className={`flex items-center justify-center gap-1.5 py-1.5 px-3 rounded-xl text-xs font-bold transition shadow-sm ${
                inStock
                  ? 'bg-smart-blue hover:bg-blue-700 text-white active:scale-95'
                  : 'bg-slate-100 text-slate-400 cursor-not-allowed border border-slate-200'
              }`}
              title={inStock ? 'Thêm vào giỏ hàng' : 'Sản phẩm tạm thời hết hàng'}
            >
              <ShoppingCart className="w-3.5 h-3.5" />
              <span>Thêm giỏ</span>
            </button>

            <button
              onClick={handleAddToBuilder}
              className="flex items-center justify-center gap-1.5 py-1.5 px-3 rounded-xl text-xs font-bold bg-slate-900 hover:bg-slate-800 text-smart-cyan transition shadow-sm border border-slate-800 active:scale-95"
              title="Đưa vào PC Builder để kiểm tra tương thích phần cứng"
            >
              <Wrench className="w-3.5 h-3.5 text-smart-cyan" />
              <span>+ Builder</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

