import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AxiosError, type AxiosResponse } from 'axios';
import type {
  BuildItemInput,
  SavedBuild,
} from '@/features/pc-builder/types/builder.types';
import type { ProductSummaryDTO } from '@/features/product-catalog/types/product.types';
import { savedBuildService } from '@/services/savedBuildService';
import { pcBuilderService } from '@/services/pcBuilderService';
import { useAuthStore } from './useAuthStore';
import {
  PC_BUILDER_STORAGE_KEY,
  hasUnsavedDraft,
  usePCBuilderStore,
} from './usePCBuilderStore';
import {
  GUEST_OWNER,
  SAVED_BUILDS_STORAGE_KEY,
  toActiveBuild,
  useSavedBuildsStore,
} from './useSavedBuildsStore';

const ITEMS: BuildItemInput[] = [
  { product_id: 'cpu-1', quantity: 1, slot_code: 'CPU' },
  { product_id: 'ram-1', quantity: 2, slot_code: 'RAM' },
];

const makeBuild = (slotNo: number, overrides: Partial<SavedBuild> = {}): SavedBuild => ({
  slot_no: slotNo,
  name: `Bản ${slotNo}`,
  items: ITEMS,
  items_count: ITEMS.length,
  saved_total_price: 10_000_000,
  updated_at: '2026-12-24T10:15:00',
  ...overrides,
});

const seedGuest = (builds: unknown[]) =>
  localStorage.setItem(SAVED_BUILDS_STORAGE_KEY, JSON.stringify({ version: 1, builds }));

const readGuestKey = () =>
  JSON.parse(localStorage.getItem(SAVED_BUILDS_STORAGE_KEY) ?? 'null');

const loginAs = (userId: string) =>
  useAuthStore.getState().setSession(
    {
      access_token: `tok-${userId}`,
      refresh_token: `ref-${userId}`,
      token_type: 'Bearer',
      expires_in: 3600,
      redirect_to: '/',
      user: {
        user_id: userId,
        name: userId,
        email: `${userId}@example.test`,
        role: 'USER',
        auth_provider: 'LOCAL',
        is_active: true,
      },
    },
    true
  );

const makeApiError = (status: number, errorCode: string, message: string) =>
  new AxiosError(message, undefined, undefined, undefined, {
    status,
    data: { success: false, error_code: errorCode, message },
  } as AxiosResponse);

const makeCpu = (): ProductSummaryDTO => ({
  product_id: 'cpu-1',
  name: 'Intel Core i5',
  brand: 'Intel',
  category_code: 'CPU',
  category_name: 'CPU',
  image_url: '',
  price: 5_000_000,
  in_stock: true,
  benchmark_score: 80,
  key_specs: {},
});

const store = () => useSavedBuildsStore.getState();
const slots = () => store().builds.map((build) => build.slot_no);
const saveInput = (overrides = {}) => ({
  name: 'PC Gaming',
  items: ITEMS,
  totalPrice: 12_000_000,
  overwrite: false,
  ...overrides,
});

