package com.smartpc.modules.payment;

import com.smartpc.common.exception.BusinessException;
import com.smartpc.common.exception.ErrorCode;
import com.smartpc.modules.order.entity.Order;
import com.smartpc.modules.order.entity.OrderStatusHistory;
import com.smartpc.modules.order.model.OrderActor;
import com.smartpc.modules.order.model.OrderStatus;
import com.smartpc.modules.order.repository.OrderRepository;
import com.smartpc.modules.order.repository.OrderStatusHistoryRepository;
import com.smartpc.modules.payment.config.VNPayProperties;
import com.smartpc.modules.payment.entity.PaymentRefund;
import com.smartpc.modules.payment.entity.PaymentTransaction;
import com.smartpc.modules.payment.event.RefundRequestedEvent;
import com.smartpc.modules.payment.model.PaymentTransactionStatus;
import com.smartpc.modules.payment.model.RefundStatus;
import com.smartpc.modules.payment.repository.PaymentRefundRepository;
import com.smartpc.modules.payment.repository.PaymentTransactionRepository;
import com.smartpc.modules.payment.service.PaymentRefundService;
import com.smartpc.modules.payment.service.RefundRecoveryJob;
import com.smartpc.modules.payment.service.VNPayRefundClient;
import com.smartpc.modules.payment.service.VNPayRefundClient.RefundCommand;
import com.smartpc.modules.payment.service.VNPayRefundClient.RefundResult;
import com.smartpc.modules.payment.util.VNPayCryptoUtil;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.api.function.Executable;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.SimpleTransactionStatus;

