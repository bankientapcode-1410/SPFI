import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ShoppingBag, Trash2, Wrench } from 'lucide-react';
import { useCartStore } from '@/stores/useCartStore';
import { useAuthStore } from '@/stores/useAuthStore';
import { cartService } from '@/services/cartService';
import { CheckoutStepper } from '@/features/checkout/components/CheckoutStepper';
import type { CartEvaluationResponseDTO } from '../types/cart.types';
import { CartItemRow } from '../components/CartItemRow';
import { CartCompatibilityBanner } from '../components/CartCompatibilityBanner';
import { CartOrderSummary } from '../components/CartOrderSummary';

export const CartPage: React.FC = () => {
  const navigate = useNavigate();
  const items = useCartStore((s) => s.items);
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const hasStockIssuesStore = useCartStore((s) => s.hasStockIssues);
  const fetchCart = useCartStore((s) => s.fetchCart);
  const toggleSelectItem = useCartStore((s) => s.toggleSelectItem);
  const toggleSelectAll = useCartStore((s) => s.toggleSelectAll);
  const updateItemAndSync = useCartStore((s) => s.updateItemAndSync);
  const removeItemAndSync = useCartStore((s) => s.removeItemAndSync);
  const removeSelectedItems = useCartStore((s) => s.removeSelectedItems);
  const selectedItemsCount = useCartStore((s) => s.selectedItemsCount());
  const selectedSubtotalPrice = useCartStore((s) => s.selectedSubtotalPrice());

  const [evaluation, setEvaluation] = useState<CartEvaluationResponseDTO | null>(
    null
  );
  const [isEvaluating, setIsEvaluating] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    if (!isAuthenticated) return;
    void fetchCart().catch(() => {
      // Preserve persisted state when offline
    });
  }, [fetchCart, isAuthenticated]);

  const selectedProductKey = useMemo(
    () =>
      items
        .filter((it) => it.is_selected !== false && it.is_available !== false)
        .map((it) => `${it.product_id}:${it.quantity}`)
        .join(','),
    [items]
  );

  useEffect(() => {
    const selectedItems = items.filter(
      (it) => it.is_selected !== false && it.is_available !== false
    );

    if (selectedItems.length === 0) {
      setEvaluation(null);
      return;
    }

    let cancelled = false;
    setIsEvaluating(true);
    const evalPromise = isAuthenticated
      ? cartService.evaluateCart()
      : cartService.evaluateCart({
          items: selectedItems.map((it) => ({
            product_id: it.product_id,
            quantity: it.quantity,
          })),
        });

    void evalPromise
      .then((res) => {
        if (!cancelled) {
          setEvaluation(res.data);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setEvaluation(null);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setIsEvaluating(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [selectedProductKey, isAuthenticated]);

  const violatingIdsSet = useMemo(
    () => new Set(evaluation?.violating_product_ids ?? []),
    [evaluation]
  );

  const availableItems = items.filter((item) => item.is_available !== false);
  const allSelected =
    availableItems.length > 0 &&
    availableItems.every((item) => item.is_selected !== false);

  const computedStockIssues =
    hasStockIssuesStore ||
    items.some(
      (it) =>
        it.is_selected !== false &&
        (it.is_available === false ||
          Boolean(it.stock_insufficient) ||
          it.quantity > it.available_stock)
    );

  const handleUpdateQty = async (productId: string, nextQty: number) => {
    setActionError(null);
    try {
      await updateItemAndSync(productId, { quantity: nextQty });
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })
        ?.response?.data?.message;
      setActionError(msg || 'Không thể cập nhật số lượng sản phẩm.');
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 py-6 space-y-6">
      <CheckoutStepper currentStep={1} />

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black text-smart-navy">
            Giỏ hàng SmartPC
          </h1>
          <p className="text-xs sm:text-sm text-slate-500">
            Kiểm tra linh kiện, tương thích phần cứng và áp dụng mã ưu đãi trước khi thanh toán.
          </p>
        </div>
        <Link
          to="/builder"
          className="inline-flex items-center gap-1.5 text-xs font-bold text-smart-blue bg-blue-50 hover:bg-blue-100 px-3.5 py-2 rounded-xl border border-blue-200 transition self-start"
        >
          <Wrench className="w-4 h-4" />
          <span>Mở PC Builder</span>
        </Link>
      </div>

      {actionError && (
        <div className="bg-red-50 border border-red-200 text-smart-red text-xs font-semibold px-4 py-3 rounded-xl">
          {actionError}
        </div>
      )}

      {items.length === 0 ? (
        <div
          data-testid="cart-empty-state"
          className="bg-white rounded-3xl border border-slate-200 p-12 text-center space-y-4 shadow-sm"
        >
          <div className="w-16 h-16 rounded-2xl bg-blue-50 text-smart-blue mx-auto flex items-center justify-center">
            <ShoppingBag className="w-8 h-8" />
          </div>
          <h2 className="text-lg font-extrabold text-slate-800">
            Giỏ hàng của bạn đang trống
          </h2>
          <p className="text-sm text-slate-500 max-w-md mx-auto">
            Khám phá hàng trăm linh kiện chính hãng hoặc lắp ráp cấu hình chuẩn tương thích trong PC Builder.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <Link
              to="/products"
              className="px-5 py-2.5 rounded-xl bg-smart-blue text-white text-sm font-bold hover:bg-blue-700 transition"
            >
              Khám phá linh kiện
            </Link>
            <Link
              to="/builder"
              className="px-5 py-2.5 rounded-xl bg-slate-900 text-smart-cyan text-sm font-bold hover:bg-slate-800 transition"
            >
              Build PC ngay
            </Link>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-8 space-y-4">
            <CartCompatibilityBanner
              evaluation={evaluation}
              isEvaluating={isEvaluating}
            />

            {/* Bulk Action Toolbar */}
            <div className="bg-white rounded-2xl border border-slate-200 px-4 py-3 flex items-center justify-between gap-3">
              <label className="flex items-center gap-2.5 text-xs sm:text-sm font-bold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={allSelected}
                  onChange={(e) => void toggleSelectAll(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-300 text-smart-blue focus:ring-smart-blue"
                />
                <span>Chọn tất cả ({availableItems.length} sản phẩm)</span>
              </label>

              <button
                type="button"
                disabled={selectedItemsCount === 0}
                onClick={() => void removeSelectedItems()}
                className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-500 hover:text-smart-red disabled:opacity-40 transition"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Xóa mục đã chọn</span>
              </button>
            </div>

            {/* Cart Items List */}
            <div className="space-y-3">
              {items.map((item) => (
                <CartItemRow
                  key={item.product_id}
                  item={item}
                  isViolating={violatingIdsSet.has(item.product_id)}
                  onToggleSelect={(pid, sel) => void toggleSelectItem(pid, sel)}
                  onUpdateQuantity={(pid, nextQty) =>
                    void handleUpdateQty(pid, nextQty)
                  }
                  onRemove={(pid) => void removeItemAndSync(pid)}
                />
              ))}
            </div>
          </div>

          <div className="lg:col-span-4">
            <CartOrderSummary
              selectedItemsCount={selectedItemsCount}
              selectedSubtotal={selectedSubtotalPrice}
              hasStockIssues={computedStockIssues}
              evaluation={evaluation}
              onProceedToCheckout={() => navigate('/checkout')}
            />
          </div>
        </div>
      )}
    </div>
  );
};
