import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { AxiosResponse } from 'axios';
import App from './App';
import apiClient from './services/apiClient';
import { SEARCH_MODE_STORAGE_KEY, useSearchModeStore } from './stores/useSearchModeStore';
import { serverError } from './test/apiErrors';

const PRODUCT = {
  product_id: 'prod-1',
  name: 'ASUS Dual RTX 4060',
  brand: 'ASUS',
  category_code: 'GPU',
  category_name: 'Card đồ họa',
  image_url: '',
  price: 7_990_000,
  in_stock: true,
  benchmark_score: 85,
  key_specs: {},
};
const AI_NOTICE = 'AI tạm thời không khả dụng, hiển thị kết quả tìm kiếm theo từ khóa.';
const TIMEOUT_ERROR = Object.assign(new Error('timeout of 30000ms exceeded'), { isAxiosError: true, code: 'ECONNABORTED' });

const ok = (data: unknown) => ({ data: { success: true, status_code: 200, message: 'OK', data } }) as AxiosResponse;
const productList = (items: unknown[]) =>
  ok({ content: items, page: 0, size: 12, total_elements: items.length, total_pages: 1, first: true, last: true });

const mockGet = () =>
  vi.spyOn(apiClient, 'get').mockImplementation(async (url) =>
    url === '/api/v1/products' ? productList([PRODUCT]) : ok([])
  );
const sentKeywords = (get: ReturnType<typeof mockGet>) =>
  get.mock.calls
    .filter(([url]) => url === '/api/v1/products')
    .map(([, config]) => (config?.params as { search?: string }).search)
    .filter(Boolean);

function openApp(path: string) {
  window.history.pushState({}, '', path);
  render(<App />);
}
const currentUrl = () => decodeURIComponent(window.location.pathname + window.location.search);
const header = () => within(screen.getByRole('banner'));
const page = () => within(screen.getByRole('main'));
const modeButton = (area: ReturnType<typeof page>, name: string) => area.getByRole('button', { name });

function searchFromHeader(text: string) {
  fireEvent.change(header().getByRole('textbox'), { target: { value: text } });
  fireEvent.submit(header().getByRole('textbox'));
}