describe('useSavedBuildsStore', () => {
  beforeEach(() => {
    localStorage.clear();
    useAuthStore.getState().clearSession();
    usePCBuilderStore.getState().clearBuild();
    useSavedBuildsStore.setState({
      owner: GUEST_OWNER,
      builds: [],
      status: 'idle',
      errorMessage: null,
      guestBuildsCount: 0,
    });
    vi.spyOn(pcBuilderService, 'evaluateBuild').mockRejectedValue(new Error('not used'));
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('Guest', () => {
    it('TC-UC2-44: lưu vào ô 2, tải lại vẫn còn và không gọi API tài khoản', async () => {
      const listSpy = vi.spyOn(savedBuildService, 'list');
      const saveSpy = vi.spyOn(savedBuildService, 'save');

      await store().save(2, saveInput({ name: '  PC Gaming  ' }));
      useSavedBuildsStore.setState({ builds: [], status: 'idle' });
      await store().load();

      expect(store().builds).toHaveLength(1);
      expect(store().builds[0]).toMatchObject({
        slot_no: 2,
        name: 'PC Gaming',
        items: ITEMS,
        items_count: 2,
        saved_total_price: 12_000_000,
      });
      expect(listSpy).not.toHaveBeenCalled();
      expect(saveSpy).not.toHaveBeenCalled();
    });

    it('TC-UC2-44b: đọc lại dữ liệu trước khi ghi nên không mất bản lưu của tab khác', async () => {
      await store().load();
      seedGuest([makeBuild(1)]);

      await store().save(3, saveInput());
      expect(slots()).toEqual([1, 3]);
      expect(readGuestKey().builds).toHaveLength(2);
    });

    it('TC-UC2-44c: ô đã có thì phải xác nhận ghi đè', async () => {
      await store().load();
      seedGuest([makeBuild(1, { name: 'Tab khác' })]);

      await expect(store().save(1, saveInput())).rejects.toThrow('Ô lưu này đã có cấu hình');
      expect(store().builds[0].name).toBe('Tab khác');
      expect(readGuestKey().builds[0].name).toBe('Tab khác');

      await store().save(1, saveInput({ overwrite: true }));
      expect(store().builds).toHaveLength(1);
      expect(store().builds[0].name).toBe('PC Gaming');
    });

    it('TC-UC2-45: bỏ phần tử hỏng, giữ phần tử hợp lệ', async () => {
      seedGuest([
        makeBuild(4),
        makeBuild(1),
        makeBuild(1, { name: 'Trùng ô' }),
        makeBuild(6),
        makeBuild(2, { items: [] }),
        makeBuild(3, { items: [{ product_id: 'cpu', quantity: 17 }] }),
        makeBuild(5, { name: '  ' }),
        null,
        'rác',
      ]);
      await store().load();
      expect(slots()).toEqual([1, 4]);
      expect(store().builds[0].name).toBe('Bản 1');

      localStorage.setItem(SAVED_BUILDS_STORAGE_KEY, '{hỏng');
      await store().load();
      expect(store().builds).toEqual([]);
      expect(store().status).toBe('ready');
    });

    it('TC-UC2-45b: hết dung lượng thì báo lỗi, không báo đã lưu', async () => {
      seedGuest([makeBuild(1)]);
      await store().load();
      vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
        throw new DOMException('full', 'QuotaExceededError');
      });

      await expect(store().save(2, saveInput())).rejects.toThrow('Cấu hình chưa được lưu');
      expect(slots()).toEqual([1]);
    });

    it('cập nhật khi tab khác ghi vào localStorage', async () => {
      await store().load();
      seedGuest([makeBuild(5)]);
      window.dispatchEvent(new StorageEvent('storage', { key: SAVED_BUILDS_STORAGE_KEY }));
      expect(slots()).toEqual([5]);
    });

    it('xóa ô đang mở: linh kiện trên nháp giữ nguyên, nháp thành chưa lưu', async () => {
      const cpu = makeCpu();
      const items = [{ product_id: cpu.product_id, quantity: 1, slot_code: 'CPU' }];
      const saved = await store().save(1, saveInput({ items }));
      usePCBuilderStore
        .getState()
        .loadFromResolved(
          [{ slot_code: 'CPU', quantity: 1, product: cpu }],
          null,
          toActiveBuild(GUEST_OWNER, saved!)
        );
      expect(hasUnsavedDraft(usePCBuilderStore.getState())).toBe(false);

      await store().remove(1);
      expect(usePCBuilderStore.getState().activeBuild).toBeNull();
      expect(usePCBuilderStore.getState().getSelectedItemsInput()).toEqual(items);
      expect(hasUnsavedDraft(usePCBuilderStore.getState())).toBe(true);
    });
  });

  describe('User', () => {
    it('TC-UC2-46: tách riêng bản lưu của Guest và tài khoản khi đăng nhập, đăng xuất', async () => {
      seedGuest([makeBuild(1), makeBuild(2)]);
      await store().load();
      expect(slots()).toEqual([1, 2]);

      vi.spyOn(savedBuildService, 'list').mockResolvedValue([makeBuild(5, { name: 'Của A' })]);
      loginAs('user-a');
      expect(store().builds).toEqual([]);
      await store().load();
      expect(store().builds.map((build) => build.name)).toEqual(['Của A']);
      expect(store().guestBuildsCount).toBe(2);

      useAuthStore.getState().clearSession();
      expect(store().builds).toEqual([]);
      await store().load();
      expect(slots()).toEqual([1, 2]);
    });

    it('TC-UC2-47: đổi phiên giữ nguyên linh kiện trên nháp và bỏ liên kết với ô cũ', async () => {
      const cpu = makeCpu();
      const saved = await store().save(
        1,
        saveInput({ items: [{ product_id: cpu.product_id, quantity: 1 }] })
      );
      usePCBuilderStore
        .getState()
        .loadFromResolved(
          [{ slot_code: 'CPU', quantity: 1, product: cpu }],
          null,
          toActiveBuild(GUEST_OWNER, saved!)
        );

      loginAs('user-a');
      expect(usePCBuilderStore.getState().activeBuild).toBeNull();
      expect(usePCBuilderStore.getState().coreSlots.CPU[0].product.product_id).toBe('cpu-1');
      expect(hasUnsavedDraft(usePCBuilderStore.getState())).toBe(true);
    });

    it('TC-UC2-48: bỏ qua phản hồi về trễ của chủ cũ', async () => {
      let resolveList: (builds: SavedBuild[]) => void = () => {};
      vi.spyOn(savedBuildService, 'list').mockReturnValue(
        new Promise((resolve) => {
          resolveList = resolve;
        })
      );
      loginAs('user-a');
      const pendingLoad = store().load();
      useAuthStore.getState().clearSession();
      await store().load();

      resolveList([makeBuild(1, { name: 'Riêng tư của A' })]);
      await pendingLoad;
      expect(store().owner).toBe(GUEST_OWNER);
      expect(store().builds).toEqual([]);
    });

    it('TC-UC2-48b: đăng xuất khi đang lưu thì không ghi vào danh sách hay trình duyệt', async () => {
      let resolveSave: (build: SavedBuild) => void = () => {};
      vi.spyOn(savedBuildService, 'save').mockReturnValue(
        new Promise((resolve) => {
          resolveSave = resolve;
        })
      );
      loginAs('user-a');
      const pendingSave = store().save(1, saveInput());
      useAuthStore.getState().clearSession();
      await store().load();

      resolveSave(makeBuild(1));
      await expect(pendingSave).resolves.toBeNull();
      expect(store().builds).toEqual([]);
      expect(readGuestKey()).toBeNull();
    });

    it('API lỗi thì báo lỗi, không chuyển sang lưu trên trình duyệt', async () => {
      loginAs('user-a');
      vi.spyOn(savedBuildService, 'list').mockRejectedValue(new AxiosError('Network Error'));
      await store().load();
      expect(store().status).toBe('error');
      expect(store().errorMessage).toContain('Không kết nối được máy chủ');

      vi.spyOn(savedBuildService, 'save').mockRejectedValue(new AxiosError('Network Error'));
      await expect(store().save(1, saveInput())).rejects.toThrow('Không kết nối được máy chủ');
      expect(readGuestKey()).toBeNull();

      vi.spyOn(savedBuildService, 'list').mockRejectedValue(makeApiError(401, 'UNAUTHORIZED', 'x'));
      await store().load();
      expect(store().errorMessage).toContain('Phiên đăng nhập đã hết hạn');
    });

    it('409 từ máy khác: tải lại danh sách rồi báo để khách chọn lại', async () => {
      loginAs('user-a');
      const listSpy = vi.spyOn(savedBuildService, 'list').mockResolvedValue([]);
      await store().load();
      listSpy.mockResolvedValue([makeBuild(1, { name: 'Lưu từ máy khác' })]);
      vi.spyOn(savedBuildService, 'save').mockRejectedValue(
        makeApiError(409, 'SAVED_BUILD_SLOT_OCCUPIED', 'Ô lưu này đã có cấu hình')
      );

      await expect(store().save(1, saveInput())).rejects.toThrow('Ô lưu này đã có cấu hình');
      expect(store().builds.map((build) => build.name)).toEqual(['Lưu từ máy khác']);
    });

    it('nội dung ô đang mở bị thay từ máy khác thì nháp thành chưa lưu', async () => {
      loginAs('user-a');
      usePCBuilderStore.getState().loadFromResolved(
        [{ slot_code: 'CPU', quantity: 1, product: makeCpu() }],
        null,
        { owner: 'user-a', slot_no: 1, name: 'Cũ', signature: 'cpu-1:1' }
      );
      const listSpy = vi
        .spyOn(savedBuildService, 'list')
        .mockResolvedValue([makeBuild(1, { name: 'Đổi tên', items: [{ product_id: 'cpu-1', quantity: 1 }] })]);
      await store().load();
      expect(usePCBuilderStore.getState().activeBuild?.name).toBe('Đổi tên');

      listSpy.mockResolvedValue([makeBuild(1)]);
      await store().load();
      expect(usePCBuilderStore.getState().activeBuild).toBeNull();
    });
  });

  it('bản nháp lưu activeBuild cùng linh kiện và bỏ qua giá trị hỏng', async () => {
    const activeBuild = { owner: GUEST_OWNER, slot_no: 2, name: 'PC', signature: 'cpu-1:1' };
    usePCBuilderStore
      .getState()
      .loadFromResolved([{ slot_code: 'CPU', quantity: 1, product: makeCpu() }], null, activeBuild);
    const persisted = JSON.parse(localStorage.getItem(PC_BUILDER_STORAGE_KEY)!);
    expect(persisted.state.activeBuild).toEqual(activeBuild);

    await usePCBuilderStore.persist.rehydrate();
    expect(usePCBuilderStore.getState().activeBuild).toEqual(activeBuild);

    persisted.state.activeBuild = { owner: GUEST_OWNER };
    localStorage.setItem(PC_BUILDER_STORAGE_KEY, JSON.stringify(persisted));
    await usePCBuilderStore.persist.rehydrate();
    expect(usePCBuilderStore.getState().activeBuild).toBeNull();
    expect(usePCBuilderStore.getState().coreSlots.CPU).toHaveLength(1);
  });
});
