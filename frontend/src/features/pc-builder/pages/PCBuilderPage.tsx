import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardPaste,
  Save,
  Trash2,
  TrendingUp,
  Wrench,
  XCircle,
} from 'lucide-react';
import type {
  AllBuilderSlotCode,
  BuilderGateViewStatus,
  BuilderSlotCode,
  SavedBuild,
  UpgradeOptionDTO,
  ValidatedCartItemDTO,
} from '@/features/pc-builder/types/builder.types';
import {
  CORE_SLOT_CODES,
  CORE_SLOT_CONFIGS,
  PERIPHERAL_SLOT_CODES,
  TOTAL_CORE_SLOTS,
} from '@/features/pc-builder/constants/slotConfig';
import { extractErrorMessage } from '@/services/authService';
import { pcBuilderService } from '@/services/pcBuilderService';
import { useCartStore } from '@/stores/useCartStore';
import {
  getBuildSignature,
  usePCBuilderStore,
} from '@/stores/usePCBuilderStore';
import {
  GUEST_OWNER,
  toActiveBuild,
  useSavedBuildsStore,
} from '@/stores/useSavedBuildsStore';
import {
  copyBuildCode,
  useDraftSources,
} from '@/features/pc-builder/hooks/useDraftSources';
import { BuildCodeField } from '@/features/pc-builder/components/BuildCodeField';
import { BuilderBottomBar } from '@/features/pc-builder/components/BuilderBottomBar';
import { BuilderPrintSheetModal } from '@/features/pc-builder/components/BuilderPrintSheetModal';
import { BuilderSlotList } from '@/features/pc-builder/components/BuilderSlotList';
import { BuilderTelemetryBar } from '@/features/pc-builder/components/BuilderTelemetryBar';
import { ClearBuildConfirmModal } from '@/features/pc-builder/components/ClearBuildConfirmModal';
import { ComponentPickerModal } from '@/features/pc-builder/components/ComponentPickerModal';
import { ImportBuildCodeModal } from '@/features/pc-builder/components/ImportBuildCodeModal';
import { QuickFixPanel } from '@/features/pc-builder/components/QuickFixPanel';
import { ReplaceDraftModal } from '@/features/pc-builder/components/ReplaceDraftModal';
import { RiskConfirmationModal } from '@/features/pc-builder/components/RiskConfirmationModal';
import {
  RuleDiagnosticsSidebar,
  type BuildItemDetailInput,
} from '@/features/pc-builder/components/RuleDiagnosticsSidebar';
import { SaveBuildModal } from '@/features/pc-builder/components/SaveBuildModal';
import { SavedBuildsPanel } from '@/features/pc-builder/components/SavedBuildsPanel';
import { SlotViolationBanner } from '@/features/pc-builder/components/SlotViolationBanner';
import { UpgradeAdvisorModal } from '@/features/pc-builder/components/UpgradeAdvisorModal';

