import axios from 'axios';
import { create } from 'zustand';
import type {
  BuildItemInput,
  SavedBuild,
} from '@/features/pc-builder/types/builder.types';
import {
  MAX_DISTINCT_BUILD_PRODUCTS,
  MAX_SLOT_QUANTITY,
} from '@/features/pc-builder/constants/slotConfig';
import { savedBuildService } from '@/services/savedBuildService';
import { useAuthStore } from './useAuthStore';
import {
  getBuildSignature,
  usePCBuilderStore,
  type ActiveBuild,
} from './usePCBuilderStore';

export const SAVED_BUILDS_STORAGE_KEY = 'smartpc_saved_builds_v1';
export const GUEST_OWNER = 'guest';
export const MAX_SAVED_BUILDS = 5;
export const SAVED_BUILD_NAME_MAX_LENGTH = 60;

const SLOT_OCCUPIED_MESSAGE =
  'Ô lưu này đã có cấu hình. Vui lòng xác nhận ghi đè hoặc chọn ô khác';

export interface SaveBuildInput {
  name: string;
  items: BuildItemInput[];
  /** Giá đang hiển thị, chỉ dùng cho Guest; với tài khoản thì server tự tính. */
  totalPrice: number;
  overwrite: boolean;
}

interface SavedBuildsState {
  /** GUEST_OWNER hoặc user_id đang đăng nhập. */
  owner: string;
  builds: SavedBuild[];
  status: 'idle' | 'loading' | 'ready' | 'error';
  errorMessage: string | null;
  /** Số bản lưu của Guest còn trên trình duyệt, kể cả khi đang đăng nhập. */
  guestBuildsCount: number;
  load: () => Promise<void>;
  /** Trả về null khi phiên đăng nhập đổi trong lúc đang lưu. Ném Error kèm thông báo khi thất bại. */
  save: (slotNo: number, input: SaveBuildInput) => Promise<SavedBuild | null>;
  remove: (slotNo: number) => Promise<void>;
}

export function toActiveBuild(owner: string, build: SavedBuild): ActiveBuild {
  return {
    owner,
    slot_no: build.slot_no,
    name: build.name,
    signature: getBuildSignature(build.items),
  };
}

function getCurrentOwner(): string {
  const { isAuthenticated, user } = useAuthStore.getState();
  return isAuthenticated && user ? user.user_id : GUEST_OWNER;
}

function isValidItem(value: unknown): value is BuildItemInput {
  const item = value as Partial<BuildItemInput> | null;
  return (
    typeof item?.product_id === 'string' &&
    item.product_id.trim() !== '' &&
    Number.isInteger(item.quantity) &&
    item.quantity! >= 1 &&
    item.quantity! <= MAX_SLOT_QUANTITY
  );
}

function parseGuestBuild(value: unknown): SavedBuild | null {
  const raw = value as Partial<SavedBuild> | null;
  if (
    !Number.isInteger(raw?.slot_no) ||
    raw!.slot_no! < 1 ||
    raw!.slot_no! > MAX_SAVED_BUILDS ||
    typeof raw!.name !== 'string' ||
    !raw!.name.trim() ||
    !Array.isArray(raw!.items) ||
    raw!.items.length < 1 ||
    raw!.items.length > MAX_DISTINCT_BUILD_PRODUCTS ||
    !raw!.items.every(isValidItem)
  ) {
    return null;
  }
  const { slot_no, name, items, saved_total_price, updated_at } =
    raw as SavedBuild;
  return {
    slot_no,
    name,
    items,
    items_count: items.length,
    saved_total_price: Number.isFinite(saved_total_price)
      ? saved_total_price
      : 0,
    updated_at: typeof updated_at === 'string' ? updated_at : '',
  };
}

function readGuestBuilds(): SavedBuild[] {
  let rawBuilds: unknown;
  try {
    rawBuilds = JSON.parse(
      localStorage.getItem(SAVED_BUILDS_STORAGE_KEY) ?? 'null'
    )?.builds;
  } catch {
    return [];
  }
  if (!Array.isArray(rawBuilds)) return [];

  const bySlot = new Map<number, SavedBuild>();
  for (const rawBuild of rawBuilds) {
    const build = parseGuestBuild(rawBuild);
    if (build && !bySlot.has(build.slot_no)) bySlot.set(build.slot_no, build);
  }
  return sortBySlot([...bySlot.values()]);
}

function writeGuestBuilds(builds: SavedBuild[]): void {
  try {
    localStorage.setItem(
      SAVED_BUILDS_STORAGE_KEY,
      JSON.stringify({ version: 1, builds })
    );
  } catch {
    throw new Error(
      'Trình duyệt không cho lưu dữ liệu (hết dung lượng hoặc bị chặn). Cấu hình chưa được lưu.'
    );
  }
}

function sortBySlot(builds: SavedBuild[]): SavedBuild[] {
  return builds.sort((a, b) => a.slot_no - b.slot_no);
}

function replaceSlot(builds: SavedBuild[], saved: SavedBuild): SavedBuild[] {
  return sortBySlot([
    ...builds.filter((build) => build.slot_no !== saved.slot_no),
    saved,
  ]);
}

function getErrorCode(error: unknown): string | undefined {
  return axios.isAxiosError(error)
    ? error.response?.data?.error_code
    : undefined;
}

function toRequestError(error: unknown): Error {
  const response = axios.isAxiosError(error) ? error.response : undefined;
  if (response?.status === 401) {
    return new Error('Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.');
  }
  if (response && response.status < 500 && response.data?.message) {
    return new Error(response.data.message);
  }
  return new Error('Không kết nối được máy chủ. Vui lòng thử lại.');
}

