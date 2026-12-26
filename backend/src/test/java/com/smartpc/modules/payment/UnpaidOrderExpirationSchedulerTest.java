package com.smartpc.modules.payment;

import com.smartpc.modules.cart.repository.VoucherRepository;
import com.smartpc.modules.loyalty.service.LoyaltyService;
import com.smartpc.modules.order.entity.Order;
import com.smartpc.modules.order.entity.OrderDetail;
import com.smartpc.modules.order.entity.OrderStatusHistory;
import com.smartpc.modules.order.model.OrderActorType;
import com.smartpc.modules.order.model.OrderStatus;
import com.smartpc.modules.order.model.PaymentStatus;
import com.smartpc.modules.order.repository.OrderRepository;
import com.smartpc.modules.order.repository.OrderStatusHistoryRepository;
import com.smartpc.modules.order.service.OrderCancellationService;
import com.smartpc.modules.payment.config.VNPayProperties;
import com.smartpc.modules.payment.repository.PaymentTransactionRepository;
import com.smartpc.modules.payment.service.PaymentRefundService;
import com.smartpc.modules.payment.service.UnpaidOrderExpirationScheduler;
import com.smartpc.modules.product.entity.Product;
import com.smartpc.modules.product.repository.ProductRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.SimpleTransactionStatus;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyCollection;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class UnpaidOrderExpirationSchedulerTest {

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
    private PlatformTransactionManager transactionManager;

    private UnpaidOrderExpirationScheduler scheduler;

    @BeforeEach
    void setUp() {
        lenient().when(transactionManager.getTransaction(any(TransactionDefinition.class)))
                .thenReturn(new SimpleTransactionStatus());
        VNPayProperties props = new VNPayProperties();
        props.setExpirationSchedulerEnabled(true);
        scheduler = new UnpaidOrderExpirationScheduler(
                props,
                orderRepository,
                new OrderCancellationService(orderRepository, historyRepository, productRepository,
                        voucherRepository, transactionRepository, loyaltyService, refundService),
                transactionManager
        );
    }

    @Test
    @DisplayName("TC-UC4-37: Tự động hủy đơn VNPAY quá hạn 15 phút, hoàn tồn kho đúng thứ tự và nhả voucher")
    void testExpiresUnpaidOrderAndRestoresStockAndVoucher() {
        Order expiredOrder = Order.builder()
                .orderId("o-exp-1")
                .orderCode("SPC-20261129-999999")
                .status(OrderStatus.PENDING)
                .paymentStatus(PaymentStatus.UNPAID)
                .paymentGateway("VNPAY")
                .voucherCode("SMARTAI500")
                .paymentExpiresAt(LocalDateTime.now().minusMinutes(5))
                .build();
        expiredOrder.addOrderDetail(OrderDetail.builder().productId("p-b").quantity(2).build());
        expiredOrder.addOrderDetail(OrderDetail.builder().productId("p-a").quantity(1).build());

        Product prodA = Product.builder().productId("p-a").stockQuantity(4).build();
        Product prodB = Product.builder().productId("p-b").stockQuantity(1).build();

        when(orderRepository.findExpiredUnpaidVNPayOrderIds(any(LocalDateTime.class), any()))
                .thenReturn(List.of("o-exp-1"));
        when(orderRepository.findByIdForUpdate("o-exp-1")).thenReturn(Optional.of(expiredOrder));
        when(productRepository.findAllByIdsForUpdateOrderByIdAsc(List.of("p-a", "p-b")))
                .thenReturn(List.of(prodA, prodB));

        int cancelled = scheduler.expireUnpaidVNPayOrders();

        assertEquals(1, cancelled);
        assertEquals(OrderStatus.CANCELLED, expiredOrder.getStatus());
        assertEquals(5, prodA.getStockQuantity());
        assertEquals(3, prodB.getStockQuantity());
        verify(transactionRepository).expirePendingByOrderId("o-exp-1");
        verify(productRepository).saveAll(anyList());
        verify(voucherRepository).releaseVoucherAtomically("SMARTAI500");
    }

    @Test
    @DisplayName("TC-UC7-30: Đơn quá hạn ghi lý do, mốc hủy và lịch sử SYSTEM; đơn đã hoàn kho không cộng kho lần hai")
    void recordsSystemCancellationAndSkipsRestoredStock() {
        Order fresh = expiredOrder("o-1", false);
        Order restored = expiredOrder("o-2", true);
        Product product = Product.builder().productId("p-a").stockQuantity(4).build();
        when(orderRepository.findExpiredUnpaidVNPayOrderIds(any(LocalDateTime.class), any()))
                .thenReturn(List.of("o-1", "o-2"));
        when(orderRepository.findByIdForUpdate("o-1")).thenReturn(Optional.of(fresh));
        when(orderRepository.findByIdForUpdate("o-2")).thenReturn(Optional.of(restored));
        when(productRepository.findAllByIdsForUpdateOrderByIdAsc(List.of("p-a"))).thenReturn(List.of(product));

        assertEquals(2, scheduler.expireUnpaidVNPayOrders());

        assertEquals(5, product.getStockQuantity());
        assertTrue(fresh.getStockRestored());
        assertNotNull(fresh.getCancelledAt());
        assertEquals("Đơn hàng quá hạn thanh toán VNPAY", fresh.getCancelReason());
        assertEquals(OrderStatus.CANCELLED, restored.getStatus());
        verify(productRepository, times(1)).findAllByIdsForUpdateOrderByIdAsc(anyCollection());

        ArgumentCaptor<OrderStatusHistory> history = ArgumentCaptor.forClass(OrderStatusHistory.class);
        verify(historyRepository, times(2)).save(history.capture());
        OrderStatusHistory first = history.getAllValues().get(0);
        assertEquals(OrderActorType.SYSTEM, first.getActorType());
        assertNull(first.getChangedByUserId());
        assertEquals(OrderStatus.PENDING, first.getFromStatus());
        assertEquals(OrderStatus.CANCELLED, first.getToStatus());
    }

    private static Order expiredOrder(String orderId, boolean stockRestored) {
        Order order = Order.builder()
                .orderId(orderId)
                .orderCode("SPC-" + orderId)
                .status(OrderStatus.PENDING)
                .paymentStatus(PaymentStatus.UNPAID)
                .paymentGateway("VNPAY")
                .stockRestored(stockRestored)
                .build();
        order.addOrderDetail(OrderDetail.builder().productId("p-a").quantity(1).build());
        return order;
    }

    @Test
    @DisplayName("TC-UC4-42: Chỉ quét đơn đã quá hạn thêm 10 phút ân hạn chờ IPN")
    void testGracePeriodBeforeExpiringOrders() {
        when(orderRepository.findExpiredUnpaidVNPayOrderIds(any(LocalDateTime.class), any())).thenReturn(List.of());

        LocalDateTime before = LocalDateTime.now().minusMinutes(10);
        scheduler.expireUnpaidVNPayOrders();
        LocalDateTime after = LocalDateTime.now().minusMinutes(10);

        ArgumentCaptor<LocalDateTime> cutoff = ArgumentCaptor.forClass(LocalDateTime.class);
        verify(orderRepository).findExpiredUnpaidVNPayOrderIds(cutoff.capture(), any());
        assertFalse(cutoff.getValue().isBefore(before));
        assertFalse(cutoff.getValue().isAfter(after));
    }
}
