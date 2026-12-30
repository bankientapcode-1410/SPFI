import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Loader2,
} from 'lucide-react';
import type {
  AdminOrderDetail,
  AdminOrderFilterCriteria,
  AdminOrderStats,
  AdminOrderSummary,
  AdminPaymentTransaction,
  UpdateOrderStatusPayload,
} from '../types/adminOrder.types';
import type { OrderStatus } from '@/features/checkout/types/checkout.types';
import { orderAdminService } from '@/services/orderAdminService';
import { extractErrorMessage } from '@/services/authService';
import { isCanceledError } from '@/services/mockAuthDb';
import { LoadErrorNotice } from '@/components/LoadErrorNotice';
import { OrderFilterBar } from '../components/OrderFilterBar';
import { OrderTable } from '../components/OrderTable';
import { OrderDetailDrawer } from '../components/OrderDetailDrawer';
import { OrderTransitionModal } from '../components/OrderTransitionModal';
import { OrderCancelModal } from '../components/OrderCancelModal';
import { LockCustomerModal } from '../components/LockCustomerModal';
import { RefundModal, type RefundModalMode } from '../components/RefundModal';

type ForwardStatus = Exclude<OrderStatus, 'PENDING' | 'CANCELLED'>;

const BASE_CRITERIA: AdminOrderFilterCriteria = {
  search: '',
  status: '',
  payment_status: '',
  payment_method: '',
  user_id: '',
  refund_attention: false,
  from_date: '',
  to_date: '',
  sort: 'newest',
  page: 0,
  size: 20,
};

const KPI_CARDS: Array<{
  key: string;
  label: string;
  status: OrderStatus | '';
  field: keyof AdminOrderStats;
  valueClass: string;
}> = [
  { key: 'total', label: 'Tổng đơn hàng', status: '', field: 'total_orders', valueClass: 'text-ink-primary' },
  { key: 'pending', label: 'Chờ xác nhận', status: 'PENDING', field: 'pending_count', valueClass: 'text-amber-600' },
  { key: 'confirmed', label: 'Đã xác nhận', status: 'CONFIRMED', field: 'confirmed_count', valueClass: 'text-smart-blue' },
  { key: 'shipping', label: 'Đang giao hàng', status: 'SHIPPING', field: 'shipping_count', valueClass: 'text-indigo-600' },
  { key: 'delivered', label: 'Giao thành công', status: 'DELIVERED', field: 'delivered_count', valueClass: 'text-[#16A34A]' },
  { key: 'cancelled', label: 'Đã hủy', status: 'CANCELLED', field: 'cancelled_count', valueClass: 'text-smart-red' },
];

/** Bộ lọc trên URL (liên kết từ Dashboard). Giá trị sai thì coi như không có. */
function readUrlFilters(params: URLSearchParams) {
  const readDate = (key: 'from_date' | 'to_date') => {
    const value = params.get(key) || '';
    const isValid = /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value));
    return isValid ? value : '';
  };
  const status = KPI_CARDS.find((card) => card.status === params.get('status'))?.status ?? '';
  const from = readDate('from_date');
  const to = readDate('to_date');
  return from && to && from > to
    ? { status, from_date: '', to_date: '' }
    : { status, from_date: from, to_date: to };
}

function isConflictError(err: unknown): boolean {
  return (err as { response?: { status?: number } })?.response?.status === 409;
}

