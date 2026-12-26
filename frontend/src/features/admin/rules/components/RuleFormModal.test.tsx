import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { productAdminService } from '@/services/productAdminService';
import { FALLBACK_RULE_METADATA, ruleAdminService } from '@/services/ruleAdminService';
import type { AdminProductDTO } from '@/features/product-catalog/types/product.types';
import { RuleFormModal } from './RuleFormModal';

const product = (id: string, category_code: string) =>
  ({
    product_id: id,
    name: id,
    brand: 'ASUS',
    category: { category_id: category_code, category_code, category_name: category_code },
    specs: { socket_type: 'AM5', supported_sockets: ['AM5'] },
  }) as unknown as AdminProductDTO;

function setup(onSubmit = vi.fn().mockResolvedValue(undefined)) {
  const onClose = vi.fn();
  const { container } = render(
    <RuleFormModal
      isOpen
      onClose={onClose}
      onSubmit={onSubmit}
      metadata={{ ...FALLBACK_RULE_METADATA, allowed_placeholders: ['source_name', 'source_value', 'target_value'] }}
    />
  );
  const field = (name: string) => container.querySelector<HTMLInputElement>(`[name="${name}"]`)!;
  const type = (name: string, value: string) =>
    fireEvent.change(field(name), { target: { value } });
  const save = () => fireEvent.click(screen.getByRole('button', { name: /Tạo Quy Tắc/ }));
  return { container, onClose, onSubmit, field, type, save };
}

describe('TC-UI-08: RuleFormModal', () => {
  beforeEach(() => {
    vi.spyOn(productAdminService, 'getAdminProducts').mockResolvedValue({
      success: true,
      status_code: 200,
      message: 'OK',
      data: { content: [product('cpu-1', 'CPU'), product('main-1', 'MOTHERBOARD')] },
    } as never);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('chọn xong là báo ngay ở đúng ô', async () => {
    const { field, type } = setup();
    await screen.findAllByLabelText('Số lượng');
    type('target_spec_key', 'ram_slots');
    expect(field('operator')).toHaveAccessibleDescription('IN cần khóa đích kiểu danh sách');
    type('operator', 'LTE');
    expect(field('operator')).toHaveAttribute('aria-invalid', 'false');
    expect(field('source_spec_key')).toHaveAccessibleDescription('Toán tử LTE cần khóa nguồn kiểu số');

    type('source_category', 'MOTHERBOARD');
    expect(field('target_category')).toHaveAccessibleDescription('Danh mục đích phải khác danh mục nguồn');
  });

  it('rời ô mới báo lỗi chữ, bấm lưu khi còn lỗi thì không gửi', async () => {
    const { onSubmit, field, type, save } = setup();
    await screen.findAllByLabelText('Số lượng');
    type('error_message_template', 'Ngắn');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    fireEvent.blur(field('error_message_template'));
    expect(screen.getByRole('alert')).toHaveTextContent('từ 10 đến 500 ký tự');

    type('priority', '');
    save();
    expect(onSubmit).not.toHaveBeenCalled();
    expect(field('rule_name')).toHaveFocus();
    expect(field('priority')).toHaveAccessibleDescription(/số nguyên từ 0 đến 999/);
  });

  it('nút chèn biến luôn chèn kèm ngoặc', async () => {
    const { field } = setup();
    await screen.findAllByLabelText('Số lượng');
    fireEvent.click(screen.getByRole('button', { name: '+ {source_name}' }));
    expect(field('error_message_template').value).toContain('{source_name}');
  });

  it('server báo trùng luật thì giữ hộp thoại và hiện lý do', async () => {
    const { onClose, type, save } = setup(
      vi.fn().mockRejectedValue({
        response: { status: 409, data: { message: 'Quy tắc này đã tồn tại' } },
      })
    );
    await screen.findAllByLabelText('Số lượng');
    type('rule_name', 'Socket CPU');
    save();
    expect(await screen.findByText('Quy tắc này đã tồn tại')).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('số lượng chạy thử ngoài 1–10 thì báo dưới ô và không chạy', async () => {
    const dryRun = vi.spyOn(ruleAdminService, 'dryRun').mockResolvedValue({ data: null } as never);
    setup();
    const [quantity] = await screen.findAllByLabelText('Số lượng');
    const run = () => fireEvent.click(screen.getByRole('button', { name: /Chạy thử/ }));

    fireEvent.change(quantity, { target: { value: '' } });
    expect(quantity).toHaveValue(null);
    fireEvent.blur(quantity);
    expect(quantity).toHaveAccessibleDescription('Số lượng phải từ 1 đến 10');
    run();
    expect(dryRun).not.toHaveBeenCalled();

    fireEvent.change(quantity, { target: { value: '2' } });
    run();
    await waitFor(() => expect(dryRun).toHaveBeenCalled());
    expect(dryRun.mock.calls[0][0].test_items).toEqual([
      { product_id: 'cpu-1', quantity: 2 },
      { product_id: 'main-1', quantity: 1 },
    ]);
  });
});
