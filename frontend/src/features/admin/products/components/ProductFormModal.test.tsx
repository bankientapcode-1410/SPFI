import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { categoryService } from '@/services/categoryService';
import { productAdminService } from '@/services/productAdminService';
import type {
  CategoryTreeDTO,
  FieldDefinitionDTO,
} from '@/features/product-catalog/types/product.types';
import { ProductFormModal } from './ProductFormModal';

const LEAF_CATEGORIES = [
  { category_id: 'c1', category_code: 'MOTHERBOARD', category_name: 'Bo mạch chủ', children: [] },
] as unknown as CategoryTreeDTO[];

const spec = (field: Partial<FieldDefinitionDTO>): FieldDefinitionDTO =>
  ({ required: true, filterable: false, type: 'STRING', ...field }) as FieldDefinitionDTO;

const SPEC_FIELDS = [
  spec({ key: 'socket_type', label: 'Socket' }),
  spec({ key: 'ram_slots', label: 'Số khe cắm RAM', type: 'INTEGER', minValue: 1 }),
  spec({ key: 'supported_sockets', label: 'Socket hỗ trợ', type: 'ARRAY_STRING' }),
  spec({ key: 'has_wifi', label: 'Wi-Fi', type: 'BOOLEAN' }),
];

async function setup() {
  const onSuccess = vi.fn();
  const createProduct = vi.spyOn(productAdminService, 'createProduct');
  const { container } = render(
    <ProductFormModal
      isOpen
      leafCategories={LEAF_CATEGORIES}
      onClose={vi.fn()}
      onSuccess={onSuccess}
    />
  );
  await screen.findByText('Socket hỗ trợ');
  const field = (name: string) =>
    container.querySelector<HTMLInputElement>(`[name="${name}"]`)!;
  const type = (name: string, value: string) =>
    fireEvent.change(field(name), { target: { value } });
  const leave = (name: string, value: string) => {
    type(name, value);
    fireEvent.blur(field(name));
  };
  const fillValid = () => {
    type('name', 'ASUS TUF B760M');
    type('brand', 'asus');
    type('price', '3990000');
    type('gallery_urls', '/images/a.png\n\nhttps://cdn.vn/b.png');
    type('specs.socket_type', 'LGA1700');
    type('specs.ram_slots', '4');
    type('specs.supported_sockets', 'LGA1700, LGA1851');
    fireEvent.click(screen.getByRole('button', { name: 'Có' }));
  };
  const submit = () => fireEvent.submit(field('name').form!);
  return { onSuccess, createProduct, field, type, leave, fillValid, submit };
}

