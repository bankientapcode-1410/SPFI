import React, { useEffect, useState } from 'react';
import { CheckCircle2, Truck, PackageCheck, Loader2, AlertCircle } from 'lucide-react';
import {
  BuilderDialog,
  DIALOG_PRIMARY_BUTTON,
  DIALOG_SECONDARY_BUTTON,
} from '@/features/pc-builder/components/BuilderDialog';
import { FieldError } from '@/components/FieldError';
import {
  INVALID_INPUT_CLASS,
  keepFocus,
  useFieldErrors,
} from '@/hooks/useFieldErrors';
import { extractErrorMessage } from '@/services/authService';
import type {
  AdminOrderSummary,
  UpdateOrderStatusPayload,
} from '../types/adminOrder.types';
import type { OrderStatus } from '@/features/checkout/types/checkout.types';
import {
  validateShippingCarrier,
  validateTrackingCode,
  validateTransitionNote,
} from '../utils/orderValidation';

type ForwardStatus = Exclude<OrderStatus, 'PENDING' | 'CANCELLED'>;
type FieldName = 'shipping_carrier' | 'tracking_code' | 'note';

interface OrderTransitionModalProps {
  order: Pick<AdminOrderSummary, 'order_id' | 'order_code' | 'payment_status'> | null;
  targetStatus: ForwardStatus | null;
  onClose: () => void;
  onConfirm: (payload: UpdateOrderStatusPayload) => Promise<void>;
}

const TRANSITION_META: Record<
  ForwardStatus,
  { title: string; confirmLabel: string; Icon: React.FC<{ className?: string }> }
> = {
  CONFIRMED: {
    title: 'Xác nhận đơn hàng',
    confirmLabel: 'Xác nhận đơn',
    Icon: CheckCircle2,
  },
  SHIPPING: {
    title: 'Bàn giao vận chuyển',
    confirmLabel: 'Chuyển sang đang giao',
    Icon: Truck,
  },
  DELIVERED: {
    title: 'Xác nhận giao thành công',
    confirmLabel: 'Hoàn tất giao hàng',
    Icon: PackageCheck,
  },
};

