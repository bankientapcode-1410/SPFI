package com.smartpc.modules.order;

import com.smartpc.common.exception.BusinessException;
import com.smartpc.common.exception.ErrorCode;
import com.smartpc.modules.cart.repository.VoucherRepository;
import com.smartpc.modules.loyalty.service.LoyaltyService;
import com.smartpc.modules.order.dto.request.UpdateOrderStatusRequest;
import com.smartpc.modules.order.entity.Order;
import com.smartpc.modules.order.entity.OrderDetail;
import com.smartpc.modules.order.entity.OrderStatusHistory;
import com.smartpc.modules.order.event.OrderStatusChangedEvent;
import com.smartpc.modules.order.model.*;
import com.smartpc.modules.order.repository.OrderRepository;
import com.smartpc.modules.order.repository.OrderStatusHistoryRepository;
import com.smartpc.modules.order.service.OrderAdminQueryService;
import com.smartpc.modules.order.service.OrderAdminWorkflowService;
import com.smartpc.modules.order.service.OrderCancellationService;
import com.smartpc.modules.order.validator.OrderStatusTransitionValidator;
import com.smartpc.modules.payment.repository.PaymentTransactionRepository;
import com.smartpc.modules.payment.service.PaymentRefundService;
import com.smartpc.modules.product.entity.Product;
import com.smartpc.modules.product.repository.ProductRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.api.function.Executable;
import org.mockito.ArgumentCaptor;
import org.mockito.InOrder;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.context.ApplicationEventPublisher;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyCollection;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class OrderAdminWorkflowServiceTest {

    private static final OrderActor ADMIN = OrderActor.admin("a-1", "Trần Quản Lý");
    private static final String REASON = "Hết hàng trong kho";

    @Mock
    private OrderRepository orderRepository;
    @Mock
    private OrderStatusHistoryRepository historyRepository;
    @Mock
    private ProductRepository productRepository;
    @Mock
    private VoucherRepository voucherRepository;
    @Mock
    private PaymentTransactionRepository transactionRepository;
    @Mock
    private LoyaltyService loyaltyService;
    @Mock
    private PaymentRefundService refundService;
    @Mock
    private OrderAdminQueryService queryService;
    @Mock
    private ApplicationEventPublisher eventPublisher;

    private OrderAdminWorkflowService service;
    private Order order;

    @BeforeEach
    void setUp() {
        OrderCancellationService cancellation = new OrderCancellationService(orderRepository, historyRepository,
                productRepository, voucherRepository, transactionRepository, loyaltyService, refundService);
        service = new OrderAdminWorkflowService(orderRepository, historyRepository, cancellation,
                new OrderStatusTransitionValidator(), queryService, eventPublisher);
        order = Order.builder()
                .orderId("o-1").orderCode("SPC-20261227-000001").userId("u-1")
                .recipientName("Nguyễn Thành Long").recipientEmail("long@example.com")
                .status(OrderStatus.PENDING).paymentStatus(PaymentStatus.UNPAID).paymentMethod(PaymentMethod.COD)
                .shippingMethod(ShippingMethod.STANDARD_ESD).emailStatus(EmailDeliveryStatus.SENT)
                .totalAmount(12_500_000L).pointsEarned(0L).stockRestored(false)
                .build();
        lenient().when(orderRepository.findByIdForUpdate("o-1")).thenReturn(Optional.of(order));
    }

    @Test
    @DisplayName("TC-UC7-07: COD đi hết PENDING -> DELIVERED, đủ mốc thời gian, 3 lịch sử, 3 sự kiện, tự ghi đã thu tiền")
    void walksThroughWholeLifecycle() {
        service.updateOrderStatus("o-1", request(OrderStatus.CONFIRMED).build(), ADMIN);
        assertNotNull(order.getConfirmedAt());
        assertEquals(EmailDeliveryStatus.PENDING, order.getEmailStatus());

        service.updateOrderStatus("o-1", request(OrderStatus.SHIPPING).shippingCarrier(" GHN ").trackingCode("TRACK1")
                .note("Đã bàn giao").build(), ADMIN);
        assertNotNull(order.getShippedAt());
        assertEquals("GHN", order.getShippingCarrier());
        assertEquals(PaymentStatus.UNPAID, order.getPaymentStatus());

        service.updateOrderStatus("o-1", request(OrderStatus.DELIVERED).build(), ADMIN);
        assertNotNull(order.getDeliveredAt());
        assertEquals(PaymentStatus.PAID, order.getPaymentStatus());
        assertNotNull(order.getPaidAt());

        List<OrderStatusHistory> history = savedHistory(3);
        assertEquals(List.of(OrderStatus.CONFIRMED, OrderStatus.SHIPPING, OrderStatus.DELIVERED),
                history.stream().map(OrderStatusHistory::getToStatus).toList());
        assertEquals(OrderActorType.ADMIN, history.get(0).getActorType());
        assertEquals("a-1", history.get(0).getChangedByUserId());
        assertEquals("Trần Quản Lý", history.get(0).getChangedByName());
        assertEquals("TRACK1", history.get(1).getTrackingCode());
        assertEquals("Đã bàn giao", history.get(1).getReason());
        assertNull(history.get(2).getTrackingCode());
        assertEquals(PaymentStatus.UNPAID, history.get(2).getFromPaymentStatus());
        assertEquals(PaymentStatus.PAID, history.get(2).getToPaymentStatus());
        assertEquals(3, publishedEvents(3).size());
        verifyNoInteractions(productRepository, voucherRepository, loyaltyService);
    }

    @Test
    @DisplayName("TC-UC7-08, 09, 10: Bước sai không lưu gì và không gửi email; đơn không tồn tại trả 404")
    void rejectsInvalidTransitionWithoutSideEffects() {
        assertCode(ErrorCode.ORDER_INVALID_STATUS_TRANSITION,
                () -> service.updateOrderStatus("o-1", request(OrderStatus.DELIVERED).build(), ADMIN));
        order.setPaymentGateway("VNPAY");
        assertCode(ErrorCode.ORDER_PAYMENT_NOT_VERIFIED,
                () -> service.updateOrderStatus("o-1", request(OrderStatus.CONFIRMED).build(), ADMIN));
        order.setStatus(OrderStatus.DELIVERED);
        assertCode(ErrorCode.ORDER_ALREADY_TERMINAL, () -> service.cancelOrder("o-1", REASON, ADMIN));

        when(orderRepository.findByIdForUpdate("missing")).thenReturn(Optional.empty());
        assertCode(ErrorCode.ORDER_NOT_FOUND, () -> service.cancelOrder("missing", REASON, ADMIN));

        verify(orderRepository, never()).save(any());
        verifyNoInteractions(historyRepository, eventPublisher, productRepository);
    }

    @Test
    @DisplayName("TC-UC7-11: Hủy đơn COD hoàn kho theo product_id tăng dần, trả voucher, trừ điểm, giữ UNPAID")
    void cancelsPendingOrder() {
        order.setVoucherCode("SMARTAI500");
        order.setPointsEarned(250L);
        order.setPointsAwardedAt(LocalDateTime.now());
        addItem("p-b", 2);
        addItem("p-a", 1);
        addItem("p-b", 1);
        Product a = product("p-a", 4);
        Product b = product("p-b", 0);
        when(productRepository.findAllByIdsForUpdateOrderByIdAsc(List.of("p-a", "p-b"))).thenReturn(List.of(a, b));

        service.cancelOrder("o-1", "  " + REASON + " ", ADMIN);

        assertEquals(5, a.getStockQuantity());
        assertEquals(3, b.getStockQuantity());
        assertEquals(OrderStatus.CANCELLED, order.getStatus());
        assertEquals(PaymentStatus.UNPAID, order.getPaymentStatus());
        assertEquals(REASON, order.getCancelReason());
        assertNotNull(order.getCancelledAt());
        assertNull(order.getRefundedAt());
        assertTrue(order.getStockRestored());

        // Lưu đơn trước các câu UPDATE hàng loạt (chúng xóa persistence context), lịch sử ghi sau cùng.
        InOrder steps = inOrder(productRepository, orderRepository, transactionRepository, voucherRepository,
                loyaltyService, historyRepository, eventPublisher);
        steps.verify(productRepository).saveAll(any());
        steps.verify(orderRepository).save(order);
        steps.verify(transactionRepository).expirePendingByOrderId("o-1");
        steps.verify(voucherRepository).releaseVoucherAtomically("SMARTAI500");
        steps.verify(loyaltyService).reversePointsForOrder(order);
        steps.verify(historyRepository).save(any());
        steps.verify(eventPublisher).publishEvent(any(OrderStatusChangedEvent.class));
        verifyNoInteractions(refundService);
    }

    @Test
    @DisplayName("TC-UC7-12: Hủy đơn đã thanh toán chuyển REFUNDED, sự kiện giữ đúng trạng thái trước khi hủy")
    void cancelsPaidOrder() {
        order.setStatus(OrderStatus.CONFIRMED);
        order.setPaymentStatus(PaymentStatus.PAID);
        order.setPaymentGateway("VNPAY");

        service.cancelOrder("o-1", REASON, ADMIN);

        assertEquals(PaymentStatus.REFUNDED, order.getPaymentStatus());
        assertNotNull(order.getRefundedAt());
        assertEquals(EmailDeliveryStatus.PENDING, order.getEmailStatus());
        OrderStatusHistory history = savedHistory(1).get(0);
        assertEquals(OrderStatus.CONFIRMED, history.getFromStatus());
        assertEquals(PaymentStatus.PAID, history.getFromPaymentStatus());
        assertEquals(PaymentStatus.REFUNDED, history.getToPaymentStatus());
        OrderStatusChangedEvent event = publishedEvents(1).get(0);
        assertEquals(OrderStatus.CONFIRMED, event.fromStatus());
        assertEquals(OrderStatus.CANCELLED, event.toStatus());
        assertEquals(PaymentStatus.PAID, event.fromPaymentStatus());
        assertEquals(PaymentStatus.REFUNDED, event.toPaymentStatus());
        assertEquals(REASON, event.reason());
        verify(loyaltyService, never()).reversePointsForOrder(any());
        InOrder steps = inOrder(orderRepository, transactionRepository, refundService, historyRepository);
        steps.verify(orderRepository).save(order);
        steps.verify(transactionRepository).expirePendingByOrderId("o-1");
        steps.verify(refundService).createForCancelledOrder("o-1", ADMIN);
        steps.verify(historyRepository).save(any());
    }

    @Test
    @DisplayName("TC-UC7-13, 16: Hủy đơn đang giao vẫn hoàn kho, kể cả sản phẩm đã ngừng bán")
    void cancelsShippingOrderWithInactiveProduct() {
        order.setStatus(OrderStatus.SHIPPING);
        order.setShippedAt(LocalDateTime.now());
        addItem("p-off", 3);
        Product inactive = product("p-off", 2);
        inactive.setIsActive(false);
        when(productRepository.findAllByIdsForUpdateOrderByIdAsc(List.of("p-off"))).thenReturn(List.of(inactive));

        service.cancelOrder("o-1", REASON, ADMIN);

        assertEquals(5, inactive.getStockQuantity());
        assertEquals(REASON, order.getCancelReason());
        assertNotNull(order.getShippedAt());
        assertEquals(1, publishedEvents(1).size());
    }

    @Test
    @DisplayName("TC-UC7-14: Đơn đã hoàn kho không cộng kho lần hai; hủy lần hai bị chặn")
    void neverRestoresStockTwice() {
        order.setStockRestored(true);
        addItem("p-a", 1);

        service.cancelOrder("o-1", REASON, ADMIN);
        assertCode(ErrorCode.ORDER_ALREADY_TERMINAL, () -> service.cancelOrder("o-1", REASON, ADMIN));

        verify(productRepository, never()).findAllByIdsForUpdateOrderByIdAsc(anyCollection());
        verify(historyRepository, times(1)).save(any());
    }

    @Test
    @DisplayName("TC-UC7-35: CANCELLED qua /status dùng note làm lý do; vận đơn chỉ nhận khi giao hàng")
    void delegatesCancelAndResolvesShipment() {
        assertCode(ErrorCode.ORDER_CANCEL_REASON_REQUIRED,
                () -> service.updateOrderStatus("o-1", request(OrderStatus.CANCELLED).note("  ").build(), ADMIN));
        assertEquals(OrderStatus.PENDING, order.getStatus());

        service.updateOrderStatus("o-1", request(OrderStatus.CONFIRMED).shippingCarrier("GHN").trackingCode("T1").build(), ADMIN);
        assertNull(order.getTrackingCode());
        assertNull(order.getShippingCarrier());

        order.setShippingMethod(ShippingMethod.SMARTSPEED_2H);
        service.updateOrderStatus("o-1", request(OrderStatus.SHIPPING).shippingCarrier(" ").build(), ADMIN);
        assertEquals("SmartSpeed 2H", order.getShippingCarrier());

        service.updateOrderStatus("o-1", request(OrderStatus.CANCELLED).note(REASON).build(), ADMIN);
        assertEquals(OrderStatus.CANCELLED, order.getStatus());
        assertEquals(REASON, order.getCancelReason());
        verify(transactionRepository).expirePendingByOrderId(anyString());
    }

    private static UpdateOrderStatusRequest.UpdateOrderStatusRequestBuilder request(OrderStatus status) {
        return UpdateOrderStatusRequest.builder().status(status);
    }

    private void addItem(String productId, int quantity) {
        order.addOrderDetail(OrderDetail.builder().productId(productId).quantity(quantity).build());
    }

    private static Product product(String id, int stock) {
        return Product.builder().productId(id).stockQuantity(stock).isActive(true).build();
    }

    private List<OrderStatusHistory> savedHistory(int times) {
        ArgumentCaptor<OrderStatusHistory> captor = ArgumentCaptor.forClass(OrderStatusHistory.class);
        verify(historyRepository, times(times)).save(captor.capture());
        return captor.getAllValues();
    }

    private List<OrderStatusChangedEvent> publishedEvents(int times) {
        ArgumentCaptor<OrderStatusChangedEvent> captor = ArgumentCaptor.forClass(OrderStatusChangedEvent.class);
        verify(eventPublisher, times(times)).publishEvent(captor.capture());
        return captor.getAllValues();
    }

    private static void assertCode(ErrorCode code, Executable action) {
        assertEquals(code.getCode(), assertThrows(BusinessException.class, action).getErrorCode());
    }
}
