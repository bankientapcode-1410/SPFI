package com.smartpc.modules.payment;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.smartpc.common.exception.BusinessException;
import com.smartpc.common.exception.ErrorCode;
import com.smartpc.modules.cart.support.CurrentUserResolver;
import com.smartpc.modules.loyalty.service.LoyaltyService;
import com.smartpc.modules.order.entity.Order;
import com.smartpc.modules.order.event.OrderCreatedEvent;
import com.smartpc.modules.order.model.OrderStatus;
import com.smartpc.modules.order.model.PaymentMethod;
import com.smartpc.modules.order.model.PaymentStatus;
import com.smartpc.modules.order.repository.OrderRepository;
import com.smartpc.modules.payment.config.VNPayProperties;
import com.smartpc.modules.payment.dto.response.VNPayCallbackResultDTO;
import com.smartpc.modules.payment.dto.response.VNPayIpnResponseDTO;
import com.smartpc.modules.payment.dto.response.VNPayPaymentInitDTO;
import com.smartpc.modules.payment.entity.PaymentTransaction;
import com.smartpc.modules.payment.model.PaymentChannel;
import com.smartpc.modules.payment.model.PaymentTransactionStatus;
import com.smartpc.modules.payment.repository.PaymentTransactionRepository;
import com.smartpc.modules.payment.service.VNPayPaymentService;
import com.smartpc.modules.payment.util.VNPayCryptoUtil;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.context.ApplicationEventPublisher;

