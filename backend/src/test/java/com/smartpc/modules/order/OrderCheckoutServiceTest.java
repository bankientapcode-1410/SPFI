package com.smartpc.modules.order;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.smartpc.common.exception.BusinessException;
import com.smartpc.common.exception.ErrorCode;
import com.smartpc.modules.cart.dto.response.CartEvaluationResponseDTO;
import com.smartpc.modules.cart.entity.Cart;
import com.smartpc.modules.cart.entity.CartItem;
import com.smartpc.modules.cart.entity.Voucher;
import com.smartpc.modules.cart.model.VoucherDiscountType;
import com.smartpc.modules.cart.repository.CartItemRepository;
import com.smartpc.modules.cart.repository.CartRepository;
import com.smartpc.modules.cart.service.CartCompatibilityService;
import com.smartpc.modules.cart.service.VoucherService;
import com.smartpc.modules.cart.support.CurrentUserResolver;
import com.smartpc.modules.loyalty.service.LoyaltyService;
import com.smartpc.modules.order.dto.request.CheckoutRequest;
import com.smartpc.modules.order.dto.request.CheckoutRequest.CheckoutItemInput;
import com.smartpc.modules.order.entity.Order;
import com.smartpc.modules.order.entity.OrderStatusHistory;
import com.smartpc.modules.order.event.OrderCreatedEvent;
import com.smartpc.modules.order.mapper.OrderMapper;
import com.smartpc.modules.order.model.OrderActor;
import com.smartpc.modules.order.model.OrderActorType;
import com.smartpc.modules.order.model.OrderStatus;
import com.smartpc.modules.order.model.PaymentMethod;
import com.smartpc.modules.order.model.PaymentStatus;
import com.smartpc.modules.order.model.ShippingMethod;
import com.smartpc.modules.order.repository.OrderRepository;
import com.smartpc.modules.order.repository.OrderStatusHistoryRepository;
import com.smartpc.modules.order.service.OrderCheckoutService;
import com.smartpc.modules.order.service.OrderCheckoutService.CheckoutOutcome;
import com.smartpc.modules.order.util.OrderCodeGenerator;
import com.smartpc.modules.order.validator.OrderValidator;
import com.smartpc.modules.payment.config.VNPayProperties;
import com.smartpc.modules.payment.dto.response.VNPayPaymentInitDTO;
import com.smartpc.modules.payment.model.PaymentChannel;
import com.smartpc.modules.payment.service.UnpaidOrderExpirationScheduler;
import com.smartpc.modules.payment.service.VNPayPaymentService;
import com.smartpc.modules.product.entity.Category;
import com.smartpc.modules.product.entity.Product;
import com.smartpc.modules.product.repository.ProductRepository;
import com.smartpc.modules.ruleengine.dto.CompatibilityResult;
import com.smartpc.modules.ruleengine.dto.CompatibilityResult.ViolationDetail;
import com.smartpc.modules.ruleengine.model.RuleSeverity;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.SimpleTransactionStatus;

