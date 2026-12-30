package com.smartpc.modules.order;

import com.smartpc.common.exception.BusinessException;
import com.smartpc.common.exception.ErrorCode;
import com.smartpc.modules.auth.entity.User;
import com.smartpc.modules.auth.repository.UserRepository;
import com.smartpc.modules.cart.entity.Cart;
import com.smartpc.modules.cart.entity.CartItem;
import com.smartpc.modules.cart.repository.CartItemRepository;
import com.smartpc.modules.cart.repository.CartRepository;
import com.smartpc.modules.cart.repository.VoucherRepository;
import com.smartpc.modules.order.dto.request.AdminOrderFilterCriteria;
import com.smartpc.modules.order.dto.request.CheckoutRequest;
import com.smartpc.modules.order.dto.response.AdminOrderDetailDTO;
import com.smartpc.modules.order.dto.response.OrderStatusHistoryDTO;
import com.smartpc.modules.order.model.OrderActor;
import com.smartpc.modules.order.model.OrderActorType;
import com.smartpc.modules.order.model.OrderStatus;
import com.smartpc.modules.order.model.PaymentMethod;
import com.smartpc.modules.order.model.PaymentStatus;
import com.smartpc.modules.order.model.ShippingMethod;
import com.smartpc.modules.order.service.OrderAdminQueryService;
import com.smartpc.modules.order.service.OrderAdminWorkflowService;
import com.smartpc.modules.order.service.OrderCheckoutService;
import com.smartpc.modules.payment.model.RefundStatus;
import com.smartpc.modules.payment.repository.PaymentRefundRepository;
import com.smartpc.modules.payment.service.PaymentRefundService;
import com.smartpc.modules.payment.service.VNPayRefundClient;
import com.smartpc.modules.payment.service.VNPayRefundClient.RefundResult;
import com.smartpc.modules.product.entity.Product;
import com.smartpc.modules.product.repository.ProductRepository;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.DisabledIf;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.data.domain.PageRequest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.testcontainers.DockerClientFactory;
import org.testcontainers.containers.MySQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;
import java.util.concurrent.Callable;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.argThat;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@SpringBootTest(properties = "smartpc.jwt.secret=test-only-jwt-secret-key-must-be-at-least-32-bytes-long")
@ActiveProfiles("dev")
@Testcontainers
@DisabledIf("isDockerUnavailable")
class OrderCancelConcurrencyIT {

    private static final String PRODUCT_ID = "e0000001-0000-0000-0000-000000000001";
    private static final String USER_ID = "u0000001-0000-0000-0000-000000000001";
    private static final String VOUCHER = "SMARTAI500";
    private static final String REASON = "Hết hàng trong kho";

    static boolean isDockerUnavailable() {
        try {
            return !DockerClientFactory.instance().isDockerAvailable();
        } catch (Throwable t) {
            return true;
        }
    }

    @Container
    static final MySQLContainer<?> MYSQL = new MySQLContainer<>("mysql:8.0")
            .withTmpFs(Map.of("/var/lib/mysql", "rw"))
            .withDatabaseName("smartpc_test")
            .withUsername("smartpc_test")
            .withPassword("smartpc_test");

    @DynamicPropertySource
    static void configureProperties(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", MYSQL::getJdbcUrl);
        registry.add("spring.datasource.username", MYSQL::getUsername);
        registry.add("spring.datasource.password", MYSQL::getPassword);
        registry.add("smartpc.mail.enabled", () -> "false");
        registry.add("smartpc.vnpay.expiration-scheduler-enabled", () -> "false");
        registry.add("smartpc.vnpay.refund-recovery-enabled", () -> "false");
    }

    @Autowired
    private OrderCheckoutService checkoutService;
    @Autowired
    private OrderAdminWorkflowService workflowService;
    @Autowired
    private OrderAdminQueryService queryService;
    @Autowired
    private ProductRepository productRepository;
    @Autowired
    private CartRepository cartRepository;
    @Autowired
    private CartItemRepository cartItemRepository;
    @Autowired
    private VoucherRepository voucherRepository;
    @Autowired
    private UserRepository userRepository;
    @Autowired
    private PaymentRefundService refundService;
    @Autowired
    private PaymentRefundRepository refundRepository;
    @Autowired
    private JdbcTemplate jdbc;
    @MockitoBean
    private VNPayRefundClient refundClient;

