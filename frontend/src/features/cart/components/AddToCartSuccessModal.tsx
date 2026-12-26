import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Check,
  CheckCircle2,
  Loader2,
  ShoppingCart,
  Sparkles,
  X,
} from 'lucide-react';
import type { ProductSummaryDTO } from '@/features/product-catalog/types/product.types';
import { useCartStore } from '@/stores/useCartStore';
import { getProductImageFallback } from '@/utils/productImageFallback';
import { fetchRecommendedProducts } from '../utils/cartRecommendations';

const formatVnd = (price: number): string =>
  `${new Intl.NumberFormat('vi-VN').format(price)}đ`;

export const AddToCartSuccessModal: React.FC = () => {
  const popup = useCartStore((s) => s.addToCartPopup);
  const closeAddToCartPopup = useCartStore((s) => s.closeAddToCartPopup);
  const addItemAndSync = useCartStore((s) => s.addItemAndSync);
  const totalItemsCount = useCartStore((s) => s.totalItemsCount());
  const subtotalPrice = useCartStore((s) => s.subtotalPrice());

  const [recommendations, setRecommendations] = useState<ProductSummaryDTO[]>([]);
  const [isLoadingRecs, setIsLoadingRecs] = useState(false);
  const [addingRecIds, setAddingRecIds] = useState<Record<string, boolean>>({});
  const [addedRecIds, setAddedRecIds] = useState<Record<string, boolean>>({});
  const [recError, setRecError] = useState<string | null>(null);
  const [recsLoadError, setRecsLoadError] = useState<string | null>(null);

  const isOpen = Boolean(popup?.isOpen);
  const triggeredAt = popup?.triggeredAt ?? 0;

  // Close on Escape
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closeAddToCartPopup();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, closeAddToCartPopup]);

  // Fetch recommended products whenever popup opens / re-triggers
  useEffect(() => {
    if (!isOpen || !popup) {
      return;
    }

    let isCancelled = false;
    setIsLoadingRecs(true);
    setAddingRecIds({});
    setAddedRecIds({});
    setRecError(null);
    setRecsLoadError(null);

    const currentCartIds = useCartStore
      .getState()
      .items.map((item) => item.product_id);

    void fetchRecommendedProducts(
      popup.addedItems.map((item) => ({
        product_id: item.product_id,
        category_code: item.category_code,
      })),
      currentCartIds,
      popup.source,
      4
    )
      .then((items) => {
        if (!isCancelled) {
          setRecommendations(items);
          setIsLoadingRecs(false);
        }
      })
      .catch(() => {
        if (!isCancelled) {
          setRecommendations([]);
          setRecsLoadError('Không tải được sản phẩm gợi ý.');
          setIsLoadingRecs(false);
        }
      });

    return () => {
      isCancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, triggeredAt]);

  if (!isOpen || !popup) {
    return null;
  }

  const handleAddRecommended = async (product: ProductSummaryDTO) => {
    if (!product.in_stock || addingRecIds[product.product_id]) {
      return;
    }

    setAddingRecIds((prev) => ({ ...prev, [product.product_id]: true }));
    setRecError(null);

    try {
      await addItemAndSync(product, 1, { openPopup: false });
      setAddedRecIds((prev) => ({ ...prev, [product.product_id]: true }));
    } catch (err: unknown) {
      const apiMsg = (err as { response?: { data?: { message?: string } } })
        ?.response?.data?.message;
      setRecError(
        apiMsg || 'Không thể thêm sản phẩm đề xuất vào giỏ hàng. Vui lòng thử lại.'
      );
    } finally {
      setAddingRecIds((prev) => ({ ...prev, [product.product_id]: false }));
    }
  };

  const singleAddedItem =
    popup.addedItems.length === 1 ? popup.addedItems[0] : null;
  const previewItems = popup.addedItems.slice(0, 3);
  const remainingCount = Math.max(0, popup.addedItems.length - previewItems.length);
  const addedBundlePrice = popup.addedItems.reduce(
    (sum, item) => sum + item.price * item.quantity,
    0
  );

  return (
    <div
      data-testid="add-to-cart-success-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-to-cart-popup-title"
      className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-[2px] animate-in fade-in duration-150"
      onClick={closeAddToCartPopup}
    >
      <div
        className="w-full max-w-2xl max-h-[90vh] flex flex-col rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden animate-in zoom-in-95 duration-150"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header: Success Banner */}
        <div className="px-5 py-4 bg-emerald-50/90 border-b border-emerald-200/80 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-emerald-100 text-emerald-600 flex items-center justify-center flex-shrink-0">
              <CheckCircle2 className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2
                id="add-to-cart-popup-title"
                className="text-sm sm:text-base font-extrabold text-emerald-950 truncate"
              >
                {popup.source === 'BUILDER'
                  ? `Đã thêm trọn bộ cấu hình (${popup.addedTotalQuantity} sản phẩm) vào giỏ hàng!`
                  : 'Đã thêm vào giỏ hàng thành công!'}
              </h2>
              <p className="text-[11px] sm:text-xs text-emerald-700 font-medium">
                Sản phẩm đã được lưu vào giỏ hàng của bạn.
              </p>
            </div>
          </div>

          <button
            type="button"
            data-testid="add-to-cart-popup-close-btn"
            onClick={closeAddToCartPopup}
            aria-label="Đóng thông báo"
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-800 hover:bg-white/80 transition flex-shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="p-5 space-y-5 overflow-y-auto">
          {/* Added Item(s) Summary */}
          <div
            data-testid="add-to-cart-popup-added-section"
            className="rounded-xl bg-slate-50 border border-slate-200/90 p-3.5 space-y-3"
          >
            {singleAddedItem ? (
              <div className="flex items-center gap-3.5">
                <div className="w-16 h-16 rounded-xl bg-white border border-slate-200 p-1.5 flex items-center justify-center flex-shrink-0">
                  <img
                    src={
                      singleAddedItem.image_url ||
                      getProductImageFallback(singleAddedItem.category_code)
                    }
                    alt={singleAddedItem.name}
                    className="w-full h-full object-contain"
                    onError={(e) => {
                      (e.target as HTMLImageElement).src = getProductImageFallback(
                        singleAddedItem.category_code
                      );
                    }}
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {singleAddedItem.brand && (
                      <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-white border border-slate-200 text-slate-600">
                        {singleAddedItem.brand}
                      </span>
                    )}
                    <span className="text-[10px] font-semibold text-slate-500">
                      {singleAddedItem.category_name || singleAddedItem.category_code}
                    </span>
                  </div>
                  <p className="text-sm font-bold text-slate-900 line-clamp-2 mt-0.5 leading-snug">
                    {singleAddedItem.name}
                  </p>
                  <div className="flex items-center gap-3 mt-1">
                    <span className="text-sm font-black text-smart-blue">
                      {formatVnd(singleAddedItem.price)}
                    </span>
                    <span className="text-xs font-semibold text-slate-500">
                      Số lượng: <strong className="text-slate-800">x{singleAddedItem.quantity}</strong>
                    </span>
                  </div>
                </div>
              </div>
            ) : (
              <div className="space-y-2">
                <div className="space-y-1.5">
                  {previewItems.map((item) => (
                    <div
                      key={item.product_id}
                      className="flex items-center justify-between gap-2 text-xs"
                    >
                      <span className="font-semibold text-slate-800 truncate">
                        {item.name}{' '}
                        <span className="text-slate-500 font-normal">
                          (x{item.quantity})
                        </span>
                      </span>
                      <span className="font-bold text-smart-blue whitespace-nowrap">
                        {formatVnd(item.price * item.quantity)}
                      </span>
                    </div>
                  ))}
                  {remainingCount > 0 && (
                    <p className="text-[11px] font-semibold text-slate-500">
                      + {remainingCount} linh kiện khác trong cấu hình
                    </p>
                  )}
                </div>
                <div className="pt-2 border-t border-slate-200/80 flex items-center justify-between text-xs">
                  <span className="text-slate-600 font-medium">
                    Giá trị bộ vừa thêm:
                  </span>
                  <span className="text-sm font-black text-smart-blue">
                    {formatVnd(addedBundlePrice)}
                  </span>
                </div>
              </div>
            )}

            {/* Cart Summary & Primary Actions */}
            <div className="pt-3 border-t border-slate-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="text-xs text-slate-600">
                Giỏ hàng hiện có{' '}
                <strong
                  data-testid="add-to-cart-popup-total-count"
                  className="text-smart-navy font-extrabold"
                >
                  {totalItemsCount}
                </strong>{' '}
                sản phẩm • Tạm tính:{' '}
                <strong
                  data-testid="add-to-cart-popup-subtotal"
                  className="text-smart-blue font-black"
                >
                  {formatVnd(subtotalPrice)}
                </strong>
              </div>

              <div className="flex items-center gap-2 flex-shrink-0">
                <button
                  type="button"
                  data-testid="add-to-cart-popup-continue-btn"
                  onClick={closeAddToCartPopup}
                  className="px-3.5 py-2 rounded-xl bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 text-xs font-bold transition"
                >
                  Tiếp tục mua sắm
                </button>
                <Link
                  to="/cart"
                  data-testid="add-to-cart-popup-view-cart-btn"
                  onClick={closeAddToCartPopup}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-smart-blue hover:bg-blue-700 text-white text-xs font-extrabold transition shadow-sm"
                >
                  <ShoppingCart className="w-3.5 h-3.5" />
                  <span>Xem giỏ hàng</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>
            </div>
          </div>

          {/* Recommendations Section */}
          <div
            data-testid="add-to-cart-popup-recommendations"
            className="space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-smart-blue flex-shrink-0" />
                <h3 className="text-sm font-extrabold text-smart-navy">
                  Đề xuất sản phẩm khác dành cho bạn
                </h3>
              </div>
              <Link
                to="/products"
                onClick={closeAddToCartPopup}
                className="text-xs font-bold text-smart-blue hover:underline whitespace-nowrap"
              >
                Xem thêm
              </Link>
            </div>

            {recError && (
              <div className="rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-xs font-semibold text-amber-800">
                {recError}
              </div>
            )}

            {isLoadingRecs ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {[0, 1, 2, 3].map((idx) => (
                  <div
                    key={idx}
                    className="h-24 rounded-xl bg-slate-100 animate-pulse border border-slate-200/70"
                  />
                ))}
              </div>
            ) : recommendations.length > 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {recommendations.map((rec) => {
                  const isAdding = Boolean(addingRecIds[rec.product_id]);
                  const isAdded = Boolean(addedRecIds[rec.product_id]);
                  return (
                    <div
                      key={rec.product_id}
                      data-testid="recommended-product-card"
                      className="rounded-xl bg-white border border-slate-200 hover:border-smart-blue/50 p-3 flex items-center gap-3 transition shadow-2xs"
                    >
                      <Link
                        to={`/products/${rec.product_id}`}
                        onClick={closeAddToCartPopup}
                        className="w-14 h-14 rounded-lg bg-slate-50 border border-slate-100 p-1 flex items-center justify-center flex-shrink-0"
                      >
                        <img
                          src={
                            rec.image_url ||
                            getProductImageFallback(rec.category_code)
                          }
                          alt={rec.name}
                          className="w-full h-full object-contain"
                          onError={(e) => {
                            (e.target as HTMLImageElement).src =
                              getProductImageFallback(rec.category_code);
                          }}
                        />
                      </Link>

                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider truncate">
                          {rec.category_name || rec.category_code}
                        </div>
                        <Link
                          to={`/products/${rec.product_id}`}
                          onClick={closeAddToCartPopup}
                          title={rec.name}
                          className="block text-xs font-bold text-slate-800 hover:text-smart-blue line-clamp-2 leading-snug transition"
                        >
                          {rec.name}
                        </Link>
                        <div className="flex items-center justify-between gap-2 pt-0.5">
                          <span className="text-xs font-black text-smart-blue whitespace-nowrap">
                            {formatVnd(rec.price)}
                          </span>
                          <button
                            type="button"
                            data-testid={`recommended-add-btn-${rec.product_id}`}
                            disabled={isAdding || isAdded}
                            onClick={() => void handleAddRecommended(rec)}
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold transition flex-shrink-0 ${
                              isAdded
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 cursor-default'
                                : 'bg-blue-50 hover:bg-smart-blue text-smart-blue hover:text-white border border-blue-200 hover:border-smart-blue'
                            }`}
                          >
                            {isAdding ? (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            ) : isAdded ? (
                              <>
                                <Check className="w-3 h-3" />
                                <span>Đã thêm</span>
                              </>
                            ) : (
                              <>
                                <ShoppingCart className="w-3 h-3" />
                                <span>+ Thêm</span>
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : recsLoadError ? (
              <p
                role="alert"
                className="text-xs font-semibold text-smart-red text-center py-4 bg-red-50 rounded-xl border border-red-200"
              >
                {recsLoadError}
              </p>
            ) : (
              <p className="text-xs text-slate-500 text-center py-4 bg-slate-50 rounded-xl border border-slate-100">
                Hiện chưa có sản phẩm đề xuất bổ sung nào khác.
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
