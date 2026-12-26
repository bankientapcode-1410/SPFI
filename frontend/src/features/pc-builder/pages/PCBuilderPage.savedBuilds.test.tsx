import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { PCBuilderPage } from './PCBuilderPage';
import { encodeBuildCode } from '@/features/pc-builder/utils/buildCode';
import type {
  PCBuilderEvaluateResponse,
  ResolveBuildRequest,
  SavedBuild,
  StockIssueDTO,
} from '@/features/pc-builder/types/builder.types';
import type { ProductSummaryDTO } from '@/features/product-catalog/types/product.types';
import { pcBuilderService } from '@/services/pcBuilderService';
import { savedBuildService } from '@/services/savedBuildService';
import { serverError } from '@/test/apiErrors';
import { useAuthStore } from '@/stores/useAuthStore';
import { usePCBuilderStore } from '@/stores/usePCBuilderStore';
import {
  GUEST_OWNER,
  SAVED_BUILDS_STORAGE_KEY,
  useSavedBuildsStore,
} from '@/stores/useSavedBuildsStore';

const CATEGORY_BY_ID: Record<string, string> = {
  'cpu-draft': 'CPU',
  'cpu-saved': 'CPU',
  'gpu-old': 'GPU',
  'ram-oos': 'RAM',
};

const makeProduct = (productId: string): ProductSummaryDTO => ({
  product_id: productId,
  name: `Tên ${productId}`,
  brand: 'ASUS',
  category_code: CATEGORY_BY_ID[productId],
  category_name: CATEGORY_BY_ID[productId],
  image_url: '',
  price: 1_000_000,
  in_stock: true,
  benchmark_score: 80,
  key_specs: {},
});

const makeEvaluation = (
  overrides: Partial<PCBuilderEvaluateResponse> = {}
): PCBuilderEvaluateResponse => ({
  compatibility: { is_compatible: true, errors: [], warnings: [], info: [] },
  telemetry: {
    total_price: 1_000_000,
    estimated_tdp_w: 100,
    recommended_psu_w: 450,
    selected_psu_wattage_w: null,
    psu_load_percent: null,
    balance_index: null,
    balance_label: 'CHƯA ĐỦ DỮ LIỆU',
    selected_core_slots: 1,
    total_core_slots: 8,
    evaluation_time_ms: 1,
  },
  slot_statuses: {},
  gate_status: 'READY_SAFE',
  stock_issues: [],
  missing_recommended_slots: [],
  ...overrides,
});

const ok = <T,>(data: T) => ({
  success: true,
  status_code: 200,
  message: 'OK',
  data,
  timestamp: '',
});

/** Giả lập /resolve: ID không có trong CATEGORY_BY_ID là không tồn tại trong DB. */
const mockResolve = (evaluation = makeEvaluation()) =>
  vi
    .spyOn(pcBuilderService, 'resolveShareBuild')
    .mockImplementation(async ({ items }: ResolveBuildRequest) =>
      ok({
        resolved_items: items
          .filter((item) => CATEGORY_BY_ID[item.product_id])
          .map((item) => ({
            slot_code: CATEGORY_BY_ID[item.product_id],
            quantity: item.quantity,
            product: makeProduct(item.product_id),
          })),
        dropped_product_ids: items
          .map((item) => item.product_id)
          .filter((id) => !CATEGORY_BY_ID[id]),
        evaluation,
      })
    );

const makeBuild = (slotNo: number, name: string, ids: string[]): SavedBuild => ({
  slot_no: slotNo,
  name,
  items: ids.map((product_id) => ({ product_id, quantity: 1 })),
  items_count: ids.length,
  saved_total_price: 9_000_000,
  updated_at: '2026-12-24T10:15:00',
});

const seedGuest = (...builds: SavedBuild[]) =>
  localStorage.setItem(SAVED_BUILDS_STORAGE_KEY, JSON.stringify({ version: 1, builds }));

const guestNames = () =>
  (JSON.parse(localStorage.getItem(SAVED_BUILDS_STORAGE_KEY) ?? '{"builds":[]}').builds as SavedBuild[]).map(
    (build) => `${build.slot_no}:${build.name}`
  );