    @Test
    @DisplayName("TC-UC7-32: 2 Admin cùng hủy một đơn, kho, voucher và điểm chỉ hoàn đúng 1 lần")
    void concurrentCancelRestoresOnlyOnce() throws Exception {
        Product product = productRepository.findById(PRODUCT_ID).orElseThrow();
        product.setStockQuantity(5);
        productRepository.saveAndFlush(product);
        User before = userRepository.findById(USER_ID).orElseThrow();
        int voucherBefore = voucherUsedCount();
        String orderId = checkout(product);
        assertEquals(3, stock());
        assertEquals(voucherBefore + 1, voucherUsedCount());
        assertTrue(userRepository.findById(USER_ID).orElseThrow().getLoyaltyPoints() > before.getLoyaltyPoints());

        List<Object> results = runTwiceAtOnce(
                () -> workflowService.cancelOrder(orderId, REASON, OrderActor.admin(null, "Admin kiểm thử")));

        assertEquals(1, results.stream().filter(AdminOrderDetailDTO.class::isInstance).count(), results.toString());
        BusinessException rejected = (BusinessException) results.stream()
                .filter(BusinessException.class::isInstance).findFirst().orElseThrow();
        assertEquals(ErrorCode.ORDER_ALREADY_TERMINAL.getCode(), rejected.getErrorCode());

        assertEquals(5, stock());
        assertEquals(voucherBefore, voucherUsedCount());
        User after = userRepository.findById(USER_ID).orElseThrow();
        assertEquals(before.getLoyaltyPoints(), after.getLoyaltyPoints());
        assertEquals(before.getLifetimeSpentVnd(), after.getLifetimeSpentVnd());

        AdminOrderDetailDTO saved = queryService.getOrderDetail(orderId);
        assertEquals(OrderStatus.CANCELLED, saved.getStatus());
        assertEquals(PaymentStatus.UNPAID, saved.getPaymentStatus());
        assertEquals(REASON, saved.getCancelReason());
        assertNotNull(saved.getCancelledAt());
        assertEquals(List.of(OrderStatus.PENDING, OrderStatus.CANCELLED),
                saved.getStatusHistory().stream().map(OrderStatusHistoryDTO::getToStatus).toList());
        assertEquals(List.of(OrderActorType.CUSTOMER, OrderActorType.ADMIN),
                saved.getStatusHistory().stream().map(OrderStatusHistoryDTO::getActorType).toList());

        // TC-UC7-51 trên MySQL thật: đơn lưu +84988123456 vẫn tìm được bằng số viết theo kiểu trong nước.
        for (String search : List.of("0988 123 456", "+84988123456", saved.getOrderCode())) {
            assertEquals(List.of(orderId), queryService
                    .getOrders(AdminOrderFilterCriteria.builder().search(search).build(), 0, 20)
                    .getContent().stream().map(order -> order.getOrderId()).toList(), search);
        }
    }

