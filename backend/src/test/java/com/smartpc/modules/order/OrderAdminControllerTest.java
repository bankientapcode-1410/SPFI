package com.smartpc.modules.order;

import com.smartpc.common.exception.GlobalExceptionHandler;
import com.smartpc.common.response.PageResponse;
import com.smartpc.config.SecurityConfig;
import com.smartpc.modules.auth.entity.User;
import com.smartpc.modules.auth.entity.UserRole;
import com.smartpc.modules.order.controller.OrderAdminController;
import com.smartpc.modules.order.dto.response.AdminOrderSummaryDTO;
import com.smartpc.modules.order.dto.response.AdminOrderDetailDTO;
import com.smartpc.modules.order.model.OrderActor;
import com.smartpc.modules.order.service.OrderAdminQueryService;
import com.smartpc.modules.order.service.OrderAdminWorkflowService;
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

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(controllers = OrderAdminController.class)
@Import({SecurityConfig.class, JwtAuthenticationFilter.class, JwtTokenProvider.class, GlobalExceptionHandler.class})
@TestPropertySource(properties = "smartpc.jwt.secret=test-only-jwt-secret-key-must-be-at-least-32-bytes-long")
class OrderAdminControllerTest {

    private static final String BASE = "/api/v1/admin/orders";

    @Autowired
    private MockMvc mockMvc;
    @Autowired
    private JwtTokenProvider jwtTokenProvider;
    @MockitoBean
    private OrderAdminQueryService queryService;
    @MockitoBean
    private OrderAdminWorkflowService workflowService;
    @MockitoBean
    private UserDetailsServiceImpl userDetailsService;

    @Test
    @DisplayName("TC-UC7-31a: Endpoint đọc trả 401 khi thiếu token, 403 với USER, 200 với ADMIN")
    void protectsReadEndpoints() throws Exception {
        for (String path : List.of(BASE, BASE + "/stats", BASE + "/o-1")) {
            mockMvc.perform(get(path)).andExpect(status().isUnauthorized())
                    .andExpect(jsonPath("$.error_code").value("UNAUTHORIZED"));
            mockMvc.perform(as(UserRole.USER, get(path))).andExpect(status().isForbidden())
                    .andExpect(jsonPath("$.error_code").value("FORBIDDEN"));
        }
        verifyNoInteractions(queryService);

        when(queryService.getOrders(any(), anyInt(), anyInt()))
                .thenReturn(PageResponse.<AdminOrderSummaryDTO>builder().build());
        mockMvc.perform(as(UserRole.ADMIN, get(BASE).param("status", "PENDING"))).andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true));
    }

    @Test
    @DisplayName("TC-UC7-31b: Ghi chú quá dài trả VALIDATION_ERROR, trạng thái lạ trả BAD_REQUEST")
    void rejectsInvalidInput() throws Exception {
        mockMvc.perform(as(UserRole.ADMIN, patch(BASE + "/o-1/note")).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"admin_note\":\"" + "a".repeat(1001) + "\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error_code").value("VALIDATION_ERROR"))
                .andExpect(jsonPath("$.errors[0].field").value("adminNote"));
        mockMvc.perform(as(UserRole.ADMIN, get(BASE).param("status", "ABC"))).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error_code").value("BAD_REQUEST"));
        verifyNoInteractions(queryService);
    }

    @Test
    @DisplayName("TC-UC7-36a: Đổi trạng thái và hủy đơn chỉ dành cho ADMIN, người thực hiện lấy từ token")
    void protectsWriteEndpoints() throws Exception {
        String statusBody = "{\"status\":\"CONFIRMED\"}";
        String cancelBody = "{\"cancel_reason\":\"Hết hàng trong kho\"}";
        mockMvc.perform(json(patch(BASE + "/o-1/status"), statusBody)).andExpect(status().isUnauthorized());
        mockMvc.perform(json(post(BASE + "/o-1/cancel"), cancelBody)).andExpect(status().isUnauthorized());
        mockMvc.perform(as(UserRole.USER, json(patch(BASE + "/o-1/status"), statusBody))).andExpect(status().isForbidden());
        mockMvc.perform(as(UserRole.USER, json(post(BASE + "/o-1/cancel"), cancelBody))).andExpect(status().isForbidden());
        verifyNoInteractions(workflowService);

        when(workflowService.cancelOrder(any(), any(), any())).thenReturn(AdminOrderDetailDTO.builder().build());
        mockMvc.perform(as(UserRole.ADMIN, json(post(BASE + "/o-1/cancel"), cancelBody))).andExpect(status().isOk());
        verify(workflowService).cancelOrder("o-1", "Hết hàng trong kho", OrderActor.admin("u-ADMIN", "ADMIN"));
        mockMvc.perform(as(UserRole.ADMIN, json(patch(BASE + "/o-1/status"), statusBody))).andExpect(status().isOk());
        verify(workflowService).updateOrderStatus(eq("o-1"), any(), eq(OrderActor.admin("u-ADMIN", "ADMIN")));
    }

    @Test
    @DisplayName("TC-UC7-36b: Trạng thái trống và vận đơn, ghi chú quá dài trả VALIDATION_ERROR đúng ô")
    void rejectsInvalidStatusRequest() throws Exception {
        for (String[] bad : new String[][]{
                {"{}", "status"},
                {"{\"status\":\"SHIPPING\",\"shipping_carrier\":\"" + "a".repeat(101) + "\"}", "shippingCarrier"},
                {"{\"status\":\"SHIPPING\",\"tracking_code\":\"" + "a".repeat(101) + "\"}", "trackingCode"},
                {"{\"status\":\"SHIPPING\",\"note\":\"" + "a".repeat(501) + "\"}", "note"}}) {
            mockMvc.perform(as(UserRole.ADMIN, json(patch(BASE + "/o-1/status"), bad[0])))
                    .andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.error_code").value("VALIDATION_ERROR"))
                    .andExpect(jsonPath("$.errors[0].field").value(bad[1]));
        }
        verifyNoInteractions(workflowService);
    }

    private static MockHttpServletRequestBuilder json(MockHttpServletRequestBuilder request, String body) {
        return request.contentType(MediaType.APPLICATION_JSON).content(body);
    }

    private MockHttpServletRequestBuilder as(UserRole role, MockHttpServletRequestBuilder request) {
        User user = User.builder().userId("u-" + role).name(role.name()).email(role + "@smartpc.vn")
                .role(role).isActive(true).build();
        when(userDetailsService.loadUserById(user.getUserId())).thenReturn(new UserPrincipal(user));
        return request.header("Authorization", "Bearer " + jwtTokenProvider.generateAccessToken(user));
    }
}
