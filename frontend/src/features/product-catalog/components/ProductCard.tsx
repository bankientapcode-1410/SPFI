import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ShoppingCart, Wrench, CheckCircle, AlertTriangle, Bookmark } from 'lucide-react';
import { ProductSummaryDTO } from '../types/product.types';
import { getProductImageFallback } from '@/utils/productImageFallback';
import { isBuilderSlotCode } from '@/features/pc-builder/constants/slotConfig';
import { usePCBuilderStore } from '@/stores/usePCBuilderStore';
import { useCartStore } from '@/stores/useCartStore';
import { useAuthStore } from '@/stores/useAuthStore';
import { usePersonalizationStore } from '@/stores/usePersonalizationStore';

interface ProductCardProps {
  product: ProductSummaryDTO;
  onAddToCart?: (product: ProductSummaryDTO) => void;
  onAddToBuilder?: (product: ProductSummaryDTO) => void;
}

interface CardToastState {
  tone: 'success' | 'warning';
  message: string;
  showBuilderLink?: boolean;
  showCartLink?: boolean;
  showLoginLink?: boolean;
}

export const ProductCard: React.FC<ProductCardProps> = ({
  product,
  onAddToCart,
  onAddToBuilder,
}) => {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const isBookmarked = usePersonalizationStore((s) =>
    s.bookmarkedIds.has(product.product_id)
  );
  const [toastState, setToastState] = useState<CardToastState | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) {
        clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const showToast = (nextToast: CardToastState, durationMs = 3500) => {
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
    }
    setToastState(nextToast);
    toastTimerRef.current = setTimeout(() => {
      setToastState(null);
      toastTimerRef.current = null;
    }, durationMs);
  };

  const formatVND = (price: number) => {
    return new Intl.NumberFormat('vi-VN', {
      style: 'currency',
      currency: 'VND',
    }).format(price);
  };

  const handleAddToCart = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!product.in_stock) return;

    if (onAddToCart) {
      onAddToCart(product);
      return;
    }

    try {
      await useCartStore.getState().addItemAndSync(product, 1);
      showToast(
        {
          tone: 'success',
          message: 'Đã thêm vào giỏ hàng!',
          showCartLink: true,
        },
        3000
      );
    } catch (err: unknown) {
      const apiMsg = (err as { response?: { data?: { message?: string } } })
        ?.response?.data?.message;
      showToast(
        {
          tone: 'warning',
          message: apiMsg || 'Không thể thêm vào giỏ hàng. Vui lòng thử lại.',
        },
        3500
      );
    }
  };

  const handleAddToBuilder = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();

    if (onAddToBuilder) {
      onAddToBuilder(product);
      return;
    }

    const rawCategory = (product.category_code || '').trim().toUpperCase();
    if (!isBuilderSlotCode(rawCategory)) {
      showToast({
        tone: 'warning',
        message: `Danh mục "${product.category_name || rawCategory || 'Khác'}" chưa hỗ trợ khe PC Builder.`,
        showBuilderLink: false,
      });
      return;
    }

    usePCBuilderStore.getState().selectProduct(rawCategory, product);
    const notice = usePCBuilderStore.getState().slotNotice;
    if (notice) {
      showToast({
        tone: 'warning',
        message: notice,
        showBuilderLink: true,
      });
      return;
    }

    showToast({
      tone: 'success',
      message: `Đã đưa vào khe ${rawCategory} trong PC Builder!`,
      showBuilderLink: true,
    });
  };

  const handleToggleBookmark = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!isAuthenticated) {
      showToast({
        tone: 'warning',
        message: 'Đăng nhập để lưu sản phẩm yêu thích.',
        showLoginLink: true,
      });
      return;
    }
    try {
      const saved = await usePersonalizationStore
        .getState()
        .toggleBookmark(product.product_id);
      showToast(
        {
          tone: 'success',
          message: saved ? 'Đã lưu sản phẩm yêu thích!' : 'Đã bỏ lưu sản phẩm.',
        },
        2200
      );
    } catch {
      showToast({
        tone: 'warning',
        message: 'Không thể cập nhật danh sách yêu thích.',
      });
    }
  };

  // Format individual spec key-value into a clear human-readable label with units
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
      case 'socket_type':
        return `Socket ${value}`;
      case 'tdp_w':
        return `TDP ${value}W`;
      case 'rated_wattage_w':
        return `${value}W`;
      case 'recommended_psu_w':
        return `Nguồn ≥ ${value}W`;
      case 'core_count':
        return `${value} Nhân`;
      case 'thread_count':
        return `${value} Luồng`;
      case 'vram_gb':
        return `${value}GB VRAM`;
      case 'capacity_gb':
        return Number(value) >= 1000 && Number(value) % 1000 === 0
          ? `${Number(value) / 1000}TB (${value}GB)`
          : `${value}GB`;
      case 'max_ram_gb':
        return `Max ${value}GB RAM`;
      case 'bus_speed_mhz':
        return `${value}MHz`;
      case 'modules_per_kit':
        return Number(value) > 1 ? `Kit ${value} thanh` : `${value} thanh`;
      case 'ram_slots':
        return `${value} khe RAM`;
      case 'm2_slots':
        return `${value} khe M.2`;
      case 'length_mm':
        return `Dài ${value}mm`;
      case 'max_gpu_length_mm':
        return `VGA tối đa ${value}mm`;
      case 'max_cooler_height_mm':
        return `Tản tối đa ${value}mm`;
      case 'height_mm':
        return `Cao ${value}mm`;
      case 'pcie_gen':
      case 'max_pcie_gen':
        return `PCIe ${value}`;
      case 'read_speed_mbps':
        return `Đọc ${value} MB/s`;
      case 'chipset':
        return `Chipset ${value}`;
      case 'form_factor':
        return `Chuẩn ${value}`;
      case 'cooler_type': {
        const str = String(value);
        if (str === 'AIR') return 'Tản khí';
        if (str.startsWith('AIO_')) return `AIO ${str.replace('AIO_', '')}mm`;
        return str;
      }
      case 'screen_size_inch':
        return `${Number(value)} inch`;
      case 'refresh_rate_hz':
        return `${value}Hz`;
      case 'response_time_ms':
        return `${value}ms`;
      case 'dpi':
        return `${value} DPI`;
      case 'weight_g':
        return `${value}g`;
      case 'layout': {
        const str = String(value);
        return str.replace(/^compact\s+/i, '');
      }
      default: {
        // Fallback suffix-based unit detection so numbers never render without a unit
        if (key.endsWith('_inch')) return `${Number(value)} inch`;
        if (key.endsWith('_hz')) return `${value}Hz`;
        if (key.endsWith('_ms')) return `${value}ms`;
        if (key.endsWith('_gb')) return `${value}GB`;
        if (key.endsWith('_mhz')) return `${value}MHz`;
        if (key.endsWith('_w')) return `${value}W`;
        if (key.endsWith('_mm')) return `${value}mm`;
        if (key.endsWith('_mbps')) return `${value} MB/s`;
        if (key.endsWith('_g')) return `${value}g`;
        if (typeof value === 'number') {
          const readableKey = key.replace(/_/g, ' ');
          return `${readableKey}: ${value}`;
        }
        return String(value);
      }
    }
  };

  // Format key_specs into readable tags
  const renderKeySpecs = () => {
    if (!product.key_specs) return null;
    const badges = Object.entries(product.key_specs)
      .map(([key, value]) => ({ key, label: formatSpecBadge(key, value) }))
      .filter((item): item is { key: string; label: string } => Boolean(item.label))
      .slice(0, 4);

    if (badges.length === 0) return null;

    return (
      <div className="flex flex-wrap items-center content-start gap-1.5 mt-2">
        {badges.map(({ key, label }) => (
          <span key={key} className="spec-tag">
            {label}
          </span>
        ))}
      </div>
    );
  };

  return (
    <div className="group bg-white rounded-xl border border-slate-900/[0.08] hover:border-slate-900/[0.18] transition-colors duration-150 ease-smooth flex flex-col justify-between overflow-hidden relative shadow-ink-xs">
      {/* Toast Overlay */}
      {toastState && (
        <div
          data-testid="product-card-builder-toast"
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
          }}
          className={`absolute top-2 inset-x-2 z-20 text-white text-xs font-semibold py-2 px-3 rounded-xl shadow-lg flex items-center justify-between gap-2 animate-in fade-in slide-in-from-top-2 ${
            toastState.tone === 'warning'
              ? 'bg-amber-900/95 border border-amber-400/50'
              : 'bg-smart-navy/95'
          }`}
        >
          <div className="flex items-center gap-1.5 min-w-0">
            {toastState.tone === 'warning' ? (
              <AlertTriangle className="w-3.5 h-3.5 text-amber-300 flex-shrink-0" />
            ) : (
              <CheckCircle className="w-3.5 h-3.5 text-emerald-400 flex-shrink-0" />
            )}
            <span className="leading-snug">{toastState.message}</span>
          </div>
          {toastState.showBuilderLink && (
            <Link
              to="/builder"
              onClick={(e) => e.stopPropagation()}
              className="flex-shrink-0 text-[11px] font-black text-sky-300 hover:text-white underline underline-offset-2"
            >
              Mở PC Builder
            </Link>
          )}
          {toastState.showCartLink && (
            <Link
              to="/cart"
              onClick={(e) => e.stopPropagation()}
              className="flex-shrink-0 text-[11px] font-black text-emerald-300 hover:text-white underline underline-offset-2"
            >
              Xem giỏ hàng
            </Link>
          )}
          {toastState.showLoginLink && (
            <Link
              to="/login"
              onClick={(e) => e.stopPropagation()}
              className="flex-shrink-0 text-[11px] font-black text-sky-300 hover:text-white underline underline-offset-2"
            >
              Đăng nhập
            </Link>
          )}
        </div>
      )}

      {/* Product Image & Meta */}
      <div className="relative aspect-square w-full bg-ink-bg p-4 flex items-center justify-center overflow-hidden border-b border-slate-900/[0.06]">
        <Link to={`/products/${product.product_id}`} className="w-full h-full flex items-center justify-center">
          <img
            src={product.image_url || getProductImageFallback(product.category_code)}
            alt={product.name}
            className="w-full h-full object-contain"
            loading="lazy"
            onError={(e) => {
              (e.target as HTMLImageElement).src = getProductImageFallback(product.category_code);
            }}
          />
        </Link>

        {/* Quiet Top Meta */}
        <div className="absolute top-3 left-3 flex items-center gap-1.5">
          <span className="bg-white/95 text-ink-secondary font-mono text-[11px] font-medium px-2 py-0.5 rounded-[6px] border border-slate-900/[0.08]">
            {product.brand}
          </span>
          {product.benchmark_score > 0 && (
            <span className="bg-white/95 text-ink-primary font-mono text-[11px] font-medium tabular-nums px-2 py-0.5 rounded-[6px] border border-slate-900/[0.08]">
              {product.benchmark_score} pts
            </span>
          )}
        </div>

        {/* Bookmark & Out of Stock */}
        <div className="absolute top-3 right-3 flex flex-col items-end gap-1.5">
          <button
            type="button"
            onClick={(e) => void handleToggleBookmark(e)}
            aria-label={isBookmarked ? 'Bỏ lưu sản phẩm' : 'Lưu sản phẩm'}
            data-testid={`bookmark-btn-${product.product_id}`}
            className={`w-7 h-7 rounded-full border flex items-center justify-center transition-colors duration-150 ${
              isBookmarked
                ? 'bg-blue-50 border-blue-200 text-smart-blue'
                : 'bg-white/95 border-slate-900/[0.08] text-slate-400 hover:text-smart-blue hover:border-blue-200'
            }`}
          >
            <Bookmark
              className={`w-3.5 h-3.5 ${isBookmarked ? 'fill-smart-blue' : ''}`}
              strokeWidth={1.75}
            />
          </button>
          {!product.in_stock && (
            <div className="bg-white text-smart-red text-[11px] font-medium px-2 py-0.5 rounded-[6px] border border-red-200">
              Hết hàng
            </div>
          )}
        </div>
      </div>

      {/* Card Content */}
      <div className="p-4 flex-1 flex flex-col justify-between gap-3">
        <div>
          <div className="text-xs text-ink-muted truncate">{product.category_name}</div>
          <Link
            to={`/products/${product.product_id}`}
            className="block font-medium text-sm text-ink-primary hover:text-smart-blue transition-colors duration-150 ease-smooth line-clamp-2 mt-1 leading-snug min-h-[2.5rem]"
            title={product.name}
          >
            {product.name}
          </Link>
          {renderKeySpecs()}
        </div>

        {/* Price & Action Buttons */}
        <div className="pt-3 border-t border-slate-900/[0.06] space-y-2.5">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-base font-semibold font-mono tabular-nums text-ink-primary">
              {formatVND(product.price)}
            </span>
            <span
              className={`text-xs ${
                product.in_stock ? 'text-[#16A34A]' : 'text-ink-muted'
              }`}
            >
              {product.in_stock ? 'Còn hàng' : 'Tạm hết'}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              onClick={handleAddToCart}
              disabled={!product.in_stock}
              className={`flex items-center justify-center gap-1.5 h-9 px-2.5 rounded-[8px] text-xs font-medium transition-[background-color,transform] duration-150 ease-smooth ${
                product.in_stock
                  ? 'bg-smart-blue hover:bg-smart-blue-hover text-white active:scale-[0.98]'
                  : 'bg-ink-raised text-ink-muted cursor-not-allowed border border-slate-900/[0.06]'
              }`}
              title={product.in_stock ? 'Thêm vào giỏ hàng' : 'Sản phẩm tạm hết hàng'}
            >
              <ShoppingCart className="w-3.5 h-3.5" strokeWidth={1.5} />
              <span>{product.in_stock ? 'Thêm giỏ' : 'Hết hàng'}</span>
            </button>

            <button
              onClick={handleAddToBuilder}
              className="flex items-center justify-center gap-1.5 h-9 px-2.5 rounded-[8px] text-xs font-medium bg-ink-raised hover:bg-slate-200/80 text-ink-primary border border-slate-900/[0.08] transition-[background-color,transform] duration-150 ease-smooth active:scale-[0.98]"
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
