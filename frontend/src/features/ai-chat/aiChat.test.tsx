import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { AxiosError, AxiosHeaders, type AxiosResponse } from 'axios';
import { MemoryRouter } from 'react-router-dom';
import apiClient from '@/services/apiClient';
import { aiChatService } from '@/services/aiChatService';
import { MOCK_PRODUCTS } from '@/services/mockData';
import { productService } from '@/services/productService';
import { useCartStore } from '@/stores/useCartStore';
import { usePCBuilderStore } from '@/stores/usePCBuilderStore';
import { NETWORK_ERROR, OFFLINE_ERRORS, serverError } from '@/test/apiErrors';
import type { AdminProductDTO } from '../product-catalog/types/product.types';
import { AIChatWidget } from './components/AIChatWidget';
import { ChatProductCard } from './components/ChatProductCard';
import { AISearchPage } from './pages/AISearchPage';
import type { ChatResponse } from './types/chat.types';

const inStock = (categoryCode: string) =>
  MOCK_PRODUCTS.find((p) => p.category.category_code === categoryCode && p.stock_quantity > 0)!;
const cpu = inStock('CPU');
const gpu = inStock('GPU');

const buildAnswer: ChatResponse = {
  reply: [
    '### Cấu hình đề xuất',
    `1. **CPU:** ${cpu.name}`,
    '   - **Giải thích:** Lý do chọn CPU.',
    `2. **Card:** ${gpu.name}`,
    '   - **Giải thích:** Lý do chọn card.',
    '---',
    'Tổng kết cuối bài.',
    '*Lưu ý:* giá **đã gồm** VAT.',
  ].join('\n'),
  recommended_product_ids: [cpu.product_id, gpu.product_id],
  suggestions: [],
  is_fallback: false,
};

const SERVER_ERROR = serverError(500, 'INTERNAL_SERVER_ERROR', 'Đã xảy ra lỗi máy chủ nội bộ. Vui lòng thử lại sau.');

/** API sản phẩm giả: chỉ có các sản phẩm được truyền vào, mã khác trả 404. */
function serveProducts(
  products: AdminProductDTO[],
  { failingIds = [], failList = false, error = SERVER_ERROR }: { failingIds?: string[]; failList?: boolean; error?: unknown } = {}
) {
  return vi.spyOn(apiClient, 'get').mockImplementation(async (url, config) => {
    if (url === '/api/v1/products') {
      if (failList) throw error;
      const { category, brand } = config?.params as { category?: string; brand?: string };
      const content = products
        .filter((p) => !category || p.category.category_code === category)
        .filter((p) => !brand || brand.split(',').includes(p.brand))
        .map((p) => ({
          ...p.category,
          product_id: p.product_id,
          name: p.name,
          brand: p.brand,
          image_url: '',
          price: p.price,
          in_stock: true,
          benchmark_score: p.benchmark_score,
          key_specs: p.specs,
        }));
      return { data: { success: true, data: { content } } };
    }
    const id = url.replace('/api/v1/products/', '');
    if (failingIds.includes(id)) throw error;
    const product = products.find((p) => p.product_id === id);
    if (!product) throw serverError(404, 'PROD_NOT_FOUND', 'Không tìm thấy thông tin sản phẩm');
    return { data: { success: true, data: { ...product, in_stock: true } } };
  });
}

const answer = (data: ChatResponse) => ({ data: { success: true, data } }) as AxiosResponse;

function renderSearch(query: string) {
  return render(
    <MemoryRouter initialEntries={[`/ai-search?q=${encodeURIComponent(query)}`]}>
      <AISearchPage />
    </MemoryRouter>
  );
}

function askInWidget(question: string) {
  render(
    <MemoryRouter>
      <AIChatWidget />
    </MemoryRouter>
  );
  fireEvent.click(screen.getByTitle('Chat tư vấn cấu hình SmartPC'));
  fireEvent.change(screen.getByPlaceholderText('Hỏi về cấu hình PC, VGA, socket CPU'), {
    target: { value: question },
  });
  fireEvent.click(screen.getByTitle('Gửi câu hỏi'));
}