import java.time.LocalDateTime;
import java.util.*;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class VNPayPaymentServiceTest {

    @Mock
    private PaymentTransactionRepository transactionRepository;

    @Mock
    private OrderRepository orderRepository;

    @Mock
    private ApplicationEventPublisher eventPublisher;

    @Mock
    private LoyaltyService loyaltyService;

    private VNPayProperties properties;
    private VNPayPaymentService paymentService;

    @BeforeEach
    void setUp() {
        properties = new VNPayProperties();
        properties.setPayUrl("https://sandbox.vnpaytest.vn/paymentv2/vpcpay.html");
        properties.setTmnCode("TESTTMN1");
        properties.setHashSecret("TESTSECRETKEY1234567890ABCDEF");
        properties.setReturnUrl("http://localhost:3000/payments/vnpay/return");
        properties.setAllowReturnUrlConfirmation(true);

        paymentService = new VNPayPaymentService(
                properties, transactionRepository, orderRepository, eventPublisher, new ObjectMapper(), new CurrentUserResolver(), loyaltyService
        );
    }

    @Test
    @DisplayName("TC-UC4-31 & TC-UC4-32: Initiate URL cho VNPAYQR / VNBANK / INTCARD / ALL và fail-fast khi thiếu cấu hình hoặc lệch biên tiền")
    void testInitiateChannelsAndFailFastChecks() {
        Order order = Order.builder()
                .orderId("o-1")
                .orderCode("SPC-20261129-123456")
                .userId("u-1")
                .totalAmount(15_790_000L)
                .paymentMethod(PaymentMethod.CARD)
                .paymentStatus(PaymentStatus.UNPAID)
                .status(OrderStatus.PENDING)
                .paymentExpiresAt(LocalDateTime.now().plusMinutes(15))
                .build();

        when(transactionRepository.countByOrder_OrderId("o-1")).thenReturn(0L);
        when(transactionRepository.save(any(PaymentTransaction.class))).thenAnswer(inv -> inv.getArgument(0));

        VNPayPaymentInitDTO qrInit = paymentService.initiatePaymentForOrder(order, PaymentChannel.VNPAYQR, "::1");
        assertTrue(qrInit.getPaymentUrl().contains("vnp_BankCode=VNPAYQR"));
        assertTrue(qrInit.getPaymentUrl().contains("vnp_Amount=1579000000"));

        VNPayPaymentInitDTO bankInit = paymentService.initiatePaymentForOrder(order, PaymentChannel.VNBANK, "127.0.0.1");
        assertTrue(bankInit.getPaymentUrl().contains("vnp_BankCode=VNBANK"));

        VNPayPaymentInitDTO cardInit = paymentService.initiatePaymentForOrder(order, PaymentChannel.INTCARD, "127.0.0.1");
        assertTrue(cardInit.getPaymentUrl().contains("vnp_BankCode=INTCARD"));

        VNPayPaymentInitDTO allInit = paymentService.initiatePaymentForOrder(order, PaymentChannel.ALL, "127.0.0.1");
        assertFalse(allInit.getPaymentUrl().contains("vnp_BankCode="));

        // TC-UC7-48: API hoàn tiền phải gửi lại đúng vnp_CreateDate của lần thanh toán này
        ArgumentCaptor<PaymentTransaction> saved = ArgumentCaptor.forClass(PaymentTransaction.class);
        verify(transactionRepository, times(4)).save(saved.capture());
        assertTrue(allInit.getPaymentUrl().contains("vnp_CreateDate=" + saved.getValue().getVnpCreateDate()));

        // Amount below 5000 VND -> 400 PAYMENT_AMOUNT_OUT_OF_RANGE
        BusinessException rangeEx = assertThrows(BusinessException.class,
                () -> paymentService.assertGatewayReady(3_000L));
        assertEquals(ErrorCode.PAYMENT_AMOUNT_OUT_OF_RANGE.getCode(), rangeEx.getErrorCode());

        // Missing credentials -> 503 PAYMENT_GATEWAY_NOT_CONFIGURED
        properties.setTmnCode("");
        BusinessException cfgEx = assertThrows(BusinessException.class,
                () -> paymentService.assertGatewayReady(100_000L));
        assertEquals(ErrorCode.PAYMENT_GATEWAY_NOT_CONFIGURED.getCode(), cfgEx.getErrorCode());
    }

    @Test
    @DisplayName("TC-UC4-33 & TC-UC4-34: IPN thành công + Idempotent Replay 02 + Chặn sai chữ ký 97 / thiếu đơn 01 / lệch tiền 04")
    void testIpnVerificationAndIdempotency() {
        Order order = Order.builder()
                .orderId("o-1")
                .orderCode("SPC-20261129-123456")
                .userId("u-1")
                .recipientEmail("khach@smartpc.vn")
                .recipientName("Nguyen Van A")
                .totalAmount(15_790_000L)
                .paymentStatus(PaymentStatus.UNPAID)
                .status(OrderStatus.PENDING)
                .build();

        PaymentTransaction tx = PaymentTransaction.builder()
                .transactionId("tx-1")
                .order(order)
                .vnpTxnRef("SPC2026112912345601ABCD")
                .amount(15_790_000L)
                .status(PaymentTransactionStatus.PENDING)
                .build();

        Map<String, String> validParams = signedCallbackParams(
                "SPC2026112912345601ABCD", 15_790_000L, "00", "00", "NCB", "ATM"
        );

        // 1. Invalid signature -> 97
        Map<String, String> badSig = new LinkedHashMap<>(validParams);
        badSig.put("vnp_SecureHash", "0000deadbeef");
        assertEquals("97", paymentService.processIpnCallback(badSig).getRspCode());

        // 2. Order not found -> 01
        when(transactionRepository.findByVnpTxnRefForUpdate("SPC2026112912345601ABCD"))
                .thenReturn(Optional.empty());
        assertEquals("01", paymentService.processIpnCallback(validParams).getRspCode());

        // 3. Invalid amount -> 04
        when(transactionRepository.findByVnpTxnRefForUpdate("SPC2026112912345601ABCD"))
                .thenReturn(Optional.of(tx));
        when(orderRepository.findByIdForUpdate("o-1")).thenReturn(Optional.of(order));
        Map<String, String> wrongAmtParams = signedCallbackParams(
                "SPC2026112912345601ABCD", 99_000L, "00", "00", "NCB", "ATM"
        );
        assertEquals("04", paymentService.processIpnCallback(wrongAmtParams).getRspCode());

        // 4. First valid IPN -> 00 + PAID + OrderCreatedEvent once
        VNPayIpnResponseDTO firstRes = paymentService.processIpnCallback(validParams);
        assertEquals("00", firstRes.getRspCode());
        assertEquals(PaymentStatus.PAID, order.getPaymentStatus());
        assertEquals(PaymentTransactionStatus.SUCCESS, tx.getStatus());
        verify(eventPublisher, times(1)).publishEvent(any(OrderCreatedEvent.class));
        verify(loyaltyService, times(1)).awardPointsForOrder(order);

        // 5. Second duplicate IPN -> 02, NO duplicate email event or points award
        VNPayIpnResponseDTO secondRes = paymentService.processIpnCallback(validParams);
        assertEquals("02", secondRes.getRspCode());
        verify(eventPublisher, times(1)).publishEvent(any(OrderCreatedEvent.class));
        verify(loyaltyService, times(1)).awardPointsForOrder(order);
    }

    @Test
    @DisplayName("TC-UC4-35 & TC-UC4-36: ReturnURL xác nhận dev / thất bại mã 24 và Retry đổi kênh VNPAYQR -> VNBANK")
    void testReturnUrlAndRetryFlow() {
        Order order = Order.builder()
                .orderId("o-2")
                .orderCode("SPC-20261129-654321")
                .userId("u-1")
                .recipientEmail("khach@smartpc.vn")
                .recipientName("Nguyen Van A")
                .totalAmount(5_000_000L)
                .paymentMethod(PaymentMethod.TRANSFER)
                .paymentGateway("VNPAY")
                .paymentChannel("VNPAYQR")
                .paymentStatus(PaymentStatus.UNPAID)
                .status(OrderStatus.PENDING)
                .paymentExpiresAt(LocalDateTime.now().plusMinutes(10))
                .build();

        PaymentTransaction tx = PaymentTransaction.builder()
                .transactionId("tx-2")
                .order(order)
                .vnpTxnRef("SPC2026112965432101WXYZ")
                .amount(5_000_000L)
                .status(PaymentTransactionStatus.PENDING)
                .build();

        when(transactionRepository.findByVnpTxnRefForUpdate("SPC2026112965432101WXYZ"))
                .thenReturn(Optional.of(tx));
        when(orderRepository.findByIdForUpdate("o-2")).thenReturn(Optional.of(order));

        // Customer cancelled on VNPAY gateway (24)
        Map<String, String> cancelParams = signedCallbackParams(
                "SPC2026112965432101WXYZ", 5_000_000L, "24", "02", "VNPAYQR", "QRCODE"
        );
        VNPayCallbackResultDTO cancelResult = paymentService.processReturnCallback(cancelParams);
        assertFalse(cancelResult.isPaymentSucceeded());
        assertTrue(cancelResult.isCanRetry());
        assertEquals(PaymentStatus.UNPAID, order.getPaymentStatus());
        assertEquals(PaymentTransactionStatus.FAILED, tx.getStatus());
        assertTrue(cancelResult.getResponseMessage().contains("hủy"));

        // Retry with VNBANK
        when(transactionRepository.countByOrder_OrderId("o-2")).thenReturn(1L);
        when(transactionRepository.save(any(PaymentTransaction.class))).thenAnswer(inv -> inv.getArgument(0));
        VNPayPaymentInitDTO retryInit = paymentService.retryPaymentForOrder(
                "o-2", "u-1", false, PaymentChannel.VNBANK, "127.0.0.1"
        );
        assertTrue(retryInit.getPaymentUrl().contains("vnp_BankCode=VNBANK"));
        assertNotEquals("SPC2026112965432101WXYZ", retryInit.getVnpTxnRef());

        // Forbidden for different user (IDOR)
        BusinessException idorEx = assertThrows(BusinessException.class,
                () -> paymentService.retryPaymentForOrder("o-2", "other-user", false, PaymentChannel.VNBANK, "127.0.0.1"));
        assertEquals(ErrorCode.ORDER_ACCESS_DENIED.getCode(), idorEx.getErrorCode());
    }

    @Test
    @DisplayName("TC-UC4-39: ReturnURL chỉ đọc khi tắt xác nhận qua Return; đơn chỉ PAID sau khi IPN về")
    void testReturnUrlIsReadOnlyUntilIpnArrives() {
        properties.setAllowReturnUrlConfirmation(false);
        Order order = unpaidVnpayOrder("o-3", 5_000_000L);
        PaymentTransaction tx = pendingTransaction(order, "SPC2026112911111101AAAA");
        when(transactionRepository.findByVnpTxnRefForUpdate(tx.getVnpTxnRef())).thenReturn(Optional.of(tx));
        when(orderRepository.findByIdForUpdate("o-3")).thenReturn(Optional.of(order));
        Map<String, String> params = signedCallbackParams(tx.getVnpTxnRef(), 5_000_000L, "00", "00", "NCB", "ATM");

        VNPayCallbackResultDTO beforeIpn = paymentService.processReturnCallback(params);
        assertTrue(beforeIpn.isPaymentSucceeded());
        assertTrue(beforeIpn.isAwaitingIpn());
        assertFalse(beforeIpn.isCanRetry());
        assertEquals(PaymentStatus.UNPAID, order.getPaymentStatus());
        assertEquals(PaymentTransactionStatus.PENDING, tx.getStatus());
        verify(transactionRepository, never()).save(any());
        verify(orderRepository, never()).save(any());
        verifyNoInteractions(eventPublisher, loyaltyService);

        assertEquals("00", paymentService.processIpnCallback(params).getRspCode());

        VNPayCallbackResultDTO afterIpn = paymentService.processReturnCallback(params);
        assertEquals(PaymentStatus.PAID, afterIpn.getPaymentStatus());
        assertTrue(afterIpn.isPaymentSucceeded());
        assertFalse(afterIpn.isAwaitingIpn());
    }

    @Test
    @DisplayName("TC-UC4-41: Trả tiền hai lần qua link cũ và link Retry -> IPN thứ hai trả 02 nhưng vẫn lưu giao dịch để đối soát")
    void testDuplicatePaymentIsRecordedForReconciliation() {
        Order order = unpaidVnpayOrder("o-4", 5_000_000L);
        PaymentTransaction retryTx = pendingTransaction(order, "SPC2026112922222202BBBB");
        PaymentTransaction oldTx = pendingTransaction(order, "SPC2026112922222201AAAA");
        oldTx.setStatus(PaymentTransactionStatus.EXPIRED);
        when(transactionRepository.findByVnpTxnRefForUpdate(retryTx.getVnpTxnRef())).thenReturn(Optional.of(retryTx));
        when(transactionRepository.findByVnpTxnRefForUpdate(oldTx.getVnpTxnRef())).thenReturn(Optional.of(oldTx));
        when(orderRepository.findByIdForUpdate("o-4")).thenReturn(Optional.of(order));

        assertEquals("00", paymentService.processIpnCallback(
                signedCallbackParams(retryTx.getVnpTxnRef(), 5_000_000L, "00", "00", "NCB", "ATM")).getRspCode());
        LocalDateTime firstPaidAt = order.getPaidAt();

        assertEquals("02", paymentService.processIpnCallback(
                signedCallbackParams(oldTx.getVnpTxnRef(), 5_000_000L, "00", "00", "NCB", "ATM")).getRspCode());
        assertEquals(PaymentTransactionStatus.SUCCESS, oldTx.getStatus());
        assertEquals("14592031", oldTx.getVnpTransactionNo());
        assertEquals(firstPaidAt, order.getPaidAt());
        verify(eventPublisher, times(1)).publishEvent(any(OrderCreatedEvent.class));
        verify(loyaltyService, times(1)).awardPointsForOrder(order);
    }

    @Test
    @DisplayName("TC-UC7-52: Mở lại trang kết quả sau khi Admin hủy đơn đã trả tiền báo đang hoàn tiền, không báo trả tiền trễ")
    void testReturnUrlAfterPaidOrderIsCancelled() {
        Order order = unpaidVnpayOrder("o-5", 5_000_000L);
        PaymentTransaction tx = pendingTransaction(order, "SPC2026112933333301AAAA");
        when(transactionRepository.findByVnpTxnRefForUpdate(tx.getVnpTxnRef())).thenReturn(Optional.of(tx));
        when(orderRepository.findByIdForUpdate("o-5")).thenReturn(Optional.of(order));
        Map<String, String> params = signedCallbackParams(tx.getVnpTxnRef(), 5_000_000L, "00", "00", "NCB", "ATM");

        tx.setStatus(PaymentTransactionStatus.SUCCESS);
        order.setStatus(OrderStatus.CANCELLED);
        order.setPaymentStatus(PaymentStatus.REFUNDED);
        for (boolean allowReturn : new boolean[]{true, false}) {
            properties.setAllowReturnUrlConfirmation(allowReturn);
            VNPayCallbackResultDTO result = paymentService.processReturnCallback(params);
            assertFalse(result.isLatePaymentDetected());
            assertFalse(result.isPaymentSucceeded());
            assertFalse(result.isCanRetry());
            assertTrue(result.getResponseMessage().contains("đang hoàn tiền"));
        }
        verify(transactionRepository, never()).save(any());

        // Tiền về sau khi đơn chưa trả đã bị hủy: vẫn là trả tiền trễ.
        tx.setStatus(PaymentTransactionStatus.EXPIRED);
        order.setPaymentStatus(PaymentStatus.UNPAID);
        assertTrue(paymentService.processReturnCallback(params).isLatePaymentDetected());
    }

    private Order unpaidVnpayOrder(String orderId, long totalAmount) {
        return Order.builder()
                .orderId(orderId)
                .orderCode("SPC-20261129-" + orderId)
                .userId("u-1")
                .recipientEmail("khach@smartpc.vn")
                .recipientName("Nguyen Van A")
                .totalAmount(totalAmount)
                .paymentMethod(PaymentMethod.CARD)
                .paymentGateway("VNPAY")
                .paymentStatus(PaymentStatus.UNPAID)
                .status(OrderStatus.PENDING)
                .paymentExpiresAt(LocalDateTime.now().plusMinutes(10))
                .build();
    }

    private PaymentTransaction pendingTransaction(Order order, String txnRef) {
        return PaymentTransaction.builder()
                .transactionId("tx-" + txnRef)
                .order(order)
                .vnpTxnRef(txnRef)
                .amount(order.getTotalAmount())
                .status(PaymentTransactionStatus.PENDING)
                .build();
    }

    private Map<String, String> signedCallbackParams(
            String txnRef,
            long amountVnd,
            String rspCode,
            String txStatus,
            String bankCode,
            String cardType
    ) {
        Map<String, String> map = new TreeMap<>();
        map.put("vnp_TmnCode", properties.getTmnCode());
        map.put("vnp_Amount", String.valueOf(amountVnd * 100L));
        map.put("vnp_BankCode", bankCode);
        map.put("vnp_CardType", cardType);
        map.put("vnp_OrderInfo", "Thanh toan don hang");
        map.put("vnp_PayDate", "20261129041230");
        map.put("vnp_ResponseCode", rspCode);
        map.put("vnp_TransactionNo", "14592031");
        map.put("vnp_TransactionStatus", txStatus);
        map.put("vnp_TxnRef", txnRef);

        String hashData = VNPayCryptoUtil.buildHashData(map);
        map.put("vnp_SecureHash", VNPayCryptoUtil.hmacSha512(properties.getHashSecret(), hashData));
        return map;
    }
}
