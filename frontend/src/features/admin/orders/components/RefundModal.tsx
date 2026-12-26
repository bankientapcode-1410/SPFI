import React, { useEffect, useState } from 'react';
import { RotateCcw, CheckSquare, Loader2, AlertCircle, AlertTriangle } from 'lucide-react';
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
import { formatOrderVnd } from '@/utils/orderLabels';
import type { AdminPaymentTransaction } from '../types/adminOrder.types';
import { validateManualRefundReference } from '../utils/orderValidation';

export type RefundModalMode = 'request' | 'manual';

const MANUAL_FIELDS = ['reference'] as const;

interface RefundModalProps {
  transaction: AdminPaymentTransaction | null;
  mode: RefundModalMode | null;
  onClose: () => void;
  onRequestRefund: (acknowledgeUnknown: boolean) => Promise<void>;
  onMarkManual: (reference: string) => Promise<void>;
}

export const RefundModal: React.FC<RefundModalProps> = ({
  transaction,
  mode,
  onClose,
  onRequestRefund,
  onMarkManual,
}) => {
  const [acknowledgeUnknown, setAcknowledgeUnknown] = useState(false);
  const [reference, setReference] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const { errorOf, fieldProps, revealAll, showServerErrors, clearServerError, reset } =
    useFieldErrors<'reference'>({
      reference: validateManualRefundReference(reference),
    });

  useEffect(() => {
    setAcknowledgeUnknown(false);
    setReference('');
    setSubmitError(null);
    reset();
  }, [transaction?.transaction_id, mode]);

  if (!transaction || !mode) return null;

  const isUnknownRetry = mode === 'request' && transaction.refund?.status === 'UNKNOWN';
  const isRetry = mode === 'request' && Boolean(transaction.refund);

  const handleRequestSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isUnknownRetry && !acknowledgeUnknown) return;
    setSubmitError(null);
    setIsSubmitting(true);
    try {
      await onRequestRefund(isUnknownRetry ? acknowledgeUnknown : false);
    } catch (err) {
      setSubmitError(extractErrorMessage(err, 'Không thể gửi yêu cầu hoàn tiền'));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleManualSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setSubmitError(null);
    if (revealAll(e.currentTarget, MANUAL_FIELDS)) return;
    setIsSubmitting(true);
    try {
      await onMarkManual(reference.trim());
    } catch (err) {
      if (!showServerErrors(err, e.currentTarget, MANUAL_FIELDS)) {
        setSubmitError(extractErrorMessage(err, 'Không thể ghi nhận hoàn tiền thủ công'));
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const title =
    mode === 'manual'
      ? 'Đã hoàn thủ công'
      : isRetry
      ? 'Gửi lại yêu cầu hoàn tiền'
      : 'Hoàn tiền qua VNPAY';

  return (
    <BuilderDialog
      testId="refund-modal"
      title={title}
      icon={
        mode === 'manual' ? (
          <CheckSquare className="w-5 h-5" />
        ) : (
          <RotateCcw className="w-5 h-5" />
        )
      }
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
            form="refund-modal-form"
            disabled={isSubmitting || (isUnknownRetry && !acknowledgeUnknown)}
            onMouseDown={keepFocus}
            className={DIALOG_PRIMARY_BUTTON}
          >
            {isSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            <span>
              {mode === 'manual' ? 'Xác nhận đã hoàn' : isRetry ? 'Gửi lại' : 'Gửi yêu cầu hoàn tiền'}
            </span>
          </button>
        </>
      }
    >
      <form
        id="refund-modal-form"
        noValidate
        onSubmit={(e) =>
          void (mode === 'manual' ? handleManualSubmit(e) : handleRequestSubmit(e))
        }
        className="space-y-3"
      >
        <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-1">
          <div>
            Mã tham chiếu: <strong className="font-mono">{transaction.vnp_txn_ref}</strong>
          </div>
          <div>
            Số tiền hoàn:{' '}
            <strong className="font-mono text-smart-red text-sm">
              {formatOrderVnd(transaction.amount)}
            </strong>
          </div>
        </div>

        {submitError && (
          <div
            role="alert"
            className="flex items-start gap-2 p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-semibold"
          >
            <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
            <span>{submitError}</span>
          </div>
        )}

        {mode === 'request' && isUnknownRetry && (
          <div className="space-y-2">
            <div className="flex items-start gap-2 p-3 rounded-xl bg-amber-50 border border-amber-300 text-amber-900 text-xs">
              <AlertTriangle className="w-4 h-4 text-amber-600 flex-shrink-0 mt-0.5" />
              <span>
                Chưa rõ kết quả lần hoàn tiền trước. Gửi lại có thể gây hoàn tiền hai lần nếu giao dịch đã được xử lý trên VNPAY.
              </span>
            </div>
            <label className="flex items-start gap-2 text-xs text-ink-primary font-medium cursor-pointer">
              <input
                type="checkbox"
                checked={acknowledgeUnknown}
                onChange={(e) => setAcknowledgeUnknown(e.target.checked)}
                className="mt-0.5 rounded border-slate-300 text-smart-blue focus:ring-smart-blue"
              />
              <span>
                Tôi đã kiểm tra trên trang quản trị VNPAY và khoản này chưa được hoàn
              </span>
            </label>
          </div>
        )}

        {mode === 'manual' && (
          <div className="space-y-1">
            <label
              htmlFor="manual-refund-reference"
              className="block text-xs font-bold text-slate-700"
            >
              Mã giao dịch hoàn tiền *
            </label>
            <input
              id="manual-refund-reference"
              type="text"
              value={reference}
              onChange={(e) => {
                setReference(e.target.value);
                clearServerError('reference');
              }}
              {...fieldProps('reference')}
              placeholder="VD: 14226112"
              className={`w-full px-3 py-2 text-sm border border-slate-200 rounded-xl focus:border-smart-blue focus:outline-none ${INVALID_INPUT_CLASS}`}
            />
            <FieldError field="reference" message={errorOf('reference')} />
          </div>
        )}
      </form>
    </BuilderDialog>
  );
};