/** Tăng mỗi khi danh sách trong bộ nhớ thay đổi, để bỏ qua các phản hồi tải về trễ. */
let loadSeq = 0;

export const useSavedBuildsStore = create<SavedBuildsState>((set, get) => {
  /** Gỡ liên kết của bản nháp nếu ô đang mở đã bị xóa hoặc bị thay từ tab hay máy khác. */
  const syncActiveBuild = (owner: string, builds: SavedBuild[]) => {
    const { activeBuild, setActiveBuild } = usePCBuilderStore.getState();
    if (!activeBuild) return;
    const source = builds.find(
      (build) => build.slot_no === activeBuild.slot_no
    );
    if (
      activeBuild.owner !== owner ||
      !source ||
      getBuildSignature(source.items) !== activeBuild.signature
    ) {
      setActiveBuild(null);
    } else if (source.name !== activeBuild.name) {
      setActiveBuild({ ...activeBuild, name: source.name });
    }
  };

  const applyBuilds = (owner: string, builds: SavedBuild[]) => {
    loadSeq += 1;
    set({
      builds,
      status: 'ready',
      errorMessage: null,
      ...(owner === GUEST_OWNER ? { guestBuildsCount: builds.length } : {}),
    });
    syncActiveBuild(owner, builds);
  };

  return {
    owner: getCurrentOwner(),
    builds: [],
    status: 'idle',
    errorMessage: null,
    guestBuildsCount: 0,

    load: async () => {
      const { owner } = get();
      const { activeBuild, setActiveBuild } = usePCBuilderStore.getState();
      if (activeBuild && activeBuild.owner !== owner) setActiveBuild(null);

      const guestBuilds = readGuestBuilds();
      if (owner === GUEST_OWNER) {
        applyBuilds(owner, guestBuilds);
        return;
      }

      loadSeq += 1;
      const seq = loadSeq;
      set({
        status: 'loading',
        errorMessage: null,
        guestBuildsCount: guestBuilds.length,
      });
      try {
        const builds = await savedBuildService.list();
        if (seq === loadSeq) applyBuilds(owner, builds);
      } catch (error) {
        if (seq === loadSeq) {
          set({ status: 'error', errorMessage: toRequestError(error).message });
        }
      }
    },

    save: async (slotNo, { name, items, totalPrice, overwrite }) => {
      const { owner } = get();
      const cleanName = name.trim();

      if (owner === GUEST_OWNER) {
        // Đọc lại vì tab khác có thể vừa ghi.
        const latest = readGuestBuilds();
        if (!overwrite && latest.some((build) => build.slot_no === slotNo)) {
          applyBuilds(owner, latest);
          throw new Error(SLOT_OCCUPIED_MESSAGE);
        }
        const saved: SavedBuild = {
          slot_no: slotNo,
          name: cleanName,
          items,
          items_count: items.length,
          saved_total_price: totalPrice,
          updated_at: new Date().toISOString(),
        };
        const next = replaceSlot(latest, saved);
        writeGuestBuilds(next);
        applyBuilds(owner, next);
        return saved;
      }

      try {
        const saved = await savedBuildService.save(slotNo, {
          name: cleanName,
          overwrite,
          items,
        });
        if (get().owner !== owner) return null;
        if (get().status === 'ready') {
          applyBuilds(owner, replaceSlot(get().builds, saved));
        } else {
          await get().load();
        }
        return saved;
      } catch (error) {
        if (get().owner !== owner) return null;
        if (getErrorCode(error) === 'SAVED_BUILD_SLOT_OCCUPIED') {
          await get().load();
        }
        throw toRequestError(error);
      }
    },

    remove: async (slotNo) => {
      const { owner } = get();
      const withoutSlot = (builds: SavedBuild[]) =>
        builds.filter((build) => build.slot_no !== slotNo);

      if (owner === GUEST_OWNER) {
        const next = withoutSlot(readGuestBuilds());
        writeGuestBuilds(next);
        applyBuilds(owner, next);
        return;
      }

      try {
        await savedBuildService.remove(slotNo);
      } catch (error) {
        if (get().owner !== owner) return;
        // Ô đã được xóa từ máy khác: chỉ cần tải lại danh sách.
        if (getErrorCode(error) !== 'SAVED_BUILD_NOT_FOUND') {
          throw toRequestError(error);
        }
        await get().load();
        return;
      }
      if (get().owner !== owner) return;
      if (get().status === 'ready') {
        applyBuilds(owner, withoutSlot(get().builds));
      } else {
        await get().load();
      }
    },
  };
});

// Bản lưu của Guest và của từng tài khoản tách riêng: đổi phiên thì bỏ danh sách cũ.
// Trang PC Builder tải danh sách mới khi thấy owner đổi.
useAuthStore.subscribe(() => {
  const owner = getCurrentOwner();
  if (owner === useSavedBuildsStore.getState().owner) return;

  loadSeq += 1;
  useSavedBuildsStore.setState({
    owner,
    builds: [],
    status: 'idle',
    errorMessage: null,
  });
  const { activeBuild, setActiveBuild } = usePCBuilderStore.getState();
  if (activeBuild) setActiveBuild(null);
});

window.addEventListener('storage', (event) => {
  // key = null khi tab khác gọi localStorage.clear().
  if (event.key !== null && event.key !== SAVED_BUILDS_STORAGE_KEY) return;
  const { owner, status, load } = useSavedBuildsStore.getState();
  if (owner !== GUEST_OWNER) {
    useSavedBuildsStore.setState({ guestBuildsCount: readGuestBuilds().length });
  } else if (status !== 'idle') {
    void load();
  }
});
