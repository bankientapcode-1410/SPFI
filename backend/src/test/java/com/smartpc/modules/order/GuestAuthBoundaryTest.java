package com.smartpc.modules.order;

import com.smartpc.common.exception.GlobalExceptionHandler;
import com.smartpc.config.SecurityConfig;
import com.smartpc.modules.cart.controller.CartController;
import com.smartpc.modules.cart.controller.VoucherController;
import com.smartpc.modules.cart.dto.response.CartEvaluationResponseDTO;
import com.smartpc.modules.cart.service.CartCompatibilityService;
import com.smartpc.modules.cart.service.CartService;
import com.smartpc.modules.cart.service.VoucherService;
import com.smartpc.modules.cart.support.CurrentUserResolver;
import com.smartpc.modules.order.controller.OrderController;
import com.smartpc.modules.order.dto.response.OrderResponseDTO;
import com.smartpc.modules.order.model.OrderStatus;
import com.smartpc.modules.order.model.PaymentMethod;
import com.smartpc.modules.order.model.PaymentStatus;
import com.smartpc.modules.order.service.OrderCheckoutService;
import com.smartpc.modules.order.service.OrderCheckoutService.CheckoutOutcome;
import com.smartpc.modules.order.service.OrderQueryService;
import com.smartpc.modules.product.controller.ProductController;
import com.smartpc.modules.product.service.ProductService;
import com.smartpc.modules.ruleengine.dto.CompatibilityResult;
import com.smartpc.security.JwtAuthenticationFilter;
import com.smartpc.security.JwtTokenProvider;
import com.smartpc.security.UserDetailsServiceImpl;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import java.util.List;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(controllers = {
        ProductController.class,
        CartController.class,
        VoucherController.class,
        OrderController.class
})
@Import({
        SecurityConfig.class,
        JwtAuthenticationFilter.class,
        JwtTokenProvider.class,
        GlobalExceptionHandler.class,
        CurrentUserResolver.class
})
@TestPropertySource(properties = "smartpc.jwt.secret=test-only-jwt-secret-key-must-be-at-least-32-bytes-long")
class GuestAuthBoundaryTest {

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean
    private UserDetailsServiceImpl userDetailsService;

    @MockitoBean
    private ProductService productService;

    @MockitoBean
    private CartService cartService;

    @MockitoBean
    private CartCompatibilityService cartCompatibilityService;

    @MockitoBean
    private VoucherService voucherService;

    @MockitoBean
    private OrderCheckoutService orderCheckoutService;

    @MockitoBean
    private OrderQueryService orderQueryService;

    @Test
    @DisplayName("TC-UC9-01: Guest (không JWT) truy cập được GET /products, POST /cart/evaluate, POST /orders/checkout; bị chặn 401 ở GET /cart & GET /orders/my")
    void testGuestPermitAllAndProtectedEndpoints() throws Exception {
        when(cartCompatibilityService.evaluateSelectedCartItems(isNull(), any(), isNull()))
                .thenReturn(CartEvaluationResponseDTO.builder()
                        .compatibility(CompatibilityResult.builder().isCompatible(true).build())
                        .hasHardwareItems(true)
                        .build());

        when(orderCheckoutService.checkout(isNull(), any(), any(), any()))
                .thenReturn(new CheckoutOutcome(OrderResponseDTO.builder()
                        .orderId("ord-guest-1")
                        .orderCode("SPC-20261223-TEST")
                        .status(OrderStatus.PENDING)
                        .paymentMethod(PaymentMethod.COD)
                        .paymentStatus(PaymentStatus.UNPAID)
                        .pointsEarned(0L)
                        .guestAccessToken("guest-token-abc")
                        .build(), false));

        // 1. Public cart evaluate (stateless) -> 200 OK
        mockMvc.perform(post("/api/v1/cart/evaluate")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"items\":[{\"product_id\":\"p-cpu-1\",\"quantity\":1}]}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true));

        // 2. Public guest checkout -> 201 Created
        mockMvc.perform(post("/api/v1/orders/checkout")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "recipient_name": "Tran Van Khach",
                                  "phone": "0988111222",
                                  "recipient_email": "guest@example.com",
                                  "shipping_address": "123 Cau Giay, Ha Noi",
                                  "shipping_method": "SMARTSPEED_2H",
                                  "payment_method": "COD",
                                  "idempotency_key": "guest-idem-12345678",
                                  "items": [{"product_id": "p-cpu-1", "quantity": 1}]
                                }
                                """))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.order_id").value("ord-guest-1"))
                .andExpect(jsonPath("$.data.guest_access_token").value("guest-token-abc"))
                .andExpect(jsonPath("$.data.points_earned").value(0));

        // 3. Protected DB cart GET -> 401 UNAUTHORIZED
        mockMvc.perform(get("/api/v1/cart"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.error_code").value("UNAUTHORIZED"));

        // 4. Protected GET /orders/my -> 401 UNAUTHORIZED (must not match GET /orders/* permitAll)
        mockMvc.perform(get("/api/v1/orders/my"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.error_code").value("UNAUTHORIZED"));
    }

    @Test
    @DisplayName("TC-UC9-02: Guest gọi POST /api/v1/vouchers/preview bị chặn 401 AUTH_REQUIRED_FOR_VOUCHER")
    void testGuestVoucherPreviewBlocked() throws Exception {
        mockMvc.perform(post("/api/v1/vouchers/preview")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"voucher_code\":\"SMARTAI500\",\"subtotal_amount\":6000000}"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.error_code").value("AUTH_REQUIRED_FOR_VOUCHER"));
    }
}