export const PCBuilderPage: React.FC = () => {
  const {
    coreSlots,
    peripherals,
    evaluation,
    isEvaluating,
    evaluationError,
    evaluatedSignature,
    highlightedSlotCode,
    acknowledgedWarnings,
    slotNotice,
    activeBuild,
    selectProduct,
    replaceSlotProduct,
    removeSlotProduct,
    updateSlotQuantity,
    setActiveBuild,
    clearBuild,
    setHighlightedSlot,
    setAcknowledgedWarnings,
    clearSlotNotice,
    getSelectedItemsInput,
    triggerEvaluate,
  } = usePCBuilderStore();
  const {
    owner,
    builds: savedBuilds,
    status: savedBuildsStatus,
    errorMessage: savedBuildsError,
    guestBuildsCount,
    load: loadSavedBuilds,
    save: saveBuild,
    remove: removeSavedBuild,
  } = useSavedBuildsStore();
  const {
    notice: sourceNotice,
    setNotice: setSourceNotice,
    isOpening: isOpeningSource,
    pendingSourceLabel,
    pendingSlotNo,
    openSavedBuild,
    openBuildCode,
    openPendingSource,
    cancelPendingSource,
  } = useDraftSources();

  const [activePickerSlot, setActivePickerSlot] =
    useState<AllBuilderSlotCode | null>(null);
  const [isRiskModalOpen, setIsRiskModalOpen] = useState(false);
  const [isPrintModalOpen, setIsPrintModalOpen] = useState(false);
  const [isClearModalOpen, setIsClearModalOpen] = useState(false);
  const [isSubmittingCart, setIsSubmittingCart] = useState(false);
  const [isSaveModalOpen, setIsSaveModalOpen] = useState(false);
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [isUpgradeModalOpen, setIsUpgradeModalOpen] = useState(false);
  const [gateFeedback, setGateFeedback] = useState<{
    tone: 'success' | 'warning' | 'error';
    message: string;
    code?: string;
  } | null>(null);

  const selectedItems = useMemo(
    () => getSelectedItemsInput(),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [coreSlots, peripherals]
  );

  const selectedCoreCount = useMemo(
    () =>
      CORE_SLOT_CONFIGS.filter(
        (cfg) =>
          cfg.is_core &&
          (coreSlots[cfg.slot_code as BuilderSlotCode]?.length ?? 0) > 0
      ).length,
    [coreSlots]
  );

  const localTotalPrice = useMemo(() => {
    let total = 0;
    for (const code of CORE_SLOT_CODES) {
      for (const item of coreSlots[code] || []) {
        total += item.product.price * item.quantity;
      }
    }
    for (const code of PERIPHERAL_SLOT_CODES) {
      for (const item of peripherals[code] || []) {
        total += item.product.price * item.quantity;
      }
    }
    return total;
  }, [coreSlots, peripherals]);

  // Evaluate the persisted configuration on initial mount
  useEffect(() => {
    if (selectedItems.length > 0 && !evaluation) {
      void triggerEvaluate({ immediate: true });
    }
    // Only run on mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Nạp bản lưu khi vào trang và mỗi khi đổi phiên đăng nhập
  useEffect(() => {
    setIsSaveModalOpen(false);
    void loadSavedBuilds();
  }, [owner, loadSavedBuilds]);

  // Scroll & clear highlight after 1500ms when highlightedSlotCode changes (hooked by Wave 3)
  useEffect(() => {
    if (!highlightedSlotCode) return;
    const el = document.getElementById(`builder-slot-${highlightedSlotCode}`);
    if (el && typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    const timer = setTimeout(() => {
      setHighlightedSlot(null);
    }, 1500);
    return () => clearTimeout(timer);
  }, [highlightedSlotCode, setHighlightedSlot]);

  const selectedItemsDetails = useMemo<BuildItemDetailInput[]>(() => {
    const details: BuildItemDetailInput[] = [];
    for (const code of CORE_SLOT_CODES) {
      for (const item of coreSlots[code] || []) {
        details.push({
          slot_code: code,
          product_id: item.product.product_id,
          name: item.product.name,
          quantity: item.quantity,
          price: item.product.price,
        });
      }
    }
    for (const code of PERIPHERAL_SLOT_CODES) {
      for (const item of peripherals[code] || []) {
        details.push({
          slot_code: code,
          product_id: item.product.product_id,
          name: item.product.name,
          quantity: item.quantity,
          price: item.product.price,
        });
      }
    }
    return details;
  }, [coreSlots, peripherals]);

  const handleFocusSlot = useCallback(
    (slotCode: string) => {
      if (slotCode === 'SLOT_LIST') {
        const listEl = document.getElementById('builder-slot-list');
        if (listEl && typeof listEl.scrollIntoView === 'function') {
          listEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
        return;
      }
      if (highlightedSlotCode === slotCode) {
        const el = document.getElementById(`builder-slot-${slotCode}`);
        if (el && typeof el.scrollIntoView === 'function') {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
        return;
      }
      setHighlightedSlot(slotCode);
    },
    [highlightedSlotCode, setHighlightedSlot]
  );

  const displayTotalPrice =
    evaluation?.telemetry?.total_price ?? localTotalPrice;

  const totalItemsCount = useMemo(
    () => selectedItems.reduce((sum, item) => sum + item.quantity, 0),
    [selectedItems]
  );

  const gateViewStatus: BuilderGateViewStatus = useMemo(() => {
    if (selectedItems.length === 0) {
      return 'BLOCKED_EMPTY';
    }
    if (evaluation) {
      return evaluation.gate_status;
    }
    if (evaluationError) {
      return 'CHECK_FAILED';
    }
    return 'CHECK_PENDING';
  }, [selectedItems.length, evaluation, evaluationError]);

  const warnings = evaluation?.compatibility?.warnings ?? [];
  const errorCount = evaluation?.compatibility?.errors?.length ?? 0;
  const warningCount = warnings.length;
  const stockIssuesCount = evaluation?.stock_issues?.length ?? 0;

  useEffect(() => {
    setGateFeedback(null);
  }, [selectedItems]);

  useEffect(() => {
    if (gateViewStatus !== 'WARNING_CONFIRM_REQUIRED') {
      setIsRiskModalOpen(false);
    }
  }, [gateViewStatus]);

  const handleAddToCartGate = useCallback(
    async (acknowledgedFromModal = false) => {
      if (
        selectedItems.length === 0 ||
        (gateViewStatus !== 'READY_SAFE' &&
          gateViewStatus !== 'WARNING_CONFIRM_REQUIRED' &&
          gateViewStatus !== 'CHECK_FAILED')
      ) {
        return;
      }

      const isAck = acknowledgedFromModal || acknowledgedWarnings;
      if (gateViewStatus === 'WARNING_CONFIRM_REQUIRED' && !isAck) {
        setIsRiskModalOpen(true);
        return;
      }

      setIsSubmittingCart(true);
      setGateFeedback(null);
      try {
        const response = await pcBuilderService.addBuildToCart({
          items: selectedItems,
          acknowledged_warnings: isAck,
        });
        const cartItems = response.data.items || [];
        useCartStore.getState().addBuildBundle(cartItems);
        if (!response.data.cart_persisted) {
          void useCartStore.getState().syncBuildBundle(cartItems);
        }
        const totalQtyAdded = cartItems.reduce(
          (sum, item) => sum + item.quantity,
          0
        );

        useCartStore.getState().openAddToCartPopup({
          source: 'BUILDER',
          addedTotalQuantity: totalQtyAdded,
          addedItems: cartItems.map((item) => ({
            product_id: item.product_id,
            name: item.name,
            category_code: item.category_code || item.slot_code,
            image_url: item.image_url || '',
            price: item.unit_price,
            quantity: item.quantity,
          })),
        });

        setGateFeedback({
          tone: 'success',
          message:
            gateViewStatus === 'WARNING_CONFIRM_REQUIRED'
              ? `Đã xác nhận rủi ro kỹ thuật (WARNING) và thêm ${totalQtyAdded} sản phẩm vào giỏ hàng.`
              : gateViewStatus === 'CHECK_FAILED'
                ? `Đã thêm trọn bộ cấu hình (${totalQtyAdded} sản phẩm) vào giỏ hàng.`
                : `Đã thêm trọn bộ cấu hình (${totalQtyAdded} sản phẩm) đạt chuẩn an toàn vào giỏ hàng.`,
        });
        setIsRiskModalOpen(false);
      } catch (error) {
        const offlineErr = error as {
          isOfflineFallback?: boolean;
          isOfflineUnavailable?: boolean;
        };
        if (offlineErr?.isOfflineFallback && offlineErr?.isOfflineUnavailable) {
          const canUseVerifiedLocalState = Boolean(
            evaluation &&
              !evaluation.is_offline_mock &&
              evaluatedSignature === getBuildSignature(selectedItems)
          );

          if (canUseVerifiedLocalState && evaluation) {
            const localItems: ValidatedCartItemDTO[] = [];
            for (const code of CORE_SLOT_CODES) {
              for (const item of coreSlots[code] || []) {
                const unitPrice = item.product.price;
                localItems.push({
                  product_id: item.product.product_id,
                  name: item.product.name,
                  slot_code: code,
                  category_code: item.product.category_code || code,
                  image_url: item.product.image_url || '',
                  unit_price: unitPrice,
                  quantity: item.quantity,
                  line_total: unitPrice * item.quantity,
                  available_stock: item.product.in_stock
                    ? Math.max(10, item.quantity)
                    : 0,
                });
              }
            }
            for (const code of PERIPHERAL_SLOT_CODES) {
              for (const item of peripherals[code] || []) {
                const unitPrice = item.product.price;
                localItems.push({
                  product_id: item.product.product_id,
                  name: item.product.name,
                  slot_code: code,
                  category_code: item.product.category_code || code,
                  image_url: item.product.image_url || '',
                  unit_price: unitPrice,
                  quantity: item.quantity,
                  line_total: unitPrice * item.quantity,
                  available_stock: item.product.in_stock
                    ? Math.max(10, item.quantity)
                    : 0,
                });
              }
            }

            const allInStock =
              localItems.length > 0 &&
              localItems.every((it) => it.available_stock >= it.quantity);
            const gatePermits =
              evaluation.gate_status === 'READY_SAFE' ||
              (evaluation.gate_status === 'WARNING_CONFIRM_REQUIRED' && isAck);

            if (allInStock && gatePermits) {
              useCartStore.getState().addBuildBundle(localItems);
              const totalQtyAdded = localItems.reduce(
                (sum, item) => sum + item.quantity,
                0
              );
              useCartStore.getState().openAddToCartPopup({
                source: 'BUILDER',
                addedTotalQuantity: totalQtyAdded,
                addedItems: localItems.map((item) => ({
                  product_id: item.product_id,
                  name: item.name,
                  category_code: item.category_code || item.slot_code,
                  image_url: item.image_url || '',
                  price: item.unit_price,
                  quantity: item.quantity,
                })),
              });
              setGateFeedback({
                tone: 'success',
                message:
                  evaluation.gate_status === 'WARNING_CONFIRM_REQUIRED'
                    ? `Đã xác nhận rủi ro kỹ thuật (WARNING) và thêm ${totalQtyAdded} sản phẩm vào giỏ hàng.`
                    : `Đã thêm trọn bộ cấu hình (${totalQtyAdded} sản phẩm) đạt chuẩn an toàn vào giỏ hàng.`,
              });
              setIsRiskModalOpen(false);
              return;
            }
          }

          setAcknowledgedWarnings(false);
          setIsRiskModalOpen(false);
          setGateFeedback({
            tone: 'error',
            message: 'Không kết nối được máy chủ nên chưa thêm được vào giỏ hàng.',
          });
          return;
        }

        const httpErr = error as {
          response?: {
            status?: number;
            data?: { error_code?: string; message?: string };
          };
        };
        setAcknowledgedWarnings(false);
        setIsRiskModalOpen(false);

        if (httpErr?.response?.status === 409) {
          const payload = httpErr.response.data;
          if (
            payload?.error_code === 'BUILDER_COMPATIBILITY_CONFLICT' ||
            payload?.error_code === 'PROD_OUT_OF_STOCK' ||
            payload?.error_code === 'BUILDER_PRODUCT_UNAVAILABLE' ||
            payload?.error_code === 'BUILDER_WARNING_ACK_REQUIRED'
          ) {
            void triggerEvaluate({ immediate: true });
          }
          setGateFeedback({
            tone: 'error',
            message:
              payload?.message ||
              'Tồn kho hoặc tương thích vừa thay đổi trên máy chủ. Đang cập nhật lại cấu hình mới nhất.',
          });
        } else {
          setGateFeedback({
            tone: 'error',
            message: `Chưa thêm được vào giỏ hàng: ${extractErrorMessage(error, 'Vui lòng thử lại.')}`,
          });
        }
      } finally {
        setIsSubmittingCart(false);
      }
    },
    [
      selectedItems,
      gateViewStatus,
      acknowledgedWarnings,
      evaluation,
      evaluatedSignature,
      coreSlots,
      peripherals,
      setAcknowledgedWarnings,
      triggerEvaluate,
    ]
  );

  const handleConfirmRiskModal = useCallback(async () => {
    setAcknowledgedWarnings(true);
    await handleAddToCartGate(true);
  }, [setAcknowledgedWarnings, handleAddToCartGate]);

  const handleConfirmClearBuild = useCallback(() => {
    clearBuild();
    setIsClearModalOpen(false);
    setIsRiskModalOpen(false);
    setIsPrintModalOpen(false);
    setGateFeedback(null);
    setSourceNotice({
      tone: 'success',
      message: 'Đã xóa tất cả thiết bị đã chọn khỏi cấu hình PC.',
    });
  }, [clearBuild, setSourceNotice]);

  const hasDraftChanges =
    activeBuild !== null &&
    getBuildSignature(selectedItems) !== activeBuild.signature;

  const handleCopyDraftCode = async () => {
    setGateFeedback(await copyBuildCode(selectedItems, 'cấu hình đang ráp'));
  };

  const handleCopySavedCode = async (build: SavedBuild) => {
    setSourceNotice(await copyBuildCode(build.items, `bản lưu “${build.name}”`));
  };

  const handleSaveBuild = async (input: {
    slotNo: number;
    name: string;
    overwrite: boolean;
  }) => {
    const saved = await saveBuild(input.slotNo, {
      name: input.name,
      overwrite: input.overwrite,
      items: selectedItems,
      totalPrice: displayTotalPrice,
    });
    if (!saved) return;

    setActiveBuild(toActiveBuild(owner, saved));
    setIsSaveModalOpen(false);
    if (pendingSourceLabel) {
      openPendingSource();
    } else {
      setSourceNotice({
        tone: 'success',
        message: `Đã lưu “${saved.name}” vào ô ${saved.slot_no}.`,
      });
    }
  };

  const handleDeleteSavedBuild = async (build: SavedBuild) => {
    try {
      await removeSavedBuild(build.slot_no);
      setSourceNotice({
        tone: 'success',
        message: `Đã xóa bản lưu “${build.name}”.`,
      });
    } catch (error) {
      setSourceNotice({ tone: 'warning', message: (error as Error).message });
    }
  };

  const handleApplyUpgradeOption = useCallback(
    (option: UpgradeOptionDTO) => {
      for (const action of option.actions) {
        const slotCode = action.slot_code as AllBuilderSlotCode;
        if (action.action_type === 'REPLACE' && action.current_product_id) {
          replaceSlotProduct(
            slotCode,
            action.current_product_id,
            action.recommended_product
          );
        } else {
          for (let i = 0; i < Math.max(1, action.quantity); i++) {
            selectProduct(slotCode, action.recommended_product);
          }
        }
      }
      setIsUpgradeModalOpen(false);
      setSourceNotice({
        tone: 'success',
        message: `Đã áp dụng phương án “${option.title}” vào cấu hình PC Builder.`,
      });
    },
    [replaceSlotProduct, selectProduct, setSourceNotice]
  );

  const handleAddUpgradeOptionToCart = useCallback(
    (option: UpgradeOptionDTO) => {
      const cartItems: ValidatedCartItemDTO[] = option.actions.map((action) => {
        const product = action.recommended_product;
        const qty = Math.max(1, action.quantity);
        return {
          product_id: product.product_id,
          name: product.name,
          slot_code: action.slot_code,
          category_code: product.category_code || action.slot_code,
          image_url: product.image_url || '',
          unit_price: product.price,
          quantity: qty,
          line_total: product.price * qty,
          available_stock: product.in_stock ? Math.max(10, qty) : 0,
        };
      });
      if (cartItems.length === 0) return;

      useCartStore.getState().addBuildBundle(cartItems);
      void useCartStore.getState().syncBuildBundle(cartItems);
      const addedTotalQuantity = cartItems.reduce((sum, it) => sum + it.quantity, 0);
      useCartStore.getState().openAddToCartPopup({
        source: 'BUILDER',
        addedTotalQuantity,
        addedItems: cartItems.map((it) => ({
          product_id: it.product_id,
          name: it.name,
          category_code: it.category_code,
          image_url: it.image_url,
          price: it.unit_price,
          quantity: it.quantity,
        })),
      });
      setIsUpgradeModalOpen(false);
      setSourceNotice({
        tone: 'success',
        message: `Đã thêm ${addedTotalQuantity} linh kiện nâng cấp từ “${option.title}” vào giỏ hàng.`,
      });
    },
    [setSourceNotice]
  );

  return (
    <div className="bg-smart-bg min-h-[calc(100vh-11rem)] py-6 pb-24">
      <div className="max-w-7xl mx-auto px-4 space-y-5">
        {/* Page Header */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
          <div className="flex items-center gap-3.5">
            <div className="w-11 h-11 rounded-2xl bg-blue-50 border border-blue-200 text-smart-blue flex items-center justify-center flex-shrink-0">
              <Wrench className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-xl sm:text-2xl font-black text-smart-navy tracking-tight">
                Xây dựng cấu hình PC
              </h1>
              {activeBuild && (
                <p
                  data-testid="builder-active-build"
                  className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-slate-600"
                >
                  <span>
                    Đang mở:{' '}
                    <strong className="text-smart-navy">{activeBuild.name}</strong>
                  </span>
                  {hasDraftChanges && (
                    <span className="px-2 py-0.5 rounded-full bg-amber-50 border border-amber-300 text-amber-800 text-[11px] font-bold">
                      Chưa lưu thay đổi
                    </span>
                  )}
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2.5 flex-shrink-0 flex-wrap justify-end">
            <button
              type="button"
              data-testid="builder-upgrade-advisor-btn"
              disabled={selectedItems.length === 0 || isOpeningSource}
              onClick={() => setIsUpgradeModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-blue-50 hover:bg-blue-100 text-smart-blue border border-blue-200 text-xs font-extrabold transition disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <TrendingUp className="w-3.5 h-3.5" />
              <span>Tư vấn nâng cấp</span>
            </button>
            <button
              type="button"
              data-testid="builder-import-code-btn"
              disabled={isOpeningSource}
              onClick={() => setIsImportModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-xs font-bold transition disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <ClipboardPaste className="w-3.5 h-3.5 text-smart-blue" />
              <span>Nhập mã</span>
            </button>
            <button
              type="button"
              data-testid="builder-save-build-btn"
              disabled={selectedItems.length === 0 || isOpeningSource}
              onClick={() => setIsSaveModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-smart-blue hover:bg-blue-700 text-white text-xs font-extrabold transition shadow-sm disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <Save className="w-3.5 h-3.5" />
              <span>Lưu cấu hình</span>
            </button>
          </div>
        </div>

        {/* Notice Toast / Banner for slot quantity or distinct cap limits */}
        {slotNotice && (
          <div className="rounded-xl bg-amber-50 border border-amber-300 px-4 py-3 flex items-center justify-between gap-3 text-xs font-semibold text-amber-900">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600 flex-shrink-0" />
              <span>{slotNotice}</span>
            </div>
            <button
              type="button"
              onClick={clearSlotNotice}
              className="text-amber-700 hover:text-amber-900 font-bold"
            >
              Đóng
            </button>
          </div>
        )}

        {/* Notice Banner for saved builds, build codes and ?items= links */}
        {sourceNotice && (
          <div
            data-testid="builder-share-notice"
            role="status"
            className={`rounded-xl px-4 py-3 space-y-2 text-xs font-semibold border ${
              sourceNotice.tone === 'warning'
                ? 'bg-amber-50 border-amber-300 text-amber-900'
                : 'bg-emerald-50 border-emerald-300 text-emerald-900'
            }`}
          >
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 min-w-0 break-words">
                {sourceNotice.tone === 'warning' ? (
                  <AlertTriangle className="w-4 h-4 text-amber-600 flex-shrink-0" />
                ) : (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 flex-shrink-0" />
                )}
                <span className="min-w-0">{sourceNotice.message}</span>
              </div>
              <button
                type="button"
                onClick={() => setSourceNotice(null)}
                className="font-bold underline-offset-2 hover:underline flex-shrink-0"
              >
                Đóng
              </button>
            </div>
            {sourceNotice.code && <BuildCodeField code={sourceNotice.code} />}
          </div>
        )}

        <SavedBuildsPanel
          builds={savedBuilds}
          isGuest={owner === GUEST_OWNER}
          guestBuildsCount={guestBuildsCount}
          isLoading={savedBuildsStatus === 'loading'}
          loadError={savedBuildsError}
          activeSlotNo={activeBuild?.slot_no ?? null}
          isBusy={isOpeningSource}
          onOpen={openSavedBuild}
          onCopyCode={(build) => void handleCopySavedCode(build)}
          onDelete={(build) => void handleDeleteSavedBuild(build)}
          onRetryLoad={() => void loadSavedBuilds()}
        />

        {/* Wave 3A: BuilderTelemetryBar */}
        <div data-testid="builder-telemetry-region">
          <BuilderTelemetryBar
            telemetry={evaluation?.telemetry}
            compatibility={evaluation?.compatibility}
            isEvaluating={isEvaluating}
            gateStatus={gateViewStatus}
            isOfflineMock={Boolean(evaluation?.is_offline_mock)}
            localTotalPrice={localTotalPrice}
            selectedCoreSlotsFallback={selectedCoreCount}
            totalCoreSlotsFallback={TOTAL_CORE_SLOTS}
          />
        </div>

        {/* Main 2-Column Builder Workspace */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Column: 8 Core Slots + Collapsible Peripherals */}
          <div className="lg:col-span-8">
            <BuilderSlotList
              coreSlots={coreSlots}
              peripherals={peripherals}
              slotStatuses={evaluation?.slot_statuses}
              stockIssues={evaluation?.stock_issues}
              highlightedSlotCode={highlightedSlotCode}
              onOpenPicker={(slotCode) => setActivePickerSlot(slotCode)}
              onRemoveItem={(slotCode, productId) =>
                removeSlotProduct(slotCode, productId)
              }
              onUpdateQuantity={(slotCode, productId, delta) =>
                updateSlotQuantity(slotCode, productId, delta)
              }
              headerAction={
                <button
                  type="button"
                  data-testid="builder-clear-all-btn"
                  disabled={selectedItems.length === 0}
                  onClick={() => setIsClearModalOpen(true)}
                  title="Xóa tất cả thiết bị đã chọn"
                  className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl border text-xs font-bold transition shadow-sm whitespace-nowrap ${
                    selectedItems.length > 0
                      ? 'bg-red-50 hover:bg-smart-red text-smart-red hover:text-white border-red-200 hover:border-smart-red'
                      : 'bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed shadow-none'
                  }`}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>
                    {selectedItems.length > 0
                      ? `Xóa tất cả (${totalItemsCount})`
                      : 'Xóa tất cả'}
                  </span>
                </button>
              }
              renderSlotBanner={(slotCode, diagnostic) => (
                <SlotViolationBanner
                  slotCode={slotCode}
                  diagnostic={diagnostic}
                  errors={evaluation?.compatibility?.errors ?? []}
                  warnings={evaluation?.compatibility?.warnings ?? []}
                  info={evaluation?.compatibility?.info ?? []}
                  renderQuickFix={(violation) => (
                    <QuickFixPanel
                      violation={violation}
                      sourceSlotCode={slotCode}
                    />
                  )}
                  onViewAllInSidebar={() => {
                    const sidebarEl = document.getElementById(
                      'builder-diagnostics-sidebar'
                    );
                    if (
                      sidebarEl &&
                      typeof sidebarEl.scrollIntoView === 'function'
                    ) {
                      sidebarEl.scrollIntoView({
                        behavior: 'smooth',
                        block: 'nearest',
                      });
                    }
                  }}
                />
              )}
            />
          </div>

          {/* Right Column: Wave 3A RuleDiagnosticsSidebar */}
          <aside
            data-testid="builder-diagnostics-sidebar-region"
            className="lg:col-span-4 lg:sticky lg:top-28 space-y-4"
          >
            <RuleDiagnosticsSidebar
              evaluation={evaluation}
              selectedItems={selectedItems}
              selectedItemsDetails={selectedItemsDetails}
              isEvaluating={isEvaluating}
              gateStatus={gateViewStatus}
              evaluationError={evaluationError}
              onRetryEvaluate={() => void triggerEvaluate({ immediate: true })}
              onFocusSlot={handleFocusSlot}
              onOpenUpgradeAdvisor={() => setIsUpgradeModalOpen(true)}
            />
          </aside>
        </div>

        {/* Wave 4: BuilderBottomBar (Risk Gatekeeper & Cart/Copy code/Print actions) */}
        <div data-testid="builder-bottom-bar-region" className="pt-2 space-y-3">
          {gateFeedback && (
            <div
              data-testid="builder-gate-feedback"
              role="status"
              className={`rounded-xl border px-4 py-3 space-y-2 text-xs font-semibold ${
                gateFeedback.tone === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : gateFeedback.tone === 'warning'
                    ? 'bg-amber-50 border-amber-300 text-amber-900'
                    : 'bg-red-50 border-red-200 text-smart-red'
              }`}
            >
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  {gateFeedback.tone === 'success' ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 flex-shrink-0" />
                  ) : gateFeedback.tone === 'warning' ? (
                    <AlertTriangle className="w-4 h-4 text-amber-600 flex-shrink-0" />
                  ) : (
                    <XCircle className="w-4 h-4 text-smart-red flex-shrink-0" />
                  )}
                  <span>{gateFeedback.message}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setGateFeedback(null)}
                  className="font-bold opacity-80 hover:opacity-100"
                >
                  Đóng
                </button>
              </div>
              {gateFeedback.code && <BuildCodeField code={gateFeedback.code} />}
            </div>
          )}

          <BuilderBottomBar
            gateStatus={gateViewStatus}
            totalPrice={displayTotalPrice}
            selectedCoreSlots={selectedCoreCount}
            totalCoreSlots={TOTAL_CORE_SLOTS}
            totalItemsCount={totalItemsCount}
            errorCount={errorCount}
            warningCount={warningCount}
            stockIssuesCount={stockIssuesCount}
            isEvaluating={isEvaluating}
            isSubmitting={isSubmittingCart}
            onOpenRiskModal={() => setIsRiskModalOpen(true)}
            onClearBuild={() => setIsClearModalOpen(true)}
            onAddToCart={() => void handleAddToCartGate(false)}
            onCopyCode={() => void handleCopyDraftCode()}
            onPrintQuote={() => setIsPrintModalOpen(true)}
          />
        </div>
      </div>

      {/* Component Picker Modal */}
      <ComponentPickerModal
        isOpen={activePickerSlot !== null}
        slotCode={activePickerSlot}
        currentItems={selectedItems}
        onSelectProduct={(slotCode, product) => selectProduct(slotCode, product)}
        onClose={() => setActivePickerSlot(null)}
      />

      {/* Wave 4: Risk Confirmation Modal for WARNING_CONFIRM_REQUIRED */}
      <RiskConfirmationModal
        isOpen={isRiskModalOpen}
        warnings={warnings}
        totalPrice={displayTotalPrice}
        isSubmitting={isSubmittingCart}
        onConfirm={handleConfirmRiskModal}
        onCancel={() => setIsRiskModalOpen(false)}
      />

      {/* Wave 5: Print A4 Spec Sheet Modal */}
      <BuilderPrintSheetModal
        isOpen={isPrintModalOpen}
        coreSlots={coreSlots}
        peripherals={peripherals}
        evaluation={evaluation}
        onClose={() => setIsPrintModalOpen(false)}
      />

      {/* Clear All Build Confirmation Modal */}
      <ClearBuildConfirmModal
        isOpen={isClearModalOpen}
        totalItemsCount={totalItemsCount}
        onConfirm={handleConfirmClearBuild}
        onCancel={() => setIsClearModalOpen(false)}
      />

      {/* Saved builds & build code dialogs */}
      {isImportModalOpen && (
        <ImportBuildCodeModal
          onImport={(items) => {
            setIsImportModalOpen(false);
            openBuildCode(items);
          }}
          onClose={() => setIsImportModalOpen(false)}
        />
      )}
      {pendingSourceLabel && !isSaveModalOpen && (
        <ReplaceDraftModal
          sourceLabel={pendingSourceLabel}
          onSaveFirst={() => setIsSaveModalOpen(true)}
          onReplace={openPendingSource}
          onCancel={cancelPendingSource}
        />
      )}
      {isSaveModalOpen && (
        <SaveBuildModal
          builds={savedBuilds}
          isReady={savedBuildsStatus === 'ready'}
          loadError={savedBuildsError}
          activeSlotNo={activeBuild?.slot_no ?? null}
          reservedSlotNo={pendingSlotNo}
          onRetryLoad={() => void loadSavedBuilds()}
          onSave={handleSaveBuild}
          onClose={() => setIsSaveModalOpen(false)}
        />
      )}

      {/* Upgrade Advisor Modal (UC3) */}
      <UpgradeAdvisorModal
        isOpen={isUpgradeModalOpen}
        currentItems={selectedItems}
        onApplyOption={handleApplyUpgradeOption}
        onAddOptionToCart={handleAddUpgradeOptionToCart}
        onStartFreshBuild={() => {
          setIsUpgradeModalOpen(false);
          setIsClearModalOpen(true);
        }}
        onClose={() => setIsUpgradeModalOpen(false)}
      />
    </div>
  );
};
