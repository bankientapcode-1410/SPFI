package com.smartpc.modules.dashboard;

import com.smartpc.common.exception.GlobalExceptionHandler;
import com.smartpc.config.SecurityConfig;
import com.smartpc.modules.auth.entity.User;
import com.smartpc.modules.auth.entity.UserRole;
import com.smartpc.modules.dashboard.controller.DashboardController;
import com.smartpc.modules.dashboard.model.DashboardPeriod;
import com.smartpc.modules.dashboard.service.DashboardReportService;
import com.smartpc.modules.dashboard.service.DashboardReportService.ReportFile;
import com.smartpc.modules.dashboard.service.DashboardService;
import com.smartpc.security.JwtAuthenticationFilter;
import com.smartpc.security.JwtTokenProvider;
import com.smartpc.security.UserDetailsServiceImpl;
import com.smartpc.security.UserPrincipal;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import java.util.List;

import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(controllers = DashboardController.class)
@Import({SecurityConfig.class, JwtAuthenticationFilter.class, JwtTokenProvider.class, GlobalExceptionHandler.class})
@TestPropertySource(properties = "smartpc.jwt.secret=test-only-jwt-secret-key-must-be-at-least-32-bytes-long")
class DashboardControllerTest {

    private static final String BASE = "/api/v1/admin/dashboard";

    @Autowired
    private MockMvc mockMvc;
    @Autowired
    private JwtTokenProvider jwtTokenProvider;
    @MockitoBean
    private DashboardService dashboardService;
    @MockitoBean
    private DashboardReportService reportService;
    @MockitoBean
    private UserDetailsServiceImpl userDetailsService;

    @Test
    @DisplayName("TC-UC8-12: 401 khi thiếu token, 403 với USER, 400 khi kỳ không hợp lệ")
    void protectsEndpoints() throws Exception {
        for (String path : List.of(BASE, BASE + "/export")) {
            mockMvc.perform(get(path)).andExpect(status().isUnauthorized())
                    .andExpect(jsonPath("$.error_code").value("UNAUTHORIZED"));
            mockMvc.perform(as(UserRole.USER, get(path))).andExpect(status().isForbidden())
                    .andExpect(jsonPath("$.error_code").value("FORBIDDEN"));
            mockMvc.perform(as(UserRole.ADMIN, get(path).param("period", "ABC"))).andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.error_code").value("BAD_REQUEST"));
        }
        verifyNoInteractions(dashboardService, reportService);
    }

    @Test
    @DisplayName("TC-UC8-12: Admin xem số liệu, mặc định tháng này, và tải được file Excel")
    void servesAdmin() throws Exception {
        mockMvc.perform(as(UserRole.ADMIN, get(BASE))).andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true));
        verify(dashboardService).getDashboard(DashboardPeriod.THIS_MONTH);

        when(reportService.buildWorkbook(DashboardPeriod.TODAY))
                .thenReturn(new ReportFile("Bao-cao-MTPC-2026-12-28_2026-12-28.xlsx", new byte[]{1, 2, 3}));
        mockMvc.perform(as(UserRole.ADMIN, get(BASE + "/export").param("period", "TODAY")))
                .andExpect(status().isOk())
                .andExpect(content().contentType("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"))
                .andExpect(header().string("Content-Disposition",
                        "attachment; filename=\"Bao-cao-MTPC-2026-12-28_2026-12-28.xlsx\""))
                .andExpect(header().string("Cache-Control", "no-store"))
                .andExpect(content().bytes(new byte[]{1, 2, 3}));
    }

    private MockHttpServletRequestBuilder as(UserRole role, MockHttpServletRequestBuilder request) {
        User user = User.builder().userId("u-" + role).name(role.name()).email(role + "@smartpc.vn")
                .role(role).isActive(true).build();
        when(userDetailsService.loadUserById(user.getUserId())).thenReturn(new UserPrincipal(user));
        return request.header("Authorization", "Bearer " + jwtTokenProvider.generateAccessToken(user));
    }
}
