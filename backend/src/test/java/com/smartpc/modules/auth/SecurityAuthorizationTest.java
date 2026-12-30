package com.smartpc.modules.auth;

import com.smartpc.common.exception.GlobalExceptionHandler;
import com.smartpc.common.response.PageResponse;
import com.smartpc.config.SecurityConfig;
import com.smartpc.modules.auth.entity.User;
import com.smartpc.modules.auth.entity.UserRole;
import com.smartpc.modules.user.controller.UserAdminController;
import com.smartpc.modules.user.dto.response.AdminUserDTO;
import com.smartpc.modules.user.service.UserAdminService;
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

import java.util.Collections;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(controllers = UserAdminController.class)
@Import({SecurityConfig.class, JwtAuthenticationFilter.class, JwtTokenProvider.class, GlobalExceptionHandler.class})
@TestPropertySource(properties = "smartpc.jwt.secret=test-only-jwt-secret-key-must-be-at-least-32-bytes-long")
class SecurityAuthorizationTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private JwtTokenProvider jwtTokenProvider;

    @MockitoBean
    private UserAdminService userAdminService;

    @MockitoBean
    private UserDetailsServiceImpl userDetailsService;

    @Test
    @DisplayName("TC-AUTH-11c: /api/v1/admin/users trả 401 khi thiếu token, 403 với USER, 200 với ADMIN")
    void testAdminEndpointRbacProtection() throws Exception {
        // 1. Không có token -> 401 JSON
        mockMvc.perform(get("/api/v1/admin/users"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.error_code").value("UNAUTHORIZED"));

        // 2. Token ROLE_USER -> 403 FORBIDDEN
        User regularUser = User.builder()
                .userId("u-user-1")
                .name("Regular User")
                .email("user@smartpc.vn")
                .role(UserRole.USER)
                .isActive(true)
                .build();
        String userToken = jwtTokenProvider.generateAccessToken(regularUser);
        when(userDetailsService.loadUserById("u-user-1")).thenReturn(new UserPrincipal(regularUser));

        mockMvc.perform(get("/api/v1/admin/users").header("Authorization", "Bearer " + userToken))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.error_code").value("FORBIDDEN"));

        // 3. Token ROLE_ADMIN -> 200 OK
        User adminUser = User.builder()
                .userId("u-admin-1")
                .name("Admin")
                .email("admin@smartpc.vn")
                .role(UserRole.ADMIN)
                .isActive(true)
                .build();
        String adminToken = jwtTokenProvider.generateAccessToken(adminUser);
        when(userDetailsService.loadUserById("u-admin-1")).thenReturn(new UserPrincipal(adminUser));
        when(userAdminService.getUsers(any(), anyInt(), anyInt())).thenReturn(
                PageResponse.<AdminUserDTO>builder().content(Collections.emptyList()).build()
        );

        mockMvc.perform(get("/api/v1/admin/users").header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true));
    }

    @Test
    @DisplayName("TC-AUTH-40: POST /api/v1/auth/social không còn permitAll và trả 401 khi thiếu token")
    void testSocialEndpointRequiresAuth() throws Exception {
        mockMvc.perform(post("/api/v1/auth/social"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.error_code").value("UNAUTHORIZED"));
    }
}
