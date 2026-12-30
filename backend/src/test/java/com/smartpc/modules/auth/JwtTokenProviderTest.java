package com.smartpc.modules.auth;

import com.smartpc.modules.auth.entity.AuthProvider;
import com.smartpc.modules.auth.entity.User;
import com.smartpc.modules.auth.entity.UserRole;
import com.smartpc.security.JwtAuthenticationFilter;
import com.smartpc.security.JwtTokenProvider;
import com.smartpc.security.UserDetailsServiceImpl;
import com.smartpc.security.UserPrincipal;
import jakarta.servlet.FilterChain;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.core.context.SecurityContextHolder;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class JwtTokenProviderTest {

    @Mock
    private UserDetailsServiceImpl userDetailsService;

    @Mock
    private FilterChain filterChain;

    @AfterEach
    void tearDown() {
        SecurityContextHolder.clearContext();
    }

    private static final String TEST_JWT_SECRET = "test-only-jwt-secret-key-must-be-at-least-32-bytes-long";

    @Test
    @DisplayName("TC-AUTH-11a: Sinh và xác thực JWT Access Token, trích xuất chính xác userId và role")
    void testGenerateAndValidateAccessToken() {
        JwtTokenProvider provider = new JwtTokenProvider(TEST_JWT_SECRET, 3600000L);

        User admin = User.builder()
                .userId("u-admin-1")
                .name("Admin SmartPC")
                .email("admin@smartpc.vn")
                .role(UserRole.ADMIN)
                .authProvider(AuthProvider.LOCAL)
                .isActive(true)
                .build();

        String token = provider.generateAccessToken(admin);
        assertTrue(provider.validateToken(token));
        assertEquals("u-admin-1", provider.getUserIdFromToken(token));
        assertEquals("admin@smartpc.vn", provider.getEmailFromToken(token));
        assertEquals("ADMIN", provider.getRoleFromToken(token));
        assertFalse(provider.validateToken(token + "tampered"));
    }

    @Test
    @DisplayName("TC-AUTH-11b: JwtAuthenticationFilter từ chối cấp SecurityContext nếu tài khoản đã bị khóa (is_active = false)")
    void testFilterRejectsBannedUserToken() throws Exception {
        JwtTokenProvider provider = new JwtTokenProvider(TEST_JWT_SECRET, 3600000L);
        JwtAuthenticationFilter filter = new JwtAuthenticationFilter(provider, userDetailsService);

        User bannedUser = User.builder()
                .userId("u-banned-1")
                .name("Banned User")
                .email("banned@smartpc.vn")
                .role(UserRole.USER)
                .authProvider(AuthProvider.LOCAL)
                .isActive(false)
                .build();

        String token = provider.generateAccessToken(bannedUser);
        when(userDetailsService.loadUserById("u-banned-1")).thenReturn(new UserPrincipal(bannedUser));

        MockHttpServletRequest request = new MockHttpServletRequest();
        request.addHeader("Authorization", "Bearer " + token);
        MockHttpServletResponse response = new MockHttpServletResponse();

        filter.doFilter(request, response, filterChain);

        assertNull(SecurityContextHolder.getContext().getAuthentication(),
                "Tài khoản bị khóa không được phép có SecurityContext");
        verify(filterChain).doFilter(request, response);
    }

    @Test
    @DisplayName("TC-AUTH-39: JwtTokenProvider từ chối khóa null, rỗng, khoảng trắng hoặc ngắn hơn 32 byte")
    void testRejectsMissingBlankOrShortSecret() {
        assertThrows(IllegalStateException.class, () -> new JwtTokenProvider(null, 3600000L));
        assertThrows(IllegalStateException.class, () -> new JwtTokenProvider("", 3600000L));
        assertThrows(IllegalStateException.class, () -> new JwtTokenProvider("   ", 3600000L));
        assertThrows(IllegalStateException.class, () -> new JwtTokenProvider("a".repeat(31), 3600000L));
        assertDoesNotThrow(() -> new JwtTokenProvider("a".repeat(32), 3600000L));
    }
}