export const OrderTransitionModal: React.FC<OrderTransitionModalProps> = ({
  order,
  targetStatus,
  onClose,
  onConfirm,
}) => {
  const [shippingCarrier, setShippingCarrier] = useState('');
  const [trackingCode, setTrackingCode] = useState('');
  const [note, setNote] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const isShipping = targetStatus === 'SHIPPING';
  const fields: readonly FieldName[] = isShipping
    ? ['shipping_carrier', 'tracking_code', 'note']
    : ['note'];

  const { errorOf, fieldProps, revealAll, showServerErrors, clearServerError, reset } =
    useFieldErrors<FieldName>({
      shipping_carrier: validateShippingCarrier(shippingCarrier),
      tracking_code: validateTrackingCode(trackingCode),
      note: validateTransitionNote(note),
    });

  useEffect(() => {
    setShippingCarrier('');
    setTrackingCode('');
    setNote('');
    setSubmitError(null);
    reset();
  }, [order?.order_id, targetStatus]);

  if (!order || !targetStatus) return null;

  const meta = TRANSITION_META[targetStatus];
  const Icon = meta.Icon;

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setSubmitError(null);
    if (revealAll(e.currentTarget, fields)) return;

    const payload: UpdateOrderStatusPayload = { status: targetStatus };
    if (isShipping && shippingCarrier.trim()) {
      payload.shipping_carrier = shippingCarrier.trim();
    }
    if (isShipping && trackingCode.trim()) {
      payload.tracking_code = trackingCode.trim();
    }
    if (note.trim()) {
      payload.note = note.trim();
    }

    setIsSubmitting(true);
    try {
      await onConfirm(payload);
    } catch (err) {
      if (!showServerErrors(err, e.currentTarget, fields)) {
        setSubmitError(extractErrorMessage(err, 'Không thể cập nhật trạng thái đơn hàng'));
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <BuilderDialog
      testId="order-transition-modal"
      title={meta.title}
      icon={<Icon className="w-5 h-5" />}
      onClose={onClose}
      isBusy={isSubmitting}
      footer={
        <>
          <button
            type="button"
            disabled={isSubmitting}
            onMouseDown={keepFocus}
            onClick={onClose}
            className={DIALOG_SECONDARY_BUTTON}
          >
            Hủy bỏ
          </button>
          <button
            type="submit"
            form="order-transition-form"
            disabled={isSubmitting}
            onMouseDown={keepFocus}
            className={DIALOG_PRIMARY_BUTTON}
          >
            {isSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            <span>{meta.confirmLabel}</span>
          </button>
        </>
      }
    >
      <form
        id="order-transition-form"
        noValidate
        onSubmit={(e) => void handleSubmit(e)}
        className="space-y-3"
      >
        <p className="text-sm text-ink-primary">
          Đơn hàng: <strong className="font-mono">#{order.order_code}</strong>
        </p>

        {targetStatus === 'DELIVERED' && order.payment_status === 'UNPAID' && (
          <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-medium">
            Đơn hàng đang chưa thanh toán. Khi hoàn tất giao hàng, trạng thái thanh toán sẽ được ghi nhận là <strong>Đã thanh toán</strong>.
          </div>
        )}

        {submitError && (
          <div
            role="alert"
            className="flex items-start gap-2 p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-semibold"
          >
            <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
            <span>{submitError}</span>
          </div>
        )}

        {isShipping && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label
                htmlFor="transition-shipping-carrier"
                className="block text-xs font-bold text-slate-700"
              >
                Đơn vị vận chuyển
              </label>
              <input
                id="transition-shipping-carrier"
                type="text"
                value={shippingCarrier}
                onChange={(e) => {
                  setShippingCarrier(e.target.value);
                  clearServerError('shipping_carrier');
                }}
                {...fieldProps('shipping_carrier')}
                placeholder="VD: GHN, GHTK"
                className={`w-full px-3 py-2 text-sm border border-slate-200 rounded-xl focus:border-smart-blue focus:outline-none ${INVALID_INPUT_CLASS}`}
              />
              <FieldError field="shipping_carrier" message={errorOf('shipping_carrier')} />
            </div>

            <div className="space-y-1">
              <label
                htmlFor="transition-tracking-code"
                className="block text-xs font-bold text-slate-700"
              >
                Mã vận đơn
              </label>
              <input
                id="transition-tracking-code"
                type="text"
                value={trackingCode}
                onChange={(e) => {
                  setTrackingCode(e.target.value);
                  clearServerError('tracking_code');
                }}
                {...fieldProps('tracking_code')}
                placeholder="VD: GHN123456"
                className={`w-full px-3 py-2 text-sm border border-slate-200 rounded-xl focus:border-smart-blue focus:outline-none ${INVALID_INPUT_CLASS}`}
              />
              <FieldError field="tracking_code" message={errorOf('tracking_code')} />
            </div>
          </div>
        )}

        <div className="space-y-1">
          <label
            htmlFor="transition-note"
            className="block text-xs font-bold text-slate-700"
          >
            Ghi chú (tùy chọn)
          </label>
          <textarea
            id="transition-note"
            rows={2}
            value={note}
            onChange={(e) => {
              setNote(e.target.value);
              clearServerError('note');
            }}
            {...fieldProps('note')}
            placeholder="Nhập ghi chú cập nhật..."
            className={`w-full px-3 py-2 text-sm border border-slate-200 rounded-xl focus:border-smart-blue focus:outline-none resize-none ${INVALID_INPUT_CLASS}`}
          />
          <FieldError field="note" message={errorOf('note')} />
        </div>
      </form>
    </BuilderDialog>
  );
};
