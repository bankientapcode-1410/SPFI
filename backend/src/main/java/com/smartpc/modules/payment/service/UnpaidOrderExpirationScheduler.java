package com.smartpc.modules.payment.service;

import com.smartpc.modules.cart.repository.VoucherRepository;
import com.smartpc.modules.loyalty.service.LoyaltyService;
import com.smartpc.modules.order.entity.Order;
import com.smartpc.modules.order.entity.OrderDetail;
import com.smartpc.modules.order.model.OrderStatus;
import com.smartpc.modules.order.model.PaymentStatus;
import com.smartpc.modules.order.repository.OrderRepository;
import com.smartpc.modules.payment.config.VNPayProperties;
import com.smartpc.modules.payment.repository.PaymentTransactionRepository;
import com.smartpc.modules.product.entity.Product;
import com.smartpc.modules.product.repository.ProductRepository;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.domain.PageRequest;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.LocalDateTime;
import java.util.*;

@Slf4j
@Service
public class UnpaidOrderExpirationScheduler {

    private final VNPayProperties properties;
    private final OrderRepository orderRepository;
    private final ProductRepository productRepository;
    private final VoucherRepository voucherRepository;
    private final PaymentTransactionRepository transactionRepository;
    private final LoyaltyService loyaltyService;
    private final TransactionTemplate requiresNewTxTemplate;

    @Autowired
    public UnpaidOrderExpirationScheduler(
            VNPayProperties properties,
            OrderRepository orderRepository,
            ProductRepository productRepository,
            VoucherRepository voucherRepository,
            PaymentTransactionRepository transactionRepository,
            LoyaltyService loyaltyService,
            PlatformTransactionManager transactionManager
    ) {
        this.properties = properties;
        this.orderRepository = orderRepository;
        this.productRepository = productRepository;
        this.voucherRepository = voucherRepository;
        this.transactionRepository = transactionRepository;
        this.loyaltyService = loyaltyService;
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
                        requiresNewTxTemplate.execute(status -> cancelUnpaidOrderAndRestoreStock(orderId))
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

    public boolean cancelUnpaidOrderAndRestoreStock(String orderId) {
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

        order.setStatus(OrderStatus.CANCELLED);
        orderRepository.save(order);
        transactionRepository.expirePendingByOrderId(order.getOrderId());

        List<OrderDetail> details = order.getOrderDetails() != null ? order.getOrderDetails() : Collections.emptyList();
        if (!details.isEmpty()) {
            Map<String, Integer> qtyToRestore = new LinkedHashMap<>();
            for (OrderDetail detail : details) {
                if (detail == null || detail.getProductId() == null) {
                    continue;
                }
                int qty = detail.getQuantity() != null ? Math.max(0, detail.getQuantity()) : 0;
                if (qty > 0) {
                    qtyToRestore.merge(detail.getProductId(), qty, Integer::sum);
                }
            }

            if (!qtyToRestore.isEmpty()) {
                List<String> sortedIds = qtyToRestore.keySet().stream().sorted().toList();
                List<Product> lockedProducts = productRepository.findAllByIdsForUpdateOrderByIdAsc(sortedIds);
                if (lockedProducts != null) {
                    for (Product product : lockedProducts) {
                        Integer restoreQty = qtyToRestore.get(product.getProductId());
                        if (restoreQty != null && restoreQty > 0) {
                            int current = product.getStockQuantity() != null ? product.getStockQuantity() : 0;
                            product.setStockQuantity(current + restoreQty);
                        }
                    }
                    productRepository.saveAll(lockedProducts);
                }
            }
        }

        if (order.getVoucherCode() != null && !order.getVoucherCode().isBlank()) {
            voucherRepository.releaseVoucherAtomically(order.getVoucherCode());
        }

        if (loyaltyService != null
                && order.getPointsAwardedAt() != null
                && order.getPointsEarned() != null
                && order.getPointsEarned() > 0L) {
            loyaltyService.reversePointsForOrder(order);
        }

        log.info("Cancelled unpaid VNPAY order {} and restored stock", order.getOrderCode());
        return true;
    }
}
