package com.smartpc.modules.order.event;

public record OrderCreatedEvent(
        String orderId,
        String orderCode,
        String recipientEmail,
        String recipientName
) {
}
