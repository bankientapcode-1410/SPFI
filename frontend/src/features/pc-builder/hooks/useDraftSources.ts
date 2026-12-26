import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import type {
  BuildItemInput,
  ResolveBuildResponseDTO,
  SavedBuild,
} from '@/features/pc-builder/types/builder.types';
import {
  MAX_DISTINCT_BUILD_PRODUCTS,
  MAX_SLOT_QUANTITY,
} from '@/features/pc-builder/constants/slotConfig';
import { encodeBuildCode } from '@/features/pc-builder/utils/buildCode';
import { extractErrorMessage } from '@/services/authService';
import { pcBuilderService } from '@/services/pcBuilderService';
import {
  hasUnsavedDraft,
  usePCBuilderStore,
} from '@/stores/usePCBuilderStore';
import {
  toActiveBuild,
  useSavedBuildsStore,
} from '@/stores/useSavedBuildsStore';
import { copyTextToClipboard } from '@/utils/clipboard';

export interface BuilderNotice {
  tone: 'success' | 'warning';
  message: string;
  /** Mã để khách tự chép khi trình duyệt chặn bộ nhớ tạm. */
  code?: string;
}

/** Nơi lấy cấu hình để thay bản nháp. */
type DraftSource =
  | { kind: 'saved'; build: SavedBuild }
  | { kind: 'code' | 'link'; items: BuildItemInput[] };

function getSourceLabel(source: DraftSource): string {
  switch (source.kind) {
    case 'saved':
      return `bản lưu “${source.build.name}”`;
    case 'code':
      return 'mã cấu hình';
    case 'link':
      return 'liên kết cấu hình';
  }
}

function parseShareItemsParam(rawItems: string): BuildItemInput[] {
  const merged = new Map<string, number>();
  const tokens = rawItems.split(',');

  for (const rawToken of tokens) {
    const token = rawToken.trim();
    if (!token) continue;

    const colonIdx = token.lastIndexOf(':');
    const rawId = colonIdx > 0 ? token.slice(0, colonIdx).trim() : token;
    const rawQty = colonIdx > 0 ? token.slice(colonIdx + 1).trim() : '1';

    let productId = rawId;
    try {
      productId = decodeURIComponent(rawId).trim();
    } catch {
      productId = rawId;
    }

    if (!productId || productId.length > 64) {
      continue;
    }

    const parsedQty = Number.parseInt(rawQty, 10);
    const clampedQty =
      Number.isFinite(parsedQty) && parsedQty > 0
        ? Math.min(MAX_SLOT_QUANTITY, parsedQty)
        : 1;

    if (!merged.has(productId) && merged.size >= MAX_DISTINCT_BUILD_PRODUCTS) {
      continue;
    }
    merged.set(
      productId,
      Math.min(MAX_SLOT_QUANTITY, (merged.get(productId) ?? 0) + clampedQty)
    );
  }

  const items: BuildItemInput[] = [];
  merged.forEach((quantity, product_id) => {
    items.push({ product_id, quantity });
  });
  return items;
}

function describeOpenedSource(
  label: string,
  data: ResolveBuildResponseDTO
): BuilderNotice {
  const missingIds = data.dropped_product_ids;
  const stockIssuesCount = data.evaluation.stock_issues.length;
  const sentences = [
    `Đã mở ${label} (${data.resolved_items.length} linh kiện).`,
  ];
  if (missingIds.length > 0) {
    sentences.push(
      `${missingIds.length} linh kiện không còn tồn tại trên hệ thống nên đã được gỡ: ${missingIds.join(', ')}.`
    );
  }
  if (stockIssuesCount > 0) {
    sentences.push(
      `${stockIssuesCount} linh kiện không đủ hàng hoặc đã ngừng kinh doanh, cần đổi trước khi thêm vào giỏ hàng.`
    );
  }
  return {
    tone: sentences.length > 1 ? 'warning' : 'success',
    message: sentences.join(' '),
  };
}

/** Tạo mã cấu hình, chép vào bộ nhớ tạm và trả về thông báo để hiển thị. */
export async function copyBuildCode(
  items: BuildItemInput[],
  label: string
): Promise<BuilderNotice> {
  let code: string;
  try {
    code = encodeBuildCode(items);
  } catch {
    return {
      tone: 'warning',
      message: `Không tạo được mã cho ${label}.`,
    };
  }
  if (await copyTextToClipboard(code)) {
    return {
      tone: 'success',
      message: `Đã sao chép mã của ${label} (${items.length} linh kiện) vào bộ nhớ tạm.`,
    };
  }
  return {
    tone: 'warning',
    message:
      'Trình duyệt không cho sao chép tự động. Hãy chọn và chép mã bên dưới.',
    code,
  };
}

