package com.smartpc.modules.order;

import com.smartpc.common.exception.BusinessException;
import com.smartpc.common.exception.ErrorCode;
import com.smartpc.modules.order.dto.response.OrderResponseDTO;
import com.smartpc.modules.order.entity.Order;
import com.smartpc.modules.order.mapper.OrderMapper;
import com.smartpc.modules.order.model.OrderStatus;
import com.smartpc.modules.order.model.PaymentMethod;
import com.smartpc.modules.order.model.PaymentStatus;
import com.smartpc.modules.order.repository.OrderRepository;
import com.smartpc.modules.order.service.OrderQueryService;
import com.smartpc.modules.payment.entity.PaymentTransaction;
import com.smartpc.modules.payment.model.PaymentTransactionStatus;
import com.smartpc.modules.payment.repository.PaymentTransactionRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class OrderQueryServiceTest {

    @Mock
    private OrderRepository orderRepository;

    @Mock
    private PaymentTransactionRepository transactionRepository;

    private OrderQueryService queryService;

    @BeforeEach
    void setUp() {
        queryService = new OrderQueryService(orderRepository, transactionRepository, new OrderMapper());
    }

    @Test
    @DisplayName("TC-UC4-29: Chống IDOR khi User A truy cập đơn của User B -> 403 ORDER_ACCESS_DENIED")
    void testPreventsIdorAndReturnsOrderForOwner() {
        Order orderB = Order.builder()
                .orderId("o-user-b")
                .orderCode("SPC-20261129-777888")
                .userId("user-b")
                .status(OrderStatus.PENDING)
                .paymentMethod(PaymentMethod.CARD)
                .paymentStatus(PaymentStatus.PAID)
                .totalAmount(10_000_000L)
                .build();

        when(orderRepository.findWithDetailsByOrderId("o-user-b")).thenReturn(Optional.of(orderB));
        when(transactionRepository.findFirstByOrder_OrderIdAndStatusOrderByCreatedAtDesc(
                "o-user-b", PaymentTransactionStatus.SUCCESS
        )).thenReturn(Optional.of(PaymentTransaction.builder().vnpTransactionNo("14592031").build()));

        BusinessException denied = assertThrows(BusinessException.class,
                () -> queryService.getOrderByIdForUser("o-user-b", "user-a", false));
        assertEquals(ErrorCode.ORDER_ACCESS_DENIED.getCode(), denied.getErrorCode());

        OrderResponseDTO ownerRes = queryService.getOrderByIdForUser("o-user-b", "user-b", false);
        assertEquals("SPC-20261129-777888", ownerRes.getOrderCode());
        assertEquals("14592031", ownerRes.getVnpTransactionNo());
    }
}