const shownCards = async () =>
  (await screen.findAllByTestId('chat-product-card')).map(
    (card) => card.querySelector('a[title]')?.getAttribute('title')
  );

afterEach(() => {
  cleanup();
  // Hủy lần gọi /evaluate còn chờ, để nó không lọt vào `post` của test sau
  usePCBuilderStore.getState().clearBuild();
  vi.restoreAllMocks();
});

describe('Hiển thị câu tư vấn AI', () => {
  beforeEach(() => {
    serveProducts(MOCK_PRODUCTS);
  });

  it('TC-CHAT-13: Popup và trang tìm kiếm hiện cùng nội dung và cùng thẻ sản phẩm', async () => {
    vi.spyOn(aiChatService, 'sendMessage').mockResolvedValue(buildAnswer);

    renderSearch('build pc');
    const cardsOnPage = await shownCards();
    expect(screen.getByText('Cấu hình đề xuất')).toBeInTheDocument();
    expect(screen.getByText('Tổng kết cuối bài.')).toBeInTheDocument();
    cleanup();

    askInWidget('build pc');
    const cardsInPopup = await shownCards();
    expect(screen.getByText('Cấu hình đề xuất')).toBeInTheDocument();
    expect(screen.getByText('Lý do chọn card.')).toBeInTheDocument();
    expect(screen.getByText('Lưu ý:').tagName).toBe('EM');
    expect(screen.getByText('Tổng kết cuối bài.')).toBeInTheDocument();

    expect(cardsOnPage).toEqual([cpu.name, gpu.name]);
    expect(cardsInPopup).toEqual(cardsOnPage);
  });

  it('Hiện cảnh báo, ẩn nhãn đối soát, và cho thử lại khi câu trả lời bị ngắt', async () => {
    const send = vi.spyOn(aiChatService, 'sendMessage').mockResolvedValue({
      ...buildAnswer,
      warnings: ['Tổng giá 20.530.000đ vượt ngân sách 15.000.000đ.'],
      is_truncated: true,
      is_build_verified: false,
    });

    renderSearch('build pc 15 triệu');

    expect(await screen.findByRole('alert')).toHaveTextContent('20.530.000đ vượt ngân sách');
    expect(screen.queryByText('Đã đối soát tương thích')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }));
    await waitFor(() => expect(send).toHaveBeenCalledTimes(2));
  });

  it('Chỉ hiện nhãn đối soát khi server đã kiểm tra cấu hình', async () => {
    vi.spyOn(aiChatService, 'sendMessage').mockResolvedValue({ ...buildAnswer, is_build_verified: true });

    renderSearch('build pc 25 triệu');

    expect(await screen.findByText('Đã đối soát tương thích')).toBeInTheDocument();
  });
});

describe('Thẻ sản phẩm trong câu tư vấn', () => {
  beforeEach(() => {
    useCartStore.getState().clearCart();
    usePCBuilderStore.getState().clearBuild();
  });

  it('TC-CHAT-14: Nút "Thêm giỏ" và "Builder" cập nhật giỏ hàng và PC Builder thật', async () => {
    const selectProduct = vi.spyOn(usePCBuilderStore.getState(), 'selectProduct');
    render(
      <MemoryRouter>
        <ChatProductCard product={gpu} variant="compact" />
      </MemoryRouter>
    );

    fireEvent.click(screen.getByRole('button', { name: 'Thêm giỏ' }));
    await waitFor(() =>
      expect(useCartStore.getState().items.map((item) => item.product_id)).toContain(gpu.product_id)
    );

    fireEvent.click(screen.getByRole('button', { name: 'Builder' }));
    expect(selectProduct).toHaveBeenCalledWith(
      'GPU',
      expect.objectContaining({ product_id: gpu.product_id, price: gpu.price, in_stock: true })
    );
  });
});

