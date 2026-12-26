import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import apiClient from '@/services/apiClient';
import { NETWORK_ERROR, serverError } from '@/test/apiErrors';
import type { CreateCompatRuleRequest } from '../types/rule.types';
import { DryRunSandboxPanel } from './DryRunSandboxPanel';

const RULE: CreateCompatRuleRequest = {
  rule_name: '',
  source_category: 'CPU',
  target_category: 'MOTHERBOARD',
  source_spec_key: 'socket_type',
  target_spec_key: 'supported_sockets',
  operator: 'IN',
  severity: 'ERROR',
  error_message_template: 'Socket {source_value} không khớp {target_value}',
};
const product = (id: string, category_code: string) => ({
  product_id: id,
  name: id,
  brand: 'ASUS',
  category: { category_id: category_code, category_code, category_name: category_code },
  specs: { socket_type: 'AM5', supported_sockets: ['AM5'] },
});
const ok = (data: unknown) => ({ data: { success: true, status_code: 200, message: 'OK', data } });
const RESULT = {
  is_compatible: true,
  extracted_source_value: 'AM5',
  extracted_target_value: ['AM5'],
  rendered_violation_message: null,
  violations: [],
  missing_spec_warnings: [],
  execution_time_ms: 1,
};

describe('TC-RE-27: DryRunSandboxPanel', () => {
  let post: MockInstance<typeof apiClient.post>;
  const run = async () => {
    await screen.findAllByLabelText('Số lượng');
    fireEvent.click(screen.getByRole('button', { name: /Chạy thử/ }));
  };
  const result = () => screen.queryByText(/KẾT QUẢ ĐỐI CHIẾU/);

  beforeEach(() => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(apiClient, 'get').mockResolvedValue(
      ok({ content: [product('cpu-1', 'CPU'), product('main-1', 'MOTHERBOARD')] })
    );
    post = vi.spyOn(apiClient, 'post');
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('409: hiện lý do, xóa kết quả lần chạy trước, không tự tính PASS / FAIL', async () => {
    post.mockResolvedValueOnce(ok(RESULT));
    render(<DryRunSandboxPanel ruleDefinition={RULE} />);
    await run();
    await waitFor(() => expect(result()).toBeInTheDocument());

    post.mockRejectedValueOnce(serverError(409, 'CONFLICT', 'Dữ liệu vừa thay đổi, vui lòng chạy lại'));
    await run();
    expect(await screen.findByText('Dữ liệu vừa thay đổi, vui lòng chạy lại')).toBeInTheDocument();
    expect(result()).not.toBeInTheDocument();
  });

  it('400 có errors[]: hiện đúng lý do từng trường', async () => {
    post.mockRejectedValue(
      serverError(400, 'VALIDATION_ERROR', 'Dữ liệu đầu vào không hợp lệ', [
        { field: 'ruleDefinition.ruleName', message: 'Tên quy tắc không được để trống' },
      ])
    );
    render(<DryRunSandboxPanel ruleDefinition={RULE} />);
    await run();
    expect(await screen.findByText('Tên quy tắc không được để trống')).toBeInTheDocument();
    expect(result()).not.toBeInTheDocument();
  });

  it('backend không chạy: vẫn chạy thử được bằng dữ liệu giả lập', async () => {
    vi.spyOn(apiClient, 'get').mockRejectedValue(NETWORK_ERROR);
    post.mockRejectedValue(NETWORK_ERROR);
    render(<DryRunSandboxPanel ruleDefinition={RULE} />);
    await run();
    await waitFor(() => expect(result()).toBeInTheDocument());
  });

  it('tải linh kiện mẫu lỗi: hiện lý do của server', async () => {
    vi.spyOn(apiClient, 'get').mockRejectedValue(
      serverError(403, 'FORBIDDEN', 'Bạn không có quyền thực hiện thao tác này')
    );
    render(<DryRunSandboxPanel ruleDefinition={RULE} />);
    expect(await screen.findByText('Bạn không có quyền thực hiện thao tác này')).toBeInTheDocument();
  });
});