import java.time.LocalDateTime;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.locks.ReentrantLock;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class OrderCheckoutServiceTest {

    @Mock
    private CartRepository cartRepository;

    @Mock
    private CartItemRepository cartItemRepository;

    @Mock
    private ProductRepository productRepository;

    @Mock
    private OrderRepository orderRepository;

    @Mock
    private OrderStatusHistoryRepository historyRepository;

    @Mock
    private CartCompatibilityService cartCompatibilityService;

    @Mock
    private VoucherService voucherService;

    @Mock
    private VNPayPaymentService vnpayPaymentService;

    @Mock
    private UnpaidOrderExpirationScheduler expirationScheduler;

    @Mock
    private LoyaltyService loyaltyService;

    @Mock
    private ApplicationEventPublisher eventPublisher;

    @Mock
    private PlatformTransactionManager transactionManager;

    private VNPayProperties vnpayProperties;
    private CurrentUserResolver currentUserResolver;
    private OrderCheckoutService checkoutService;

    private Cart cart;
    private Product cpu;
    private Product ram;

    @BeforeEach
    void setUp() {
        lenient().when(transactionManager.getTransaction(any(TransactionDefinition.class)))
                .thenReturn(new SimpleTransactionStatus());

        vnpayProperties = new VNPayProperties();
        vnpayProperties.setExpireMinutes(15);
        currentUserResolver = new CurrentUserResolver();

        checkoutService = new OrderCheckoutService(
                cartRepository,
                cartItemRepository,
                productRepository,
                orderRepository,
                historyRepository,
                cartCompatibilityService,
                voucherService,
                vnpayPaymentService,
                expirationScheduler,
                vnpayProperties,
                new OrderValidator(),
                new OrderCodeGenerator(),
                new OrderMapper(),
                eventPublisher,
                new ObjectMapper(),
                currentUserResolver,
                loyaltyService,
                transactionManager
        );

        cart = Cart.builder().cartId("cart-1").userId("u-1").build();
        cpu = Product.builder()
                .productId("p-cpu-1")
                .name("Intel Core i5-13400F")
                .category(Category.builder().categoryCode("CPU").categoryName("CPU").build())
                .price(5_250_000)
                .stockQuantity(5)
                .isActive(true)
                .build();
        ram = Product.builder()
                .productId("p-ram-1")
                .name("Corsair 32GB DDR5")
                .category(Category.builder().categoryCode("RAM").categoryName("RAM").build())
                .price(3_200_000)
                .stockQuantity(5)
                .isActive(true)
                .build();
    }

    private CheckoutRequest validCodRequest(boolean forceBypass, String voucherCode) {
        return CheckoutRequest.builder()
                .recipientName("Nguyễn Thành Long")
                .phone("0988123456")
                .recipientEmail("long.nguyen@example.com")
                .shippingAddress("Tầng 8 TechHub, Cầu Giấy, Hà Nội")
                .shippingMethod(ShippingMethod.SMARTSPEED_2H)
                .paymentMethod(PaymentMethod.COD)
                .voucherCode(voucherCode)
                .forceBypass(forceBypass)
                .idempotencyKey("idem-key-12345678")
                .build();
    }

    @Test
    @DisplayName("TC-UC4-19: Happy Path Checkout ACID (COD + Voucher) trừ kho, dọn selected items và phát OrderCreatedEvent")
    void testHappyPathCodCheckoutWithVoucher() {
        when(orderRepository.findWithDetailsByIdempotencyKey("idem-key-12345678"))
                .thenReturn(Optional.empty());
        when(cartRepository.findByUserId("u-1")).thenReturn(Optional.of(cart));
        when(cartItemRepository.findSelectedWithProductByCartId("cart-1")).thenReturn(List.of(
                CartItem.builder().cart(cart).product(cpu).quantity(1).isSelected(true).build(),
                CartItem.builder().cart(cart).product(ram).quantity(2).isSelected(true).build()
        ));
        when(cartCompatibilityService.evaluateProductQuantities(anyMap())).thenReturn(
                CartEvaluationResponseDTO.builder()
                        .compatibility(CompatibilityResult.builder().isCompatible(true).build())
                        .build()
        );
        when(productRepository.findAllActiveForUpdateOrderByIdAsc(List.of("p-cpu-1", "p-ram-1")))
                .thenReturn(List.of(cpu, ram));

        Voucher voucher = Voucher.builder()
                .voucherId("v-1").code("SMARTAI500")
                .discountType(VoucherDiscountType.FIXED_AMOUNT).discountValue(500_000L).build();
        when(voucherService.validateAndCalculateDiscount("SMARTAI500", 11_650_000L))
                .thenReturn(new VoucherService.VoucherEvaluationResult(voucher, 500_000L, 11_150_000L));
        when(orderRepository.saveAndFlush(any(Order.class))).thenAnswer(inv -> {
            Order o = inv.getArgument(0);
            o.prePersist();
            return o;
        });

        CheckoutOutcome outcome = checkoutService.checkout("u-1", validCodRequest(false, "SMARTAI500"), null, "127.0.0.1");

        assertFalse(outcome.idempotentReplay());
        assertEquals(OrderStatus.PENDING, outcome.order().getStatus());
        assertEquals(PaymentStatus.UNPAID, outcome.order().getPaymentStatus());
        assertEquals(11_150_000L, outcome.order().getTotalAmount());
        assertEquals(4, cpu.getStockQuantity());
        assertEquals(3, ram.getStockQuantity());
        verify(voucherService).consumeVoucherAtomically("v-1");
        verify(cartItemRepository).deleteByCartIdAndIsSelectedTrue("cart-1");
        verify(loyaltyService).awardPointsForOrder(any(Order.class));
        verify(eventPublisher).publishEvent(any(OrderCreatedEvent.class));

        // TC-UC7-29a: đơn mới có mốc lịch sử đầu tiên của khách
        ArgumentCaptor<OrderStatusHistory> history = ArgumentCaptor.forClass(OrderStatusHistory.class);
        verify(historyRepository).save(history.capture());
        assertNull(history.getValue().getFromStatus());
        assertEquals(OrderStatus.PENDING, history.getValue().getToStatus());
        assertEquals(PaymentStatus.UNPAID, history.getValue().getToPaymentStatus());
        assertEquals(OrderActorType.CUSTOMER, history.getValue().getActorType());
        assertEquals("u-1", history.getValue().getChangedByUserId());
        assertEquals("Nguyễn Thành Long", history.getValue().getChangedByName());
    }

    @Test
    @DisplayName("TC-UC7-29b: Hủy đơn chưa thanh toán ghi đúng người hủy và lý do")
    void testCancelUnpaidOrderRecordsActor() {
        Order order = Order.builder()
                .orderId("o-1").userId("u-1").recipientName("Nguyễn Thành Long")
                .status(OrderStatus.PENDING).paymentStatus(PaymentStatus.UNPAID).paymentGateway("VNPAY")
                .build();
        when(orderRepository.findByIdForUpdate("o-1")).thenReturn(Optional.of(order));
        String byCustomer = "Khách hàng hủy đơn trước khi thanh toán";

        checkoutService.cancelUnpaidOrder("o-1", "u-1", false);
        verify(expirationScheduler).cancelUnpaidOrderAndRestoreStock(
                "o-1", byCustomer, OrderActor.customer("u-1", "Nguyễn Thành Long"));

        checkoutService.cancelUnpaidOrder("o-1", "a-1", true);
        verify(expirationScheduler).cancelUnpaidOrderAndRestoreStock(
                "o-1", "Quản trị viên hủy đơn chưa thanh toán", OrderActor.admin("a-1", null));

        String guestToken = currentUserResolver.generateGuestToken();
        order.setUserId(null);
        order.setGuestAccessTokenHash(currentUserResolver.hashGuestToken(guestToken));
        checkoutService.cancelUnpaidOrder("o-1", null, false, guestToken);
        verify(expirationScheduler).cancelUnpaidOrderAndRestoreStock(
                "o-1", byCustomer, OrderActor.customer(null, "Nguyễn Thành Long"));
    }

    @Test
    @DisplayName("TC-UC4-19b: Checkout với CARD/VNPAY Sandbox khởi tạo payment_url và hoãn gửi email tới khi PAID")
    void testVNPayCardCheckoutInitiatesUrlAndDefersEmail() {
        CheckoutRequest req = validCodRequest(false, null);
        req.setPaymentMethod(PaymentMethod.CARD);
        req.setPaymentChannel(PaymentChannel.VNBANK);

        when(orderRepository.findWithDetailsByIdempotencyKey("idem-key-12345678"))
                .thenReturn(Optional.empty());
        when(cartRepository.findByUserId("u-1")).thenReturn(Optional.of(cart));
        when(cartItemRepository.findSelectedWithProductByCartId("cart-1")).thenReturn(List.of(
                CartItem.builder().cart(cart).product(cpu).quantity(1).isSelected(true).build()
        ));
        when(cartCompatibilityService.evaluateProductQuantities(anyMap())).thenReturn(
                CartEvaluationResponseDTO.builder()
                        .compatibility(CompatibilityResult.builder().isCompatible(true).build())
                        .build()
        );
        when(productRepository.findAllActiveForUpdateOrderByIdAsc(List.of("p-cpu-1"))).thenReturn(List.of(cpu));
        when(orderRepository.saveAndFlush(any(Order.class))).thenAnswer(inv -> {
            Order o = inv.getArgument(0);
            o.prePersist();
            return o;
        });
        when(vnpayPaymentService.initiatePaymentForOrder(any(Order.class), eq(PaymentChannel.VNBANK), eq("127.0.0.1")))
                .thenReturn(VNPayPaymentInitDTO.builder()
                        .paymentUrl("https://sandbox.vnpaytest.vn/paymentv2/vpcpay.html?vnp_BankCode=VNBANK")
                        .build());

        CheckoutOutcome outcome = checkoutService.checkout("u-1", req, null, "127.0.0.1");

        assertEquals("VNPAY", outcome.order().getPaymentGateway());
        assertEquals("VNBANK", outcome.order().getPaymentChannel());
        assertTrue(outcome.order().getPaymentUrl().contains("vnp_BankCode=VNBANK"));
        verify(vnpayPaymentService).assertGatewayConfigured();
        verify(vnpayPaymentService).assertAmountInRange(5_250_000L);
        verify(eventPublisher, never()).publishEvent(any(OrderCreatedEvent.class));
    }

    @Test
    @DisplayName("TC-UC4-20 & TC-UC4-21: Chặn xung đột tương thích khi force_bypass=false và cho phép khi force_bypass=true")
    void testHiddenCompatibilityGateAndForceBypass() {
        when(orderRepository.findWithDetailsByIdempotencyKey("idem-key-12345678"))
                .thenReturn(Optional.empty());
        when(cartRepository.findByUserId("u-1")).thenReturn(Optional.of(cart));
        when(cartItemRepository.findSelectedWithProductByCartId("cart-1")).thenReturn(List.of(
                CartItem.builder().cart(cart).product(cpu).quantity(1).isSelected(true).build()
        ));

        CompatibilityResult conflict = CompatibilityResult.builder()
                .isCompatible(false)
                .errors(List.of(ViolationDetail.builder()
                        .ruleId("r-socket-01")
                        .severity(RuleSeverity.ERROR)
                        .message("CPU LGA1700 xung đột Mainboard AM5")
                        .build()))
                .build();
        when(cartCompatibilityService.evaluateProductQuantities(anyMap())).thenReturn(
                CartEvaluationResponseDTO.builder().compatibility(conflict).build()
        );

        BusinessException ex = assertThrows(BusinessException.class,
                () -> checkoutService.checkout("u-1", validCodRequest(false, null), null, "127.0.0.1"));
        assertEquals(ErrorCode.ORDER_COMPATIBILITY_CONFLICT.getCode(), ex.getErrorCode());
        verify(productRepository, never()).findAllActiveForUpdateOrderByIdAsc(anyCollection());

        when(productRepository.findAllActiveForUpdateOrderByIdAsc(List.of("p-cpu-1"))).thenReturn(List.of(cpu));
        when(orderRepository.saveAndFlush(any(Order.class))).thenAnswer(inv -> {
            Order o = inv.getArgument(0);
            o.prePersist();
            return o;
        });

        CheckoutOutcome bypassed = checkoutService.checkout("u-1", validCodRequest(true, null), null, "127.0.0.1");
        assertTrue(bypassed.order().isCompatibilityBypassed());
    }

    @Test
    @DisplayName("TC-UC4-22 & TC-UC4-23 & TC-UC4-24: Thiếu kho, voucher hết lượt rollback sạch, và Idempotency Replay trả 200")
    void testStockShortageVoucherFailureAndIdempotencyReplay() {
        // 1. Out of stock on RAM -> throws 409 PROD_OUT_OF_STOCK before deducting CPU
        Product emptyRam = Product.builder()
                .productId("p-ram-1").name("RAM Empty").category(ram.getCategory()).price(3_200_000).stockQuantity(0).isActive(true).build();
        when(orderRepository.findWithDetailsByIdempotencyKey("idem-key-12345678"))
                .thenReturn(Optional.empty());
        when(cartRepository.findByUserId("u-1")).thenReturn(Optional.of(cart));
        when(cartItemRepository.findSelectedWithProductByCartId("cart-1")).thenReturn(List.of(
                CartItem.builder().cart(cart).product(cpu).quantity(1).isSelected(true).build(),
                CartItem.builder().cart(cart).product(emptyRam).quantity(1).isSelected(true).build()
        ));
        when(cartCompatibilityService.evaluateProductQuantities(anyMap())).thenReturn(
                CartEvaluationResponseDTO.builder()
                        .compatibility(CompatibilityResult.builder().isCompatible(true).build())
                        .build()
        );
        when(productRepository.findAllActiveForUpdateOrderByIdAsc(List.of("p-cpu-1", "p-ram-1")))
                .thenReturn(List.of(cpu, emptyRam));

        BusinessException stockEx = assertThrows(BusinessException.class,
                () -> checkoutService.checkout("u-1", validCodRequest(false, null), null, "127.0.0.1"));
        assertEquals(ErrorCode.PROD_OUT_OF_STOCK.getCode(), stockEx.getErrorCode());
        assertEquals(5, cpu.getStockQuantity());

        // 2. Idempotency replay
        Order existing = Order.builder()
                .orderId("o-existing")
                .orderCode("SPC-20261129-EXISTING")
                .userId("u-1")
                .status(OrderStatus.PENDING)
                .paymentMethod(PaymentMethod.COD)
                .paymentStatus(PaymentStatus.UNPAID)
                .totalAmount(5_250_000L)
                .build();
        when(orderRepository.findWithDetailsByIdempotencyKey("idem-key-12345678"))
                .thenReturn(Optional.of(existing));

        CheckoutOutcome replay = checkoutService.checkout("u-1", validCodRequest(false, null), null, "127.0.0.1");
        assertTrue(replay.idempotentReplay());
        assertEquals("o-existing", replay.order().getOrderId());
    }

    @Test
    @DisplayName("TC-UC9-02b: Guest Checkout kèm voucher_code bị chặn 401 AUTH_REQUIRED_FOR_VOUCHER")
    void testGuestCheckoutRejectsVoucher() {
        CheckoutRequest req = validCodRequest(false, "SMARTAI500");
        req.setItems(List.of(new CheckoutItemInput("p-cpu-1", 1)));

        BusinessException ex = assertThrows(BusinessException.class,
                () -> checkoutService.checkout(null, req, null, "127.0.0.1"));
        assertEquals(ErrorCode.AUTH_REQUIRED_FOR_VOUCHER.getCode(), ex.getErrorCode());
        verify(orderRepository, never()).saveAndFlush(any());
    }

    @Test
    @DisplayName("TC-UC9-04 & TC-UC9-05: Guest Checkout lưu user_id=NULL, hash SHA-256, points_earned=0 và Idempotency replay toàn cục")
    void testGuestCheckoutAndIdempotentReplay() {
        CheckoutRequest req = validCodRequest(false, null);
        req.setIdempotencyKey("guest-idem-key-1234");
        req.setItems(List.of(new CheckoutItemInput("p-cpu-1", 1)));

        when(orderRepository.findWithDetailsByIdempotencyKey("guest-idem-key-1234"))
                .thenReturn(Optional.empty());
        when(cartCompatibilityService.evaluateProductQuantities(anyMap())).thenReturn(
                CartEvaluationResponseDTO.builder()
                        .compatibility(CompatibilityResult.builder().isCompatible(true).build())
                        .build()
        );
        when(productRepository.findAllActiveForUpdateOrderByIdAsc(List.of("p-cpu-1")))
                .thenReturn(List.of(cpu));

        List<Order> savedOrders = new ArrayList<>();
        when(orderRepository.saveAndFlush(any(Order.class))).thenAnswer(inv -> {
            Order o = inv.getArgument(0);
            o.prePersist();
            savedOrders.add(o);
            return o;
        });

        CheckoutOutcome first = checkoutService.checkout(null, req, null, "127.0.0.1");
        assertFalse(first.idempotentReplay());
        assertEquals(0L, first.order().getPointsEarned());
        assertNotNull(first.order().getGuestAccessToken());
        assertEquals(1, savedOrders.size());
        Order persisted = savedOrders.get(0);
        assertNull(persisted.getUserId());
        assertEquals(64, persisted.getGuestAccessTokenHash().length());
        assertTrue(currentUserResolver.verifyGuestToken(
                first.order().getGuestAccessToken(), persisted.getGuestAccessTokenHash()
        ));
        verify(cartItemRepository, never()).deleteByCartIdAndIsSelectedTrue(anyString());
        assertEquals(4, cpu.getStockQuantity());

        // Replay with same idempotency_key does not deduct stock again or re-expose token
        when(orderRepository.findWithDetailsByIdempotencyKey("guest-idem-key-1234"))
                .thenReturn(Optional.of(persisted));
        CheckoutOutcome replay = checkoutService.checkout(null, req, null, "127.0.0.1");
        assertTrue(replay.idempotentReplay());
        assertNull(replay.order().getGuestAccessToken());
        assertEquals(4, cpu.getStockQuantity());
    }

    @Test
    @DisplayName("TC-UC4-25 (Simulated Concurrency): 10 luồng tranh mua 3 sản phẩm không oversell & không deadlock")
    void testConcurrentCheckoutOversellingAndDeadlockFreedom() throws Exception {
        Product hotGpu = Product.builder()
                .productId("p-gpu-hot")
                .name("RTX 4070 SUPER")
                .category(Category.builder().categoryCode("GPU").categoryName("GPU").build())
                .price(18_000_000)
                .stockQuantity(3)
                .isActive(true)
                .build();
        ReentrantLock rowLock = new ReentrantLock();

        when(orderRepository.findWithDetailsByIdempotencyKey(anyString()))
                .thenReturn(Optional.empty());
        when(cartRepository.findByUserId(anyString())).thenReturn(Optional.of(cart));
        when(cartItemRepository.findSelectedWithProductByCartId("cart-1")).thenReturn(List.of(
                CartItem.builder().cart(cart).product(hotGpu).quantity(1).isSelected(true).build()
        ));
        when(cartCompatibilityService.evaluateProductQuantities(anyMap())).thenReturn(
                CartEvaluationResponseDTO.builder()
                        .compatibility(CompatibilityResult.builder().isCompatible(true).build())
                        .build()
        );
        when(productRepository.findAllActiveForUpdateOrderByIdAsc(List.of("p-gpu-hot"))).thenAnswer(inv -> {
            rowLock.lock();
            return List.of(hotGpu);
        });
        when(transactionManager.getTransaction(any(TransactionDefinition.class))).thenAnswer(inv -> new SimpleTransactionStatus());
        doAnswer(inv -> {
            if (rowLock.isHeldByCurrentThread()) rowLock.unlock();
            return null;
        }).when(transactionManager).commit(any());
        doAnswer(inv -> {
            if (rowLock.isHeldByCurrentThread()) rowLock.unlock();
            return null;
        }).when(transactionManager).rollback(any());
        when(orderRepository.saveAndFlush(any(Order.class))).thenAnswer(inv -> {
            Order o = inv.getArgument(0);
            o.prePersist();
            return o;
        });

        int threads = 10;
        ExecutorService pool = Executors.newFixedThreadPool(threads);
        CountDownLatch ready = new CountDownLatch(threads);
        CountDownLatch go = new CountDownLatch(1);
        AtomicInteger successCount = new AtomicInteger(0);
        AtomicInteger outOfStockCount = new AtomicInteger(0);

        List<Future<?>> futures = new ArrayList<>();
        for (int i = 0; i < threads; i++) {
            final int idx = i;
            futures.add(pool.submit(() -> {
                ready.countDown();
                go.await(5, TimeUnit.SECONDS);
                CheckoutRequest req = validCodRequest(false, null);
                req.setIdempotencyKey("concurrent-key-" + idx);
                try {
                    checkoutService.checkout("u-" + idx, req, null, "127.0.0.1");
                    successCount.incrementAndGet();
                } catch (BusinessException ex) {
                    if (ErrorCode.PROD_OUT_OF_STOCK.getCode().equals(ex.getErrorCode())) {
                        outOfStockCount.incrementAndGet();
                    } else {
                        throw ex;
                    }
                }
                return null;
            }));
        }

        assertTrue(ready.await(5, TimeUnit.SECONDS));
        go.countDown();
        for (Future<?> f : futures) {
            f.get(10, TimeUnit.SECONDS);
        }
        pool.shutdown();

        assertEquals(3, successCount.get());
        assertEquals(7, outOfStockCount.get());
        assertEquals(0, hotGpu.getStockQuantity());
    }
}
