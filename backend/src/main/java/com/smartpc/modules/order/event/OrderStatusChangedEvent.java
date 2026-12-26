package com.smartpc.modules.order.event;

import com.smartpc.modules.order.model.OrderStatus;
import com.smartpc.modules.order.model.PaymentStatus;

/** Phát khi Admin đổi trạng thái đơn; email được gửi sau khi transaction commit. */
public record OrderStatusChangedEvent(
        String orderId,
        String orderCode,
        OrderStatus fromStatus,
        OrderStatus toStatus,
        PaymentStatus fromPaymentStatus,
        PaymentStatus toPaymentStatus,
        String recipientEmail,
        String recipientName,
        String reason,
        String shippingCarrier,
        String trackingCode
) {
}
