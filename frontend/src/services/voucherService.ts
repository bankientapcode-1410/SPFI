import apiClient from './apiClient';
import { isNetworkOfflineError } from './cartService';
import type { ApiResponse } from '@/features/product-catalog/types/product.types';
import type { VoucherPreviewResponseDTO } from '@/features/cart/types/cart.types';

interface OfflineVoucherRule {
  code: string;
  description: string;
  discount_type: 'FIXED_AMOUNT' | 'PERCENTAGE';
  discount_value: number;
  max_discount_amount: number | null;
  min_order_amount: number;
}

const OFFLINE_VOUCHERS: OfflineVoucherRule[] = [
  {
    code: 'SMARTAI500',
    description: 'Giảm trực tiếp 500.000đ cho đơn linh kiện từ 5.000.000đ',
    discount_type: 'FIXED_AMOUNT',
    discount_value: 500000,
    max_discount_amount: null,
    min_order_amount: 5000000,
  },
  {
    code: 'SMARTPC10',
    description: 'Giảm 10% (tối đa 1.000.000đ) cho đơn build PC từ 10.000.000đ',
    discount_type: 'PERCENTAGE',
    discount_value: 10,
    max_discount_amount: 1000000,
    min_order_amount: 10000000,
  },
  {
    code: 'SMARTPC2025',
    description: 'Giảm trực tiếp 250.000đ cho đơn linh kiện từ 2.000.000đ',
    discount_type: 'FIXED_AMOUNT',
    discount_value: 250000,
    max_discount_amount: null,
    min_order_amount: 2000000,
  },
];

function previewVoucherOffline(
  voucherCode: string,
  subtotalAmount: number
): ApiResponse<VoucherPreviewResponseDTO> {
  const normalized = voucherCode.trim().toUpperCase();
  const rule = OFFLINE_VOUCHERS.find((v) => v.code === normalized);
  if (!rule) {
    throw {
      response: {
        status: 404,
        data: {
          success: false,
          status_code: 404,
          error_code: 'VOUCHER_NOT_FOUND',
          message: 'Mã giảm giá không tồn tại hoặc không hợp lệ',
        },
      },
    };
  }
  const safeSub = Math.max(0, subtotalAmount);
  if (safeSub < rule.min_order_amount) {
    throw {
      response: {
        status: 400,
        data: {
          success: false,
          status_code: 400,
          error_code: 'VOUCHER_MIN_ORDER_NOT_MET',
          message: `Đơn hàng tối thiểu từ ${rule.min_order_amount.toLocaleString('vi-VN')}đ để áp dụng mã ${rule.code}`,
        },
      },
    };
  }
  let raw =
    rule.discount_type === 'FIXED_AMOUNT'
      ? rule.discount_value
      : Math.floor((safeSub * rule.discount_value) / 100);
  if (rule.max_discount_amount != null) {
    raw = Math.min(raw, rule.max_discount_amount);
  }
  const discountAmount = Math.max(0, Math.min(raw, safeSub));
  return {
    success: true,
    status_code: 200,
    message: 'Áp dụng mã giảm giá thành công (Offline)',
    data: {
      voucher_code: rule.code,
      description: rule.description,
      discount_type: rule.discount_type,
      discount_amount: discountAmount,
      subtotal_amount: safeSub,
      final_amount: Math.max(0, safeSub - discountAmount),
    },
  };
}

export const voucherService = {
  async previewVoucher(
    voucherCode: string,
    subtotalAmount: number
  ): Promise<ApiResponse<VoucherPreviewResponseDTO>> {
    try {
      const res = await apiClient.post<ApiResponse<VoucherPreviewResponseDTO>>(
        '/api/v1/vouchers/preview',
        {
          voucher_code: voucherCode,
          subtotal_amount: subtotalAmount,
        }
      );
      return res.data;
    } catch (err) {
      if (isNetworkOfflineError(err)) {
        return previewVoucherOffline(voucherCode, subtotalAmount);
      }
      throw err;
    }
  },
};
