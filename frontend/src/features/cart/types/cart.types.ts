import type { CompatibilityResult } from '@/features/admin/rules/types/rule.types';

export interface CartItemDTO {
  cart_item_id?: string;
  product_id: string;
  slot_code?: string;
  name: string;
  brand?: string;
  category_code: string;
  category_name?: string;
  image_url: string;
  unit_price: number;
  quantity: number;
  line_total: number;
  available_stock: number;
  is_selected: boolean;
  is_available?: boolean;
  stock_insufficient?: boolean;
  unavailable_reason?: string | null;
  key_specs?: Record<string, string | number | boolean | string[]>;
}

export interface CartResponseDTO {
  cart_id: string | null;
  total_items_count: number;
  selected_items_count: number;
  selected_subtotal: number;
  has_stock_issues: boolean;
  items: CartItemDTO[];
}

export type PowerBudgetStatus = 'NO_PSU' | 'SAFE' | 'TIGHT' | 'OVERLOAD';

export interface CartPowerTelemetryDTO {
  estimated_tdp_w: number;
  recommended_psu_w: number;
  selected_psu_wattage_w: number | null;
  psu_load_percent: number | null;
  power_status: PowerBudgetStatus;
}

export interface CartEvaluationResponseDTO {
  compatibility: CompatibilityResult;
  violating_product_ids: string[];
  requires_bypass_on_checkout: boolean;
  has_hardware_items: boolean;
  power_telemetry: CartPowerTelemetryDTO;
  builder_fix_url: string;
}

export type VoucherDiscountType = 'FIXED_AMOUNT' | 'PERCENTAGE';

export interface VoucherPreviewResponseDTO {
  voucher_code: string;
  description: string;
  discount_type: VoucherDiscountType;
  discount_amount: number;
  subtotal_amount: number;
  final_amount: number;
}
