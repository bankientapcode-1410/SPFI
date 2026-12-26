package com.smartpc.modules.order;

import com.smartpc.common.exception.BusinessException;
import com.smartpc.common.exception.ErrorCode;
import com.smartpc.modules.order.entity.Order;
import com.smartpc.modules.order.model.OrderStatus;
import com.smartpc.modules.order.model.PaymentStatus;
import com.smartpc.modules.order.validator.OrderStatusTransitionValidator;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.function.Executable;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.EnumSource;
import org.springframework.http.HttpStatus;

import static org.junit.jupiter.api.Assertions.*;

class OrderStatusTransitionValidatorTest {

    private final OrderStatusTransitionValidator validator = new OrderStatusTransitionValidator();

    @ParameterizedTest(name = "{0} -> {1}")
    @CsvSource({"PENDING,CONFIRMED", "CONFIRMED,SHIPPING", "SHIPPING,DELIVERED"})
    @DisplayName("TC-UC7-07 (validator): Chỉ cho đi tới đúng bước kế tiếp")
    void allowsNextStep(OrderStatus from, OrderStatus to) {
        assertDoesNotThrow(() -> validator.validateForwardTransition(order(from), to));
    }

    @ParameterizedTest(name = "{0} -> {1}")
    @CsvSource({"PENDING,SHIPPING", "PENDING,DELIVERED", "PENDING,PENDING", "CONFIRMED,PENDING",
            "CONFIRMED,CONFIRMED", "CONFIRMED,DELIVERED", "SHIPPING,CONFIRMED"})
    @DisplayName("TC-UC7-08: Chặn nhảy cóc, đi lùi và giữ nguyên trạng thái")
    void rejectsSkippedOrBackwardStep(OrderStatus from, OrderStatus to) {
        assertCode(ErrorCode.ORDER_INVALID_STATUS_TRANSITION, HttpStatus.CONFLICT,
                () -> validator.validateForwardTransition(order(from), to));
    }

    @ParameterizedTest
    @EnumSource(value = OrderStatus.class, names = {"DELIVERED", "CANCELLED"})
    @DisplayName("TC-UC7-09: Đơn đã giao hoặc đã hủy không đổi được nữa, kể cả khi lý do hủy sai")
    void rejectsTerminalOrders(OrderStatus terminal) {
        assertCode(ErrorCode.ORDER_ALREADY_TERMINAL, HttpStatus.CONFLICT,
                () -> validator.validateForwardTransition(order(terminal), OrderStatus.CONFIRMED));
        assertCode(ErrorCode.ORDER_ALREADY_TERMINAL, HttpStatus.CONFLICT,
                () -> validator.validateCancellation(order(terminal), "x"));
    }

    @Test
    @DisplayName("TC-UC7-10: Đơn VNPAY chưa thanh toán không được xác nhận")
    void requiresVnpayPaymentBeforeConfirming() {
        Order order = order(OrderStatus.PENDING);
        order.setPaymentGateway("VNPAY");
        assertCode(ErrorCode.ORDER_PAYMENT_NOT_VERIFIED, HttpStatus.CONFLICT,
                () -> validator.validateForwardTransition(order, OrderStatus.CONFIRMED));

        order.setPaymentStatus(PaymentStatus.PAID);
        assertDoesNotThrow(() -> validator.validateForwardTransition(order, OrderStatus.CONFIRMED));
    }

    @Test
    @DisplayName("TC-UC7-15: Lý do hủy phải dài 5–500 ký tự sau khi trim, lỗi gắn đúng ô cancel_reason")
    void requiresCancelReason() {
        Order order = order(OrderStatus.PENDING);
        for (String reason : new String[]{null, "", "   ", "hủy", "  hủy  ", "a".repeat(501)}) {
            BusinessException ex = assertCode(ErrorCode.ORDER_CANCEL_REASON_REQUIRED, HttpStatus.BAD_REQUEST,
                    () -> validator.validateCancellation(order, reason));
            assertEquals("cancel_reason", ex.getErrors().get(0).getField());
            assertNotNull(ex.getErrors().get(0).getMessage());
        }
        assertEquals("Hết hàng", validator.validateCancellation(order, "  Hết hàng "));
        assertEquals(500, validator.validateCancellation(order, "a".repeat(500)).length());
    }

    private static Order order(OrderStatus status) {
        return Order.builder().orderId("o-1").status(status).paymentStatus(PaymentStatus.UNPAID).build();
    }

    private static BusinessException assertCode(ErrorCode code, HttpStatus status, Executable action) {
        BusinessException ex = assertThrows(BusinessException.class, action);
        assertEquals(code.getCode(), ex.getErrorCode());
        assertEquals(status, ex.getHttpStatus());
        return ex;
    }
}