describe('Chuyển đổi tìm kiếm AI và tìm kiếm thường (DD-UC1-SEARCH-MODE)', () => {
  let get: ReturnType<typeof mockGet>;

  beforeEach(() => {
    localStorage.clear();
    useSearchModeStore.setState({ mode: 'ai' });
    get = mockGet();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    window.history.pushState({}, '', '/');
  });

  it('TC-CHAT-35: Mặc định là AI; chọn Thường thì tìm ra /products và giữ cho lần sau', async () => {
    const post = vi.spyOn(apiClient, 'post').mockResolvedValue(ok({ reply: 'Đã trả lời.' }));
    openApp('/');
    expect(modeButton(header(), 'AI')).toHaveAttribute('aria-pressed', 'true');

    // Chưa có câu tìm thì chỉ đổi chế độ, ở mọi ô tìm kiếm
    fireEvent.click(modeButton(header(), 'Thường'));
    expect(currentUrl()).toBe('/');
    expect(modeButton(page(), 'Thường')).toHaveAttribute('aria-pressed', 'true');
    expect(page().queryByText('Gợi ý:')).not.toBeInTheDocument();

    searchFromHeader('RTX 4060');
    expect(currentUrl()).toBe('/products?search=RTX 4060');
    expect(await screen.findByText(/cho "RTX 4060"/)).toBeInTheDocument();
    expect(sentKeywords(get)).toEqual(['RTX 4060']);
    expect(post).not.toHaveBeenCalled();
    expect(localStorage.getItem(SEARCH_MODE_STORAGE_KEY)).toContain('"keyword"');

    cleanup();
    openApp('/');
    expect(modeButton(header(), 'Thường')).toHaveAttribute('aria-pressed', 'true');
  });

  it('TC-CHAT-35: Đổi sang AI khi đang xem kết quả thường thì hỏi AI ngay', async () => {
    const post = vi.spyOn(apiClient, 'post').mockResolvedValue(ok({ reply: 'Đã trả lời.' }));
    openApp('/products?search=card');

    fireEvent.click(modeButton(page(), 'AI'));

    expect(currentUrl()).toBe('/ai-search?q=card');
    expect(await screen.findByText('Đã trả lời.')).toBeInTheDocument();
    expect(post).toHaveBeenCalledWith('/api/v1/ai/chat', { message: 'card' }, expect.anything());
  });

  it.each([
    ['trả lời', (done: Settle) => done.resolve(ok({ reply: 'Về muộn.' }))],
    ['lỗi', (done: Settle) => done.reject(serverError(500, 'INTERNAL_SERVER_ERROR', 'Lỗi máy chủ'))],
  ])('TC-CHAT-36: Bấm Thường khi đang chờ thì chuyển ngay; sau đó AI %s cũng không ảnh hưởng', async (_case, settle) => {
    let done: Settle = { resolve: () => {}, reject: () => {} };
    vi.spyOn(apiClient, 'post').mockReturnValue(new Promise((resolve, reject) => (done = { resolve, reject })));
    openApp('/ai-search?q=card');
    expect(await screen.findByText('Đang phân tích cấu hình')).toBeInTheDocument();

    fireEvent.click(modeButton(page(), 'Thường'));
    expect(currentUrl()).toBe('/products?search=card');
    expect(await screen.findByText(PRODUCT.name)).toBeInTheDocument();

    await act(async () => settle(done));
    expect(currentUrl()).toBe('/products?search=card');
    expect(screen.queryByText('Về muộn.')).not.toBeInTheDocument();
    expect(screen.queryByText(AI_NOTICE)).not.toBeInTheDocument();
  });

  it.each([
    ['server trả 500', () => Promise.reject(serverError(500, 'INTERNAL_SERVER_ERROR', 'Lỗi máy chủ'))],
    ['quá 30 giây', () => Promise.reject(TIMEOUT_ERROR)],
    ['câu dự phòng của server', () => Promise.resolve(ok({ reply: 'Câu viết sẵn 5.390.000đ', is_fallback: true }))],
  ])('TC-CHAT-37: %s thì tự chuyển sang tìm thường, thử lại được với AI', async (_case, respond) => {
    const post = vi.spyOn(apiClient, 'post').mockImplementationOnce(respond);
    openApp('/ai-search?q=card asus');

    const notice = await screen.findByRole('alert');
    expect(notice).toHaveTextContent(AI_NOTICE);
    expect(currentUrl()).toBe('/products?search=card asus');
    expect(await screen.findByText(PRODUCT.name)).toBeInTheDocument();
    expect(sentKeywords(get)).toEqual(['card asus']);
    expect(screen.queryByText(/Câu viết sẵn/)).not.toBeInTheDocument();
    // Khách không chọn tìm thường, nên lần tìm sau vẫn hỏi AI
    expect(useSearchModeStore.getState().mode).toBe('ai');
    expect(modeButton(header(), 'AI')).toHaveAttribute('aria-pressed', 'true');

    post.mockResolvedValueOnce(ok({ reply: 'Đã trả lời.' }));
    fireEvent.click(within(notice).getByRole('button', { name: 'Thử lại với AI' }));
    expect(currentUrl()).toBe('/ai-search?q=card asus');
    expect(await screen.findByText('Đã trả lời.')).toBeInTheDocument();
  });

  it('TC-CHAT-37: Đang xem kết quả do AI lỗi mà chọn Thường thì hết thông báo', async () => {
    vi.spyOn(apiClient, 'post').mockRejectedValue(serverError(500, 'INTERNAL_SERVER_ERROR', 'Lỗi máy chủ'));
    openApp('/ai-search?q=card');
    expect(await screen.findByRole('alert')).toHaveTextContent(AI_NOTICE);

    fireEvent.click(modeButton(page(), 'Thường'));

    await waitFor(() => expect(screen.queryByText(AI_NOTICE)).not.toBeInTheDocument());
    expect(currentUrl()).toBe('/products?search=card');
    expect(modeButton(header(), 'Thường')).toHaveAttribute('aria-pressed', 'true');
  });

  it('TC-CHAT-37: Lọc, sắp xếp kết quả do AI lỗi vẫn giữ chế độ AI; thử lại gửi đủ câu hỏi gốc', async () => {
    const question = 'đ'.repeat(300);
    const post = vi.spyOn(apiClient, 'post').mockRejectedValueOnce(serverError(500, 'INTERNAL_SERVER_ERROR', 'Lỗi máy chủ'));
    openApp(`/ai-search?q=${question}`);
    expect(await screen.findByRole('alert')).toHaveTextContent(AI_NOTICE);

    fireEvent.change(page().getByDisplayValue('Mới nhất'), { target: { value: 'price_asc' } });
    expect(currentUrl()).toContain('sort=price_asc');
    expect(modeButton(header(), 'AI')).toHaveAttribute('aria-pressed', 'true');

    post.mockResolvedValueOnce(ok({ reply: 'Đã trả lời.' }));
    fireEvent.click(within(screen.getByRole('alert')).getByRole('button', { name: 'Thử lại với AI' }));
    expect(await screen.findByText('Đã trả lời.')).toBeInTheDocument();
    expect(post).toHaveBeenLastCalledWith('/api/v1/ai/chat', { message: question }, expect.anything());
  });

  it('TC-CHAT-38: Công tắc theo kết quả đang xem khi bấm Back', async () => {
    vi.spyOn(apiClient, 'post').mockResolvedValue(ok({ reply: 'Đã trả lời.' }));
    openApp('/products?search=card');
    fireEvent.click(modeButton(page(), 'AI'));
    expect(await screen.findByText('Đã trả lời.')).toBeInTheDocument();

    act(() => window.history.back());

    expect(await screen.findByText(/Tìm thấy/)).toHaveTextContent('cho "card"');
    expect(currentUrl()).toBe('/products?search=card');
    expect(modeButton(header(), 'Thường')).toHaveAttribute('aria-pressed', 'true');
  });

  it('TC-CHAT-38: Giá trị lưu hỏng thì về AI', async () => {
    for (const broken of ['{"state":{"mode":"abc"},"version":0}', 'không phải JSON', '{"state":null,"version":0}']) {
      useSearchModeStore.setState({ mode: 'ai' });
      localStorage.setItem(SEARCH_MODE_STORAGE_KEY, broken);
      await useSearchModeStore.persist.rehydrate();
      expect(useSearchModeStore.getState().mode).toBe('ai');
    }
  });

  it('TC-CHAT-38: Câu rỗng mở toàn bộ sản phẩm, câu quá dài cắt còn 200 ký tự', async () => {
    useSearchModeStore.setState({ mode: 'keyword' });
    openApp('/');
    searchFromHeader('   ');
    expect(currentUrl()).toBe('/products');

    searchFromHeader('đ'.repeat(300));
    expect(currentUrl()).toBe(`/products?search=${'đ'.repeat(200)}`);
    await waitFor(() => expect(sentKeywords(get)).toEqual(['đ'.repeat(200)]));

    // Server đếm mỗi emoji là 2 ký tự, và không được cắt đôi một emoji
    searchFromHeader('a' + '🎮'.repeat(150));
    expect(currentUrl()).toBe(`/products?search=a${'🎮'.repeat(99)}`);
  });
});

interface Settle {
  resolve: (value: AxiosResponse) => void;
  reject: (reason: unknown) => void;
}
