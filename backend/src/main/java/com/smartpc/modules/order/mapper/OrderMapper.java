package com.smartpc.modules.order.mapper;

import com.smartpc.modules.order.dto.response.OrderDetailItemDTO;
import com.smartpc.modules.order.dto.response.OrderResponseDTO;
import com.smartpc.modules.order.entity.Order;
import com.smartpc.modules.order.entity.OrderDetail;
import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

@Component
public class OrderMapper {

    public OrderResponseDTO toOrderResponseDto(Order order) {
        return toOrderResponseDto(order, null, null, null);
    }

    public OrderResponseDTO toOrderResponseDto(Order order, String paymentUrl, String vnpTransactionNo) {
        return toOrderResponseDto(order, paymentUrl, vnpTransactionNo, null);
    }

    public OrderResponseDTO toOrderResponseDto(
            Order order,
            String paymentUrl,
            String vnpTransactionNo,
            String guestAccessToken
    ) {
        if (order == null) {
            return null;
        }
        return OrderResponseDTO.builder()
                .orderId(order.getOrderId())
                .orderCode(order.getOrderCode())
                .status(order.getStatus())
                .paymentMethod(order.getPaymentMethod())
                .paymentStatus(order.getPaymentStatus())
                .paymentGateway(order.getPaymentGateway())
                .paymentChannel(order.getPaymentChannel())
                .paymentUrl(paymentUrl)
                .paymentExpiresAt(order.getPaymentExpiresAt())
                .paidAt(order.getPaidAt())
                .vnpTransactionNo(vnpTransactionNo)
                .shippingMethod(order.getShippingMethod())
                .shippingCarrier(order.getShippingCarrier())
                .trackingCode(order.getTrackingCode())
                .recipientName(order.getRecipientName())
                .phone(order.getPhone())
                .recipientEmail(order.getRecipientEmail())
                .shippingAddress(order.getShippingAddress())
                .subtotalAmount(order.getSubtotalAmount() != null ? order.getSubtotalAmount() : 0L)
                .discountAmount(order.getDiscountAmount() != null ? order.getDiscountAmount() : 0L)
                .shippingFee(order.getShippingFee() != null ? order.getShippingFee() : 0L)
                .totalAmount(order.getTotalAmount() != null ? order.getTotalAmount() : 0L)
                .voucherCode(order.getVoucherCode())
                .note(order.getNote())
                .cancelReason(order.getCancelReason())
                .compatibilityBypassed(Boolean.TRUE.equals(order.getCompatibilityBypassed()))
                .emailStatus(order.getEmailStatus())
                .pointsEarned(order.getPointsEarned() != null ? order.getPointsEarned() : 0L)
                .guestAccessToken(guestAccessToken)
                .createdAt(order.getCreatedAt())
                .items(toItemDtos(order))
                .build();
    }

    public List<OrderDetailItemDTO> toItemDtos(Order order) {
        List<OrderDetail> details = order.getOrderDetails() != null ? order.getOrderDetails() : Collections.emptyList();
        List<OrderDetailItemDTO> itemDtos = new ArrayList<>(details.size());
        for (OrderDetail detail : details) {
            if (detail == null) {
                continue;
            }
            itemDtos.add(OrderDetailItemDTO.builder()
                    .orderDetailId(detail.getOrderDetailId())
                    .productId(detail.getProductId())
                    .productName(detail.getProductNameSnapshot())
                    .categoryCode(detail.getCategoryCodeSnapshot())
                    .imageUrl(detail.getImageUrlSnapshot() != null ? detail.getImageUrlSnapshot() : "")
                    .quantity(detail.getQuantity() != null ? detail.getQuantity() : 1)
                    .unitPrice(detail.getUnitPrice() != null ? detail.getUnitPrice() : 0L)
                    .lineTotal(detail.getLineTotal() != null ? detail.getLineTotal() : 0L)
                    .build());
        }
        return itemDtos;
    }
}
