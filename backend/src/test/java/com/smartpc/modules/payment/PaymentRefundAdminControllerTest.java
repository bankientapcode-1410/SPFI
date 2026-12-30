package com.smartpc.modules.payment;

import com.smartpc.common.exception.GlobalExceptionHandler;
import com.smartpc.config.SecurityConfig;
import com.smartpc.modules.auth.entity.User;
import com.smartpc.modules.auth.entity.UserRole;
import com.smartpc.modules.order.dto.response.AdminOrderDetailDTO;
import com.smartpc.modules.order.model.OrderActor;
import com.smartpc.modules.order.service.OrderAdminQueryService;
import com.smartpc.modules.payment.controller.PaymentRefundAdminController;
import com.smartpc.modules.payment.service.PaymentRefundService;
import com.smartpc.security.JwtAuthenticationFilter;
import com.smartpc.security.JwtTokenProvider;
import com.smartpc.security.UserDetailsServiceImpl;
import com.smartpc.security.UserPrincipal;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import java.util.List;

import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(controllers = PaymentRefundAdminController.class)
@Import({SecurityConfig.class, JwtAuthenticationFilter.class, JwtTokenProvider.class, GlobalExceptionHandler.class})
@TestPropertySource(properties = "smartpc.jwt.secret=test-only-jwt-secret-key-must-be-at-least-32-bytes-long")
class PaymentRefundAdminControllerTest {

    private static final String REFUND = "/api/v1/admin/orders/o-1/payment-transactions/t-1/refund";
    private static final String MANUAL = REFUND + "/manual";
    private static final OrderActor ADMIN = OrderActor.admin("u-ADMIN", "ADMIN");

    @Autowired
    private MockMvc mockMvc;
    @Autowired
    private JwtTokenProvider jwtTokenProvider;
    @MockitoBean
    private PaymentRefundService refundService;
    @MockitoBean
    private OrderAdminQueryService queryService;
    @MockitoBean
    private UserDetailsServiceImpl userDetailsService;

    @Test
    @DisplayName("TC-UC7-47a: Chỉ ADMIN được hoàn tiền; nội dung yêu cầu có thể bỏ trống")
    void protectsRefundEndpoints() throws Exception {
        for (String path : List.of(REFUND, MANUAL)) {
            mockMvc.perform(json(path, "{\"reference\":\"GD 123\"}")).andExpect(status().isUnauthorized());
            mockMvc.perform(as(UserRole.USER, json(path, "{\"reference\":\"GD 123\"}"))).andExpect(status().isForbidden());
        }
        verifyNoInteractions(refundService, queryService);

        when(queryService.getOrderDetail("o-1")).thenReturn(AdminOrderDetailDTO.builder().orderId("o-1").build());
        mockMvc.perform(as(UserRole.ADMIN, post(REFUND))).andExpect(status().isOk())
                .andExpect(jsonPath("$.data.order_id").value("o-1"));
        verify(refundService).requestRefund("o-1", "t-1", false, ADMIN);
        mockMvc.perform(as(UserRole.ADMIN, json(REFUND, "{\"acknowledge_unknown\":true}"))).andExpect(status().isOk());
        verify(refundService).requestRefund("o-1", "t-1", true, ADMIN);
        mockMvc.perform(as(UserRole.ADMIN, json(MANUAL, "{\"reference\":\"  GD 123  \"}"))).andExpect(status().isOk());
        verify(refundService).markManual("o-1", "t-1", "GD 123", ADMIN);
    }

    @Test
    @DisplayName("TC-UC7-47b: Mã giao dịch hoàn tiền thiếu, quá ngắn sau khi cắt khoảng trắng hoặc quá dài bị từ chối")
    void rejectsInvalidReference() throws Exception {
        for (String body : List.of("{}", "{\"reference\":\"  ab  \"}", "{\"reference\":\"" + "a".repeat(101) + "\"}")) {
            mockMvc.perform(as(UserRole.ADMIN, json(MANUAL, body))).andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.error_code").value("VALIDATION_ERROR"))
                    .andExpect(jsonPath("$.errors[0].field").value("reference"))
                    .andExpect(jsonPath("$.errors[0].message").value("Vui lòng nhập mã giao dịch hoàn tiền (từ 3 đến 100 ký tự)"));
        }
        verifyNoInteractions(refundService);
    }

    private static MockHttpServletRequestBuilder json(String path, String body) {
        return post(path).contentType(MediaType.APPLICATION_JSON).content(body);
    }

    private MockHttpServletRequestBuilder as(UserRole role, MockHttpServletRequestBuilder request) {
        User user = User.builder().userId("u-" + role).name(role.name()).email(role + "@smartpc.vn")
                .role(role).isActive(true).build();
        when(userDetailsService.loadUserById(user.getUserId())).thenReturn(new UserPrincipal(user));
        return request.header("Authorization", "Bearer " + jwtTokenProvider.generateAccessToken(user));
    }
}
