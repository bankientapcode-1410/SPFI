import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import apiClient from '@/services/apiClient';
import { CategoryTreeEditor } from './CategoryTreeEditor';

function setup() {
  const onSuccess = vi.fn();
  const { container } = render(
    <CategoryTreeEditor isOpen rootCategories={[]} onClose={vi.fn()} onSuccess={onSuccess} />
  );
  const field = (name: string) => container.querySelector<HTMLInputElement>(`[name="${name}"]`)!;
  const type = (name: string, value: string) =>
    fireEvent.change(field(name), { target: { value } });
  return { onSuccess, field, type };
}

describe('TC-UI-07: CategoryTreeEditor', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('mã sai và tên trống: báo dưới từng ô khi rời ô, không gọi API', () => {
    const post = vi.spyOn(apiClient, 'post');
    const { field, type } = setup();
    type('category_code', '1abc');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    fireEvent.blur(field('category_code'));
    expect(screen.getByRole('alert')).toHaveTextContent(/bắt đầu bằng chữ cái/);

    fireEvent.blur(field('category_name'));
    expect(screen.getByText('Tên danh mục không được để trống')).toBeInTheDocument();

    fireEvent.submit(field('category_code').form!);
    expect(post).not.toHaveBeenCalled();
    expect(field('category_code')).toHaveFocus();
  });

  it('server từ chối mã trùng: hiện lý do, không báo là đã lưu', async () => {
    vi.spyOn(apiClient, 'post').mockRejectedValue({
      response: { status: 409, data: { message: 'Mã danh mục đã tồn tại' } },
    });
    const { onSuccess, field, type } = setup();
    type('category_code', 'monitor');
    type('category_name', 'Màn hình');
    fireEvent.submit(field('category_code').form!);

    expect(await screen.findByText('Mã danh mục đã tồn tại')).toBeInTheDocument();
    expect(onSuccess).not.toHaveBeenCalled();
  });

  it('chưa chạy backend: vẫn lưu được ở chế độ demo', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(apiClient, 'post').mockRejectedValue(new Error('Network Error'));
    const { onSuccess, field, type } = setup();
    type('category_code', 'monitor');
    type('category_name', 'Màn hình');
    fireEvent.submit(field('category_code').form!);
    await waitFor(() => expect(onSuccess).toHaveBeenCalled());
  });
});
