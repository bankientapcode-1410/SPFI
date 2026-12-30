package com.smartpc.modules.order;

import com.smartpc.common.exception.BusinessException;
import com.smartpc.common.exception.ErrorCode;
import com.smartpc.modules.cart.entity.Cart;
import com.smartpc.modules.cart.entity.CartItem;
import com.smartpc.modules.cart.repository.CartItemRepository;
import com.smartpc.modules.cart.repository.CartRepository;
import com.smartpc.modules.order.dto.request.CheckoutRequest;
import com.smartpc.modules.order.model.PaymentMethod;
import com.smartpc.modules.order.model.ShippingMethod;
import com.smartpc.modules.order.service.OrderCheckoutService;
import com.smartpc.modules.product.entity.Product;
import com.smartpc.modules.product.repository.ProductRepository;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.DisabledIf;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.testcontainers.DockerClientFactory;
import org.testcontainers.containers.MySQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicInteger;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

@SpringBootTest(properties = "smartpc.jwt.secret=test-only-jwt-secret-key-must-be-at-least-32-bytes-long")
@ActiveProfiles("dev")
@Testcontainers
@DisabledIf("isDockerUnavailable")
class CheckoutConcurrencyIT {

    static boolean isDockerUnavailable() {
        try {
            return !DockerClientFactory.instance().isDockerAvailable();
        } catch (Throwable t) {
            return true;
        }
    }

    @Container
    static final MySQLContainer<?> MYSQL = new MySQLContainer<>("mysql:8.0")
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
    }

    @Autowired
    private OrderCheckoutService checkoutService;

    @Autowired
    private ProductRepository productRepository;

    @Autowired
    private CartRepository cartRepository;

    @Autowired
    private CartItemRepository cartItemRepository;

    @Test
    @DisplayName("TC-UC4-25 (MySQL InnoDB Testcontainers): 10 luồng đồng thời mua 3 sản phẩm không oversell")
    void testRealMySqlConcurrentCheckoutZeroOverselling() throws Exception {
        String targetProductId = "e0000001-0000-0000-0000-000000000001";
        Product product = productRepository.findById(targetProductId).orElseThrow();
        product.setStockQuantity(3);
        productRepository.saveAndFlush(product);

        String demoUser = "u0000001-0000-0000-0000-000000000001";
        Cart cart = cartRepository.findByUserId(demoUser)
                .orElseGet(() -> cartRepository.save(Cart.builder().userId(demoUser).build()));
        cartItemRepository.saveAndFlush(CartItem.builder()
                .cart(cart)
                .product(product)
                .quantity(1)
                .isSelected(true)
                .build());

        int threads = 10;
        ExecutorService pool = Executors.newFixedThreadPool(threads);
        CountDownLatch ready = new CountDownLatch(threads);
        CountDownLatch start = new CountDownLatch(1);
        AtomicInteger successCount = new AtomicInteger(0);
        AtomicInteger outOfStockCount = new AtomicInteger(0);

        List<Future<?>> futures = new ArrayList<>();
        for (int i = 0; i < threads; i++) {
            final int idx = i;
            futures.add(pool.submit(() -> {
                ready.countDown();
                start.await(10, TimeUnit.SECONDS);
                CheckoutRequest req = CheckoutRequest.builder()
                        .recipientName("Test Concurrency " + idx)
                        .phone("0988123456")
                        .recipientEmail("concurrency@smartpc.vn")
                        .shippingAddress("Cầu Giấy, Hà Nội")
                        .shippingMethod(ShippingMethod.SMARTSPEED_2H)
                        .paymentMethod(PaymentMethod.COD)
                        .forceBypass(true)
                        .idempotencyKey("it-concurrent-" + idx)
                        .build();
                try {
                    checkoutService.checkout(demoUser, req, null, "127.0.0.1");
                    successCount.incrementAndGet();
                } catch (BusinessException ex) {
                    if (ErrorCode.PROD_OUT_OF_STOCK.getCode().equals(ex.getErrorCode())) {
                        outOfStockCount.incrementAndGet();
                    }
                }
                return null;
            }));
        }

        assertTrue(ready.await(10, TimeUnit.SECONDS));
        start.countDown();
        for (Future<?> f : futures) {
            f.get(20, TimeUnit.SECONDS);
        }
        pool.shutdown();

        Product reloaded = productRepository.findById(targetProductId).orElseThrow();
        assertEquals(0, reloaded.getStockQuantity());
        assertEquals(3, successCount.get());
        assertTrue(outOfStockCount.get() >= 1);
    }
}
