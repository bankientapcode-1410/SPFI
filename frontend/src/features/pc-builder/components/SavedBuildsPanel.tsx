import React, { useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Copy,
  FolderOpen,
  Loader2,
  Trash2,
} from 'lucide-react';
import type { SavedBuild } from '@/features/pc-builder/types/builder.types';
import { MAX_SAVED_BUILDS } from '@/stores/useSavedBuildsStore';
import {
  formatSavedAt,
  formatVnd,
} from '@/features/pc-builder/utils/savedBuildFormat';

export interface SavedBuildsPanelProps {
  builds: SavedBuild[];
  isGuest: boolean;
  /** Số bản lưu của Guest còn trên trình duyệt khi đang đăng nhập. */
  guestBuildsCount: number;
  isLoading: boolean;
  loadError: string | null;
  activeSlotNo: number | null;
  /** Đang mở một cấu hình khác, tạm khóa các thao tác. */
  isBusy: boolean;
  onOpen: (build: SavedBuild) => void;
  onCopyCode: (build: SavedBuild) => void;
  onDelete: (build: SavedBuild) => void;
  onRetryLoad: () => void;
}

const ACTION_BUTTON =
  'inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg border text-[11px] font-bold transition disabled:opacity-50 disabled:cursor-not-allowed';

export const SavedBuildsPanel: React.FC<SavedBuildsPanelProps> = ({
  builds,
  isGuest,
  guestBuildsCount,
  isLoading,
  loadError,
  activeSlotNo,
  isBusy,
  onOpen,
  onCopyCode,
  onDelete,
  onRetryLoad,
}) => {
  const [isExpanded, setIsExpanded] = useState(true);
  const [confirmDeleteSlotNo, setConfirmDeleteSlotNo] = useState<number | null>(
    null
  );

  return (
    <section
      data-testid="saved-builds-panel"
      aria-label="Cấu hình đã lưu"
      className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden"
    >
      <button
        type="button"
        aria-expanded={isExpanded}
        onClick={() => setIsExpanded((previous) => !previous)}
        className="w-full px-5 py-3.5 flex items-center justify-between text-left hover:bg-slate-50 transition"
      >
        <span className="flex items-center gap-2 text-sm font-extrabold text-smart-navy">
          Cấu hình đã lưu ({builds.length}/{MAX_SAVED_BUILDS})
          {isLoading && (
            <Loader2 className="w-3.5 h-3.5 animate-spin text-slate-400" />
          )}
        </span>
        {isExpanded ? (
          <ChevronUp className="w-4 h-4 text-slate-500" />
        ) : (
          <ChevronDown className="w-4 h-4 text-slate-500" />
        )}
      </button>

      {isExpanded && (
        <div className="px-5 pb-4 space-y-3">
          {loadError ? (
            <div
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 flex items-center justify-between gap-3 text-xs font-semibold text-smart-red"
            >
              <span className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 flex-shrink-0" />
                {loadError}
              </span>
              <button
                type="button"
                data-testid="saved-builds-retry-btn"
                onClick={onRetryLoad}
                className="font-bold underline underline-offset-2 flex-shrink-0"
              >
                Thử lại
              </button>
            </div>
          ) : (
            <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              {Array.from({ length: MAX_SAVED_BUILDS }, (_, index) => {
                const slotNo = index + 1;
                const build = builds.find((item) => item.slot_no === slotNo);
                const isActive = slotNo === activeSlotNo;

                if (!build) {
                  return (
                    <li
                      key={slotNo}
                      data-testid={`saved-build-slot-${slotNo}`}
                      className="min-h-12 sm:min-h-[7.5rem] rounded-xl border border-dashed border-slate-300 flex flex-col items-center justify-center text-xs text-slate-400"
                    >
                      <span className="font-bold">Ô {slotNo}</span>
                      <span>Trống</span>
                    </li>
                  );
                }

                return (
                  <li
                    key={slotNo}
                    data-testid={`saved-build-slot-${slotNo}`}
                    className={`min-h-[7.5rem] rounded-xl border p-3 flex flex-col justify-between gap-2 ${
                      isActive
                        ? 'border-smart-blue bg-blue-50/60'
                        : 'border-slate-200 bg-slate-50/60'
                    }`}
                  >
                    <div className="min-w-0 space-y-0.5 text-[11px] text-slate-500">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold">Ô {slotNo}</span>
                        {isActive && (
                          <span className="font-bold text-smart-blue">
                            Đang mở
                          </span>
                        )}
                      </div>
                      <p
                        title={build.name}
                        className="text-sm font-extrabold text-smart-navy truncate"
                      >
                        {build.name}
                      </p>
                      <p>
                        {build.items_count} linh kiện · Giá lúc lưu:{' '}
                        <strong className="text-slate-700 tabular-nums">
                          {formatVnd(build.saved_total_price)}
                        </strong>
                      </p>
                      <p>{formatSavedAt(build.updated_at)}</p>
                    </div>

                    {confirmDeleteSlotNo === slotNo ? (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          data-testid={`saved-build-confirm-delete-${slotNo}`}
                          onClick={() => {
                            setConfirmDeleteSlotNo(null);
                            onDelete(build);
                          }}
                          className={`${ACTION_BUTTON} flex-1 bg-smart-red border-smart-red text-white hover:bg-red-700`}
                        >
                          Xóa bản lưu
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteSlotNo(null)}
                          className={`${ACTION_BUTTON} bg-white border-slate-200 text-slate-600 hover:bg-slate-100`}
                        >
                          Hủy
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          data-testid={`saved-build-open-${slotNo}`}
                          disabled={isBusy}
                          onClick={() => onOpen(build)}
                          className={`${ACTION_BUTTON} flex-1 bg-white border-blue-200 text-smart-blue hover:bg-blue-50`}
                        >
                          <FolderOpen className="w-3 h-3" />
                          Mở
                        </button>
                        <button
                          type="button"
                          data-testid={`saved-build-copy-${slotNo}`}
                          onClick={() => onCopyCode(build)}
                          aria-label={`Sao chép mã của ${build.name}`}
                          title="Sao chép mã"
                          className={`${ACTION_BUTTON} bg-white border-slate-200 text-slate-600 hover:bg-slate-100`}
                        >
                          <Copy className="w-3 h-3" />
                          Sao chép mã
                        </button>
                        <button
                          type="button"
                          data-testid={`saved-build-delete-${slotNo}`}
                          disabled={isBusy}
                          onClick={() => setConfirmDeleteSlotNo(slotNo)}
                          aria-label={`Xóa ${build.name}`}
                          title="Xóa"
                          className={`${ACTION_BUTTON} bg-white border-slate-200 text-slate-500 hover:text-smart-red hover:border-red-200`}
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}

          {isGuest ? (
            <p className="text-[11px] text-slate-500">
              Bản lưu nằm trên trình duyệt này. Xóa dữ liệu trình duyệt sẽ mất
              bản lưu.
            </p>
          ) : (
            guestBuildsCount > 0 && (
              <p className="text-[11px] text-slate-500">
                Bản lưu khi chưa đăng nhập vẫn còn trên trình duyệt này, đăng
                xuất để xem lại.
              </p>
            )
          )}
        </div>
      )}
    </section>
  );
};
