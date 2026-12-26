package com.smartpc.modules.order.event;

import com.smartpc.modules.order.service.OrderEmailService;
import lombok.RequiredArgsConstructor;
import org.springframework.scheduling.annotation.Async;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;

@Component
@RequiredArgsConstructor
public class OrderEmailEventListener {

    private final OrderEmailService orderEmailService;

    @Async("orderMailExecutor")
    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
    public void onOrderCreated(OrderCreatedEvent event) {
        if (event == null || event.orderId() == null) {
            return;
        }
        orderEmailService.sendOrderConfirmationEmail(event.orderId());
    }

    @Async("orderMailExecutor")
    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
    public void onOrderStatusChanged(OrderStatusChangedEvent event) {
        orderEmailService.sendOrderStatusChangedEmail(event);
    }
}
