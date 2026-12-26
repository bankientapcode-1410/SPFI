import React, { useEffect, useState } from 'react';
import { XCircle, AlertTriangle, Loader2, AlertCircle } from 'lucide-react';
import {
  BuilderDialog,
  DIALOG_SECONDARY_BUTTON,
} from '@/features/pc-builder/components/BuilderDialog';
import { FieldError } from '@/components/FieldError';
import {
  INVALID_INPUT_CLASS,
  keepFocus,
  useFieldErrors,
} from '@/hooks/useFieldErrors';
import { extractErrorMessage } from '@/services/authService';
import { formatOrderVnd } from '@/utils/orderLabels';
import type { AdminOrderSummary } from '../types/adminOrder.types';
import { validateCancelReason } from '../utils/orderValidation';

const QUICK_CANCEL_REASONS = [
  'Khách hàng yêu cầu hủy',
  'Không giao được hàng cho người nhận',
  'Sản phẩm tạm hết hàng',
  'Không xác minh được thông tin đặt hàng',
] as const;

const FIELDS = ['cancel_reason'] as const;

interface OrderCancelModalProps {
  order: Pick<
    AdminOrderSummary,
    'order_id' | 'order_code' | 'payment_status' | 'total_amount'
  > | null;
  onClose: () => void;
  onConfirm: (cancelReason: string) => Promise<void>;
}

export const OrderCancelModal: React.FC<OrderCancelModalProps> = ({
  order,
  onClose,
  onConfirm,
}) => {
  const [cancelReason, setCancelReason] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const { errorOf, fieldProps, touch, revealAll, showServerErrors, clearServerError, reset } =
    useFieldErrors<'cancel_reason'>({
      cancel_reason: validateCancelReason(cancelReason),
    });

  useEffect(() => {
    setCancelReason('');
    setSubmitError(null);
    reset();
  }, [order?.order_id]);

  if (!order) return null;

  const isPaidOrder = order.payment_status === 'PAID' && order.total_amount > 0;

  const handleSelectChip = (reason: string) => {
    setCancelReason(reason);
    clearServerError('cancel_reason');
    touch('cancel_reason');
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setSubmitError(null);
    if (revealAll(e.currentTarget, FIELDS)) return;

    setIsSubmitting(true);
    try {
      await onConfirm(cancelReason.trim());
    } catch (err) {
      if (!showServerErrors(err, e.currentTarget, FIELDS)) {
        setSubmitError(extractErrorMessage(err, 'Không thể hủy đơn hàng'));
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <BuilderDialog
      testId="order-cancel-modal"
      title="Hủy đơn hàng"
      icon={<XCircle className="w-5 h-5 text-smart-red" />}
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
            Quay lại
          </button>
          <button
            type="submit"
            form="order-cancel-form"
            disabled={isSubmitting}
            onMouseDown={keepFocus}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-smart-red hover:bg-red-700 text-white text-xs font-extrabold transition shadow-sm disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {isSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            <span>Xác nhận hủy đơn</span>
          </button>
        </>
      }
    >
      <form
        id="order-cancel-form"
        noValidate
        onSubmit={(e) => void handleSubmit(e)}
        className="space-y-3"
      >
        <p className="text-sm text-ink-primary">
          Đơn hàng: <strong className="font-mono">#{order.order_code}</strong>
        </p>

        <ul className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-1 list-disc list-inside">
          <li>Hàng được cộng lại kho</li>
          <li>Mã giảm giá được trả lượt (nếu có)</li>
          <li>Điểm thưởng bị trừ lại (nếu có)</li>
        </ul>

        {isPaidOrder && (
          <div
            data-testid="cancel-paid-warning"
            className="flex items-start gap-2 p-3 rounded-xl bg-amber-50 border border-amber-300 text-amber-900 text-xs font-medium"
          >
            <AlertTriangle className="w-4 h-4 text-amber-600 flex-shrink-0 mt-0.5" />
            <span>
              Đơn đã thanh toán {formatOrderVnd(order.total_amount)}. Khi hủy, SmartPC sẽ gửi yêu cầu hoàn toàn bộ số tiền này cho khách qua VNPAY.
            </span>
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

        <div className="space-y-2">
          <label
            htmlFor="cancel-reason-input"
            className="block text-xs font-bold text-slate-700"
          >
            Lý do hủy (gửi cho khách hàng) *
          </label>
          <div className="flex flex-wrap gap-1.5">
            {QUICK_CANCEL_REASONS.map((reason) => (
              <button
                key={reason}
                type="button"
                onMouseDown={keepFocus}
                onClick={() => handleSelectChip(reason)}
                className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border transition ${
                  cancelReason === reason
                    ? 'bg-smart-blue text-white border-smart-blue'
                    : 'bg-white text-slate-700 border-slate-200 hover:border-smart-blue hover:text-smart-blue'
                }`}
              >
                {reason}
              </button>
            ))}
          </div>
          <textarea
            id="cancel-reason-input"
            rows={3}
            value={cancelReason}
            onChange={(e) => {
              setCancelReason(e.target.value);
              clearServerError('cancel_reason');
            }}
            {...fieldProps('cancel_reason')}
            placeholder="Nhập lý do hủy đơn (từ 5 đến 500 ký tự)"
            className={`w-full px-3 py-2 text-sm border border-slate-200 rounded-xl focus:border-smart-blue focus:outline-none resize-none ${INVALID_INPUT_CLASS}`}
          />
          <FieldError field="cancel_reason" message={errorOf('cancel_reason')} />
        </div>
      </form>
    </BuilderDialog>
  );
};