describe('ProductFormModal', () => {
  beforeEach(() => {
    vi.spyOn(categoryService, 'getCategorySpecsSchema').mockResolvedValue({
      success: true,
      status_code: 200,
      message: 'OK',
      data: { category_code: 'MOTHERBOARD', has_schema: true, fields: SPEC_FIELDS },
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('TC-UI-05: báo lỗi dưới từng ô khi rời ô, bấm lưu không gọi API', async () => {
    const { createProduct, field, type, leave, submit } = await setup();
    type('name', 'AB');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    fireEvent.blur(field('name'));
    expect(field('name')).toHaveAccessibleDescription(/từ 3 đến 255 ký tự/);

    leave('price', '');
    expect(field('price')).toHaveAccessibleDescription(/Giá bán/);
    leave('benchmark_score', '101');
    expect(field('benchmark_score')).toHaveAccessibleDescription(/0 – 100/);
    leave('gallery_urls', '/images/a.png\nabc.png');
    expect(field('gallery_urls')).toHaveAccessibleDescription(/^Dòng 2 phải bắt đầu bằng/);
    leave('specs.socket_type', ' ');
    expect(field('specs.socket_type')).toHaveAccessibleDescription('Vui lòng nhập Socket');
    leave('specs.ram_slots', '3.5');
    expect(field('specs.ram_slots')).toHaveValue(3.5);
    expect(field('specs.ram_slots')).toHaveAccessibleDescription(/phải là số nguyên/);

    submit();
    expect(createProduct).not.toHaveBeenCalled();
    expect(field('name')).toHaveFocus();
    expect(screen.getByText('Vui lòng chọn Wi-Fi')).toBeInTheDocument();
  });

  it('TC-UI-05: gửi đủ ảnh nội bộ lẫn https và danh sách gõ bằng dấu phẩy', async () => {
    const { onSuccess, createProduct, field, type, fillValid, submit } = await setup();
    createProduct.mockResolvedValue({ success: true, status_code: 201, message: 'OK' } as never);
    fillValid();
    type('specs.supported_sockets', 'LGA1700,');
    expect(field('specs.supported_sockets')).toHaveValue('LGA1700,');
    type('specs.supported_sockets', 'LGA1700, LGA1851');
    submit();

    await waitFor(() => expect(onSuccess).toHaveBeenCalled());
    expect(createProduct).toHaveBeenCalledWith(
      expect.objectContaining({
        brand: 'ASUS',
        price: 3990000,
        gallery_urls: ['/images/a.png', 'https://cdn.vn/b.png'],
        specs: {
          socket_type: 'LGA1700',
          ram_slots: 4,
          supported_sockets: ['LGA1700', 'LGA1851'],
          has_wifi: true,
        },
      })
    );
  });

  it('TC-UI-05: khóa bổ sung sai định dạng hoặc trùng thì không thêm', async () => {
    const { field, type, leave } = await setup();
    const add = () => fireEvent.click(screen.getByRole('button', { name: 'Thêm' }));
    leave('customSpecKey', 'Bảo hành');
    expect(field('customSpecKey')).toHaveAccessibleDescription(/chữ thường không dấu/);
    type('customSpecKey', 'socket_type');
    expect(field('customSpecKey')).toHaveAccessibleDescription('Thông số này đã có');
    add();
    expect(field('customSpecKey')).toHaveFocus();

    type('customSpecKey', 'warranty_months');
    add();
    expect(screen.getByText('warranty_months:')).toBeInTheDocument();
    expect(field('customSpecKey')).toHaveValue('');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('TC-UI-06: lỗi 400 của server hiện dưới đúng ô thông số', async () => {
    const { onSuccess, createProduct, field, type, fillValid, submit } = await setup();
    createProduct.mockRejectedValue({
      response: {
        status: 400,
        data: {
          error_code: 'PROD_INVALID_SPECS',
          message: 'Thông số không hợp lệ',
          errors: [{ field: 'specs.socket_type', message: 'socket_type chỉ nhận AM5, LGA1700' }],
        },
      },
    });
    fillValid();
    submit();

    await waitFor(() =>
      expect(field('specs.socket_type')).toHaveAccessibleDescription(/chỉ nhận AM5/)
    );
    expect(field('specs.socket_type')).toHaveFocus();
    expect(onSuccess).not.toHaveBeenCalled();
    type('specs.socket_type', 'AM5');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('TC-PROD-42: biểu mẫu 500 khi đổi danh mục xóa ô cũ, hiện câu lỗi và Thử lại được; giữ giá trị đã nhập; 404 báo chưa có biểu mẫu', async () => {
    const twoCategories = [
      { category_id: 'c1', category_code: 'MOTHERBOARD', category_name: 'Bo mạch chủ', children: [] },
      { category_id: 'c2', category_code: 'RAM', category_name: 'RAM', children: [] },
    ] as unknown as CategoryTreeDTO[];

    const schemaSpy = vi.spyOn(categoryService, 'getCategorySpecsSchema');
    schemaSpy.mockResolvedValueOnce({
      success: true,
      status_code: 200,
      message: 'OK',
      data: { category_code: 'MOTHERBOARD', has_schema: true, fields: SPEC_FIELDS },
    });

    const { container } = render(
      <ProductFormModal isOpen leafCategories={twoCategories} onClose={vi.fn()} onSuccess={vi.fn()} />
    );
    await screen.findByText('Socket hỗ trợ');
    const nameInput = container.querySelector<HTMLInputElement>('[name="name"]')!;
    fireEvent.change(nameInput, { target: { value: 'Sản phẩm đang nhập' } });

    schemaSpy.mockRejectedValueOnce({
      response: {
        status: 500,
        data: { error_code: 'INTERNAL_SERVER_ERROR', message: 'Không tải được schema RAM.' },
      },
    });
    const catSelect = container.querySelector('select')!;
    fireEvent.change(catSelect, { target: { value: 'RAM' } });

    expect(await screen.findByRole('alert')).toHaveTextContent('Không tải được schema RAM.');
    expect(screen.queryByText('Socket hỗ trợ')).not.toBeInTheDocument();
    expect(nameInput).toHaveValue('Sản phẩm đang nhập');

    schemaSpy.mockResolvedValueOnce({
      success: true,
      status_code: 200,
      message: 'OK',
      data: { category_code: 'RAM', has_schema: false, fields: [] },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }));
    expect(
      await screen.findByText('Danh mục này chưa có biểu mẫu thông số kỹ thuật.')
    ).toBeInTheDocument();
  });
});
