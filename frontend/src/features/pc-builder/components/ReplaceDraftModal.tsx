import React from 'react';
import { ArrowLeftRight, Save } from 'lucide-react';
import {
  BuilderDialog,
  DIALOG_PRIMARY_BUTTON,
  DIALOG_SECONDARY_BUTTON,
} from './BuilderDialog';

export interface ReplaceDraftModalProps {
  /** Tên nguồn sắp mở, ví dụ: bản lưu “PC Gaming”. */
  sourceLabel: string;
  onSaveFirst: () => void;
  onReplace: () => void;
  onCancel: () => void;
}

export const ReplaceDraftModal: React.FC<ReplaceDraftModalProps> = ({
  sourceLabel,
  onSaveFirst,
  onReplace,
  onCancel,
}) => (
  <BuilderDialog
    testId="replace-draft-modal"
    title="Cấu hình hiện tại chưa được lưu"
    icon={<ArrowLeftRight className="w-5 h-5" />}
    onClose={onCancel}
    footer={
      <>
        <button
          type="button"
          data-testid="replace-draft-cancel-btn"
          onClick={onCancel}
          className={DIALOG_SECONDARY_BUTTON}
        >
          Hủy
        </button>
        <button
          type="button"
          data-testid="replace-draft-now-btn"
          onClick={onReplace}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white hover:bg-red-50 text-smart-red border border-red-200 text-xs font-bold transition"
        >
          Thay luôn, không lưu
        </button>
        <button
          type="button"
          data-testid="replace-draft-save-btn"
          onClick={onSaveFirst}
          className={DIALOG_PRIMARY_BUTTON}
        >
          <Save className="w-3.5 h-3.5" />
          <span>Lưu rồi thay</span>
        </button>
      </>
    }
  >
    <p>
      Mở <strong className="text-smart-navy">{sourceLabel}</strong> sẽ thay toàn
      bộ linh kiện bạn đang chọn. Bạn có muốn lưu cấu hình hiện tại trước không?
    </p>
  </BuilderDialog>
);
