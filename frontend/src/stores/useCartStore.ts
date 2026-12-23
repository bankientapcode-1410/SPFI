import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import type { ValidatedCartItemDTO } from '@/features/pc-builder/types/builder.types';
import type { ProductSummaryDTO } from '@/features/product-catalog/types/product.types';
import type {
  CartItemDTO,
  CartResponseDTO,
} from '@/features/cart/types/cart.types';
import { cartService, isNetworkOfflineError } from '@/services/cartService';
import { useAuthStore } from './useAuthStore';

export const CART_STORAGE_KEY = 'smartpc_cart_v1';

export type StoredCartItem = ValidatedCartItemDTO & {
  brand?: string;
  category_name?: string;
  is_selected?: boolean;
  is_available?: boolean;
  stock_insufficient?: boolean;
  unavailable_reason?: string | null;
  key_specs?: Record<string, string | number | boolean | string[]>;
};

export interface AddToCartPopupItem {
  product_id: string;
  name: string;
  brand?: string;
  category_code: string;
  category_name?: string;
  image_url: string;
  price: number;
  quantity: number;
}

export interface AddToCartPopupState {
  isOpen: boolean;
  source: 'PRODUCT' | 'BUILDER';
  addedItems: AddToCartPopupItem[];
  addedTotalQuantity: number;
  triggeredAt: number;
}

function normalizeCartItem(item: StoredCartItem | CartItemDTO): StoredCartItem {
  const unitPrice = Math.max(0, Number(item.unit_price) || 0);
  const qty = Math.max(1, Math.floor(item.quantity || 1));
  const categoryCode = item.category_code || 'UNKNOWN';
  return {
    product_id: item.product_id,
    slot_code: ('slot_code' in item && item.slot_code) || categoryCode,
    name: item.name || '',
    brand: item.brand,
    category_code: categoryCode,
    category_name: item.category_name,
    image_url: item.image_url || '',
    unit_price: unitPrice,
    quantity: qty,
    line_total:
      typeof item.line_total === 'number' ? item.line_total : unitPrice * qty,
    available_stock: Math.max(0, Number(item.available_stock) || 0),
    is_selected: item.is_selected !== false,
    is_available: item.is_available !== false,
    stock_insufficient: Boolean(item.stock_insufficient),
    unavailable_reason: item.unavailable_reason ?? null,
    key_specs: item.key_specs,
  };
}

export interface CartStoreState {
  cartId: string | null;
  items: StoredCartItem[];
  updated_at: string | null;
  isSyncing: boolean;
  hasStockIssues: boolean;
  appliedVoucherCode: string | null;
  appliedDiscountAmount: number;
  addToCartPopup: AddToCartPopupState | null;

  totalItemsCount: () => number;
  selectedItemsCount: () => number;
  subtotalPrice: () => number;
  selectedSubtotalPrice: () => number;
  selectedItems: () => StoredCartItem[];

  addBuildBundle: (bundleItems: ValidatedCartItemDTO[]) => void;
  addItem: (item: ValidatedCartItemDTO) => void;
  updateItemQuantity: (productId: string, delta: number) => void;
  removeItem: (productId: string) => void;
  clearCart: () => void;

  hydrateFromServer: (dto: CartResponseDTO) => void;
  fetchCart: () => Promise<void>;
  mergeGuestCartToServer: () => Promise<void>;
  resetAuthSessionState: () => void;
  addItemAndSync: (
    product: ProductSummaryDTO,
    quantity?: number,
    options?: { openPopup?: boolean }
  ) => Promise<void>;
  syncBuildBundle: (bundleItems: ValidatedCartItemDTO[]) => Promise<void>;
  updateItemAndSync: (
    productId: string,
    patch: { quantity?: number; is_selected?: boolean }
  ) => Promise<void>;
  toggleSelectItem: (productId: string, selected: boolean) => Promise<void>;
  toggleSelectAll: (selected: boolean) => Promise<void>;
  removeItemAndSync: (productId: string) => Promise<void>;
  removeSelectedItems: () => Promise<void>;
  setAppliedVoucher: (code: string | null, discountAmount?: number) => void;
  openAddToCartPopup: (
    payload: Omit<AddToCartPopupState, 'isOpen' | 'triggeredAt'>
  ) => void;
  closeAddToCartPopup: () => void;
}

