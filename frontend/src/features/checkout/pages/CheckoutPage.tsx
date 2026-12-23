import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ShoppingBag } from 'lucide-react';
import { useCartStore } from '@/stores/useCartStore';
import { useAuthStore } from '@/stores/useAuthStore';
import { voucherService } from '@/services/voucherService';
import { orderService, saveGuestOrderToken } from '@/services/orderService';
import { paymentService } from '@/services/paymentService';
import {
  formatDeliveryAddress,
  getDistrictsByProvince,
  parseDeliveryAddress,
  validateDeliveryAddress,
} from '@/utils/vietnamAddress';
import type { ApiErrorDetail } from '@/features/product-catalog/types/product.types';
import type {
  CheckoutFormState,
  PaymentChannel,
  PaymentMethod,
} from '../types/checkout.types';
import { CheckoutStepper } from '../components/CheckoutStepper';
import { ShippingInfoForm } from '../components/ShippingInfoForm';
import { ShippingMethodSelector } from '../components/ShippingMethodSelector';
import { PaymentMethodSelector } from '../components/PaymentMethodSelector';
import { CheckoutSummaryCard } from '../components/CheckoutSummaryCard';
import { CompatibilityBlockerModal } from '../components/CompatibilityBlockerModal';

function generateIdempotencyKey(): string {
  if (
    typeof crypto !== 'undefined' &&
    typeof crypto.randomUUID === 'function'
  ) {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

const VN_PHONE_REGEX = /^(0|\+84)(3|5|7|8|9)\d{8}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const CheckoutPage: React.FC = () => {
  const navigate = useNavigate();
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const user = useAuthStore((s) => s.user);
  const items = useCartStore((s) => s.items);
  const selectedItems = items.filter(
    (it) => it.is_selected !== false && it.is_available !== false
  );
  const selectedSubtotal = useCartStore((s) => s.selectedSubtotalPrice());
  const appliedVoucherCode = useCartStore((s) => s.appliedVoucherCode);
  const appliedDiscountAmount = useCartStore((s) => s.appliedDiscountAmount);
  const setAppliedVoucher = useCartStore((s) => s.setAppliedVoucher);
  const fetchCart = useCartStore((s) => s.fetchCart);
  const removeSelectedLocal = useCartStore((s) => s.removeItem);

  const [formState, setFormState] = useState<CheckoutFormState>({
    recipient_name: '',
    phone: '',
    recipient_email: '',
    province: 'Hà Nội',
    district: 'Cầu Giấy',
    street_address: '',
    note: '',
    shipping_method: 'SMARTSPEED_2H',
    payment_method: 'TRANSFER',
    payment_channel: 'VNPAYQR',
  });

  const prefilledUserIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (!isAuthenticated || !user) return;
    if (prefilledUserIdRef.current === user.user_id) return;
    prefilledUserIdRef.current = user.user_id;
    const parsed = parseDeliveryAddress(user.address);
    setFormState((prev) => ({
      ...prev,
      recipient_name: prev.recipient_name || user.name || '',
      phone: prev.phone || user.phone || '',
      recipient_email: prev.recipient_email || user.email || '',
      province: parsed.province || prev.province,
      district: parsed.province
        ? parsed.district || getDistrictsByProvince(parsed.province)[0] || ''
        : prev.district,
      street_address: prev.street_address || parsed.street_address || '',
    }));
  }, [isAuthenticated, user]);

  const [idempotencyKey, setIdempotencyKey] = useState<string>(() =>
    generateIdempotencyKey()
  );
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [compatConflictErrors, setCompatConflictErrors] = useState<
    ApiErrorDetail[]
  >([]);
  const [isBlockerOpen, setIsBlockerOpen] = useState(false);
  const [stockErrors, setStockErrors] = useState<Record<string, string>>({});
  const [gatewayError, setGatewayError] = useState<string | null>(null);
  const [generalError, setGeneralError] = useState<string | null>(null);

  const handleFieldChange = <K extends keyof CheckoutFormState>(
    field: K,
    value: CheckoutFormState[K]
  ) => {
    setFormState((prev) => ({ ...prev, [field]: value }));
    setFieldErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  };

  const handlePaymentSelect = (
    method: PaymentMethod,
    channel: PaymentChannel
  ) => {
    setGatewayError(null);
    setFormState((prev) => ({
      ...prev,
      payment_method: method,
      payment_channel: channel,
    }));
    setIdempotencyKey(generateIdempotencyKey());
  };

  const validateClientForm = (): boolean => {
    const errors: Record<string, string> = {};
    const nameTrim = formState.recipient_name.trim();
    if (nameTrim.length < 2 || nameTrim.length > 100) {
      errors.recipient_name =
        'Vui lòng nhập họ và tên người nhận (2–100 ký tự)';
    }

    const cleanPhone = formState.phone.replace(/\s+/g, '');
    if (!VN_PHONE_REGEX.test(cleanPhone)) {
      errors.phone = 'Số điện thoại không hợp lệ (VD: 0988123456)';
    }

    if (!EMAIL_REGEX.test(formState.recipient_email.trim())) {
      errors.recipient_email =
        'Vui lòng nhập email hợp lệ để nhận xác nhận đơn hàng';
    }

    const addressErrors = validateDeliveryAddress(
      {
        province: formState.province,
        district: formState.district,
        street_address: formState.street_address,
      },
      { required: true }
    );
    Object.assign(errors, addressErrors);

    if (formState.note.length > 500) {
      errors.note = 'Ghi chú tối đa 500 ký tự';
    }

    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleApplyVoucher = async (code: string) => {
    const res = await voucherService.previewVoucher(code, selectedSubtotal);
    setAppliedVoucher(res.data.voucher_code, res.data.discount_amount);
    setIdempotencyKey(generateIdempotencyKey());
  };

  const handleRemoveVoucher = () => {
    setAppliedVoucher(null, 0);
    setIdempotencyKey(generateIdempotencyKey());
  };

  const executeCheckout = async (forceBypass: boolean, keyOverride?: string) => {
    if (isSubmitting) return;
    if (!validateClientForm()) {
      return;
    }

    setIsSubmitting(true);
    setStockErrors({});
    setGatewayError(null);
    setGeneralError(null);

    const activeKey = keyOverride || idempotencyKey;
    const cleanPhone = formState.phone.replace(/\s+/g, '');
    const shippingAddress =
      formatDeliveryAddress({
        province: formState.province,
        district: formState.district,
        street_address: formState.street_address,
      }) ||
      `${formState.street_address.trim()}, ${formState.district.trim()}, ${formState.province.trim()}`;

    try {
      const response = await orderService.submitCheckout({
        recipient_name: formState.recipient_name.trim(),
        phone: cleanPhone,
        recipient_email: formState.recipient_email.trim(),
        shipping_address: shippingAddress,
        shipping_method: formState.shipping_method,
        payment_method: formState.payment_method,
        payment_channel:
          formState.payment_method === 'TRANSFER' ||
          formState.payment_method === 'CARD'
            ? formState.payment_channel
            : null,
        voucher_code: isAuthenticated ? appliedVoucherCode || null : null,
        note: formState.note.trim() || null,
        force_bypass: forceBypass,
        idempotency_key: activeKey,
        ...(isAuthenticated
          ? {}
          : {
              items: selectedItems.map((it) => ({
                product_id: it.product_id,
                quantity: it.quantity,
              })),
            }),
      });

      const order = response.data;
      if (order?.guest_access_token) {
        saveGuestOrderToken(order.order_id, order.guest_access_token);
      }
      setIsBlockerOpen(false);
      setAppliedVoucher(null, 0);
      selectedItems.forEach((it) => removeSelectedLocal(it.product_id));
      if (isAuthenticated) {
        void fetchCart().catch(() => {});
      }

      if (order?.payment_url) {
        paymentService.redirectToGateway(order.payment_url);
        return;
      }

      navigate(`/orders/${order.order_id}/confirmation`);
    } catch (err: unknown) {
      const resp = (
        err as {
          response?: {
            status?: number;
            data?: {
              error_code?: string;
              message?: string;
              errors?: ApiErrorDetail[];
            };
          };
        }
      )?.response;

      const errorCode = resp?.data?.error_code;
      const errMessage = resp?.data?.message;
      const errDetails = resp?.data?.errors ?? [];

      if (errorCode === 'ORDER_COMPATIBILITY_CONFLICT') {
        setCompatConflictErrors(
          errDetails.length > 0
            ? errDetails
            : [
                {
                  message:
                    errMessage ||
                    'Phát hiện linh kiện không tương thích trong giỏ hàng.',
                },
              ]
        );
        setIsBlockerOpen(true);
      } else if (errorCode === 'PROD_OUT_OF_STOCK') {
        const mapped: Record<string, string> = {};
        for (const item of errDetails) {
          if (item.field) {
            mapped[item.field] =
              item.message || 'Sản phẩm không đủ tồn kho';
          }
        }
        setStockErrors(mapped);
        setGeneralError(
          errMessage || 'Một số sản phẩm trong giỏ hàng đã hết hàng.'
        );
      } else if (errorCode && errorCode.startsWith('VOUCHER_')) {
        setAppliedVoucher(null, 0);
        setGeneralError(
          errMessage || 'Mã giảm giá không còn hiệu lực, hệ thống đã gỡ mã.'
        );
      } else if (
        errorCode === 'PAYMENT_GATEWAY_NOT_CONFIGURED' ||
        errorCode === 'PAYMENT_AMOUNT_OUT_OF_RANGE'
      ) {
        setGatewayError(
          errMessage || 'Cổng thanh toán VNPAY Sandbox hiện chưa sẵn sàng.'
        );
      } else {
        setGeneralError(
          errMessage || 'Không thể hoàn tất đặt hàng. Vui lòng thử lại.'
        );
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleConfirmBuySeparately = () => {
    const nextKey = generateIdempotencyKey();
    setIdempotencyKey(nextKey);
    void executeCheckout(true, nextKey);
  };

  if (selectedItems.length === 0) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-10 space-y-6">
        <CheckoutStepper currentStep={2} />
        <div
          data-testid="checkout-empty-guard"
          className="bg-white rounded-3xl border border-slate-200 p-10 text-center space-y-4 shadow-sm"
        >
          <div className="w-16 h-16 rounded-2xl bg-blue-50 text-smart-blue mx-auto flex items-center justify-center">
            <ShoppingBag className="w-8 h-8" />
          </div>
          <h1 className="text-xl font-black text-smart-navy">
            Chưa có sản phẩm nào được chọn để thanh toán
          </h1>
          <p className="text-sm text-slate-500">
            Vui lòng quay lại giỏ hàng và chọn ít nhất một sản phẩm trước khi tiến hành thanh toán.
          </p>
          <Link
            to="/cart"
            className="inline-block px-5 py-2.5 rounded-xl bg-smart-blue text-white text-sm font-bold hover:bg-blue-700 transition"
          >
            Quay lại Giỏ hàng
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 py-6 space-y-6">
      <CheckoutStepper currentStep={2} />

      {generalError && (
        <div
          data-testid="checkout-general-error"
          className="bg-red-50 border border-red-200 text-smart-red text-xs sm:text-sm font-bold px-4 py-3 rounded-xl"
        >
          {generalError}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-8 space-y-6">
          <ShippingInfoForm
            values={formState}
            fieldErrors={fieldErrors}
            onChange={handleFieldChange}
          />
          <ShippingMethodSelector
            selected={formState.shipping_method}
            onSelect={(method) => handleFieldChange('shipping_method', method)}
          />
          <PaymentMethodSelector
            selectedMethod={formState.payment_method}
            selectedChannel={formState.payment_channel}
            gatewayError={gatewayError}
            onSelect={handlePaymentSelect}
          />
        </div>

        <div className="lg:col-span-4">
          <CheckoutSummaryCard
            selectedItems={selectedItems}
            subtotalAmount={selectedSubtotal}
            appliedVoucherCode={appliedVoucherCode}
            discountAmount={appliedDiscountAmount}
            paymentMethod={formState.payment_method}
            stockErrors={stockErrors}
            isSubmitting={isSubmitting}
            onApplyVoucher={handleApplyVoucher}
            onRemoveVoucher={handleRemoveVoucher}
            onSubmit={() => void executeCheckout(false)}
          />
        </div>
      </div>

      <CompatibilityBlockerModal
        isOpen={isBlockerOpen}
        errors={compatConflictErrors}
        isSubmitting={isSubmitting}
        onBackToCart={() => {
          setIsBlockerOpen(false);
          navigate('/cart');
        }}
        onConfirmBuySeparately={handleConfirmBuySeparately}
      />
    </div>
  );
};