/** Các lỗi khi backend vẫn chạy, và câu người dùng phải thấy. */
const CHAT_ERRORS: [string, unknown, string][] = [
  ['Lỗi 500', SERVER_ERROR, 'Đã xảy ra lỗi máy chủ nội bộ. Vui lòng thử lại sau.'],
  [
    'Lỗi 400',
    serverError(400, 'VALIDATION_ERROR', 'Dữ liệu đầu vào không hợp lệ', [
      { field: 'message', message: 'Nội dung câu hỏi không được vượt quá 2000 ký tự' },
    ]),
    'Nội dung câu hỏi không được vượt quá 2000 ký tự',
  ],
  [
    'Quá 30 giây',
    new AxiosError('timeout of 30000ms exceeded', AxiosError.ECONNABORTED, { headers: new AxiosHeaders() }),
    'Hệ thống phản hồi quá lâu. Vui lòng thử lại.',
  ],
];

const TIMEOUT_ERROR = CHAT_ERRORS[2][1];

const PLACES: [string, (question: string) => void][] = [
  ['/ai-search', renderSearch],
  ['Popup', askInWidget],
];

const chatCards = () => screen.queryAllByTestId('chat-product-card');
const retryIn = (alert: HTMLElement) => fireEvent.click(within(alert).getByRole('button', { name: 'Thử lại' }));

