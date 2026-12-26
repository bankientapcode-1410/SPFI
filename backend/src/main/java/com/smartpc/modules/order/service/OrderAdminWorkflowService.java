package com.smartpc.modules.order.service;

import com.smartpc.common.exception.BusinessException;
import com.smartpc.common.exception.ErrorCode;
import com.smartpc.modules.order.dto.request.UpdateOrderStatusRequest;
import com.smartpc.modules.order.dto.response.AdminOrderDetailDTO;
import com.smartpc.modules.order.entity.Order;
import com.smartpc.modules.order.entity.OrderStatusHistory;
import com.smartpc.modules.order.event.OrderStatusChangedEvent;
import com.smartpc.modules.order.model.EmailDeliveryStatus;
import com.smartpc.modules.order.model.OrderActor;
import com.smartpc.modules.order.model.OrderStatus;
import com.smartpc.modules.order.model.PaymentStatus;
import com.smartpc.modules.order.model.ShippingMethod;
import com.smartpc.modules.order.repository.OrderRepository;
import com.smartpc.modules.order.repository.OrderStatusHistoryRepository;
import com.smartpc.modules.order.validator.OrderStatusTransitionValidator;
import lombok.RequiredArgsConstructor;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;

@Service
@RequiredArgsConstructor
public class OrderAdminWorkflowService {

    private static final String DEFAULT_EXPRESS_CARRIER = "SmartSpeed 2H";

    private final OrderRepository orderRepository;
    private final OrderStatusHistoryRepository historyRepository;
    private final OrderCancellationService cancellationService;
    private final OrderStatusTransitionValidator validator;
    private final OrderAdminQueryService queryService;
    private final ApplicationEventPublisher eventPublisher;

    @Transactional(isolation = Isolation.READ_COMMITTED)
    public AdminOrderDetailDTO updateOrderStatus(String orderId, UpdateOrderStatusRequest request, OrderActor admin) {
        OrderStatus target = request.getStatus();
        String note = trimToNull(request.getNote());
        if (target == OrderStatus.CANCELLED) {
            return cancelOrder(orderId, note, admin);
        }

        Order order = lockOrder(orderId);
        validator.validateForwardTransition(order, target);
        OrderStatus fromStatus = order.getStatus();
        PaymentStatus fromPaymentStatus = order.getPaymentStatus();
        LocalDateTime now = LocalDateTime.now();

        order.setStatus(target);
        switch (target) {
            case CONFIRMED -> order.setConfirmedAt(now);
            case SHIPPING -> {
                order.setShippedAt(now);
                order.setShippingCarrier(resolveCarrier(order, request.getShippingCarrier()));
                order.setTrackingCode(trimToNull(request.getTrackingCode()));
            }
            case DELIVERED -> {
                order.setDeliveredAt(now);
                if (fromPaymentStatus == PaymentStatus.UNPAID) {
                    order.setPaymentStatus(PaymentStatus.PAID);
                    order.setPaidAt(now);
                }
            }
            default -> throw new BusinessException(ErrorCode.ORDER_INVALID_STATUS_TRANSITION);
        }
        markEmailPending(order);
        orderRepository.save(order);

        boolean shipping = target == OrderStatus.SHIPPING;
        historyRepository.save(OrderStatusHistory.builder()
                .orderId(orderId)
                .fromStatus(fromStatus)
                .toStatus(target)
                .fromPaymentStatus(fromPaymentStatus)
                .toPaymentStatus(order.getPaymentStatus())
                .changedByUserId(admin.userId())
                .changedByName(admin.name())
                .actorType(admin.type())
                .reason(note)
                .shippingCarrier(shipping ? order.getShippingCarrier() : null)
                .trackingCode(shipping ? order.getTrackingCode() : null)
                .build());
        publishStatusChanged(order, fromStatus, fromPaymentStatus, note);
        return queryService.getOrderDetail(orderId);
    }

    @Transactional(isolation = Isolation.READ_COMMITTED)
    public AdminOrderDetailDTO cancelOrder(String orderId, String cancelReason, OrderActor admin) {
        Order order = lockOrder(orderId);
        String reason = validator.validateCancellation(order, cancelReason);
        OrderStatus fromStatus = order.getStatus();
        PaymentStatus fromPaymentStatus = order.getPaymentStatus();

        markEmailPending(order);
        cancellationService.cancelLockedOrder(order, reason, admin);
        publishStatusChanged(order, fromStatus, fromPaymentStatus, reason);
        return queryService.getOrderDetail(orderId);
    }

    private Order lockOrder(String orderId) {
        return orderRepository.findByIdForUpdate(orderId)
                .orElseThrow(() -> new BusinessException(ErrorCode.ORDER_NOT_FOUND));
    }

    /** Email bị hàng đợi bỏ qua sẽ dừng ở PENDING thay vì giữ SENT của lần gửi trước. */
    private static void markEmailPending(Order order) {
        if (order.getRecipientEmail() != null && !order.getRecipientEmail().isBlank()) {
            order.setEmailStatus(EmailDeliveryStatus.PENDING);
        }
    }

    private static String resolveCarrier(Order order, String requested) {
        String carrier = trimToNull(requested);
        if (carrier == null && order.getShippingMethod() == ShippingMethod.SMARTSPEED_2H) {
            return DEFAULT_EXPRESS_CARRIER;
        }
        return carrier;
    }

    private void publishStatusChanged(Order order, OrderStatus fromStatus, PaymentStatus fromPaymentStatus, String reason) {
        eventPublisher.publishEvent(new OrderStatusChangedEvent(
                order.getOrderId(),
                order.getOrderCode(),
                fromStatus,
                order.getStatus(),
                fromPaymentStatus,
                order.getPaymentStatus(),
                order.getRecipientEmail(),
                order.getRecipientName(),
                reason,
                order.getShippingCarrier(),
                order.getTrackingCode()
        ));
    }

    private static String trimToNull(String value) {
        return value == null || value.isBlank() ? null : value.trim();
    }
}
