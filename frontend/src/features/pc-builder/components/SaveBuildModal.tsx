import React, { useState } from 'react';
import { AlertTriangle, Loader2, Save } from 'lucide-react';
import { FieldError } from '@/components/FieldError';
import { INVALID_INPUT_CLASS, keepFocus, useFieldErrors } from '@/hooks/useFieldErrors';
import type { SavedBuild } from '@/features/pc-builder/types/builder.types';
import {
  MAX_SAVED_BUILDS,
  SAVED_BUILD_NAME_MAX_LENGTH,
} from '@/stores/useSavedBuildsStore';
import { formatSavedAt } from '@/features/pc-builder/utils/savedBuildFormat';
import {
  BuilderDialog,
  DIALOG_PRIMARY_BUTTON,
  DIALOG_SECONDARY_BUTTON,
} from './BuilderDialog';

export interface SaveBuildModalProps {
  builds: SavedBuild[];
  /** Danh sách ô đã tải xong hay chưa; chưa xong thì không cho lưu. */
  isReady: boolean;
  loadError: string | null;
  activeSlotNo: number | null;
  /** Ô chứa bản đang chờ mở, không được ghi đè. */
  reservedSlotNo: number | null;
  onRetryLoad: () => void;
  /** Ném Error kèm thông báo khi không lưu được. */
  onSave: (input: {
    slotNo: number;
    name: string;
    overwrite: boolean;
  }) => Promise<void>;
  onClose: () => void;
}

const SLOT_NUMBERS = Array.from(
  { length: MAX_SAVED_BUILDS },
  (_, index) => index + 1
);

