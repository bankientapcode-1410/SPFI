package com.smartpc.modules.order.service;

import com.smartpc.modules.cart.repository.VoucherRepository;
import com.smartpc.modules.loyalty.service.LoyaltyService;
import com.smartpc.modules.order.entity.Order;
import com.smartpc.modules.order.entity.OrderDetail;
import com.smartpc.modules.order.entity.OrderStatusHistory;
import com.smartpc.modules.order.model.OrderActor;
import com.smartpc.modules.order.model.OrderStatus;
import com.smartpc.modules.order.model.PaymentStatus;
import com.smartpc.modules.order.repository.OrderRepository;
import com.smartpc.modules.order.repository.OrderStatusHistoryRepository;
import com.smartpc.modules.payment.repository.PaymentTransactionRepository;
import com.smartpc.modules.payment.service.PaymentRefundService;
import com.smartpc.modules.product.entity.Product;
import com.smartpc.modules.product.repository.ProductRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;

/** Nơi duy nhất hủy đơn và hoàn kho, voucher, tiền, điểm; dùng chung cho Admin, khách và lịch quét quá hạn. */
@Slf4j
@Service
@RequiredArgsConstructor
public class OrderCancellationService {

    private final OrderRepository orderRepository;
    private final OrderStatusHistoryRepository historyRepository;
    private final ProductRepository productRepository;
    private final VoucherRepository voucherRepository;
    private final PaymentTransactionRepository paymentTransactionRepository;
    private final LoyaltyService loyaltyService;
    private final PaymentRefundService paymentRefundService;

    /**
     * Người gọi phải khóa đơn bằng {@code findByIdForUpdate} và kiểm tra trạng thái trước.
     * Hàm này đổi trực tiếp {@code order}, nên giá trị cũ cần dùng sau đó phải đọc trước khi gọi.
     */
    @Transactional(propagation = Propagation.MANDATORY)
    public void cancelLockedOrder(Order order, String reason, OrderActor actor) {
        OrderStatus fromStatus = order.getStatus();
        PaymentStatus fromPaymentStatus = order.getPaymentStatus();
        LocalDateTime now = LocalDateTime.now();

        if (!Boolean.TRUE.equals(order.getStockRestored())) {
            restoreStock(order);
            order.setStockRestored(true);
        }
        if (fromPaymentStatus == PaymentStatus.PAID) {
            order.setPaymentStatus(PaymentStatus.REFUNDED);
            order.setRefundedAt(now);
        }
        order.setStatus(OrderStatus.CANCELLED);
        order.setCancelReason(reason);
        order.setCancelledAt(now);
        orderRepository.save(order);

        // Hai câu UPDATE hàng loạt dưới đây xóa persistence context: từ đây không sửa entity order nữa.
        paymentTransactionRepository.expirePendingByOrderId(order.getOrderId());
        if (order.getVoucherCode() != null && !order.getVoucherCode().isBlank()) {
            voucherRepository.releaseVoucherAtomically(order.getVoucherCode());
        }
        if (order.getPointsAwardedAt() != null && order.getPointsEarned() != null && order.getPointsEarned() > 0L) {
            loyaltyService.reversePointsForOrder(order);
        }
        if (fromPaymentStatus == PaymentStatus.PAID) {
            paymentRefundService.createForCancelledOrder(order.getOrderId(), actor);
        }

        historyRepository.save(OrderStatusHistory.builder()
                .orderId(order.getOrderId())
                .fromStatus(fromStatus)
                .toStatus(OrderStatus.CANCELLED)
                .fromPaymentStatus(fromPaymentStatus)
                .toPaymentStatus(order.getPaymentStatus())
                .changedByUserId(actor.userId())
                .changedByName(actor.name())
                .actorType(actor.type())
                .reason(reason)
                .build());
        log.info("Cancelled order {} by {}", order.getOrderCode(), actor.type());
    }

    private void restoreStock(Order order) {
        // TreeMap giữ product_id tăng dần, cùng thứ tự khóa với checkout.
        Map<String, Integer> quantities = new TreeMap<>();
        for (OrderDetail detail : order.getOrderDetails() != null ? order.getOrderDetails() : List.<OrderDetail>of()) {
            if (detail.getProductId() != null && detail.getQuantity() != null && detail.getQuantity() > 0) {
                quantities.merge(detail.getProductId(), detail.getQuantity(), Integer::sum);
            }
        }
        if (quantities.isEmpty()) {
            return;
        }
        List<Product> products = productRepository.findAllByIdsForUpdateOrderByIdAsc(List.copyOf(quantities.keySet()));
        for (Product product : products) {
            int current = product.getStockQuantity() != null ? product.getStockQuantity() : 0;
            product.setStockQuantity(current + quantities.get(product.getProductId()));
        }
        productRepository.saveAll(products);
    }
}
