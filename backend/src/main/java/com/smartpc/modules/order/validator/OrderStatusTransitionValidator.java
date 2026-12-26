package com.smartpc.modules.order.validator;

import com.smartpc.common.exception.BusinessException;
import com.smartpc.common.exception.ErrorCode;
import com.smartpc.common.response.FieldErrorDTO;
import com.smartpc.modules.order.entity.Order;
import com.smartpc.modules.order.model.OrderStatus;
import com.smartpc.modules.order.model.PaymentStatus;
import org.springframework.stereotype.Component;

import java.util.List;
import java.util.Map;

@Component
public class OrderStatusTransitionValidator {

    private static final int MIN_REASON_LENGTH = 5;
    private static final int MAX_REASON_LENGTH = 500;
    private static final Map<OrderStatus, OrderStatus> NEXT_STATUS = Map.of(
            OrderStatus.PENDING, OrderStatus.CONFIRMED,
            OrderStatus.CONFIRMED, OrderStatus.SHIPPING,
            OrderStatus.SHIPPING, OrderStatus.DELIVERED
    );

    public void validateForwardTransition(Order order, OrderStatus targetStatus) {
        assertNotTerminal(order);
        if (NEXT_STATUS.get(order.getStatus()) != targetStatus) {
            throw new BusinessException(ErrorCode.ORDER_INVALID_STATUS_TRANSITION);
        }
        if (targetStatus == OrderStatus.CONFIRMED
                && "VNPAY".equalsIgnoreCase(order.getPaymentGateway())
                && order.getPaymentStatus() != PaymentStatus.PAID) {
            throw new BusinessException(ErrorCode.ORDER_PAYMENT_NOT_VERIFIED);
        }
    }

    /** @return lý do hủy đã bỏ khoảng trắng thừa */
    public String validateCancellation(Order order, String cancelReason) {
        assertNotTerminal(order);
        String reason = cancelReason == null ? "" : cancelReason.trim();
        if (reason.length() < MIN_REASON_LENGTH || reason.length() > MAX_REASON_LENGTH) {
            ErrorCode code = ErrorCode.ORDER_CANCEL_REASON_REQUIRED;
            throw new BusinessException(code, List.of(FieldErrorDTO.builder()
                    .field("cancel_reason")
                    .message(code.getDefaultMessage())
                    .build()));
        }
        return reason;
    }

    private static void assertNotTerminal(Order order) {
        if (order.getStatus() == OrderStatus.DELIVERED || order.getStatus() == OrderStatus.CANCELLED) {
            throw new BusinessException(ErrorCode.ORDER_ALREADY_TERMINAL);
        }
    }
}
