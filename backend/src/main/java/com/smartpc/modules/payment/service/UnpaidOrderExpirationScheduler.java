package com.smartpc.modules.payment.service;

import com.smartpc.modules.order.entity.Order;
import com.smartpc.modules.order.model.OrderActor;
import com.smartpc.modules.order.model.OrderStatus;
import com.smartpc.modules.order.model.PaymentStatus;
import com.smartpc.modules.order.repository.OrderRepository;
import com.smartpc.modules.order.service.OrderCancellationService;
import com.smartpc.modules.payment.config.VNPayProperties;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.domain.PageRequest;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.LocalDateTime;
import java.util.List;

@Slf4j
@Service
public class UnpaidOrderExpirationScheduler {

    private static final String EXPIRED_REASON = "Đơn hàng quá hạn thanh toán VNPAY";

    private final VNPayProperties properties;
    private final OrderRepository orderRepository;
    private final OrderCancellationService cancellationService;
    private final TransactionTemplate requiresNewTxTemplate;

    @Autowired
    public UnpaidOrderExpirationScheduler(
            VNPayProperties properties,
            OrderRepository orderRepository,
            OrderCancellationService cancellationService,
            PlatformTransactionManager transactionManager
    ) {
        this.properties = properties;
        this.orderRepository = orderRepository;
        this.cancellationService = cancellationService;
        this.requiresNewTxTemplate = new TransactionTemplate(transactionManager);
        this.requiresNewTxTemplate.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
    }

    @Scheduled(fixedDelayString = "${smartpc.vnpay.expiration-scan-ms:60000}")
    public int expireUnpaidVNPayOrders() {
        if (!properties.isExpirationSchedulerEnabled()) {
            return 0;
        }
        List<String> expiredIds = orderRepository.findExpiredUnpaidVNPayOrderIds(
                LocalDateTime.now().minusMinutes(Math.max(0, properties.getExpirationGraceMinutes())),
                PageRequest.of(0, 50)
        );
        if (expiredIds == null || expiredIds.isEmpty()) {
            return 0;
        }

        int cancelledCount = 0;
        for (String orderId : expiredIds) {
            try {
                boolean cancelled = Boolean.TRUE.equals(
                        requiresNewTxTemplate.execute(status ->
                                cancelUnpaidOrderAndRestoreStock(orderId, EXPIRED_REASON, OrderActor.system()))
                );
                if (cancelled) {
                    cancelledCount++;
                }
            } catch (Exception ex) {
                log.error("Failed to expire unpaid VNPAY orderId={}", orderId, ex);
            }
        }
        return cancelledCount;
    }

    /** Chỉ hủy khi đơn còn chờ xử lý và chưa thanh toán; phải gọi trong transaction. */
    public boolean cancelUnpaidOrderAndRestoreStock(String orderId, String reason, OrderActor actor) {
        if (orderId == null || orderId.isBlank()) {
            return false;
        }
        Order order = orderRepository.findByIdForUpdate(orderId).orElse(null);
        if (order == null) {
            return false;
        }
        if (order.getStatus() != OrderStatus.PENDING || order.getPaymentStatus() != PaymentStatus.UNPAID) {
            return false;
        }
        cancellationService.cancelLockedOrder(order, reason, actor);
        return true;
    }
}