const setDraft = (productId = 'cpu-draft') =>
  usePCBuilderStore
    .getState()
    .loadFromResolved(
      [{ slot_code: CATEGORY_BY_ID[productId], quantity: 1, product: makeProduct(productId) }],
      makeEvaluation()
    );

const draftIds = () =>
  usePCBuilderStore
    .getState()
    .getSelectedItemsInput()
    .map((item) => item.product_id);

const LocationProbe = () => <output data-testid="location">{useLocation().search}</output>;

const renderPage = (url = '/builder') =>
  render(
    <MemoryRouter initialEntries={[url]}>
      <Routes>
        <Route
          path="/builder"
          element={
            <>
              <PCBuilderPage />
              <LocationProbe />
            </>
          }
        />
      </Routes>
    </MemoryRouter>
  );

const importCode = (code: string) => {
  fireEvent.click(screen.getByTestId('builder-import-code-btn'));
  fireEvent.change(screen.getByTestId('import-code-input'), { target: { value: code } });
  fireEvent.click(screen.getByTestId('import-code-submit-btn'));
};

describe('PCBuilderPage: bản lưu và mã cấu hình', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    useAuthStore.getState().clearSession();
    usePCBuilderStore.getState().clearBuild();
    useSavedBuildsStore.setState({
      owner: GUEST_OWNER,
      builds: [],
      status: 'idle',
      errorMessage: null,
      guestBuildsCount: 0,
    });
    vi.spyOn(pcBuilderService, 'evaluateBuild').mockResolvedValue(ok(makeEvaluation()));
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('luôn hiện đủ 5 ô và lưu nháp vào ô trống đầu tiên', async () => {
    seedGuest(makeBuild(1, 'Bản A', ['cpu-saved']));
    setDraft();
    renderPage();

    const panel = screen.getByTestId('saved-builds-panel');
    expect(panel).toHaveTextContent('Cấu hình đã lưu (1/5)');
    expect(within(panel).getAllByText('Trống')).toHaveLength(4);
    expect(panel).toHaveTextContent('Bản lưu nằm trên trình duyệt này');

    fireEvent.click(screen.getByTestId('builder-save-build-btn'));
    expect(screen.getByTestId('save-build-slot-2')).toBeChecked();
    fireEvent.change(screen.getByTestId('save-build-name-input'), {
      target: { value: 'Bản B' },
    });
    fireEvent.click(screen.getByTestId('save-build-submit-btn'));

    await waitFor(() => expect(guestNames()).toEqual(['1:Bản A', '2:Bản B']));
    expect(screen.queryByTestId('save-build-modal')).not.toBeInTheDocument();
    expect(screen.getByTestId('builder-active-build')).toHaveTextContent('Đang mở: Bản B');
    expect(screen.getByTestId('builder-active-build')).not.toHaveTextContent('Chưa lưu thay đổi');
  });

  it('ô đã có thì phải xác nhận mới ghi đè; đủ 5 bản thì khách tự chọn ô', async () => {
    seedGuest(...[1, 2, 3, 4, 5].map((slot) => makeBuild(slot, `Bản ${slot}`, ['cpu-saved'])));
    setDraft();
    renderPage();
    fireEvent.click(screen.getByTestId('builder-save-build-btn'));

    fireEvent.change(screen.getByTestId('save-build-name-input'), { target: { value: 'Mới' } });
    fireEvent.click(screen.getByTestId('save-build-submit-btn'));
    expect(await screen.findByRole('alert')).toHaveTextContent('chọn một ô để ghi đè');

    fireEvent.click(screen.getByTestId('save-build-slot-3'));
    fireEvent.click(screen.getByTestId('save-build-submit-btn'));
    expect(await screen.findByRole('alert')).toHaveTextContent('Ô 3 đang có “Bản 3”');
    expect(guestNames()).toContain('3:Bản 3');

    fireEvent.click(screen.getByTestId('save-build-overwrite-btn'));
    await waitFor(() => expect(guestNames()).toContain('3:Mới'));
    expect(guestNames()).toHaveLength(5);
  });

  describe('TC-UC2-49: hỏi trước khi thay bản nháp', () => {
    it('nháp trống hoặc đã lưu thì mở ngay, không hỏi', async () => {
      seedGuest(makeBuild(1, 'Bản A', ['cpu-saved']), makeBuild(2, 'Bản B', ['cpu-draft']));
      mockResolve();
      renderPage();

      fireEvent.click(screen.getByTestId('saved-build-open-1'));
      await waitFor(() => expect(draftIds()).toEqual(['cpu-saved']));
      expect(screen.getByTestId('builder-active-build')).toHaveTextContent('Bản A');

      fireEvent.click(screen.getByTestId('saved-build-open-2'));
      expect(screen.queryByTestId('replace-draft-modal')).not.toBeInTheDocument();
      await waitFor(() => expect(draftIds()).toEqual(['cpu-draft']));
    });

    it('chọn Hủy thì nháp giữ nguyên, chọn Thay luôn thì thay và không lưu', async () => {
      seedGuest(makeBuild(1, 'Bản A', ['cpu-saved']));
      const resolveSpy = mockResolve();
      setDraft();
      renderPage();

      fireEvent.click(screen.getByTestId('saved-build-open-1'));
      expect(screen.getByTestId('replace-draft-modal')).toHaveTextContent('bản lưu “Bản A”');
      fireEvent.click(screen.getByTestId('replace-draft-cancel-btn'));
      expect(screen.queryByTestId('replace-draft-modal')).not.toBeInTheDocument();
      expect(resolveSpy).not.toHaveBeenCalled();
      expect(draftIds()).toEqual(['cpu-draft']);

      fireEvent.click(screen.getByTestId('saved-build-open-1'));
      fireEvent.click(screen.getByTestId('replace-draft-now-btn'));
      await waitFor(() => expect(draftIds()).toEqual(['cpu-saved']));
      expect(guestNames()).toEqual(['1:Bản A']);
    });

    it('chọn Lưu rồi thay thì lưu nháp vào ô khác rồi mới mở; ô đang chờ mở bị khóa', async () => {
      seedGuest(makeBuild(1, 'Bản A', ['cpu-saved']));
      mockResolve();
      setDraft();
      renderPage();

      fireEvent.click(screen.getByTestId('saved-build-open-1'));
      fireEvent.click(screen.getByTestId('replace-draft-save-btn'));
      expect(screen.queryByTestId('replace-draft-modal')).not.toBeInTheDocument();
      expect(screen.getByTestId('save-build-slot-1')).toBeDisabled();
      expect(screen.getByTestId('save-build-slot-2')).toBeChecked();

      // Đóng hộp thoại lưu thì quay lại câu hỏi, chưa thay gì.
      fireEvent.keyDown(window, { key: 'Escape' });
      expect(screen.getByTestId('replace-draft-modal')).toBeInTheDocument();
      expect(draftIds()).toEqual(['cpu-draft']);

      fireEvent.click(screen.getByTestId('replace-draft-save-btn'));
      fireEvent.click(screen.getByTestId('save-build-submit-btn'));
      await waitFor(() => expect(draftIds()).toEqual(['cpu-saved']));
      expect(guestNames()).toEqual(['1:Bản A', '2:Cấu hình 2']);
      expect(screen.getByTestId('builder-active-build')).toHaveTextContent('Bản A');
    });

    it('sửa linh kiện sau khi mở thì hiện nhãn chưa lưu và lần mở sau phải hỏi', async () => {
      seedGuest(makeBuild(1, 'Bản A', ['cpu-saved']));
      mockResolve();
      renderPage();
      fireEvent.click(screen.getByTestId('saved-build-open-1'));
      await waitFor(() => expect(draftIds()).toEqual(['cpu-saved']));

      usePCBuilderStore.getState().selectProduct('RAM', makeProduct('ram-oos'));
      await waitFor(() =>
        expect(screen.getByTestId('builder-active-build')).toHaveTextContent('Chưa lưu thay đổi')
      );
      fireEvent.click(screen.getByTestId('saved-build-open-1'));
      expect(screen.getByTestId('replace-draft-modal')).toBeInTheDocument();
    });
  });

  describe('TC-UC2-50: nhập mã', () => {
    it('báo lỗi ngay trong hộp thoại khi mã sai', () => {
      setDraft();
      renderPage();
      importCode('không phải mã');
      expect(screen.getByTestId('import-code-modal')).toHaveTextContent(
        'Đây không phải mã cấu hình SmartPC'
      );
      expect(draftIds()).toEqual(['cpu-draft']);
    });

    it('nạp phần còn lại và cảnh báo khi có 1 linh kiện không tồn tại', async () => {
      mockResolve();
      renderPage();
      importCode(
        encodeBuildCode([
          { product_id: 'cpu-saved', quantity: 1 },
          { product_id: 'ghost', quantity: 1 },
        ])
      );
      await waitFor(() => expect(draftIds()).toEqual(['cpu-saved']));
      expect(screen.getByTestId('builder-share-notice')).toHaveTextContent('ghost');
      expect(screen.queryByTestId('builder-active-build')).not.toBeInTheDocument();
    });

    it.each([
      ['mọi linh kiện đều không tồn tại', makeEvaluation(), 'còn tồn tại trên hệ thống'],
      ['mất mạng', makeEvaluation({ is_offline_mock: true }), 'Không kết nối được máy chủ'],
    ])('giữ nguyên nháp khi %s', async (_label, evaluation, message) => {
      mockResolve(evaluation);
      setDraft();
      renderPage();
      importCode(encodeBuildCode([{ product_id: 'ghost', quantity: 1 }]));
      fireEvent.click(screen.getByTestId('replace-draft-now-btn'));

      expect(await screen.findByTestId('builder-share-notice')).toHaveTextContent(message);
      expect(draftIds()).toEqual(['cpu-draft']);
    });
  });

  it('TC-UC2-51b: trình duyệt chặn bộ nhớ tạm thì hiện mã để tự chép', async () => {
    seedGuest(makeBuild(1, 'Bản A', ['cpu-saved']));
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: vi.fn().mockRejectedValue(new Error('denied')) },
    });
    renderPage();
    fireEvent.click(screen.getByTestId('saved-build-copy-1'));
    expect(await screen.findByTestId('build-code-field')).toHaveValue(
      encodeBuildCode([{ product_id: 'cpu-saved', quantity: 1 }])
    );
  });

  it('TC-UC2-55: món ngừng bán và hết hàng vẫn ở đúng khe, có thông báo và khóa nút thêm vào giỏ', async () => {
    const issue = (
      product_id: string,
      issue_type: StockIssueDTO['issue_type']
    ): StockIssueDTO => ({
      product_id,
      name: product_id,
      slot_code: CATEGORY_BY_ID[product_id],
      requested_quantity: 1,
      available_stock: 0,
      reason: '',
      issue_type,
    });
    seedGuest(makeBuild(1, 'Bản cũ', ['cpu-saved', 'gpu-old', 'ram-oos']));
    mockResolve(
      makeEvaluation({
        gate_status: 'BLOCKED_OUT_OF_STOCK',
        stock_issues: [issue('gpu-old', 'DISCONTINUED'), issue('ram-oos', 'OUT_OF_STOCK')],
      })
    );
    renderPage();
    fireEvent.click(screen.getByTestId('saved-build-open-1'));

    expect(await screen.findByTestId('stock-notice-gpu-old')).toHaveTextContent(
      'đã ngừng kinh doanh'
    );
    expect(screen.getByTestId('stock-notice-ram-oos')).toHaveTextContent('đã hết hàng');
    expect(screen.queryByTestId('stock-notice-cpu-saved')).not.toBeInTheDocument();
    expect(screen.getByTestId('builder-share-notice')).toHaveTextContent('2 linh kiện');

    const gpuRow = document.getElementById('builder-slot-GPU')!;
    expect(gpuRow).toHaveTextContent('Ngừng kinh doanh');
    expect(gpuRow.querySelector('a[href="/products/gpu-old"]')).toBeNull();
    expect(document.querySelector('a[href="/products/ram-oos"]')).not.toBeNull();

    const cta = screen.getByTestId('builder-gate-cta-btn');
    expect(cta).toBeDisabled();
    expect(cta).toHaveTextContent('Có 2 linh kiện hết hàng / ngừng bán');
  });

  describe('TC-UC2-57: link ?items=', () => {
    it('nháp trống thì nạp ngay và xóa ?items= khỏi URL', async () => {
      mockResolve();
      renderPage('/builder?items=cpu-saved:1');
      await waitFor(() => expect(draftIds()).toEqual(['cpu-saved']));
      await waitFor(() => expect(screen.getByTestId('location')).toBeEmptyDOMElement());
      expect(screen.queryByTestId('replace-draft-modal')).not.toBeInTheDocument();
    });

    it('nháp chưa lưu thì hỏi; Hủy giữ nguyên nháp, xóa ?items= và vẫn đánh giá nháp', async () => {
      const resolveSpy = mockResolve();
      setDraft();
      usePCBuilderStore.getState().setEvaluation(null);
      renderPage('/builder?items=cpu-saved:1');

      expect(screen.getByTestId('replace-draft-modal')).toHaveTextContent('liên kết cấu hình');
      fireEvent.click(screen.getByTestId('replace-draft-cancel-btn'));
      await waitFor(() => expect(screen.getByTestId('location')).toBeEmptyDOMElement());
      expect(draftIds()).toEqual(['cpu-draft']);
      expect(resolveSpy).not.toHaveBeenCalled();
      await waitFor(() => expect(screen.getByTestId('builder-gate-cta-btn')).toBeEnabled());
    });

    it('nháp chưa lưu, chọn Lưu rồi thay', async () => {
      mockResolve();
      setDraft();
      renderPage('/builder?items=cpu-saved:1');
      fireEvent.click(screen.getByTestId('replace-draft-save-btn'));
      fireEvent.click(screen.getByTestId('save-build-submit-btn'));
      await waitFor(() => expect(draftIds()).toEqual(['cpu-saved']));
      expect(guestNames()).toEqual(['1:Cấu hình 1']);
      await waitFor(() => expect(screen.getByTestId('location')).toBeEmptyDOMElement());
    });
  });

  it('User: lỗi tải hiện nút Thử lại; xóa phải xác nhận', async () => {
    seedGuest(makeBuild(1, 'Của khách', ['cpu-saved']));
    useAuthStore.getState().setSession(
      {
        access_token: 't',
        refresh_token: 'r',
        token_type: 'Bearer',
        expires_in: 3600,
        redirect_to: '/',
        user: {
          user_id: 'user-a',
          name: 'A',
          email: 'a@example.test',
          role: 'USER',
          auth_provider: 'LOCAL',
          is_active: true,
        },
      },
      true
    );
    const listSpy = vi.spyOn(savedBuildService, 'list').mockRejectedValue(new Error('down'));
    const removeSpy = vi.spyOn(savedBuildService, 'remove').mockResolvedValue();
    renderPage();

    const retry = await screen.findByTestId('saved-builds-retry-btn');
    expect(screen.getByTestId('saved-builds-panel')).not.toHaveTextContent('Của khách');

    listSpy.mockResolvedValue([makeBuild(4, 'Của tài khoản', ['cpu-saved'])]);
    fireEvent.click(retry);
    fireEvent.click(await screen.findByTestId('saved-build-delete-4'));
    expect(removeSpy).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId('saved-build-confirm-delete-4'));

    await waitFor(() => expect(removeSpy).toHaveBeenCalledWith(4));
    await waitFor(() =>
      expect(screen.getByTestId('saved-builds-panel')).toHaveTextContent('Cấu hình đã lưu (0/5)')
    );
    expect(screen.getByTestId('saved-builds-panel')).toHaveTextContent('đăng xuất để xem lại');
    expect(guestNames()).toEqual(['1:Của khách']);
  });

  it('TC-UC2-70: mở bản lưu nhận 500 giữ nguyên nháp và hiện câu lỗi của server', async () => {
    setDraft();
    seedGuest(makeBuild(2, 'Bản lỗi', ['cpu-saved']));
    vi.spyOn(pcBuilderService, 'resolveShareBuild').mockRejectedValueOnce(
      serverError(500, 'INTERNAL_SERVER_ERROR', 'Máy chủ không khôi phục được bản lưu.')
    );
    renderPage();

    fireEvent.click(screen.getByTestId('saved-build-open-2'));
    fireEvent.click(screen.getByTestId('replace-draft-now-btn'));
    const notice = await screen.findByTestId('builder-share-notice');
    expect(notice).toHaveTextContent('Không thể mở bản lưu “Bản lỗi”. Máy chủ không khôi phục được bản lưu.');
    expect(draftIds()).toEqual(['cpu-draft']);
  });
});
