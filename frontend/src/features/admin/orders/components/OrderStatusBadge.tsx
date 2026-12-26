import React from 'react';
import { getOrderStatusMeta, getPaymentStatusMeta } from '@/utils/orderLabels';
import type { OrderStatus, PaymentStatus } from '@/features/checkout/types/checkout.types';

interface OrderStatusBadgeProps {
  status: OrderStatus;
  paymentStatus?: PaymentStatus;
}

export const OrderStatusBadge: React.FC<OrderStatusBadgeProps> = ({
  status,
  paymentStatus,
}) => {
  const orderMeta = getOrderStatusMeta(status);
  const paymentMeta = paymentStatus ? getPaymentStatusMeta(paymentStatus) : null;

  return (
    <div className="inline-flex flex-wrap items-center gap-1.5">
      <span
        className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold border whitespace-nowrap ${orderMeta.badgeClass}`}
      >
        {orderMeta.label}
      </span>
      {paymentMeta && (
        <span
          className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold border whitespace-nowrap ${paymentMeta.badgeClass}`}
        >
          {paymentMeta.label}
        </span>
      )}
    </div>
  );
};
