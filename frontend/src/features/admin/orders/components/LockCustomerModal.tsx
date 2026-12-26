import React, { useEffect, useState } from 'react';
import { Lock, Loader2, AlertCircle } from 'lucide-react';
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
import { validateLockReason } from '../utils/orderValidation';

const FIELDS = ['reason'] as const;

interface LockCustomerModalProps {
  customer: { user_id: string; name: string; email: string } | null;
  onClose: () => void;
  onConfirm: (reason?: string) => Promise<void>;
}

export const LockCustomerModal: React.FC<LockCustomerModalProps> = ({
  customer,
  onClose,
  onConfirm,
}) => {
  const [reason, setReason] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const { errorOf, fieldProps, revealAll, showServerErrors, clearServerError, reset } =
    useFieldErrors<'reason'>({
      reason: validateLockReason(reason),
    });

  useEffect(() => {
    setReason('');
    setSubmitError(null);
    reset();
  }, [customer?.user_id]);

  if (!customer) return null;

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setSubmitError(null);
    if (revealAll(e.currentTarget, FIELDS)) return;

    setIsSubmitting(true);
    try {
      await onConfirm(reason.trim() || undefined);
    } catch (err) {
      if (!showServerErrors(err, e.currentTarget, FIELDS)) {
        setSubmitError(extractErrorMessage(err, 'Không thể khóa tài khoản khách hàng'));
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <BuilderDialog
      testId="lock-customer-modal"
      title="Khóa tài khoản"
      icon={<Lock className="w-5 h-5 text-smart-red" />}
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
            form="lock-customer-form"
            disabled={isSubmitting}
            onMouseDown={keepFocus}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-smart-red hover:bg-red-700 text-white text-xs font-extrabold transition shadow-sm disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {isSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            <span>Xác nhận khóa</span>
          </button>
        </>
      }
    >
      <form
        id="lock-customer-form"
        noValidate
        onSubmit={(e) => void handleSubmit(e)}
        className="space-y-3"
      >
        <p className="text-sm text-ink-primary">
          Tài khoản <strong>{customer.name}</strong> ({customer.email}) sẽ bị đăng xuất khỏi mọi thiết bị và không thể đăng nhập.
        </p>

        {submitError && (
          <div
            role="alert"
            className="flex items-start gap-2 p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-semibold"
          >
            <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
            <span>{submitError}</span>
          </div>
        )}

        <div className="space-y-1">
          <label
            htmlFor="lock-customer-reason"
            className="block text-xs font-bold text-slate-700"
          >
            Lý do khóa (gửi cho khách hàng)
          </label>
          <textarea
            id="lock-customer-reason"
            rows={3}
            value={reason}
            onChange={(e) => {
              setReason(e.target.value);
              clearServerError('reason');
            }}
            {...fieldProps('reason')}
            placeholder="Để trống nếu không muốn gửi lý do"
            className={`w-full px-3 py-2 text-sm border border-slate-200 rounded-xl focus:border-smart-blue focus:outline-none resize-none ${INVALID_INPUT_CLASS}`}
          />
          <FieldError field="reason" message={errorOf('reason')} />
        </div>
      </form>
    </BuilderDialog>
  );
};
