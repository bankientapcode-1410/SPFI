import { RefreshCw } from 'lucide-react';

interface RetryNoticeProps {
  message: string;
  onRetry?: () => void;
  actionLabel?: string;
  /** `alert` cho lỗi, để trình đọc màn hình đọc ngay. */
  role?: 'alert';
}

export function RetryNotice({ message, onRetry, actionLabel = 'Thử lại', role }: RetryNoticeProps) {
  return (
    <div
      role={role}
      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-900/[0.08] bg-ink-bg px-3 py-2 text-xs text-ink-secondary"
    >
      <span>{message}</span>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex items-center gap-1 font-medium text-smart-blue hover:underline"
        >
          <RefreshCw className="w-3.5 h-3.5" strokeWidth={1.5} />
          {actionLabel}
        </button>
      )}
    </div>
  );
}
