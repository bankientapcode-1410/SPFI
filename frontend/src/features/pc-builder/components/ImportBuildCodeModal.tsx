import React, { useState } from 'react';
import { ClipboardPaste } from 'lucide-react';
import type { BuildItemInput } from '@/features/pc-builder/types/builder.types';
import {
  BUILD_CODE_ERROR_MESSAGES,
  BUILD_CODE_MAX_LENGTH,
  decodeBuildCode,
} from '@/features/pc-builder/utils/buildCode';
import {
  BuilderDialog,
  DIALOG_PRIMARY_BUTTON,
  DIALOG_SECONDARY_BUTTON,
} from './BuilderDialog';

export interface ImportBuildCodeModalProps {
  onImport: (items: BuildItemInput[]) => void;
  onClose: () => void;
}

export const ImportBuildCodeModal: React.FC<ImportBuildCodeModalProps> = ({
  onImport,
  onClose,
}) => {
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    const result = decodeBuildCode(code);
    if (result.ok) {
      onImport(result.items);
    } else {
      setError(BUILD_CODE_ERROR_MESSAGES[result.reason]);
    }
  };

  return (
    <BuilderDialog
      testId="import-code-modal"
      title="Nhập mã cấu hình"
      icon={<ClipboardPaste className="w-5 h-5" />}
      onClose={onClose}
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            className={DIALOG_SECONDARY_BUTTON}
          >
            Hủy
          </button>
          <button
            type="submit"
            form="import-build-code-form"
            data-testid="import-code-submit-btn"
            className={DIALOG_PRIMARY_BUTTON}
          >
            Mở cấu hình
          </button>
        </>
      }
    >
      <form
        id="import-build-code-form"
        noValidate
        onSubmit={handleSubmit}
        className="space-y-2"
      >
        <label
          htmlFor="import-build-code-input"
          className="block text-xs font-bold text-slate-700"
        >
          Dán mã bắt đầu bằng SPC1.
        </label>
        <textarea
          id="import-build-code-input"
          data-testid="import-code-input"
          autoFocus
          rows={5}
          maxLength={BUILD_CODE_MAX_LENGTH}
          spellCheck={false}
          autoComplete="off"
          value={code}
          onChange={(event) => {
            setCode(event.target.value);
            setError(null);
          }}
          aria-invalid={error !== null}
          aria-describedby="import-build-code-hint"
          className={`w-full rounded-xl border px-3 py-2 font-mono text-xs text-slate-800 break-all focus:outline-none focus:ring-2 focus:ring-smart-blue/40 ${
            error ? 'border-smart-red' : 'border-slate-300'
          }`}
        />
        {error ? (
          <p
            id="import-build-code-hint"
            role="alert"
            className="text-xs font-semibold text-smart-red"
          >
            {error}
          </p>
        ) : (
          <p id="import-build-code-hint" className="text-xs text-slate-500">
            Linh kiện trong mã sẽ được đưa lên cấu hình đang ráp, giá lấy theo
            hiện tại.
          </p>
        )}
      </form>
    </BuilderDialog>
  );
};
