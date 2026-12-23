import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { AxiosError, AxiosHeaders, type AxiosResponse } from 'axios';
import { MemoryRouter } from 'react-router-dom';
import apiClient from '@/services/apiClient';
import { aiChatService } from '@/services/aiChatService';
import { MOCK_PRODUCTS } from '@/services/mockData';
import { useCartStore } from '@/stores/useCartStore';
import { usePCBuilderStore } from '@/stores/usePCBuilderStore';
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
  vi.restoreAllMocks();
});

describe('Hiển thị câu tư vấn AI', () => {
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

describe('aiChatService', () => {
  const answer = (data: ChatResponse) => ({ data: { success: true, data } }) as AxiosResponse;
  const failure = (status: number, data: unknown) => {
    const config = { headers: new AxiosHeaders() };
    return new AxiosError('lỗi', 'ERR', config, null, { status, data, statusText: '', headers: {}, config });
  };

  it('TC-CHAT-15: Dùng câu dự phòng của backend, không gọi thẳng Gemini', async () => {
    vi.spyOn(apiClient, 'post').mockResolvedValue(answer({ reply: 'Câu dự phòng', is_fallback: true }));
    const directCall = vi.spyOn(globalThis, 'fetch');

    const response = await aiChatService.sendMessage({ message: 'tư vấn' });

    expect(response.reply).toBe('Câu dự phòng');
    expect(directCall).not.toHaveBeenCalled();
  });

  it('Backend báo lỗi 5xx có nội dung thì trả câu dự phòng, không gọi thẳng Gemini', async () => {
    vi.spyOn(apiClient, 'post').mockRejectedValue(failure(500, { success: false }));
    const directCall = vi.spyOn(globalThis, 'fetch');

    expect((await aiChatService.sendMessage({ message: 'tư vấn' })).is_fallback).toBe(true);
    expect(directCall).not.toHaveBeenCalled();
  });

  it('Backend từ chối câu hỏi thì cho người dùng biết lý do', async () => {
    vi.spyOn(apiClient, 'post').mockRejectedValue(
      failure(400, { success: false, errors: [{ message: 'Nội dung câu hỏi không được vượt quá 2000 ký tự' }] })
    );

    expect((await aiChatService.sendMessage({ message: 'dài' })).reply).toContain('2000 ký tự');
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
