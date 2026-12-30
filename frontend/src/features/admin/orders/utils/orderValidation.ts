import { isValidShippingCarrier } from './shippingCarriers';

export function validateCancelReason(value: string): string | undefined {
  const len = value.trim().length;
  if (len < 5 || len > 500) {
    return 'Vui lòng nhập lý do hủy đơn hàng (từ 5 đến 500 ký tự)';
  }
  return undefined;
}

export function validateShippingCarrier(value: string): string | undefined {
  if (!isValidShippingCarrier(value)) {
    return 'Vui lòng chọn đơn vị vận chuyển hợp lệ';
  }
  return undefined;
}

export function validateTrackingCode(value: string): string | undefined {
  const len = value.trim().length;
  if (len === 0) {
    return 'Vui lòng chọn đơn vị vận chuyển để tạo mã vận đơn';
  }
  if (len > 100) {
    return 'Mã vận đơn tối đa 100 ký tự';
  }
  return undefined;
}

export function validateTransitionNote(value: string): string | undefined {
  if (value.trim().length > 500) {
    return 'Ghi chú tối đa 500 ký tự';
  }
  return undefined;
}

export function validateAdminNote(value: string): string | undefined {
  if (value.trim().length > 1000) {
    return 'Ghi chú nội bộ tối đa 1000 ký tự';
  }
  return undefined;
}

export function validateLockReason(value: string): string | undefined {
  if (value.trim().length > 500) {
    return 'Lý do tối đa 500 ký tự';
  }
  return undefined;
}

export function validateManualRefundReference(value: string): string | undefined {
  const len = value.trim().length;
  if (len < 3 || len > 100) {
    return 'Vui lòng nhập mã giao dịch hoàn tiền (từ 3 đến 100 ký tự)';
  }
  return undefined;
}
