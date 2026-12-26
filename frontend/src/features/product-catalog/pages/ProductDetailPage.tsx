import React, { useEffect, useRef, useState } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import {
  ChevronRight,
  ShoppingCart,
  Wrench,
  CheckCircle2,
  AlertTriangle,
  ShieldCheck,
  Truck,
  RotateCcw,
  RefreshCw,
  ArrowLeft,
  Bookmark,
} from 'lucide-react';
import { useProductDetail } from '../hooks/useProductDetail';
import { ProductSpecsTable } from '../components/ProductSpecsTable';
import type { ProductSummaryDTO } from '../types/product.types';
import { getProductImageFallback } from '@/utils/productImageFallback';
import { isBuilderSlotCode } from '@/features/pc-builder/constants/slotConfig';
import { usePCBuilderStore } from '@/stores/usePCBuilderStore';
import { useCartStore } from '@/stores/useCartStore';
import { useAuthStore } from '@/stores/useAuthStore';
import { usePersonalizationStore } from '@/stores/usePersonalizationStore';
import { personalizationService } from '@/services/personalizationService';

interface DetailToastState {
  tone: 'success' | 'warning';
  message: string;
  showBuilderLink?: boolean;
  showCartLink?: boolean;
  showLoginLink?: boolean;
}

export const ProductDetailPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const { product, isLoading, error, isNotFound, refetch } = useProductDetail(id);
  const isBookmarked = usePersonalizationStore((s) =>
    product ? s.bookmarkedIds.has(product.product_id) : false
  );
  const [selectedImage, setSelectedImage] = useState<string | null>(null);
  const [toastState, setToastState] = useState<DetailToastState | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const trackedProductIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (!isAuthenticated || !product?.product_id) return;
    if (trackedProductIdRef.current === product.product_id) return;
    trackedProductIdRef.current = product.product_id;
    void personalizationService.recordView(product.product_id).catch(() => {});
  }, [isAuthenticated, product?.product_id]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) {
        clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const formatVND = (price: number) => {
    return new Intl.NumberFormat('vi-VN', {
      style: 'currency',
      currency: 'VND',
    }).format(price);
  };

  const showToast = (nextToast: DetailToastState, durationMs = 4000) => {
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
    }
    setToastState(nextToast);
    toastTimerRef.current = setTimeout(() => {
      setToastState(null);
      toastTimerRef.current = null;
    }, durationMs);
  };

  const handleAddToCart = async () => {
    if (!product || !product.in_stock) return;
    const rawCategory = (product.category?.category_code || '').trim().toUpperCase();
    const productSummary: ProductSummaryDTO = {
      product_id: product.product_id,
      name: product.name,
      brand: product.brand,
      category_code: rawCategory,
      category_name: product.category?.category_name || rawCategory,
      image_url: product.image_url || '',
      price: product.price,
      in_stock: product.in_stock,
      benchmark_score: product.benchmark_score ?? 0,
      key_specs: (product.specs || {}) as Record<
        string,
        string | number | boolean | string[]
      >,
    };

    try {
      await useCartStore.getState().addItemAndSync(productSummary, 1);
      showToast({
        tone: 'success',
        message: `Đã thêm "${product.name}" vào giỏ hàng!`,
        showCartLink: true,
      });
    } catch (err: unknown) {
      const apiMsg = (err as { response?: { data?: { message?: string } } })
        ?.response?.data?.message;
      showToast({
        tone: 'warning',
        message: apiMsg || 'Không thể thêm sản phẩm vào giỏ hàng.',
      });
    }
  };

  const handleAddToBuilder = () => {
    if (!product) return;
    const rawCategory = (product.category?.category_code || '').trim().toUpperCase();
    if (!isBuilderSlotCode(rawCategory)) {
      showToast({
        tone: 'warning',
        message: `Danh mục "${product.category?.category_name || rawCategory || 'Khác'}" chưa hỗ trợ khe lắp ráp PC Builder.`,
        showBuilderLink: false,
      });
      return;
    }

    const productSummary: ProductSummaryDTO = {
      product_id: product.product_id,
      name: product.name,
      brand: product.brand,
      category_code: rawCategory,
      category_name: product.category?.category_name || rawCategory,
      image_url: product.image_url || '',
      price: product.price,
      in_stock: product.in_stock,
      benchmark_score: product.benchmark_score ?? 0,
      key_specs: (product.specs || {}) as Record<
        string,
        string | number | boolean | string[]
      >,
    };

    usePCBuilderStore.getState().selectProduct(rawCategory, productSummary);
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
      message: `Đã đưa linh kiện vào khe ${rawCategory} trong PC Builder!`,
      showBuilderLink: true,
    });
  };

  const handleToggleBookmark = async () => {
    if (!product) return;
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
      showToast({
        tone: 'success',
        message: saved
          ? 'Đã lưu sản phẩm vào danh sách yêu thích!'
          : 'Đã bỏ lưu sản phẩm.',
      });
    } catch {
      showToast({
        tone: 'warning',
        message: 'Không thể cập nhật danh sách yêu thích.',
      });
    }
  };

  if (isLoading) {
    return (
      <div className="max-w-7xl mx-auto px-4 py-12 space-y-8 animate-pulse">
        <div className="h-5 w-64 bg-slate-200 rounded" />
        <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
          <div className="aspect-square bg-slate-200 rounded-3xl" />
          <div className="space-y-4">
            <div className="h-6 w-32 bg-slate-200 rounded" />
            <div className="h-8 w-3/4 bg-slate-200 rounded" />
            <div className="h-10 w-48 bg-slate-200 rounded" />
            <div className="h-24 bg-slate-200 rounded-2xl" />
            <div className="h-12 bg-slate-200 rounded-2xl" />
          </div>
        </div>
      </div>
    );
  }

  if (error || !product) {
    if (isNotFound || !error) {
      return (
        <div className="max-w-xl mx-auto my-16 p-8 bg-white border border-slate-200 rounded-3xl text-center space-y-4 shadow-sm">
          <div className="w-16 h-16 bg-red-50 text-smart-red rounded-2xl mx-auto flex items-center justify-center">
            <AlertTriangle className="w-8 h-8" />
          </div>
          <h2 className="text-xl font-bold text-slate-800">Không tìm thấy sản phẩm</h2>
          <p className="text-sm text-slate-500">
            {error || 'Sản phẩm không tồn tại hoặc đã ngừng kinh doanh trên hệ thống SmartPC.'}
          </p>
          <button
            onClick={() => navigate('/products')}
            className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-smart-blue text-white font-bold text-sm hover:bg-blue-700 transition"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Quay lại danh mục sản phẩm</span>
          </button>
        </div>
      );
    }

    return (
      <div
        role="alert"
        className="max-w-xl mx-auto my-16 p-8 bg-white border border-slate-200 rounded-3xl text-center space-y-4 shadow-sm"
      >
        <div className="w-16 h-16 bg-red-50 text-smart-red rounded-2xl mx-auto flex items-center justify-center">
          <AlertTriangle className="w-8 h-8" />
        </div>
        <h2 className="text-xl font-bold text-slate-800">Không tải được sản phẩm</h2>
        <p className="text-sm text-slate-500">{error}</p>
        <div className="flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => void refetch()}
            className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-smart-blue text-white font-bold text-sm hover:bg-blue-700 transition"
          >
            <RefreshCw className="w-4 h-4" />
            <span>Thử lại</span>
          </button>
          <button
            type="button"
            onClick={() => navigate('/products')}
            className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-slate-100 text-slate-700 font-bold text-sm hover:bg-slate-200 transition"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Quay lại danh mục sản phẩm</span>
          </button>
        </div>
      </div>
    );
  }

  const allImages = [product.image_url, ...(product.gallery_urls || [])].filter(Boolean);
  const activeImage = selectedImage || allImages[0];

  return (
    <div className="max-w-7xl mx-auto px-4 py-6 space-y-8">
      {/* Toast Notification */}
      {toastState && (
        <div
          data-testid="product-detail-toast"
          className={`fixed bottom-6 right-6 z-50 text-white px-5 py-3 rounded-2xl shadow-2xl flex items-center gap-3 border animate-in fade-in slide-in-from-bottom-3 ${
            toastState.tone === 'warning'
              ? 'bg-amber-900 border-amber-500'
              : 'bg-smart-navy border-slate-700'
          }`}
        >
          {toastState.tone === 'warning' ? (
            <AlertTriangle className="w-5 h-5 text-amber-300 flex-shrink-0" />
          ) : (
            <CheckCircle2 className="w-5 h-5 text-emerald-400 flex-shrink-0" />
          )}
          <span className="text-sm font-semibold">{toastState.message}</span>
          {toastState.showBuilderLink && (
            <Link
              to="/builder"
              onClick={(e) => e.stopPropagation()}
              className="ml-2 text-xs font-black text-sky-300 hover:text-white underline underline-offset-2 whitespace-nowrap"
            >
              Mở PC Builder
            </Link>
          )}
          {toastState.showCartLink && (
            <Link
              to="/cart"
              onClick={(e) => e.stopPropagation()}
              className="ml-2 text-xs font-black text-emerald-300 hover:text-white underline underline-offset-2 whitespace-nowrap"
            >
              Xem giỏ hàng
            </Link>
          )}
          {toastState.showLoginLink && (
            <Link
              to="/login"
              onClick={(e) => e.stopPropagation()}
              className="ml-2 text-xs font-black text-sky-300 hover:text-white underline underline-offset-2 whitespace-nowrap"
            >
              Đăng nhập
            </Link>
          )}
        </div>
      )}

      {/* Breadcrumb */}
      <nav className="flex items-center space-x-2 text-xs md:text-sm text-slate-500 font-medium">
        <Link to="/" className="hover:text-smart-blue transition">
          Trang chủ
        </Link>
        <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
        <Link to="/products" className="hover:text-smart-blue transition">
          Linh kiện
        </Link>
        <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
        <Link
          to={`/products?category=${product.category.category_code}`}
          className="hover:text-smart-blue transition text-slate-600"
        >
          {product.category.category_name}
        </Link>
        <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
        <span className="text-smart-navy font-bold truncate max-w-xs">{product.name}</span>
      </nav>

      {/* Product Main Section */}
      <div className="bg-white rounded-2xl border border-slate-900/[0.08] p-6 md:p-8 shadow-ink-xs grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* Gallery (Left: 5 cols) */}
        <div className="lg:col-span-5 space-y-4">
          <div className="relative aspect-square bg-ink-bg rounded-xl border border-slate-900/[0.06] p-6 flex items-center justify-center overflow-hidden">
            <img
              src={activeImage || getProductImageFallback(product.category?.category_code)}
              alt={product.name}
              className="w-full h-full object-contain"
              onError={(e) => {
                (e.target as HTMLImageElement).src = getProductImageFallback(product.category?.category_code);
              }}
            />
            {product.benchmark_score > 0 && (
              <div className="absolute top-3 left-3 bg-white text-ink-primary font-mono text-xs font-medium tabular-nums px-2.5 py-1 rounded-[6px] border border-slate-900/[0.08]">
                Benchmark {product.benchmark_score} pts
              </div>
            )}
            {!product.in_stock && (
              <div className="absolute top-3 right-3 bg-white text-smart-red text-xs font-medium px-2.5 py-1 rounded-[6px] border border-red-200">
                Hết hàng
              </div>
            )}
          </div>

          {/* Thumbnails */}
          {allImages.length > 1 && (
            <div className="flex gap-2 overflow-x-auto pb-1">
              {allImages.map((img, idx) => (
                <button
                  key={idx}
                  onClick={() => setSelectedImage(img)}
                  className={`w-16 h-16 rounded-lg border p-1 bg-white flex-shrink-0 transition-colors duration-150 ease-smooth overflow-hidden ${
                    activeImage === img ? 'border-smart-blue' : 'border-slate-900/[0.08] hover:border-slate-900/[0.2]'
                  }`}
                >
                  <img src={img} alt={`Ảnh ${idx + 1}`} className="w-full h-full object-contain" />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Product Info & Actions (Right: 7 cols) */}
        <div className="lg:col-span-7 flex flex-col justify-between gap-6">
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="spec-tag text-smart-blue bg-smart-blue/[0.06] border-smart-blue/20">
                {product.brand}
              </span>
              <span className="spec-tag">{product.category.category_name}</span>
            </div>

            <h1 className="text-xl md:text-2xl font-medium text-ink-primary leading-snug">
              {product.name}
            </h1>

            {/* Price Box */}
            <div className="bg-ink-bg p-4 rounded-xl border border-slate-900/[0.06] flex items-baseline justify-between gap-4">
              <div>
                <span className="text-xs text-ink-muted block">Giá bán chính hãng</span>
                <span className="text-2xl md:text-[28px] font-semibold font-mono tabular-nums text-ink-primary">
                  {formatVND(product.price)}
                </span>
              </div>
              <div className="text-right">
                <span
                  className={`text-xs font-medium px-2.5 py-1 rounded-[6px] border ${
                    product.in_stock
                      ? 'bg-emerald-50 text-[#16A34A] border-emerald-200'
                      : 'bg-red-50 text-smart-red border-red-200'
                  }`}
                >
                  {product.in_stock ? 'Còn hàng' : 'Tạm hết hàng'}
                </span>
              </div>
            </div>

            {/* Description */}
            {product.description && (
              <div className="text-sm text-ink-secondary leading-relaxed">
                <p>{product.description}</p>
              </div>
            )}
          </div>

          {/* Action Buttons */}
          <div className="space-y-4 pt-4 border-t border-slate-900/[0.06]">
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
              <button
                onClick={handleAddToCart}
                disabled={!product.in_stock}
                className={`sm:col-span-5 h-11 px-5 rounded-[10px] font-medium text-sm flex items-center justify-center gap-2 transition-[background-color,transform] duration-150 ease-smooth ${
                  product.in_stock
                    ? 'bg-smart-blue hover:bg-smart-blue-hover text-white active:scale-[0.98]'
                    : 'bg-ink-raised text-ink-muted border border-slate-900/[0.06] cursor-not-allowed'
                }`}
              >
                <ShoppingCart className="w-4 h-4" strokeWidth={1.5} />
                <span>{product.in_stock ? 'Thêm vào giỏ hàng' : 'Hết hàng'}</span>
              </button>

              <button
                onClick={handleAddToBuilder}
                className="sm:col-span-5 h-11 px-5 rounded-[10px] font-medium text-sm bg-ink-raised hover:bg-slate-200/80 text-ink-primary flex items-center justify-center gap-2 border border-slate-900/[0.08] transition-[background-color,transform] duration-150 ease-smooth active:scale-[0.98]"
              >
                <Wrench className="w-4 h-4 text-ink-secondary" strokeWidth={1.5} />
                <span>Đưa vào PC Builder</span>
              </button>

              <button
                type="button"
                onClick={() => void handleToggleBookmark()}
                aria-label={isBookmarked ? 'Bỏ lưu sản phẩm' : 'Lưu yêu thích'}
                className={`sm:col-span-2 h-11 px-3 rounded-[10px] font-medium text-xs flex items-center justify-center gap-1.5 border transition-colors duration-150 ${
                  isBookmarked
                    ? 'bg-blue-50 border-blue-200 text-smart-blue'
                    : 'bg-white hover:bg-ink-bg border-slate-900/[0.1] text-ink-secondary'
                }`}
              >
                <Bookmark
                  className={`w-4 h-4 ${isBookmarked ? 'fill-smart-blue' : ''}`}
                  strokeWidth={1.5}
                />
                <span>{isBookmarked ? 'Đã lưu' : 'Lưu'}</span>
              </button>
            </div>

            {/* Trust Meta */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1 text-ink-secondary text-xs">
              <div className="flex items-center gap-2 p-2.5 bg-ink-bg rounded-lg border border-slate-900/[0.06]">
                <ShieldCheck className="w-4 h-4 text-ink-muted flex-shrink-0" strokeWidth={1.5} />
                <span>Chính hãng 100%</span>
              </div>
              <div className="flex items-center gap-2 p-2.5 bg-ink-bg rounded-lg border border-slate-900/[0.06]">
                <Truck className="w-4 h-4 text-ink-muted flex-shrink-0" strokeWidth={1.5} />
                <span>Giao hàng 2H</span>
              </div>
              <div className="flex items-center gap-2 p-2.5 bg-ink-bg rounded-lg border border-slate-900/[0.06]">
                <RotateCcw className="w-4 h-4 text-ink-muted flex-shrink-0" strokeWidth={1.5} />
                <span>Đổi mới 7 ngày</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Hardware Specs Section */}
      <div className="space-y-4">
        <ProductSpecsTable
          specs={product.specs}
          specLabels={product.spec_labels}
          categoryName={product.category.category_name}
        />
      </div>
    </div>
  );
};
