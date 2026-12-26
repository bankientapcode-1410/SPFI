import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import { RetryNotice } from '@/features/ai-chat/components/RetryNotice';

export interface LoadErrorNoticeProps {
  message: string;
  onRetry?: () => void;
  variant: 'card' | 'inline';
  actionLabel?: string;
}

export const LoadErrorNotice: React.FC<LoadErrorNoticeProps> = ({
  message,
  onRetry,
  variant,
  actionLabel = 'Thử lại',
}) => {
  if (variant === 'inline') {
    return <RetryNotice role="alert" message={message} onRetry={onRetry} />;
  }

  return (
    <div
      role="alert"
      className="bg-white rounded-2xl border border-slate-200 p-8 md:p-10 text-center space-y-4 shadow-sm"
    >
      <div className="w-14 h-14 bg-red-50 text-smart-red rounded-2xl mx-auto flex items-center justify-center">
        <AlertTriangle className="w-7 h-7" />
      </div>
      <p className="text-sm font-semibold text-slate-700 max-w-md mx-auto">
        {message}
      </p>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-smart-blue hover:bg-blue-700 text-white font-semibold text-xs md:text-sm transition shadow-sm"
        >
          <RefreshCw className="w-4 h-4" />
          <span>{actionLabel}</span>
        </button>
      )}
    </div>
  );
};