import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class PaymentRefundServiceTest {

    private static final OrderActor ADMIN = OrderActor.admin("a-1", "Trần Quản Lý");
    private static final OrderActor OTHER_ADMIN = OrderActor.admin("a-2", "Lê Kế Toán");
    private static final RefundResult ACCEPTED = new RefundResult(RefundStatus.ACCEPTED, "00", "05", "14226999", "VNPAY đã nhận yêu cầu hoàn tiền");

    @Mock
    private PaymentRefundRepository refundRepository;
    @Mock
    private PaymentTransactionRepository transactionRepository;
    @Mock
    private OrderRepository orderRepository;
    @Mock
    private OrderStatusHistoryRepository historyRepository;
    @Mock
    private VNPayRefundClient refundClient;
    @Mock
    private ApplicationEventPublisher eventPublisher;
    @Mock
    private PlatformTransactionManager transactionManager;

    /** Đóng vai các bảng trong DB. */
    private final List<PaymentTransaction> transactions = new ArrayList<>();
    private final List<PaymentRefund> refunds = new ArrayList<>();
    private Order order;
    private PaymentRefundService service;

    @BeforeEach
    void setUp() {
        service = new PaymentRefundService(refundRepository, transactionRepository, orderRepository, historyRepository,
                refundClient, eventPublisher, transactionManager);
        order = Order.builder().orderId("o-1").orderCode("SPC-20261227-000001").status(OrderStatus.CANCELLED)
                .totalAmount(15_480_000L).build();
        lenient().when(transactionManager.getTransaction(any(TransactionDefinition.class)))
                .thenAnswer(inv -> new SimpleTransactionStatus());
        lenient().when(orderRepository.findById("o-1")).thenReturn(Optional.of(order));
        lenient().when(orderRepository.findByIdForUpdate("o-1")).thenReturn(Optional.of(order));
        lenient().when(transactionRepository.findByOrder_OrderIdOrderByCreatedAtDesc("o-1")).thenReturn(transactions);
        lenient().when(transactionRepository.findById(anyString())).thenAnswer(inv -> transactions.stream()
                .filter(tx -> tx.getTransactionId().equals(inv.getArgument(0))).findFirst());
        lenient().when(refundRepository.findByOrderId("o-1")).thenReturn(refunds);
        lenient().when(refundRepository.findByOrderIdForUpdate("o-1")).thenReturn(refunds);
        lenient().when(refundRepository.findByIdForUpdate(anyString())).thenAnswer(inv -> refunds.stream()
                .filter(refund -> refund.getRefundId().equals(inv.getArgument(0))).findFirst());
        lenient().when(refundRepository.save(any())).thenAnswer(inv -> {
            PaymentRefund saved = inv.getArgument(0);
            if (!refunds.contains(saved)) {
                refunds.add(saved);
            }
            return saved;
        });
    }

    @Test
    @DisplayName("TC-UC7-42: Hủy đơn đã trả tiền tạo 1 khoản hoàn cho mỗi giao dịch thành công, đúng số tiền, đúng người")
    void createsRefundForEverySuccessfulTransaction() {
        transaction("t-1", PaymentTransactionStatus.SUCCESS);
        transaction("t-2", PaymentTransactionStatus.SUCCESS).setAmount(9_000_000L);
        transaction("t-3", PaymentTransactionStatus.EXPIRED);

        service.createForCancelledOrder("o-1", ADMIN);

        assertEquals(List.of("t-1", "t-2"), refunds.stream().map(PaymentRefund::getTransactionId).toList());
        assertEquals(List.of(15_480_000L, 9_000_000L), refunds.stream().map(PaymentRefund::getAmount).toList());
        for (PaymentRefund refund : refunds) {
            assertEquals(RefundStatus.PENDING, refund.getStatus());
            assertEquals("a-1", refund.getRequestedByUserId());
            assertEquals("Trần Quản Lý", refund.getRequestedByName());
            verify(eventPublisher).publishEvent(new RefundRequestedEvent(refund.getRefundId()));
        }
        // Giao dịch đã có khoản hoàn từ trước (tiền thu thừa) thì không tạo thêm.
        service.createForCancelledOrder("o-1", ADMIN);
        assertEquals(2, refunds.size());
    }

    @Test
    @DisplayName("TC-UC7-42b: Đơn 0đ hoặc đơn thiếu giao dịch thành công không tạo khoản hoàn và không chặn việc hủy")
    void skipsOrdersWithoutSuccessfulPayment() {
        transaction("t-1", PaymentTransactionStatus.PENDING);
        service.createForCancelledOrder("o-1", ADMIN);
        order.setTotalAmount(0L);
        transactions.clear();
        service.createForCancelledOrder("o-1", ADMIN);

        assertTrue(refunds.isEmpty());
        verifyNoInteractions(eventPublisher);
    }

    @Test
    @DisplayName("TC-UC7-43a: Một khoản hoàn chỉ gửi tới VNPAY đúng 1 lần")
    void sendsOnlyOnce() {
        transaction("t-1", PaymentTransactionStatus.SUCCESS).setVnpTransactionNo("14226112");
        PaymentRefund refund = refund("t-1", RefundStatus.PENDING);
        when(refundClient.refund(any())).thenAnswer(inv -> {
            assertEquals(RefundStatus.SENDING, refund.getStatus());
            return ACCEPTED;
        });

        service.send("r-t-1");
        service.send("r-t-1");
        service.send("khong-ton-tai");

        ArgumentCaptor<RefundCommand> command = ArgumentCaptor.forClass(RefundCommand.class);
        verify(refundClient, times(1)).refund(command.capture());
        assertEquals(new RefundCommand("r-t-1", refund.getRequestId(), "REF-t-1", 15_480_000L, "14226112",
                "20261227093000", "a-1", "SPC-20261227-000001"), command.getValue());
        assertTrue(refund.getRequestId().matches("[0-9a-f]{32}"));
        assertEquals(RefundStatus.ACCEPTED, refund.getStatus());
        assertEquals("05", refund.getVnpTransactionStatus());
        assertEquals("14226999", refund.getVnpRefundTransactionNo());
        assertEquals(1, refund.getAttemptCount());
        assertNotNull(refund.getLastAttemptAt());
        assertNotNull(refund.getCompletedAt());
    }

    @Test
    @DisplayName("TC-UC7-43b: Kết quả về trễ không ghi đè khoản đã chuyển trạng thái khác")
    void ignoresLateResult() {
        transaction("t-1", PaymentTransactionStatus.SUCCESS);
        PaymentRefund refund = refund("t-1", RefundStatus.PENDING);
        when(refundClient.refund(any())).thenAnswer(inv -> {
            refund.setStatus(RefundStatus.UNKNOWN);
            return ACCEPTED;
        });
        service.send("r-t-1");
        assertEquals(RefundStatus.UNKNOWN, refund.getStatus());
        assertNull(refund.getCompletedAt());

        // Khoản đã được gửi lại bằng mã yêu cầu khác: kết quả của lần gửi cũ cũng bị bỏ.
        refund.setStatus(RefundStatus.PENDING);
        doAnswer(inv -> {
            refund.setRequestId("ma-cua-lan-gui-moi");
            return ACCEPTED;
        }).when(refundClient).refund(any());
        service.send("r-t-1");
        assertEquals(RefundStatus.SENDING, refund.getStatus());
    }

    @Test
    @DisplayName("TC-UC7-44: Gửi lại khoản lỗi; khoản chưa rõ kết quả phải xác nhận; khoản đã nhận thì chặn")
    void resendsWithConfirmation() {
        transaction("t-1", PaymentTransactionStatus.SUCCESS);
        PaymentRefund refund = refund("t-1", RefundStatus.FAILED);
        refund.setMessage("VNPAY từ chối hoàn tiền");
        refund.setRequestId("ma-cu");

        service.requestRefund("o-1", "t-1", false, OTHER_ADMIN);
        assertEquals(RefundStatus.PENDING, refund.getStatus());
        assertNull(refund.getMessage());
        assertEquals("Lê Kế Toán", refund.getRequestedByName());
        when(refundClient.refund(any())).thenReturn(new RefundResult(RefundStatus.UNKNOWN, null, null, null, "Không nhận được kết quả từ VNPAY"));
        service.send("r-t-1");
        assertNotEquals("ma-cu", refund.getRequestId());
        assertEquals("Không nhận được kết quả từ VNPAY", refund.getMessage());

        assertCode(ErrorCode.REFUND_CONFIRMATION_REQUIRED, () -> service.requestRefund("o-1", "t-1", false, ADMIN));
        assertEquals(RefundStatus.UNKNOWN, refund.getStatus());
        service.requestRefund("o-1", "t-1", true, ADMIN);
        assertEquals(RefundStatus.PENDING, refund.getStatus());

        for (RefundStatus processed : List.of(RefundStatus.PENDING, RefundStatus.SENDING, RefundStatus.ACCEPTED, RefundStatus.MANUAL)) {
            refund.setStatus(processed);
            assertCode(ErrorCode.REFUND_ALREADY_PROCESSED, () -> service.requestRefund("o-1", "t-1", true, ADMIN));
        }

        assertEquals(1, refunds.size());
        verify(eventPublisher, times(2)).publishEvent(new RefundRequestedEvent("r-t-1"));
        List<OrderStatusHistory> history = history(2);
        assertEquals("Gửi lại yêu cầu hoàn tiền 15.480.000đ qua VNPAY", history.get(0).getReason());
        assertEquals(OrderStatus.CANCELLED, history.get(0).getFromStatus());
        assertEquals(OrderStatus.CANCELLED, history.get(0).getToStatus());
        assertNull(history.get(0).getToPaymentStatus());
        assertEquals("Lê Kế Toán", history.get(0).getChangedByName());
    }

    @Test
    @DisplayName("TC-UC7-45a: Chỉ hoàn được tiền thu thừa, luôn giữ lại 1 giao dịch cho đơn chưa hủy")
    void refundsOnlySurplusPayments() {
        transaction("t-1", PaymentTransactionStatus.SUCCESS);
        service.requestRefund("o-1", "t-1", false, ADMIN);
        assertEquals("Yêu cầu hoàn tiền 15.480.000đ qua VNPAY", history(1).get(0).getReason());

        order.setStatus(OrderStatus.CONFIRMED);
        refunds.clear();
        assertCode(ErrorCode.REFUND_NOT_ALLOWED, () -> service.requestRefund("o-1", "t-1", false, ADMIN));

        transaction("t-2", PaymentTransactionStatus.SUCCESS);
        service.requestRefund("o-1", "t-1", false, ADMIN);
        refunds.get(0).setStatus(RefundStatus.FAILED);
        // Khoản hoàn lỗi vẫn tính là đã có, nếu không đơn đang giao sẽ hoàn được cả 2 giao dịch.
        assertCode(ErrorCode.REFUND_NOT_ALLOWED, () -> service.requestRefund("o-1", "t-2", false, ADMIN));
        assertCode(ErrorCode.REFUND_NOT_ALLOWED, () -> service.markManual("o-1", "t-2", "GD 1", ADMIN));

        transaction("t-3", PaymentTransactionStatus.FAILED);
        assertCode(ErrorCode.REFUND_NOT_ALLOWED, () -> service.requestRefund("o-1", "t-3", false, ADMIN));
        assertCode(ErrorCode.PAYMENT_TRANSACTION_NOT_FOUND, () -> service.requestRefund("o-1", "t-cua-don-khac", false, ADMIN));
        when(orderRepository.findByIdForUpdate("missing")).thenReturn(Optional.empty());
        assertCode(ErrorCode.ORDER_NOT_FOUND, () -> service.requestRefund("missing", "t-1", false, ADMIN));
    }

    @Test
    @DisplayName("TC-UC7-45b: Ghi nhận hoàn thủ công từ khoản lỗi, khoản VNPAY đã nhận và giao dịch chưa có khoản hoàn")
    void marksManualRefund() {
        transaction("t-1", PaymentTransactionStatus.SUCCESS);
        PaymentRefund refund = refund("t-1", RefundStatus.FAILED);
        for (RefundStatus from : List.of(RefundStatus.FAILED, RefundStatus.UNKNOWN, RefundStatus.ACCEPTED)) {
            refund.setStatus(from);
            service.markManual("o-1", "t-1", "GD 14226112", OTHER_ADMIN);
            assertEquals(RefundStatus.MANUAL, refund.getStatus());
        }
        assertEquals("GD 14226112", refund.getManualReference());
        assertEquals("Lê Kế Toán", refund.getRequestedByName());
        assertNotNull(refund.getCompletedAt());

        transaction("t-2", PaymentTransactionStatus.SUCCESS);
        service.markManual("o-1", "t-2", "GD 999", ADMIN);
        assertEquals(RefundStatus.MANUAL, refunds.get(1).getStatus());
        assertEquals("Đã hoàn 15.480.000đ thủ công, mã giao dịch hoàn tiền: GD 999", history(4).get(3).getReason());

        for (RefundStatus blocked : List.of(RefundStatus.PENDING, RefundStatus.SENDING, RefundStatus.MANUAL)) {
            refund.setStatus(blocked);
            assertCode(ErrorCode.REFUND_ALREADY_PROCESSED, () -> service.markManual("o-1", "t-1", "GD 1", ADMIN));
        }
        verifyNoInteractions(eventPublisher, refundClient);
    }

    @Test
    @DisplayName("TC-UC7-46: Khôi phục đưa khoản chưa gửi vào hàng đợi, khoản đang gửi quá lâu thành chưa rõ kết quả")
    void recoversInterruptedRefunds() {
        VNPayProperties properties = new VNPayProperties();
        PaymentRefundService sender = mock(PaymentRefundService.class);
        List<Runnable> queued = new ArrayList<>();
        RefundRecoveryJob job = new RefundRecoveryJob(properties, refundRepository, sender, queued::add);
        when(refundRepository.findStalePendingIds(any(), any())).thenReturn(List.of("r-1", "r-2"));

        LocalDateTime before = LocalDateTime.now();
        job.recover();

        ArgumentCaptor<LocalDateTime> sendingBefore = ArgumentCaptor.forClass(LocalDateTime.class);
        ArgumentCaptor<LocalDateTime> pendingBefore = ArgumentCaptor.forClass(LocalDateTime.class);
        verify(refundRepository).markStaleSendingAsUnknown(sendingBefore.capture(), any(), any());
        verify(refundRepository).findStalePendingIds(pendingBefore.capture(), any());
        assertFalse(sendingBefore.getValue().isBefore(before.minusMinutes(5)));
        assertTrue(sendingBefore.getValue().isBefore(before.minusMinutes(4)));
        assertTrue(pendingBefore.getValue().isBefore(before.minusMinutes(1)));
        verifyNoInteractions(sender);
        queued.forEach(Runnable::run);
        verify(sender).send("r-1");
        verify(sender).send("r-2");

        properties.setRefundRecoveryEnabled(false);
        job.recover();
        verify(refundRepository, times(1)).findStalePendingIds(any(), any());
    }

    @Test
    @DisplayName("TC-UC7-48b: Giao dịch cũ chưa lưu vnp_CreateDate dùng giờ tạo dòng theo giờ Việt Nam")
    void derivesCreateDateForOldTransactions() {
        PaymentTransaction tx = transaction("t-1", PaymentTransactionStatus.SUCCESS);
        tx.setVnpCreateDate(null);
        LocalDateTime vietnamTime = LocalDateTime.of(2026, 12, 20, 14, 5, 9);
        tx.setCreatedAt(vietnamTime.atZone(VNPayCryptoUtil.VN_ZONE).withZoneSameInstant(ZoneId.systemDefault()).toLocalDateTime());
        refund("t-1", RefundStatus.PENDING).setRequestedByUserId(null);
        when(refundClient.refund(any())).thenReturn(ACCEPTED);

        service.send("r-t-1");

        ArgumentCaptor<RefundCommand> command = ArgumentCaptor.forClass(RefundCommand.class);
        verify(refundClient).refund(command.capture());
        assertEquals("20261220140509", command.getValue().transactionDate());
        assertEquals("system", command.getValue().createdBy());
    }

    private PaymentTransaction transaction(String id, PaymentTransactionStatus status) {
        PaymentTransaction tx = PaymentTransaction.builder().transactionId(id).order(order).vnpTxnRef("REF-" + id)
                .vnpCreateDate("20261227093000").amount(15_480_000L).status(status).build();
        transactions.add(tx);
        return tx;
    }

    private PaymentRefund refund(String transactionId, RefundStatus status) {
        PaymentRefund refund = PaymentRefund.builder().refundId("r-" + transactionId).transactionId(transactionId)
                .orderId("o-1").amount(15_480_000L).status(status).requestedByUserId("a-1").requestedByName("Trần Quản Lý").build();
        refunds.add(refund);
        return refund;
    }

    private List<OrderStatusHistory> history(int count) {
        ArgumentCaptor<OrderStatusHistory> saved = ArgumentCaptor.forClass(OrderStatusHistory.class);
        verify(historyRepository, times(count)).save(saved.capture());
        return saved.getAllValues();
    }

    private static void assertCode(ErrorCode expected, Executable action) {
        assertEquals(expected.getCode(), assertThrows(BusinessException.class, action).getErrorCode());
    }
}