export const SaveBuildModal: React.FC<SaveBuildModalProps> = ({
  builds,
  isReady,
  loadError,
  activeSlotNo,
  reservedSlotNo,
  onRetryLoad,
  onSave,
  onClose,
}) => {
  // null = khách chưa tự chọn hoặc tự sửa, dùng giá trị gợi ý.
  const [chosenSlotNo, setChosenSlotNo] = useState<number | null>(null);
  const [typedName, setTypedName] = useState<string | null>(null);
  const [isConfirming, setIsConfirming] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const findBuild = (slotNo: number | null) =>
    builds.find((build) => build.slot_no === slotNo);

  const suggestedSlotNo =
    activeSlotNo !== null && activeSlotNo !== reservedSlotNo
      ? activeSlotNo
      : (SLOT_NUMBERS.find((slotNo) => !findBuild(slotNo)) ?? null);
  const slotNo = chosenSlotNo ?? suggestedSlotNo;
  const occupiedBuild = findBuild(slotNo);
  const name =
    typedName ??
    occupiedBuild?.name ??
    (slotNo !== null ? `Cấu hình ${slotNo}` : '');

  const { errorOf, fieldProps, revealAll } = useFieldErrors({
    buildName: name.trim() ? undefined : 'Vui lòng nhập tên cấu hình',
  });

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (revealAll(event.currentTarget, ['buildName'])) return;
    if (slotNo === null) {
      setError('Cả 5 ô đều đã có cấu hình. Vui lòng chọn một ô để ghi đè');
      return;
    }
    if (occupiedBuild && !isConfirming) {
      setError(null);
      setIsConfirming(true);
      return;
    }

    setError(null);
    setIsSaving(true);
    try {
      await onSave({ slotNo, name, overwrite: isConfirming });
    } catch (saveError) {
      setError((saveError as Error).message);
      setIsConfirming(false);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <BuilderDialog
      testId="save-build-modal"
      title="Lưu cấu hình"
      icon={<Save className="w-5 h-5" />}
      onClose={onClose}
      isBusy={isSaving}
      footer={
        isConfirming ? (
          <>
            <button
              type="button"
              onClick={() => setIsConfirming(false)}
              disabled={isSaving}
              className={DIALOG_SECONDARY_BUTTON}
            >
              Chọn ô khác
            </button>
            <button
              type="submit"
              form="save-build-form"
              data-testid="save-build-overwrite-btn"
              disabled={isSaving}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-smart-red hover:bg-red-700 text-white text-xs font-extrabold transition shadow-sm disabled:opacity-50"
            >
              {isSaving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>Ghi đè</span>
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              onMouseDown={keepFocus}
              onClick={onClose}
              disabled={isSaving}
              className={DIALOG_SECONDARY_BUTTON}
            >
              Hủy
            </button>
            <button
              type="submit"
              form="save-build-form"
              data-testid="save-build-submit-btn"
              onMouseDown={keepFocus}
              disabled={!isReady || isSaving}
              className={DIALOG_PRIMARY_BUTTON}
            >
              {isSaving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>Lưu</span>
            </button>
          </>
        )
      }
    >
      <form
        id="save-build-form"
        noValidate
        onSubmit={(event) => void handleSubmit(event)}
        className="space-y-3"
      >
        <div className="space-y-1">
          <label
            htmlFor="save-build-name"
            className="block text-xs font-bold text-slate-700"
          >
            Tên cấu hình
          </label>
          <input
            id="save-build-name"
            data-testid="save-build-name-input"
            type="text"
            autoFocus
            autoComplete="off"
            maxLength={SAVED_BUILD_NAME_MAX_LENGTH}
            value={name}
            disabled={isConfirming || isSaving}
            onChange={(event) => {
              setTypedName(event.target.value);
              setError(null);
            }}
            {...fieldProps('buildName')}
            className={`w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-smart-blue/40 disabled:bg-slate-50 ${INVALID_INPUT_CLASS}`}
          />
          <FieldError field="buildName" message={errorOf('buildName')} />
        </div>

        {loadError ? (
          <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 flex items-center justify-between gap-3 text-xs font-semibold text-smart-red">
            <span>{loadError}</span>
            <button
              type="button"
              onClick={onRetryLoad}
              className="font-bold underline underline-offset-2 flex-shrink-0"
            >
              Thử lại
            </button>
          </div>
        ) : (
          <fieldset
            disabled={!isReady || isConfirming || isSaving}
            className="space-y-1.5"
          >
            <legend className="text-xs font-bold text-slate-700 mb-1.5">
              Chọn ô lưu
            </legend>
            {SLOT_NUMBERS.map((option) => {
              const build = findBuild(option);
              const isReserved = option === reservedSlotNo;
              const isChosen = option === slotNo;
              return (
                <label
                  key={option}
                  className={`flex items-center gap-3 rounded-xl border px-3 py-2 text-xs transition ${
                    isReserved
                      ? 'border-slate-200 bg-slate-50 text-slate-400 cursor-not-allowed'
                      : isChosen
                        ? 'border-smart-blue bg-blue-50 cursor-pointer'
                        : 'border-slate-200 hover:border-smart-blue/50 cursor-pointer'
                  }`}
                >
                  <input
                    type="radio"
                    name="save-build-slot"
                    data-testid={`save-build-slot-${option}`}
                    checked={isChosen}
                    disabled={isReserved}
                    onChange={() => {
                      setChosenSlotNo(option);
                      setError(null);
                    }}
                  />
                  <span className="font-bold text-smart-navy flex-shrink-0">
                    Ô {option}
                  </span>
                  <span className="truncate flex-1">
                    {build ? build.name : 'Trống'}
                  </span>
                  <span className="text-slate-400 flex-shrink-0">
                    {isReserved
                      ? 'Đang chờ mở'
                      : build
                        ? formatSavedAt(build.updated_at)
                        : ''}
                  </span>
                </label>
              );
            })}
          </fieldset>
        )}

        {isConfirming && occupiedBuild && (
          <div
            role="alert"
            className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2.5 flex items-start gap-2 text-xs font-semibold text-amber-900"
          >
            <AlertTriangle className="w-4 h-4 text-amber-600 flex-shrink-0" />
            <span>
              Ô {slotNo} đang có “{occupiedBuild.name}”. Ghi đè sẽ xóa cấu hình
              cũ trong ô này.
            </span>
          </div>
        )}

        {error && (
          <p role="alert" className="text-xs font-semibold text-smart-red">
            {error}
          </p>
        )}
      </form>
    </BuilderDialog>
  );
};