export const AdminOrderListPage: React.FC = () => {
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const urlUserId = searchParams.get('user_id') || '';
  const {
    status: urlStatus,
    from_date: urlFromDate,
    to_date: urlToDate,
  } = readUrlFilters(searchParams);
  const stateUserName =
    (location.state as { userName?: string } | null)?.userName || null;

  const [criteria, setCriteria] = useState<AdminOrderFilterCriteria>(() => ({
    ...BASE_CRITERIA,
    ...readUrlFilters(searchParams),
    user_id: urlUserId,
  }));
  const [searchInput, setSearchInput] = useState('');
  const [filteredUserName, setFilteredUserName] = useState<string | null>(
    urlUserId ? stateUserName : null
  );

  const [orders, setOrders] = useState<AdminOrderSummary[]>([]);
  const [page, setPage] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [totalElements, setTotalElements] = useState(0);
  const [isLoadingList, setIsLoadingList] = useState(false);
  const [listError, setListError] = useState<string | null>(null);

  const [stats, setStats] = useState<AdminOrderStats | null>(null);
  const [statsError, setStatsError] = useState(false);

  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [detail, setDetail] = useState<AdminOrderDetail | null>(null);
  const [isLoadingDetail, setIsLoadingDetail] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);

  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);
  const [transitionTarget, setTransitionTarget] = useState<{
    order: AdminOrderSummary;
    targetStatus: ForwardStatus;
  } | null>(null);
  const [cancelTarget, setCancelTarget] = useState<AdminOrderSummary | null>(null);
  const [refundTarget, setRefundTarget] = useState<{
    transaction: AdminPaymentTransaction;
    mode: RefundModalMode;
  } | null>(null);
  const [lockTarget, setLockTarget] = useState<{
    user_id: string;
    name: string;
    email: string;
  } | null>(null);

  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const listRequestIdRef = useRef(0);
  const detailRequestIdRef = useRef(0);

  useEffect(() => {
    setCriteria((prev) =>
      prev.user_id === urlUserId ? prev : { ...prev, user_id: urlUserId, page: 0 }
    );
    setFilteredUserName(urlUserId ? stateUserName : null);
  }, [urlUserId, stateUserName]);

  useEffect(() => {
    setCriteria((prev) =>
      prev.status === urlStatus && prev.from_date === urlFromDate && prev.to_date === urlToDate
        ? prev
        : { ...prev, status: urlStatus, from_date: urlFromDate, to_date: urlToDate, page: 0 }
    );
  }, [urlStatus, urlFromDate, urlToDate]);

  useEffect(() => {
    if (searchInput === (criteria.search || '')) return;
    const timer = window.setTimeout(() => {
      setCriteria((prev) => ({ ...prev, search: searchInput, page: 0 }));
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchInput, criteria.search]);

  const fetchStats = useCallback(async () => {
    try {
      const res = await orderAdminService.getOrderStats();
      if (res.success && res.data) {
        setStats(res.data);
        setStatsError(false);
      }
    } catch {
      setStatsError(true);
    }
  }, []);

  const fetchOrders = useCallback(async () => {
    const requestId = ++listRequestIdRef.current;
    setIsLoadingList(true);
    setListError(null);
    try {
      const res = await orderAdminService.getOrders(criteria);
      if (requestId !== listRequestIdRef.current) return;
      if (res.success && res.data) {
        setOrders(res.data.content || []);
        setPage(res.data.page ?? 0);
        setTotalPages(res.data.total_pages ?? 1);
        setTotalElements(res.data.total_elements ?? 0);
      }
    } catch (err) {
      if (isCanceledError(err) || requestId !== listRequestIdRef.current) return;
      setListError(extractErrorMessage(err, 'Không thể tải danh sách đơn hàng'));
    } finally {
      if (requestId === listRequestIdRef.current) {
        setIsLoadingList(false);
      }
    }
  }, [criteria]);

  const fetchOrderDetail = useCallback(async (orderId: string) => {
    const requestId = ++detailRequestIdRef.current;
    setIsLoadingDetail(true);
    setDetailError(null);
    try {
      const res = await orderAdminService.getOrderDetail(orderId);
      if (requestId !== detailRequestIdRef.current) return;
      if (res.success && res.data) {
        setDetail(res.data);
      }
    } catch (err) {
      if (isCanceledError(err) || requestId !== detailRequestIdRef.current) return;
      setDetailError(extractErrorMessage(err, 'Không thể tải chi tiết đơn hàng'));
    } finally {
      if (requestId === detailRequestIdRef.current) {
        setIsLoadingDetail(false);
      }
    }
  }, []);

  useEffect(() => {
    void fetchOrders();
  }, [fetchOrders]);

  useEffect(() => {
    void fetchStats();
  }, [fetchStats]);

  const notify = useCallback((type: 'success' | 'error', text: string) => {
    setFeedback({ type, text });
  }, []);

  const refreshAll = useCallback(
    async (orderIdToReload?: string | null) => {
      await Promise.all([
        fetchOrders(),
        fetchStats(),
        orderIdToReload ? fetchOrderDetail(orderIdToReload) : Promise.resolve(),
      ]);
    },
    [fetchOrders, fetchStats, fetchOrderDetail]
  );

  const handleOpenDetail = useCallback(
    (orderId: string) => {
      setSelectedOrderId(orderId);
      setDetail(null);
      void fetchOrderDetail(orderId);
    },
    [fetchOrderDetail]
  );

  const handleCloseDetail = useCallback(() => {
    detailRequestIdRef.current += 1;
    setSelectedOrderId(null);
    setDetail(null);
    setDetailError(null);
  }, []);

  const handleDetailUpdated = useCallback((updated: AdminOrderDetail) => {
    setDetail(updated);
  }, []);

  const handleClearUserFilter = () => {
    setFilteredUserName(null);
    setCriteria((prev) => ({ ...prev, user_id: '', page: 0 }));
    const next = new URLSearchParams(searchParams);
    next.delete('user_id');
    setSearchParams(next, { replace: true });
  };

  const clearUrlFilters = (keys: readonly string[]) => {
    if (!keys.some((key) => searchParams.has(key))) return;
    const next = new URLSearchParams(searchParams);
    keys.forEach((key) => next.delete(key));
    setSearchParams(next, { replace: true });
  };

  /** Số trên dải báo tính mọi đơn, nên bỏ lọc trạng thái và ngày để không sót đơn nào. */
  const handleShowRefundAttention = () => {
    setCriteria((prev) => ({
      ...prev,
      refund_attention: true,
      status: '',
      from_date: '',
      to_date: '',
      page: 0,
    }));
    clearUrlFilters(['status', 'from_date', 'to_date']);
  };

  const handleResetFilters = () => {
    setSearchInput('');
    setFilteredUserName(null);
    setCriteria({ ...BASE_CRITERIA });
    clearUrlFilters(['user_id', 'status', 'from_date', 'to_date']);
  };

  const handleTransitionConfirm = async (payload: UpdateOrderStatusPayload) => {
    if (!transitionTarget) return;
    const orderId = transitionTarget.order.order_id;
    setBusyOrderId(orderId);
    setFeedback(null);
    try {
      const res = await orderAdminService.updateOrderStatus(orderId, payload);
      setTransitionTarget(null);
      if (selectedOrderId === orderId && res.data) {
        setDetail(res.data);
      }
      notify('success', `Đã cập nhật trạng thái đơn #${transitionTarget.order.order_code}`);
      await refreshAll(null);
    } catch (err) {
      if (isConflictError(err)) {
        const msg = extractErrorMessage(err, 'Đơn hàng vừa được cập nhật bởi thao tác khác');
        setTransitionTarget(null);
        notify('error', msg);
        await refreshAll(selectedOrderId);
        return;
      }
      throw err;
    } finally {
      setBusyOrderId(null);
    }
  };

  const handleCancelConfirm = async (cancelReason: string) => {
    if (!cancelTarget) return;
    const orderId = cancelTarget.order_id;
    setBusyOrderId(orderId);
    setFeedback(null);
    try {
      const res = await orderAdminService.cancelOrder(orderId, {
        cancel_reason: cancelReason,
      });
      setCancelTarget(null);
      if (selectedOrderId === orderId && res.data) {
        setDetail(res.data);
      }
      notify('success', `Đã hủy đơn hàng #${cancelTarget.order_code}`);
      await refreshAll(null);
    } catch (err) {
      if (isConflictError(err)) {
        const msg = extractErrorMessage(err, 'Không thể hủy đơn hàng');
        setCancelTarget(null);
        notify('error', msg);
        await refreshAll(selectedOrderId);
        return;
      }
      throw err;
    } finally {
      setBusyOrderId(null);
    }
  };

  const handleRequestRefund = async (acknowledgeUnknown: boolean) => {
    if (!detail || !refundTarget) return;
    try {
      const res = await orderAdminService.requestRefund(
        detail.order_id,
        refundTarget.transaction.transaction_id,
        acknowledgeUnknown
      );
      setRefundTarget(null);
      if (res.data) setDetail(res.data);
      notify('success', 'Đã gửi yêu cầu hoàn tiền');
      await refreshAll(null);
    } catch (err) {
      if (isConflictError(err)) {
        const msg = extractErrorMessage(err, 'Không thể gửi yêu cầu hoàn tiền');
        setRefundTarget(null);
        notify('error', msg);
        await refreshAll(detail.order_id);
        return;
      }
      throw err;
    }
  };

  const handleMarkRefundManual = async (reference: string) => {
    if (!detail || !refundTarget) return;
    try {
      const res = await orderAdminService.markRefundManual(
        detail.order_id,
        refundTarget.transaction.transaction_id,
        reference
      );
      setRefundTarget(null);
      if (res.data) setDetail(res.data);
      notify('success', 'Đã ghi nhận hoàn tiền thủ công');
      await refreshAll(null);
    } catch (err) {
      if (isConflictError(err)) {
        const msg = extractErrorMessage(err, 'Không thể ghi nhận hoàn tiền thủ công');
        setRefundTarget(null);
        notify('error', msg);
        await refreshAll(detail.order_id);
        return;
      }
      throw err;
    }
  };

  const handleLockCustomer = async (reason?: string) => {
    if (!lockTarget) return;
    const res = await orderAdminService.lockCustomer(lockTarget.user_id, reason);
    setLockTarget(null);
    if (res.success && res.data) {
      notify('success', `Đã khóa tài khoản ${lockTarget.email}`);
      if (selectedOrderId) {
        await fetchOrderDetail(selectedOrderId);
      }
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 py-8 space-y-6">
      <h1 className="text-2xl font-medium tracking-[-0.015em] text-ink-primary">
        Quản lý đơn hàng
      </h1>

      {/* 6 KPI Stat Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {KPI_CARDS.map((card) => {
          const isActive = (criteria.status || '') === card.status;
          const value = statsError || !stats ? '—' : stats[card.field];
          return (
            <button
              key={card.key}
              type="button"
              data-testid={`kpi-card-${card.key}`}
              onClick={() => setCriteria((prev) => ({ ...prev, status: card.status, page: 0 }))}
              className={`text-left bg-white rounded-xl border p-4 shadow-ink-xs transition-colors duration-150 ease-smooth ${
                isActive
                  ? 'border-smart-blue ring-1 ring-smart-blue/30'
                  : 'border-slate-900/[0.08] hover:border-slate-300'
              }`}
            >
              <span className="text-xs text-ink-muted block">{card.label}</span>
              <p
                className={`text-[26px] leading-tight font-medium font-mono tabular-nums mt-1 ${card.valueClass}`}
              >
                {value}
              </p>
            </button>
          );
        })}
      </div>

      {/* Refund Attention Banner */}
      {stats && stats.refund_attention_count > 0 && (
        <button
          type="button"
          data-testid="refund-attention-banner"
          onClick={handleShowRefundAttention}
          className="w-full flex items-center justify-between gap-3 px-4 py-3 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-300 text-amber-900 text-xs sm:text-sm font-semibold transition text-left"
        >
          <span className="inline-flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-600 flex-shrink-0" />
            <span>Có {stats.refund_attention_count} đơn cần xử lý hoàn tiền</span>
          </span>
          <span className="text-xs underline">Xem ngay</span>
        </button>
      )}

      {/* Feedback Banner */}
      {feedback && (
        <div
          role={feedback.type === 'error' ? 'alert' : 'status'}
          className={`flex items-start gap-2.5 p-3.5 rounded-xl border text-xs font-semibold ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
              : 'bg-red-50 border-red-200 text-red-700'
          }`}
        >
          {feedback.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 flex-shrink-0 mt-0.5" />
          ) : (
            <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      <OrderFilterBar
        searchInput={searchInput}
        onSearchInputChange={setSearchInput}
        criteria={criteria}
        filteredUserName={filteredUserName}
        onChange={(updates) => setCriteria((prev) => ({ ...prev, ...updates }))}
        onClearUserFilter={handleClearUserFilter}
        onReset={handleResetFilters}
      />

      {isLoadingList ? (
        <div className="bg-white rounded-xl border border-slate-900/[0.08] p-12 text-center text-ink-muted flex items-center justify-center gap-2 text-sm shadow-ink-xs">
          <Loader2 className="w-5 h-5 animate-spin text-smart-blue" />
          <span>Đang tải danh sách đơn hàng...</span>
        </div>
      ) : listError ? (
        <LoadErrorNotice
          variant="card"
          message={listError}
          onRetry={() => void fetchOrders()}
        />
      ) : (
        <OrderTable
          orders={orders}
          page={page}
          totalPages={totalPages}
          totalElements={totalElements}
          busyOrderId={busyOrderId}
          onViewDetail={handleOpenDetail}
          onRequestTransition={(order, targetStatus) =>
            setTransitionTarget({ order, targetStatus })
          }
          onRequestCancel={(order) => setCancelTarget(order)}
          onPageChange={(nextPage) => setCriteria((prev) => ({ ...prev, page: nextPage }))}
        />
      )}

      <OrderDetailDrawer
        orderId={selectedOrderId}
        detail={detail}
        isLoading={isLoadingDetail}
        loadError={detailError}
        onRetryLoad={() => {
          if (selectedOrderId) void fetchOrderDetail(selectedOrderId);
        }}
        onClose={handleCloseDetail}
        onDetailUpdated={handleDetailUpdated}
        onRequestTransition={(order, targetStatus) =>
          setTransitionTarget({ order, targetStatus })
        }
        onRequestCancel={(order) => setCancelTarget(order)}
        onRequestRefundAction={(transaction, mode) =>
          setRefundTarget({ transaction, mode })
        }
        onRequestLockCustomer={(customer) => setLockTarget(customer)}
        onNotify={notify}
      />

      <OrderTransitionModal
        order={transitionTarget?.order ?? null}
        targetStatus={transitionTarget?.targetStatus ?? null}
        onClose={() => setTransitionTarget(null)}
        onConfirm={handleTransitionConfirm}
      />

      <OrderCancelModal
        order={cancelTarget}
        onClose={() => setCancelTarget(null)}
        onConfirm={handleCancelConfirm}
      />

      <RefundModal
        transaction={refundTarget?.transaction ?? null}
        mode={refundTarget?.mode ?? null}
        onClose={() => setRefundTarget(null)}
        onRequestRefund={handleRequestRefund}
        onMarkManual={handleMarkRefundManual}
      />

      <LockCustomerModal
        customer={lockTarget}
        onClose={() => setLockTarget(null)}
        onConfirm={handleLockCustomer}
      />
    </div>
  );
};