/**
 * Đưa cấu hình từ bản lưu, mã hoặc link `?items=` lên bản nháp.
 * Nếu bản nháp có thay đổi chưa lưu thì giữ nguồn ở trạng thái chờ để hỏi khách trước.
 */
export function useDraftSources() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [pendingSource, setPendingSource] = useState<DraftSource | null>(null);
  const [isOpening, setIsOpening] = useState(false);
  const [notice, setNotice] = useState<BuilderNotice | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const owner = useSavedBuildsStore((state) => state.owner);

  const clearLinkParam = useCallback(() => {
    setSearchParams(
      (previous) => {
        const next = new URLSearchParams(previous);
        next.delete('items');
        return next;
      },
      { replace: true }
    );
  }, [setSearchParams]);

  const openSource = useCallback(
    async (source: DraftSource) => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      setPendingSource(null);
      setNotice(null);
      setIsOpening(true);

      const label = getSourceLabel(source);
      const items =
        source.kind === 'saved' ? source.build.items : source.items;
      const sourceOwner = useSavedBuildsStore.getState().owner;
      let result: BuilderNotice;
      try {
        const { data } = await pcBuilderService.resolveShareBuild(
          { items },
          controller.signal
        );
        if (controller.signal.aborted) return;

        if (data.evaluation.is_offline_mock && data.dropped_product_ids.length > 0) {
          result = {
            tone: 'warning',
            message: `Không kết nối được máy chủ nên chưa mở được ${label}. Cấu hình hiện tại được giữ nguyên.`,
          };
        } else if (data.resolved_items.length === 0) {
          result = {
            tone: 'warning',
            message: `Không linh kiện nào trong ${label} còn tồn tại trên hệ thống. Cấu hình hiện tại được giữ nguyên.`,
          };
        } else {
          usePCBuilderStore
            .getState()
            .loadFromResolved(
              data.resolved_items,
              data.evaluation,
              source.kind === 'saved'
                ? toActiveBuild(sourceOwner, source.build)
                : null
            );
          result = describeOpenedSource(label, data);
        }
      } catch (error) {
        if (controller.signal.aborted) return;
        result = {
          tone: 'warning',
          message: `Không thể mở ${label}. ${extractErrorMessage(error, 'Vui lòng thử lại.')}`,
        };
      }

      setNotice(result);
      setIsOpening(false);
      if (source.kind === 'link') clearLinkParam();
    },
    [clearLinkParam]
  );

  const requestSource = useCallback(
    (source: DraftSource) => {
      if (hasUnsavedDraft(usePCBuilderStore.getState())) {
        setPendingSource(source);
      } else {
        void openSource(source);
      }
    },
    [openSource]
  );

  const cancelPendingSource = useCallback(() => {
    if (pendingSource?.kind === 'link') clearLinkParam();
    setPendingSource(null);
  }, [pendingSource, clearLinkParam]);

  const openPendingSource = useCallback(() => {
    if (pendingSource) void openSource(pendingSource);
  }, [pendingSource, openSource]);

  useEffect(() => () => abortRef.current?.abort(), []);

  // Đổi phiên đăng nhập: bản lưu đang chờ mở thuộc về chủ cũ.
  useEffect(() => {
    setPendingSource((current) => (current?.kind === 'saved' ? null : current));
  }, [owner]);

  const rawItemsParam = searchParams.get('items');
  useEffect(() => {
    if (!rawItemsParam?.trim()) return;
    const items = parseShareItemsParam(rawItemsParam);
    if (items.length === 0) {
      setNotice({
        tone: 'warning',
        message: 'Liên kết cấu hình không hợp lệ hoặc không chứa linh kiện nào.',
      });
      clearLinkParam();
      return;
    }
    requestSource({ kind: 'link', items });
    // Chỉ chạy lại khi link đổi.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rawItemsParam]);

  return {
    notice,
    setNotice,
    isOpening,
    pendingSourceLabel: pendingSource ? getSourceLabel(pendingSource) : null,
    pendingSlotNo:
      pendingSource?.kind === 'saved' ? pendingSource.build.slot_no : null,
    openSavedBuild: useCallback(
      (build: SavedBuild) => requestSource({ kind: 'saved', build }),
      [requestSource]
    ),
    openBuildCode: useCallback(
      (items: BuildItemInput[]) => requestSource({ kind: 'code', items }),
      [requestSource]
    ),
    openPendingSource,
    cancelPendingSource,
  };
}
