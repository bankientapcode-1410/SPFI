import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import apiClient from '@/services/apiClient';
import { FALLBACK_RULE_METADATA } from '@/services/ruleAdminService';
import { serverError } from '@/test/apiErrors';
import { AdminRuleListPage } from './AdminRuleListPage';

const LIST_URL = '/api/v1/admin/rules';
const RULE = {
  // Trùng ID với luật giả lập, là trường hợp trước đây bị báo thành công.
  rule_id: 'r0000001-0000-0000-0000-000000000001',
  rule_name: 'Socket CPU và Mainboard',
  source_category: 'CPU',
  target_category: 'MOTHERBOARD',
  source_spec_key: 'socket_type',
  target_spec_key: 'supported_sockets',
  operator: 'IN',
  severity: 'ERROR',
  error_message_template: 'Socket không khớp',
  is_active: true,
  priority: 1,
};
const ok = (data: unknown) => ({ data: { success: true, status_code: 200, message: 'OK', data } });
const FORBIDDEN = serverError(403, 'FORBIDDEN', 'Bạn không có quyền thực hiện thao tác này');

describe('TC-RE-26: AdminRuleListPage báo lỗi của server', () => {
  let get: MockInstance<typeof apiClient.get>;
  let alertSpy: MockInstance<typeof window.alert>;
  let listResult: () => Promise<unknown>;
  let metadataResult: () => Promise<unknown>;
  const listCalls = () => get.mock.calls.filter(([url]) => url === LIST_URL).length;

  beforeEach(() => {
    listResult = () =>
      Promise.resolve(
        ok({ content: [RULE], page: 0, size: 20, total_elements: 1, total_pages: 1, first: true, last: true })
      );
    metadataResult = () => Promise.resolve(ok(FALLBACK_RULE_METADATA));
    get = vi
      .spyOn(apiClient, 'get')
      .mockImplementation(((url: string) => (url === LIST_URL ? listResult() : metadataResult())) as never);
    alertSpy = vi.spyOn(window, 'alert').mockImplementation(() => {});
    vi.spyOn(window, 'confirm').mockReturnValue(true);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each<[string, 'patch' | 'delete', string]>([
    ['đổi trạng thái', 'patch', 'Bấm để tắt quy tắc'],
    ['xóa', 'delete', 'Xóa quy tắc'],
  ])('409 khi %s: hiện lý do, không báo đã xong, không tải lại', async (_name, method, title) => {
    vi.spyOn(apiClient, method).mockRejectedValue(
      serverError(409, 'CONFLICT', 'Quy tắc đang được người khác sửa')
    );
    render(<AdminRuleListPage />);
    fireEvent.click(await screen.findByTitle(title));

    await waitFor(() => expect(alertSpy).toHaveBeenCalledWith('Quy tắc đang được người khác sửa'));
    expect(screen.queryByText(/^Đã /)).not.toBeInTheDocument();
    expect(listCalls()).toBe(1);
    expect(screen.getByTitle(title)).toBeInTheDocument();
  });

  it('xóa được (204, body rỗng): báo đã xóa và tải lại', async () => {
    vi.spyOn(apiClient, 'delete').mockResolvedValue({ status: 204, data: '' });
    render(<AdminRuleListPage />);
    fireEvent.click(await screen.findByTitle('Xóa quy tắc'));
    expect(await screen.findByText(/^Đã xóa quy tắc/)).toBeInTheDocument();
    await waitFor(() => expect(listCalls()).toBe(2));
    expect(alertSpy).not.toHaveBeenCalled();
  });

  it('tải danh sách lỗi: hiện lý do một lần, không hiện bảng trống hay 0 quy tắc', async () => {
    listResult = () => Promise.reject(FORBIDDEN);
    metadataResult = () => Promise.reject(FORBIDDEN);
    render(<AdminRuleListPage />);
    expect(await screen.findByText('Bạn không có quyền thực hiện thao tác này')).toBeInTheDocument();
    expect(screen.queryByText('Không tìm thấy quy tắc nào')).not.toBeInTheDocument();
    expect(screen.getByText('— quy tắc')).toBeInTheDocument();
  });

  it('chỉ tải metadata lỗi: hiện lý do, danh sách vẫn dùng được', async () => {
    metadataResult = () => Promise.reject(serverError(500, 'INTERNAL_SERVER_ERROR', 'Đã xảy ra lỗi máy chủ nội bộ'));
    render(<AdminRuleListPage />);
    expect(await screen.findByText('Đã xảy ra lỗi máy chủ nội bộ')).toBeInTheDocument();
    expect(await screen.findByTitle('Xóa quy tắc')).toBeInTheDocument();
  });
});