    @Test
    @DisplayName("TC-UC7-49: 2 Admin cùng hủy đơn đã trả tiền rồi cùng gửi lại, VNPAY chỉ được gọi 1 lần cho mỗi lượt")
    void concurrentRefundIsSentOnlyOnce() throws Exception {
        insertPaidOrder("o-refund", "CONFIRMED", "t-refund");
        when(refundClient.refund(any()))
                .thenReturn(new RefundResult(RefundStatus.FAILED, "91", null, null, "VNPAY không tìm thấy giao dịch cần hoàn"))
                .thenReturn(new RefundResult(RefundStatus.ACCEPTED, "00", "05", "14226999", "VNPAY đã nhận yêu cầu hoàn tiền"));

        List<Object> cancels = runTwiceAtOnce(
                () -> workflowService.cancelOrder("o-refund", REASON, OrderActor.admin(USER_ID, "Admin kiểm thử")));
        assertRejectedOnce(cancels, ErrorCode.ORDER_ALREADY_TERMINAL);
        awaitRefundStatus("t-refund", RefundStatus.FAILED);
        AdminOrderDetailDTO failed = queryService.getOrderDetail("o-refund");
        assertEquals(PaymentStatus.REFUNDED, failed.getPaymentStatus());
        assertTrue(failed.isRefundAttention());
        assertTrue(failed.getPaymentTransactions().get(0).isRefundable());

        List<Object> retries = runTwiceAtOnce(() -> {
            refundService.requestRefund("o-refund", "t-refund", false, OrderActor.admin(USER_ID, "Admin kiểm thử"));
            return "đã gửi lại";
        });
        assertRejectedOnce(retries, ErrorCode.REFUND_ALREADY_PROCESSED);
        awaitRefundStatus("t-refund", RefundStatus.ACCEPTED);

        assertEquals(1, jdbc.queryForObject("SELECT COUNT(*) FROM payment_refunds WHERE order_id = 'o-refund'", Integer.class));
        assertEquals(2, jdbc.queryForObject(
                "SELECT attempt_count FROM payment_refunds WHERE transaction_id = 't-refund'", Integer.class));
        verify(refundClient, times(2)).refund(argThat(command -> command.txnRef().equals("REF-t-refund")));
        AdminOrderDetailDTO done = queryService.getOrderDetail("o-refund");
        assertFalse(done.isRefundAttention());
        assertFalse(done.getPaymentTransactions().get(0).isRefundable());
        assertEquals("Gửi lại yêu cầu hoàn tiền 15.480.000đ qua VNPAY",
                done.getStatusHistory().get(done.getStatusHistory().size() - 1).getReason());

        // TC-UC7-46 trên MySQL thật: khoản đang gửi quá lâu thành chưa rõ kết quả, khoản vừa xong không bị đè.
        LocalDateTime now = LocalDateTime.now();
        assertEquals(0, refundRepository.markStaleSendingAsUnknown(now.plusMinutes(1), now, "Quá lâu"));
        jdbc.update("UPDATE payment_refunds SET status = 'SENDING' WHERE transaction_id = 't-refund'");
        assertEquals(0, refundRepository.markStaleSendingAsUnknown(now.minusMinutes(5), now, "Quá lâu"));
        assertEquals(1, refundRepository.markStaleSendingAsUnknown(now.plusMinutes(1), now, "Quá lâu"));
        awaitRefundStatus("t-refund", RefundStatus.UNKNOWN);
        assertEquals(List.of(), refundRepository.findStalePendingIds(now.plusMinutes(1), PageRequest.of(0, 20)));
    }

    @Test
    @DisplayName("TC-UC7-50: Bộ lọc, số đếm và cờ hoàn tiền chỉ gồm đơn thật sự cần xử lý")
    void listsOrdersNeedingRefundAttention() {
        Set<String> before = refundRepository.findOrderIdsNeedingAttention();
        insertPaidOrder("o-failed", "CANCELLED", "t-failed");
        insertRefund("t-failed", "o-failed", "FAILED");
        insertPaidOrder("o-late", "CANCELLED", "t-late");
        insertPaidOrder("o-twice", "CONFIRMED", "t-twice-1");
        insertTransaction("o-twice", "t-twice-2", "SUCCESS");
        insertPaidOrder("o-once", "CONFIRMED", "t-once");
        insertTransaction("o-once", "t-once-failed", "FAILED");
        insertPaidOrder("o-accepted", "CANCELLED", "t-accepted");
        insertRefund("t-accepted", "o-accepted", "ACCEPTED");
        insertPaidOrder("o-surplus-done", "CONFIRMED", "t-surplus-1");
        insertTransaction("o-surplus-done", "t-surplus-2", "SUCCESS");
        insertRefund("t-surplus-2", "o-surplus-done", "MANUAL");
        Set<String> expected = new TreeSet<>(Set.of("o-failed", "o-late", "o-twice"));
        expected.addAll(before);

        assertEquals(expected, new TreeSet<>(refundRepository.findOrderIdsNeedingAttention()));
        assertEquals(expected.size(), queryService.getOrderStats().getRefundAttentionCount());
        assertEquals(expected, new TreeSet<>(orderIds(AdminOrderFilterCriteria.builder().refundAttention(true).build(), true)));
        List<String> others = orderIds(AdminOrderFilterCriteria.builder().build(), false);
        assertTrue(others.containsAll(List.of("o-once", "o-accepted", "o-surplus-done")), others.toString());

        // Cờ được hoàn trên từng giao dịch phải khớp với danh sách cần xử lý.
        assertTrue(queryService.getOrderDetail("o-twice").getPaymentTransactions().stream().allMatch(tx -> tx.isRefundable()));
        for (String orderId : List.of("o-once", "o-accepted", "o-surplus-done")) {
            assertTrue(queryService.getOrderDetail(orderId).getPaymentTransactions().stream().noneMatch(tx -> tx.isRefundable()), orderId);
        }
    }

    private List<String> orderIds(AdminOrderFilterCriteria criteria, boolean attention) {
        return queryService.getOrders(criteria, 0, 100).getContent().stream()
                .filter(order -> order.isRefundAttention() == attention).map(order -> order.getOrderId()).toList();
    }