export const useCartStore = create<CartStoreState>()(
  persist(
    (set, get) => ({
      cartId: null,
      items: [],
      updated_at: null,
      isSyncing: false,
      hasStockIssues: false,
      appliedVoucherCode: null,
      appliedDiscountAmount: 0,
      addToCartPopup: null,

      totalItemsCount: () =>
        get().items.reduce((sum, item) => sum + Math.max(0, item.quantity || 0), 0),

      selectedItemsCount: () =>
        get()
          .items.filter(
            (item) => item.is_selected !== false && item.is_available !== false
          )
          .reduce((sum, item) => sum + Math.max(0, item.quantity || 0), 0),

      subtotalPrice: () =>
        get().items.reduce(
          (sum, item) =>
            sum +
            (typeof item.line_total === 'number'
              ? item.line_total
              : (item.unit_price || 0) * (item.quantity || 0)),
          0
        ),

      selectedSubtotalPrice: () =>
        get()
          .items.filter(
            (item) => item.is_selected !== false && item.is_available !== false
          )
          .reduce(
            (sum, item) =>
              sum +
              (typeof item.line_total === 'number'
                ? item.line_total
                : (item.unit_price || 0) * (item.quantity || 0)),
            0
          ),

      selectedItems: () =>
        get().items.filter(
          (item) => item.is_selected !== false && item.is_available !== false
        ),

      addBuildBundle: (bundleItems) => {
        if (!Array.isArray(bundleItems) || bundleItems.length === 0) {
          return;
        }

        const nextItems = get().items.map((item) => normalizeCartItem(item));

        for (const incoming of bundleItems) {
          if (!incoming?.product_id || (incoming.quantity ?? 0) <= 0) {
            continue;
          }

          const unitPrice = Math.max(0, Number(incoming.unit_price) || 0);
          const incomingQty = Math.max(1, Math.floor(incoming.quantity));
          const existingIdx = nextItems.findIndex(
            (item) => item.product_id === incoming.product_id
          );

          if (existingIdx >= 0) {
            const existing = nextItems[existingIdx];
            const rawQty = existing.quantity + incomingQty;
            const maxStock =
              incoming.available_stock > 0
                ? incoming.available_stock
                : existing.available_stock;
            const nextQty = maxStock > 0 ? Math.min(maxStock, rawQty) : rawQty;

            nextItems[existingIdx] = {
              ...existing,
              slot_code: incoming.slot_code || existing.slot_code,
              name: incoming.name || existing.name,
              category_code: incoming.category_code || existing.category_code,
              image_url: incoming.image_url ?? existing.image_url,
              unit_price: unitPrice,
              quantity: nextQty,
              line_total: unitPrice * nextQty,
              available_stock:
                incoming.available_stock ?? existing.available_stock,
              is_selected: true,
            };
          } else {
            const nextQty =
              incoming.available_stock > 0
                ? Math.min(incoming.available_stock, incomingQty)
                : incomingQty;

            nextItems.push(
              normalizeCartItem({
                ...incoming,
                unit_price: unitPrice,
                quantity: nextQty,
                line_total: unitPrice * nextQty,
                is_selected: true,
              })
            );
          }
        }

        set({
          items: nextItems,
          updated_at: new Date().toISOString(),
        });
      },

      addItem: (item) => {
        get().addBuildBundle([item]);
      },

      updateItemQuantity: (productId, delta) => {
        if (!productId || !delta) return;
        const current = get().items;
        const target = current.find((item) => item.product_id === productId);
        if (!target) return;

        const rawNext = target.quantity + delta;
        if (rawNext <= 0) {
          get().removeItem(productId);
          return;
        }

        const clampedQty =
          target.available_stock > 0
            ? Math.min(target.available_stock, rawNext)
            : rawNext;

        const nextItems = current.map((item) =>
          item.product_id === productId
            ? {
                ...item,
                quantity: clampedQty,
                line_total: item.unit_price * clampedQty,
              }
            : item
        );

        set({
          items: nextItems,
          updated_at: new Date().toISOString(),
        });
      },

      removeItem: (productId) => {
        if (!productId) return;
        const nextItems = get().items.filter(
          (item) => item.product_id !== productId
        );
        set({
          items: nextItems,
          updated_at: nextItems.length > 0 ? new Date().toISOString() : null,
        });
      },

      clearCart: () => {
        set({
          cartId: null,
          items: [],
          updated_at: null,
          hasStockIssues: false,
          appliedVoucherCode: null,
          appliedDiscountAmount: 0,
          addToCartPopup: null,
        });
        try {
          localStorage.removeItem(CART_STORAGE_KEY);
        } catch {
          // Ignore storage access errors in restricted environments
        }
      },

      hydrateFromServer: (dto) => {
        const mapped = Array.isArray(dto?.items)
          ? dto.items.map((item) => normalizeCartItem(item))
          : [];
        set({
          cartId: dto?.cart_id ?? null,
          items: mapped,
          hasStockIssues: Boolean(dto?.has_stock_issues),
          updated_at: new Date().toISOString(),
        });
      },

      fetchCart: async () => {
        if (!useAuthStore.getState().isAuthenticated) {
          return;
        }
        set({ isSyncing: true });
        try {
          const res = await cartService.getCart();
          if (res?.data) {
            get().hydrateFromServer(res.data);
          }
        } catch (err) {
          if (!isNetworkOfflineError(err)) {
            throw err;
          }
        } finally {
          set({ isSyncing: false });
        }
      },

      mergeGuestCartToServer: async () => {
        if (!useAuthStore.getState().isAuthenticated) {
          return;
        }
        const localItems = get().items;
        set({ isSyncing: true });
        try {
          if (localItems.length > 0) {
            const res = await cartService.mergeItems(
              localItems.map((it) => ({
                product_id: it.product_id,
                quantity: Math.max(1, Math.min(16, Math.floor(it.quantity || 1))),
              }))
            );
            if (res?.data) {
              get().hydrateFromServer(res.data);
              return;
            }
          }
          const cartRes = await cartService.getCart();
          if (cartRes?.data) {
            get().hydrateFromServer(cartRes.data);
          }
        } catch (err) {
          if (!isNetworkOfflineError(err)) {
            throw err;
          }
        } finally {
          set({ isSyncing: false });
        }
      },

      resetAuthSessionState: () => {
        set({
          cartId: null,
          appliedVoucherCode: null,
          appliedDiscountAmount: 0,
        });
      },

      addItemAndSync: async (product, quantity = 1, options) => {
        const qty = Math.max(1, Math.min(16, Math.floor(quantity)));
        const shouldOpenPopup = options?.openPopup !== false;
        const addLocally = () => {
          get().addBuildBundle([
            {
              product_id: product.product_id,
              slot_code: product.category_code || 'UNKNOWN',
              name: product.name,
              category_code: product.category_code,
              image_url: product.image_url || '',
              unit_price: product.price,
              quantity: qty,
              line_total: product.price * qty,
              available_stock: product.in_stock ? Math.max(10, qty) : 0,
            },
          ]);
        };

        if (!useAuthStore.getState().isAuthenticated) {
          addLocally();
        } else {
          set({ isSyncing: true });
          try {
            const res = await cartService.addItem(product.product_id, qty);
            if (res?.data) {
              get().hydrateFromServer(res.data);
            }
          } catch (err) {
            if (!isNetworkOfflineError(err)) {
              throw err;
            }
            addLocally();
          } finally {
            set({ isSyncing: false });
          }
        }

        if (shouldOpenPopup) {
          get().openAddToCartPopup({
            source: 'PRODUCT',
            addedTotalQuantity: qty,
            addedItems: [
              {
                product_id: product.product_id,
                name: product.name,
                brand: product.brand,
                category_code: product.category_code || 'UNKNOWN',
                category_name: product.category_name,
                image_url: product.image_url || '',
                price: product.price,
                quantity: qty,
              },
            ],
          });
        }
      },

      syncBuildBundle: async (bundleItems) => {
        if (!Array.isArray(bundleItems) || bundleItems.length === 0) return;
        if (!useAuthStore.getState().isAuthenticated) {
          return;
        }
        set({ isSyncing: true });
        try {
          const res = await cartService.mergeItems(
            bundleItems.map((it) => ({
              product_id: it.product_id,
              quantity: it.quantity,
            }))
          );
          if (res?.data) {
            get().hydrateFromServer(res.data);
          }
        } catch (err) {
          if (!isNetworkOfflineError(err)) {
            throw err;
          }
        } finally {
          set({ isSyncing: false });
        }
      },

      updateItemAndSync: async (productId, patch) => {
        const updateLocally = () => {
          const nextItems = get().items.map((item) => {
            if (item.product_id !== productId) return item;
            const nextQty =
              typeof patch.quantity === 'number'
                ? Math.max(1, Math.min(16, patch.quantity))
                : item.quantity;
            const nextSelected =
              typeof patch.is_selected === 'boolean'
                ? patch.is_selected
                : item.is_selected !== false;
            return {
              ...item,
              quantity: nextQty,
              line_total: item.unit_price * nextQty,
              is_selected: nextSelected,
            };
          });
          set({ items: nextItems, updated_at: new Date().toISOString() });
        };

        if (!useAuthStore.getState().isAuthenticated) {
          updateLocally();
          return;
        }

        set({ isSyncing: true });
        try {
          const res = await cartService.updateItem(productId, patch);
          if (res?.data) {
            get().hydrateFromServer(res.data);
          }
        } catch (err) {
          if (!isNetworkOfflineError(err)) {
            throw err;
          }
          updateLocally();
        } finally {
          set({ isSyncing: false });
        }
      },

      toggleSelectItem: async (productId, selected) => {
        await get().updateItemAndSync(productId, { is_selected: selected });
      },

      toggleSelectAll: async (selected) => {
        const selectAllLocally = () => {
          const nextItems = get().items.map((item) => ({
            ...item,
            is_selected: selected,
          }));
          set({ items: nextItems, updated_at: new Date().toISOString() });
        };

        if (!useAuthStore.getState().isAuthenticated) {
          selectAllLocally();
          return;
        }

        set({ isSyncing: true });
        try {
          const res = await cartService.selectAll(selected);
          if (res?.data) {
            get().hydrateFromServer(res.data);
          }
        } catch (err) {
          if (!isNetworkOfflineError(err)) {
            throw err;
          }
          selectAllLocally();
        } finally {
          set({ isSyncing: false });
        }
      },

      removeItemAndSync: async (productId) => {
        if (!useAuthStore.getState().isAuthenticated) {
          get().removeItem(productId);
          return;
        }
        set({ isSyncing: true });
        try {
          const res = await cartService.removeItem(productId);
          if (res?.data) {
            get().hydrateFromServer(res.data);
          }
        } catch (err) {
          if (!isNetworkOfflineError(err)) {
            throw err;
          }
          get().removeItem(productId);
        } finally {
          set({ isSyncing: false });
        }
      },

      removeSelectedItems: async () => {
        const removeLocally = () => {
          const nextItems = get().items.filter(
            (item) => item.is_selected === false
          );
          set({
            items: nextItems,
            updated_at: nextItems.length > 0 ? new Date().toISOString() : null,
          });
        };

        if (!useAuthStore.getState().isAuthenticated) {
          removeLocally();
          return;
        }

        set({ isSyncing: true });
        try {
          const res = await cartService.removeSelected();
          if (res?.data) {
            get().hydrateFromServer(res.data);
          }
        } catch (err) {
          if (!isNetworkOfflineError(err)) {
            throw err;
          }
          removeLocally();
        } finally {
          set({ isSyncing: false });
        }
      },

      setAppliedVoucher: (code, discountAmount = 0) => {
        set({
          appliedVoucherCode: code ? code.trim().toUpperCase() : null,
          appliedDiscountAmount: Math.max(0, discountAmount || 0),
        });
      },

      openAddToCartPopup: (payload) => {
        set({
          addToCartPopup: {
            ...payload,
            isOpen: true,
            triggeredAt: Date.now(),
          },
        });
      },

      closeAddToCartPopup: () => {
        set({ addToCartPopup: null });
      },
    }),
    {
      name: CART_STORAGE_KEY,
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({
        items: state.items,
        updated_at: state.updated_at,
        appliedVoucherCode: state.appliedVoucherCode,
        appliedDiscountAmount: state.appliedDiscountAmount,
      }),
      merge: (persistedState, currentState) => {
        const persisted = persistedState as Partial<CartStoreState> | undefined;
        const rawItems = Array.isArray(persisted?.items) ? persisted.items : [];
        return {
          ...currentState,
          items: rawItems.map((item) => normalizeCartItem(item)),
          updated_at: persisted?.updated_at ?? null,
          appliedVoucherCode: persisted?.appliedVoucherCode ?? null,
          appliedDiscountAmount: persisted?.appliedDiscountAmount ?? 0,
        };
      },
    }
  )
);
