package com.smartpc.modules.order.mapper;

import com.smartpc.modules.auth.entity.User;
import com.smartpc.modules.order.dto.response.*;
import com.smartpc.modules.order.entity.Order;
import com.smartpc.modules.order.entity.OrderStatusHistory;
import com.smartpc.modules.payment.dto.response.PaymentRefundDTO;
import com.smartpc.modules.payment.entity.PaymentRefund;
import com.smartpc.modules.payment.entity.PaymentTransaction;
import com.smartpc.modules.payment.service.PaymentRefundService;
import com.smartpc.modules.user.dto.UserOrderStats;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.util.List;
import java.util.Map;
import java.util.Set;

@Component
@RequiredArgsConstructor
public class OrderAdminMapper {

    private final OrderMapper orderMapper;

    public AdminOrderSummaryDTO toSummaryDto(Order order, long itemCount, boolean refundAttention) {
        return AdminOrderSummaryDTO.builder()
                .orderId(order.getOrderId())
                .orderCode(order.getOrderCode())
                .userId(order.getUserId())
                .guestOrder(order.getUserId() == null)
                .recipientName(order.getRecipientName())
                .phone(order.getPhone())
                .recipientEmail(order.getRecipientEmail())
                .status(order.getStatus())
                .paymentMethod(order.getPaymentMethod())
                .paymentStatus(order.getPaymentStatus())
                .paymentGateway(order.getPaymentGateway())
                .shippingMethod(order.getShippingMethod())
                .shippingCarrier(order.getShippingCarrier())
                .trackingCode(order.getTrackingCode())
                .totalAmount(orZero(order.getTotalAmount()))
                .discountAmount(orZero(order.getDiscountAmount()))
                .itemCount(itemCount)
                .compatibilityBypassed(Boolean.TRUE.equals(order.getCompatibilityBypassed()))
                .refundAttention(refundAttention)
                .emailStatus(order.getEmailStatus())
                .createdAt(order.getCreatedAt())
                .updatedAt(order.getUpdatedAt())
                .build();
    }

    public AdminOrderDetailDTO toDetailDto(
            Order order,
            List<OrderStatusHistory> history,
            List<PaymentTransaction> transactions,
            List<PaymentRefund> refunds,
            boolean refundAttention,
            AdminOrderCustomerDTO customer
    ) {
        Map<String, PaymentRefund> refundByTransaction = PaymentRefundService.byTransactionId(refunds);
        Set<String> refundableIds = PaymentRefundService.findRefundableTransactionIds(order.getStatus(), transactions, refunds);
        return AdminOrderDetailDTO.builder()
                .orderId(order.getOrderId())
                .orderCode(order.getOrderCode())
                .userId(order.getUserId())
                .guestOrder(order.getUserId() == null)
                .recipientName(order.getRecipientName())
                .phone(order.getPhone())
                .recipientEmail(order.getRecipientEmail())
                .shippingAddress(order.getShippingAddress())
                .status(order.getStatus())
                .paymentMethod(order.getPaymentMethod())
                .paymentStatus(order.getPaymentStatus())
                .paymentGateway(order.getPaymentGateway())
                .paymentChannel(order.getPaymentChannel())
                .paymentExpiresAt(order.getPaymentExpiresAt())
                .emailStatus(order.getEmailStatus())
                .shippingMethod(order.getShippingMethod())
                .shippingCarrier(order.getShippingCarrier())
                .trackingCode(order.getTrackingCode())
                .subtotalAmount(orZero(order.getSubtotalAmount()))
                .discountAmount(orZero(order.getDiscountAmount()))
                .shippingFee(orZero(order.getShippingFee()))
                .totalAmount(orZero(order.getTotalAmount()))
                .voucherCode(order.getVoucherCode())
                .pointsEarned(orZero(order.getPointsEarned()))
                .pointsAwardedAt(order.getPointsAwardedAt())
                .note(order.getNote())
                .cancelReason(order.getCancelReason())
                .adminNote(order.getAdminNote())
                .stockRestored(Boolean.TRUE.equals(order.getStockRestored()))
                .compatibilityBypassed(Boolean.TRUE.equals(order.getCompatibilityBypassed()))
                .refundAttention(refundAttention)
                .createdAt(order.getCreatedAt())
                .updatedAt(order.getUpdatedAt())
                .paidAt(order.getPaidAt())
                .confirmedAt(order.getConfirmedAt())
                .shippedAt(order.getShippedAt())
                .deliveredAt(order.getDeliveredAt())
                .cancelledAt(order.getCancelledAt())
                .refundedAt(order.getRefundedAt())
                .items(orderMapper.toItemDtos(order))
                .compatibilitySnapshot(order.getCompatibilitySnapshot())
                .paymentTransactions(transactions.stream()
                        .map(tx -> toTransactionDto(tx, refundableIds.contains(tx.getTransactionId()),
                                refundByTransaction.get(tx.getTransactionId())))
                        .toList())
                .statusHistory(history.stream().map(this::toHistoryDto).toList())
                .customerSummary(customer)
                .build();
    }

    public AdminOrderCustomerDTO toCustomerDto(User user, UserOrderStats stats) {
        return AdminOrderCustomerDTO.builder()
                .userId(user.getUserId())
                .name(user.getName())
                .email(user.getEmail())
                .phone(user.getPhone())
                .active(Boolean.TRUE.equals(user.getIsActive()))
                .memberTier(user.getMemberTier())
                .loyaltyPoints(orZero(user.getLoyaltyPoints()))
                .totalOrders(stats.total())
                .cancelledOrders(stats.cancelled())
                .deliveredOrders(stats.delivered())
                .failedDeliveries(stats.failedDeliveries())
                .highCancelRisk(stats.highCancelRisk())
                .build();
    }

    private AdminPaymentTransactionDTO toTransactionDto(PaymentTransaction tx, boolean refundable, PaymentRefund refund) {
        return AdminPaymentTransactionDTO.builder()
                .transactionId(tx.getTransactionId())
                .gateway(tx.getGateway())
                .vnpTxnRef(tx.getVnpTxnRef())
                .amount(tx.getAmount())
                .status(tx.getStatus())
                .vnpTransactionNo(tx.getVnpTransactionNo())
                .vnpBankCode(tx.getVnpBankCode())
                .vnpResponseCode(tx.getVnpResponseCode())
                .refundable(refundable)
                .refund(refund != null ? PaymentRefundDTO.from(refund) : null)
                .createdAt(tx.getCreatedAt())
                .build();
    }

    private OrderStatusHistoryDTO toHistoryDto(OrderStatusHistory history) {
        return OrderStatusHistoryDTO.builder()
                .fromStatus(history.getFromStatus())
                .toStatus(history.getToStatus())
                .fromPaymentStatus(history.getFromPaymentStatus())
                .toPaymentStatus(history.getToPaymentStatus())
                .changedByName(history.getChangedByName())
                .actorType(history.getActorType())
                .reason(history.getReason())
                .shippingCarrier(history.getShippingCarrier())
                .trackingCode(history.getTrackingCode())
                .createdAt(history.getCreatedAt())
                .build();
    }

    private static long orZero(Long value) {
        return value != null ? value : 0L;
    }
}