    private void insertPaidOrder(String orderId, String status, String transactionId) {
        jdbc.update("""
                INSERT INTO orders (order_id, order_code, recipient_name, recipient_email, shipping_address, phone,
                                    status, payment_method, payment_status, payment_gateway, subtotal_amount, total_amount)
                VALUES (?, ?, 'Khách VNPAY', 'vnpay-it@smartpc.vn', 'Hà Nội', '0988000111', ?, 'CARD', ?, 'VNPAY', 15480000, 15480000)
                """, orderId, "SPC-" + orderId, status, "CANCELLED".equals(status) ? "REFUNDED" : "PAID");
        insertTransaction(orderId, transactionId, "SUCCESS");
    }

    private void insertTransaction(String orderId, String transactionId, String status) {
        jdbc.update("""
                INSERT INTO payment_transactions (transaction_id, order_id, vnp_txn_ref, vnp_create_date, amount, status, expires_at)
                VALUES (?, ?, ?, '20261227093000', 15480000, ?, NOW())
                """, transactionId, orderId, "REF-" + transactionId, status);
    }

    private void insertRefund(String transactionId, String orderId, String status) {
        jdbc.update("INSERT INTO payment_refunds (transaction_id, order_id, amount, status, requested_by_name) "
                + "VALUES (?, ?, 15480000, ?, 'Admin')", transactionId, orderId, status);
    }

    private void awaitRefundStatus(String transactionId, RefundStatus expected) throws InterruptedException {
        String current = null;
        for (int i = 0; i < 100; i++) {
            current = jdbc.queryForObject("SELECT status FROM payment_refunds WHERE transaction_id = ?", String.class, transactionId);
            if (expected.name().equals(current)) {
                return;
            }
            Thread.sleep(100);
        }
        fail("Khoản hoàn vẫn ở trạng thái " + current + " thay vì " + expected);
    }

    private static void assertRejectedOnce(List<Object> results, ErrorCode expected) {
        List<BusinessException> rejected = results.stream()
                .filter(BusinessException.class::isInstance).map(BusinessException.class::cast).toList();
        assertEquals(1, rejected.size(), results.toString());
        assertEquals(expected.getCode(), rejected.get(0).getErrorCode());
        assertTrue(results.stream().noneMatch(result -> result instanceof Exception && !(result instanceof BusinessException)), results.toString());
    }

    private String checkout(Product product) {
        Cart cart = cartRepository.findByUserId(USER_ID)
                .orElseGet(() -> cartRepository.save(Cart.builder().userId(USER_ID).build()));
        cartItemRepository.saveAndFlush(CartItem.builder()
                .cart(cart).product(product).quantity(2).isSelected(true).build());
        return checkoutService.checkout(USER_ID, CheckoutRequest.builder()
                .recipientName("Khách Kiểm Thử")
                .phone("+84988123456")
                .recipientEmail("cancel-it@smartpc.vn")
                .shippingAddress("Cầu Giấy, Hà Nội")
                .shippingMethod(ShippingMethod.STANDARD_ESD)
                .paymentMethod(PaymentMethod.COD)
                .voucherCode(VOUCHER)
                .forceBypass(true)
                .idempotencyKey("it-cancel-order-1")
                .build(), null, "127.0.0.1").order().getOrderId();
    }

    private static List<Object> runTwiceAtOnce(Callable<Object> action) throws Exception {
        CyclicBarrier start = new CyclicBarrier(2);
        ExecutorService pool = Executors.newFixedThreadPool(2);
        try {
            List<Future<Object>> futures = new ArrayList<>();
            for (int i = 0; i < 2; i++) {
                futures.add(pool.submit(() -> {
                    start.await(10, TimeUnit.SECONDS);
                    try {
                        return action.call();
                    } catch (Exception ex) {
                        return ex;
                    }
                }));
            }
            List<Object> results = new ArrayList<>();
            for (Future<Object> future : futures) {
                results.add(future.get(30, TimeUnit.SECONDS));
            }
            return results;
        } finally {
            pool.shutdownNow();
        }
    }

    private int stock() {
        return productRepository.findById(PRODUCT_ID).orElseThrow().getStockQuantity();
    }

    private int voucherUsedCount() {
        return voucherRepository.findAll().stream()
                .filter(voucher -> VOUCHER.equals(voucher.getCode())).findFirst().orElseThrow().getUsedCount();
    }
}