describe('Nguồn sản phẩm khi server chạy tốt', () => {
  const repricedCpu: AdminProductDTO = { ...cpu, price: 1_234_000 };
  const newGpu: AdminProductDTO = { ...gpu, product_id: 'server-only', name: 'Card màn hình Server Only X9', price: 5_678_000 };
  // Có trong dữ liệu giả lập nhưng server không bán
  const mockOnlyId = 'e0000001-0000-0000-0000-000000000101';

  it.each(PLACES)('TC-CHAT-21: %s hiện giá và sản phẩm của server, bỏ mã không còn bán', async (_place, ask) => {
    expect(MOCK_PRODUCTS.some((p) => p.product_id === mockOnlyId)).toBe(true);
    serveProducts([repricedCpu, newGpu]);
    vi.spyOn(apiClient, 'post').mockResolvedValue(
      answer({ reply: 'Gợi ý cho bạn.', recommended_product_ids: [newGpu.product_id, mockOnlyId, cpu.product_id] })
    );

    ask('tư vấn');

    expect(await shownCards()).toEqual([newGpu.name, cpu.name]);
    expect(chatCards()[0]).toHaveTextContent('5.678.000');
    expect(chatCards()[1]).toHaveTextContent('1.234.000');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('TC-CHAT-15: Popup hiện câu dự phòng của server, không kèm thẻ', async () => {
    serveProducts(MOCK_PRODUCTS);
    vi.spyOn(apiClient, 'post').mockResolvedValue(answer({ reply: `Có sẵn: ${cpu.name}`, is_fallback: true }));

    askInWidget('chọn chip nào');

    expect(await screen.findByText(`Có sẵn: ${cpu.name}`)).toBeInTheDocument();
    expect(chatCards()).toHaveLength(0);
  });
});

const productSummary = (product: (typeof MOCK_PRODUCTS)[number]) => ({
  product_id: product.product_id,
  name: product.name,
  brand: product.brand,
  category_code: product.category.category_code,
  category_name: product.category.category_name,
  image_url: product.image_url || '',
  price: product.price,
  in_stock: product.stock_quantity > 0,
  benchmark_score: product.benchmark_score,
  key_specs: { ...product.specs },
});

const semanticResult = (products: (typeof MOCK_PRODUCTS)[number][], engine = 'ELASTICSEARCH_KNN') => ({
  data: {
    success: true,
    status_code: 200,
    message: 'OK',
    data: {
      engine,
      items: products.map((p, idx) => ({ product: productSummary(p), score: 0.9 - idx * 0.05 })),
    },
  },
});

const mockAiPosts = ({
  chat,
  search,
}: {
  chat: (body: unknown) => Promise<unknown>;
  search: (body: unknown) => Promise<unknown>;
}) =>
  vi.spyOn(apiClient, 'post').mockImplementation(((url: string, body: unknown) =>
    url === '/api/v1/ai/search' ? search(body) : chat(body)) as never);

describe('Sản phẩm đề xuất khác qua POST /api/v1/ai/search', () => {
  const newGpu: AdminProductDTO = { ...gpu, product_id: 'server-only', name: 'Card màn hình Server Only X9', price: 5_678_000 };

  it('TC-CHAT-22 & TC-CHAT-55: Gửi đúng query, limit=8, exclude_ids và trả giá từ server', async () => {
    const post = mockAiPosts({
      chat: () => Promise.resolve(answer(buildAnswer)),
      search: () => Promise.resolve(semanticResult([newGpu])),
    });
    const recommended = [productSummary(gpu)];

    const others = await productService.getOtherRecommendedProducts('card đồ họa dưới 8 triệu', recommended);

    expect(post).toHaveBeenCalledWith(
      '/api/v1/ai/search',
      { query: 'card đồ họa dưới 8 triệu', limit: 8, exclude_ids: [gpu.product_id] },
      expect.objectContaining({ timeout: 10_000 })
    );
    expect(others.map((p) => [p.product_id, p.price])).toEqual([[newGpu.product_id, 5_678_000]]);
  });

  it('TC-CHAT-55: Server trả items rỗng hoặc thiếu data.items thì trả mảng rỗng', async () => {
    mockAiPosts({
      chat: () => Promise.resolve(answer(buildAnswer)),
      search: () => Promise.resolve({ data: { success: true, status_code: 200, message: 'OK', data: { engine: 'KEYWORD_FALLBACK', items: [] } } }),
    });

    expect(await productService.getOtherRecommendedProducts('card lạ')).toEqual([]);
  });
});

describe('Khi server trả lỗi', () => {
  it.each(CHAT_ERRORS)('TC-CHAT-23: Popup, %s: hiện câu lỗi, thử lại không gửi câu lỗi cho AI', async (_case, error, message) => {
    const post = vi.spyOn(apiClient, 'post').mockRejectedValueOnce(error);

    askInWidget('card đồ họa');

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(message);
    expect(chatCards()).toHaveLength(0);

    post.mockResolvedValueOnce(answer({ reply: 'Đã trả lời.' }));
    retryIn(alert);

    expect(await screen.findByText('Đã trả lời.')).toBeInTheDocument();
    const retried = post.mock.calls[1][1] as { message: string; history: { content: string }[] };
    expect(retried.message).toBe('card đồ họa');
    const sentBack = retried.history.map((turn) => turn.content);
    expect(sentBack).not.toContain(message);
    expect(sentBack).not.toContain('card đồ họa');
  });

  it('TC-CHAT-23: Popup làm mới khi đang chờ rồi lỗi thì "Thử lại" vẫn gửi đúng câu hỏi', async () => {
    let fail: (reason: unknown) => void = () => {};
    const post = vi.spyOn(apiClient, 'post').mockReturnValueOnce(new Promise((_, reject) => (fail = reject)));

    askInWidget('card đồ họa');
    fireEvent.click(screen.getByTitle('Làm mới cuộc trò chuyện'));
    fail(SERVER_ERROR);
    const alert = await screen.findByRole('alert');
    post.mockResolvedValueOnce(answer({ reply: 'Đã trả lời.' }));
    retryIn(alert);

    expect(await screen.findByText('Đã trả lời.')).toBeInTheDocument();
    expect(post.mock.calls[1][1]).toMatchObject({ message: 'card đồ họa' });
  });

  it('TC-CHAT-24: /ai-search giữ câu tư vấn và thẻ tải được, thử lại không hỏi lại AI', async () => {
    serveProducts([cpu, gpu], { failingIds: [gpu.product_id] });
    let failSearch = true;
    const post = mockAiPosts({
      chat: () => Promise.resolve(answer(buildAnswer)),
      search: () => (failSearch ? Promise.reject(SERVER_ERROR) : Promise.resolve(semanticResult([]))),
    });

    renderSearch('build pc');

    expect(await shownCards()).toEqual([cpu.name]);
    expect(screen.getByText('Tổng kết cuối bài.')).toBeInTheDocument();
    const alerts = screen.getAllByRole('alert');
    expect(alerts.map((alert) => alert.querySelector('span')?.textContent)).toEqual([
      'Không tải được một số sản phẩm đề xuất.',
      'Không tải được sản phẩm đề xuất khác.',
    ]);

    serveProducts([cpu, gpu]);
    failSearch = false;
    retryIn(alerts[1]);

    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
    expect(await shownCards()).toEqual([cpu.name, gpu.name]);
    expect(screen.getByText('Chưa có sản phẩm khác phù hợp.')).toBeInTheDocument();
    expect(post.mock.calls.filter(([url]) => url === '/api/v1/ai/chat')).toHaveLength(1);
    expect(post.mock.calls.filter(([url]) => url === '/api/v1/ai/search')).toHaveLength(2);
  });

  it('TC-CHAT-24: API sản phẩm quá giờ là lỗi, không dùng dữ liệu giả lập', async () => {
    serveProducts([], { failingIds: [gpu.product_id], failList: true, error: TIMEOUT_ERROR });
    mockAiPosts({
      chat: () => Promise.reject(TIMEOUT_ERROR),
      search: () => Promise.reject(TIMEOUT_ERROR),
    });

    expect(await productService.getRecommendedProducts([gpu.product_id])).toEqual({ products: [], hasProductError: true });
    await expect(productService.getOtherRecommendedProducts('card đồ họa')).rejects.toBe(TIMEOUT_ERROR);
  });

  it('TC-CHAT-24: Tải lại mà server vẫn lỗi thì giữ các thẻ đã có', async () => {
    serveProducts([cpu, gpu]);
    mockAiPosts({
      chat: () => Promise.resolve(answer(buildAnswer)),
      search: () => Promise.reject(SERVER_ERROR),
    });

    renderSearch('build pc');
    expect(await shownCards()).toEqual([cpu.name, gpu.name]);

    const get = serveProducts([], { failingIds: [cpu.product_id, gpu.product_id] });
    retryIn(screen.getByRole('alert'));

    await waitFor(() => expect(screen.getAllByRole('alert')).toHaveLength(1));
    expect(await shownCards()).toEqual([cpu.name, gpu.name]);
    expect(get).not.toHaveBeenCalledWith('/api/v1/products', expect.anything());
  });

  it('TC-CHAT-24: Popup tải lại được thẻ bị lỗi mà không hỏi lại AI', async () => {
    serveProducts([cpu, gpu], { failingIds: [gpu.product_id] });
    const post = vi.spyOn(apiClient, 'post').mockResolvedValue(answer(buildAnswer));

    askInWidget('build pc');
    expect(await shownCards()).toEqual([cpu.name]);

    serveProducts([cpu, gpu]);
    retryIn(screen.getByRole('alert'));

    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
    expect(await shownCards()).toEqual([cpu.name, gpu.name]);
    expect(post).toHaveBeenCalledTimes(1);
  });

  it('TC-CHAT-24: Thử lại "Sản phẩm đề xuất khác" không gọi lại mã 404 đã bỏ qua', async () => {
    const missingId = 'missing-404-id';
    const get = serveProducts([cpu]);
    let failSearch = true;
    const post = mockAiPosts({
      chat: () =>
        Promise.resolve(
          answer({ reply: 'Gợi ý cho bạn.', recommended_product_ids: [cpu.product_id, missingId] })
        ),
      search: () => (failSearch ? Promise.reject(SERVER_ERROR) : Promise.resolve(semanticResult([gpu]))),
    });

    renderSearch('build pc');

    expect(await shownCards()).toEqual([cpu.name]);
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Không tải được sản phẩm đề xuất khác.');

    expect(get).toHaveBeenCalledWith(`/api/v1/products/${missingId}`, expect.anything());
    get.mockClear();
    post.mockClear();
    failSearch = false;
    retryIn(alert);

    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
    expect(post.mock.calls.map(([url]) => url)).toEqual(['/api/v1/ai/search']);
    expect(get).not.toHaveBeenCalled();
  });
});

describe('Khi backend không chạy', () => {
  it('TC-CHAT-25: Popup dùng câu tư vấn và sản phẩm giả lập', async () => {
    vi.spyOn(apiClient, 'post').mockRejectedValue(NETWORK_ERROR);
    vi.spyOn(apiClient, 'get').mockRejectedValue(NETWORK_ERROR);
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('Không gọi mạng khi test'));

    askInWidget('RAM 16GB DDR5');

    expect(await shownCards()).toHaveLength(3);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it.each(OFFLINE_ERRORS)('TC-CHAT-25: %s thì tra sản phẩm giả lập, mã lạ thì bỏ qua', async (_case, error) => {
    vi.spyOn(apiClient, 'get').mockRejectedValue(error);
    vi.spyOn(apiClient, 'post').mockRejectedValue(error);

    expect(await productService.getRecommendedProducts([gpu.product_id, 'khong-co'])).toEqual({
      products: [expect.objectContaining({ product_id: gpu.product_id, price: gpu.price, category_code: 'GPU' })],
      hasProductError: false,
    });
    const others = await productService.getOtherRecommendedProducts('card đồ họa');
    expect(others.length).toBeGreaterThan(0);
    expect(others.every((p) => p.category_code === 'GPU')).toBe(true);
  });
});

describe('aiChatService', () => {
  it('TC-CHAT-15: Dùng câu dự phòng của backend, không gọi thẳng Gemini', async () => {
    vi.spyOn(apiClient, 'post').mockResolvedValue(answer({ reply: 'Câu dự phòng', is_fallback: true }));
    const directCall = vi.spyOn(globalThis, 'fetch');

    const response = await aiChatService.sendMessage({ message: 'tư vấn' });

    expect(response.reply).toBe('Câu dự phòng');
    expect(directCall).not.toHaveBeenCalled();
  });

  it.each(CHAT_ERRORS)('TC-CHAT-23: %s thì ném câu lỗi, không gọi thẳng Gemini', async (_case, error, message) => {
    vi.spyOn(apiClient, 'post').mockRejectedValue(error);
    const directCall = vi.spyOn(globalThis, 'fetch');

    await expect(aiChatService.sendMessage({ message: 'tư vấn' })).rejects.toThrow(message);
    expect(directCall).not.toHaveBeenCalled();
  });

  it('TC-CHAT-23: Server trả 200 nhưng không có câu trả lời thì ném câu lỗi', async () => {
    vi.spyOn(apiClient, 'post').mockResolvedValue({ data: '<html></html>' });

    await expect(aiChatService.sendMessage({ message: 'tư vấn' })).rejects.toThrow('Không nhận được câu trả lời');
  });

  it.each(OFFLINE_ERRORS)('TC-CHAT-25: %s thì trả câu tư vấn mẫu, không lộ khối JSON', async (_case, error) => {
    vi.spyOn(apiClient, 'post').mockRejectedValue(error);
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('Không gọi mạng khi test'));

    const response = await aiChatService.sendMessage({ message: 'RAM 16GB DDR5' });

    expect(response.is_fallback).toBe(true);
    expect(response.recommended_product_ids).toHaveLength(3);
    expect(response.reply).toContain('Kingston FURY Beast');
    expect(response.reply).not.toMatch(/```|recommended_product_ids/);
  });

  it('TC-CHAT-11: Cùng câu hỏi đang chờ thì chỉ gửi một request', async () => {
    const post = vi.spyOn(apiClient, 'post').mockResolvedValue(answer({ reply: 'Xong' }));

    await Promise.all([
      aiChatService.sendMessage({ message: 'TDP là gì?' }),
      aiChatService.sendMessage({ message: ' tdp là gì? ' }),
    ]);
    expect(post).toHaveBeenCalledTimes(1);

    await aiChatService.sendMessage({ message: 'TDP là gì?', history: [{ role: 'user', content: 'Chào' }] });
    expect(post).toHaveBeenCalledTimes(2);
  });
});
