package com.smartpc.modules.auth;

import com.smartpc.common.exception.BusinessException;
import com.smartpc.common.exception.ErrorCode;
import com.smartpc.modules.auth.dto.request.*;
import com.smartpc.modules.auth.dto.response.AuthResponse;
import com.smartpc.modules.auth.dto.response.ForgotPasswordResponse;
import com.smartpc.modules.auth.entity.*;
import com.smartpc.modules.auth.repository.PasswordResetTokenRepository;
import com.smartpc.modules.auth.repository.RefreshTokenRepository;
import com.smartpc.modules.auth.repository.UserRepository;
import com.smartpc.modules.auth.service.AuthEmailService;
import com.smartpc.modules.auth.service.AuthService;
import com.smartpc.security.JwtTokenProvider;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.util.ReflectionTestUtils;

import java.time.LocalDateTime;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class AuthServiceTest {

    @Mock
    private UserRepository userRepository;

    @Mock
    private RefreshTokenRepository refreshTokenRepository;

    @Mock
    private PasswordResetTokenRepository passwordResetTokenRepository;

    @Mock
    private AuthEmailService authEmailService;

    private PasswordEncoder passwordEncoder;
    private JwtTokenProvider jwtTokenProvider;
    private AuthService authService;

    @BeforeEach
    void setUp() {
        passwordEncoder = new BCryptPasswordEncoder(4);
        jwtTokenProvider = new JwtTokenProvider(
                "9a7b6c5d4e3f2a1b0c9d8e7f6a5b4c3d2e1f0a9b8c7d6e5f4a3b2c1d0e9f8a7b",
                3600000L
        );
        authService = new AuthService(
                userRepository,
                refreshTokenRepository,
                passwordResetTokenRepository,
                passwordEncoder,
                jwtTokenProvider,
                authEmailService
        );
        ReflectionTestUtils.setField(authService, "exposeDevOtp", true);
    }

    @Test
    @DisplayName("TC-AUTH-03: Đăng nhập Admin thành công trả redirect_to = /admin/products và reset bộ đếm sai")
    void testLoginAdminSuccess() {
        User admin = User.builder()
                .userId("u-admin")
                .name("Admin")
                .email("admin@smartpc.vn")
                .passwordHash(passwordEncoder.encode("Admin@123"))
                .role(UserRole.ADMIN)
                .authProvider(AuthProvider.LOCAL)
                .isActive(true)
                .failedLoginAttempts(2)
                .build();

        stubLockedLookup(admin);
        when(userRepository.save(any(User.class))).thenAnswer(inv -> inv.getArgument(0));
        when(refreshTokenRepository.save(any(RefreshToken.class))).thenAnswer(inv -> inv.getArgument(0));

        AuthResponse res = authService.login(LoginRequest.builder()
                .email("admin@smartpc.vn")
                .password("Admin@123")
                .rememberMe(true)
                .build());

        assertEquals("/admin/products", res.getRedirectTo());
        assertEquals(0, admin.getFailedLoginAttempts());
        assertNull(admin.getLockedUntil());
    }

    @Test
    @DisplayName("TC-AUTH-04: Tài khoản bị Admin khóa (is_active = false) bị chặn đăng nhập (403)")
    void testLoginBannedUserBlocked() {
        User banned = User.builder()
                .userId("u-banned")
                .email("banned@smartpc.vn")
                .passwordHash(passwordEncoder.encode("User@123"))
                .role(UserRole.USER)
                .isActive(false)
                .build();

        stubLockedLookup(banned);

        BusinessException ex = assertThrows(BusinessException.class, () -> authService.login(
                LoginRequest.builder().email("banned@smartpc.vn").password("User@123").build()
        ));
        assertEquals(ErrorCode.AUTH_ACCOUNT_BANNED.getCode(), ex.getErrorCode());
    }

    @Test
    @DisplayName("TC-AUTH-05: Nhập sai mật khẩu 5 lần liên tiếp -> khóa tạm 15 phút và gửi email cảnh báo")
    void testLoginBruteForce5AttemptsLockout() {
        User user = User.builder()
                .userId("u-1")
                .name("User One")
                .email("user@smartpc.vn")
                .passwordHash(passwordEncoder.encode("Correct@123"))
                .role(UserRole.USER)
                .isActive(true)
                .failedLoginAttempts(0)
                .build();

        stubLockedLookup(user);
        when(userRepository.save(any(User.class))).thenAnswer(inv -> inv.getArgument(0));

        for (int i = 1; i <= 4; i++) {
            BusinessException ex = assertThrows(BusinessException.class, () -> authService.login(
                    LoginRequest.builder().email("user@smartpc.vn").password("WrongPwd").build()
            ));
            assertEquals(ErrorCode.AUTH_INVALID_CREDENTIALS.getCode(), ex.getErrorCode());
            assertEquals(i, user.getFailedLoginAttempts());
        }

        // Lần thứ 5 sai -> khóa 15 phút + gửi mail
        BusinessException lockEx = assertThrows(BusinessException.class, () -> authService.login(
                LoginRequest.builder().email("user@smartpc.vn").password("WrongPwd").build()
        ));
        assertEquals(ErrorCode.AUTH_ACCOUNT_TEMP_LOCKED.getCode(), lockEx.getErrorCode());
        assertNotNull(user.getLockedUntil());
        assertTrue(user.getLockedUntil().isAfter(LocalDateTime.now().plusMinutes(14)));
        verify(authEmailService, times(1)).sendAccountTempLockedEmail(eq("user@smartpc.vn"), eq("User One"), eq(15));

        // Lần thứ 6 dù nhập đúng mật khẩu vẫn bị khóa
        BusinessException blockedEx = assertThrows(BusinessException.class, () -> authService.login(
                LoginRequest.builder().email("user@smartpc.vn").password("Correct@123").build()
        ));
        assertEquals(ErrorCode.AUTH_ACCOUNT_TEMP_LOCKED.getCode(), blockedEx.getErrorCode());
    }

    @Test
    @DisplayName("TC-AUTH-07: Refresh Token Rotation thu hồi token cũ và từ chối tái sử dụng")
    void testRefreshTokenRotation() {
        User user = User.builder()
                .userId("u-1")
                .name("User")
                .email("user@smartpc.vn")
                .role(UserRole.USER)
                .isActive(true)
                .build();

        String rawOldToken = "old-refresh-token-value";
        RefreshToken existing = RefreshToken.builder()
                .tokenId("rt-1")
                .user(user)
                .tokenHash(jwtTokenProvider.hashToken(rawOldToken))
                .rememberMe(true)
                .expiresAt(LocalDateTime.now().plusDays(10))
                .revoked(false)
                .build();

        when(refreshTokenRepository.findByTokenHash(jwtTokenProvider.hashToken(rawOldToken)))
                .thenReturn(Optional.of(existing));
        when(refreshTokenRepository.save(any(RefreshToken.class))).thenAnswer(inv -> inv.getArgument(0));

        AuthResponse rotated = authService.refreshToken(new RefreshTokenRequest(rawOldToken));
        assertTrue(existing.getRevoked(), "Token cũ phải bị thu hồi");
        assertNotNull(rotated.getRefreshToken());
        assertNotEquals(rawOldToken, rotated.getRefreshToken());

        // Thử dùng lại token cũ đã revoked -> báo lỗi 401
        BusinessException replayEx = assertThrows(BusinessException.class,
                () -> authService.refreshToken(new RefreshTokenRequest(rawOldToken)));
        assertEquals(ErrorCode.AUTH_REFRESH_TOKEN_REVOKED.getCode(), replayEx.getErrorCode());
    }

    @Test
    @DisplayName("TC-AUTH-08: Quên mật khẩu & Đặt lại mật khẩu bằng OTP thành công, thu hồi token cũ")
    void testForgotAndResetPasswordWithOtp() {
        User user = User.builder()
                .userId("u-1")
                .name("User")
                .email("user@smartpc.vn")
                .role(UserRole.USER)
                .isActive(true)
                .failedLoginAttempts(5)
                .lockedUntil(LocalDateTime.now().plusMinutes(10))
                .build();

        stubLockedLookup(user);
        when(passwordResetTokenRepository.save(any(PasswordResetToken.class))).thenAnswer(inv -> inv.getArgument(0));

        ForgotPasswordResponse forgotRes = authService.forgotPassword(new ForgotPasswordRequest("user@smartpc.vn"));
        String otp = forgotRes.getDevOtpPreview();
        assertNotNull(otp);
        assertEquals(6, otp.length());
        verify(authEmailService).sendForgotPasswordOtpEmail(eq("user@smartpc.vn"), eq("User"), eq(otp), eq(15));

        PasswordResetToken storedOtp = PasswordResetToken.builder()
                .resetId("rst-1")
                .user(user)
                .otpCodeHash(jwtTokenProvider.hashToken(otp))
                .expiresAt(LocalDateTime.now().plusMinutes(15))
                .used(false)
                .attemptCount(0)
                .build();
        when(passwordResetTokenRepository.findTopByUser_UserIdAndUsedFalseOrderByCreatedAtDesc("u-1"))
                .thenReturn(Optional.of(storedOtp));

        authService.resetPassword(ResetPasswordRequest.builder()
                .email("user@smartpc.vn")
                .otpCode(otp)
                .newPassword("NewPass@123")
                .confirmPassword("NewPass@123")
                .build());

        assertTrue(storedOtp.getUsed());
        assertTrue(passwordEncoder.matches("NewPass@123", user.getPasswordHash()));
        assertEquals(0, user.getFailedLoginAttempts());
        assertNull(user.getLockedUntil());
        verify(refreshTokenRepository).revokeAllActiveTokensByUserId("u-1");
    }

    @Test
    @DisplayName("TC-AUTH-27: Xin lại mã trong 60 giây bị từ chối kể cả khi mã trước đã bị hủy, sau 60 giây thì được")
    void testForgotPasswordCooldown() {
        User user = stubActiveUser();
        PasswordResetToken latest = PasswordResetToken.builder()
                .user(user)
                .used(true)
                .attemptCount(5)
                .createdAt(LocalDateTime.now().minusSeconds(20))
                .build();
        when(passwordResetTokenRepository.findTopByUser_UserIdOrderByCreatedAtDesc("u-1"))
                .thenReturn(Optional.of(latest));
        ForgotPasswordRequest request = new ForgotPasswordRequest("user@smartpc.vn");

        BusinessException ex = assertThrows(BusinessException.class, () -> authService.forgotPassword(request));
        assertEquals(ErrorCode.AUTH_OTP_RESEND_TOO_SOON.getCode(), ex.getErrorCode());
        assertTrue(ex.getMessage().matches(".*đợi \\d+ giây.*"), ex.getMessage());
        verify(passwordResetTokenRepository, never()).invalidateActiveTokensByUserId(any());
        verify(passwordResetTokenRepository, never()).saveAndFlush(any());
        verifyNoInteractions(authEmailService);

        latest.setCreatedAt(LocalDateTime.now().minusSeconds(61));
        authService.forgotPassword(request);
        verify(passwordResetTokenRepository).invalidateActiveTokensByUserId("u-1");
        verify(authEmailService).sendForgotPasswordOtpEmail(eq("user@smartpc.vn"), eq("User"), any(), eq(15));
    }

    @Test
    @DisplayName("TC-AUTH-28: Gửi email OTP lỗi thì forgotPassword báo lỗi để transaction rollback")
    void testForgotPasswordSendFailure() {
        stubActiveUser();
        doThrow(new BusinessException(ErrorCode.AUTH_OTP_SEND_FAILED))
                .when(authEmailService).sendForgotPasswordOtpEmail(any(), any(), any(), anyInt());

        BusinessException ex = assertThrows(BusinessException.class,
                () -> authService.forgotPassword(new ForgotPasswordRequest("user@smartpc.vn")));
        assertEquals(ErrorCode.AUTH_OTP_SEND_FAILED.getCode(), ex.getErrorCode());
    }

    @Test
    @DisplayName("TC-AUTH-30: Mặc định không trả mã OTP trong response")
    void testForgotPasswordHidesOtpByDefault() {
        stubActiveUser();
        ReflectionTestUtils.setField(authService, "exposeDevOtp", false);

        assertNull(authService.forgotPassword(new ForgotPasswordRequest("user@smartpc.vn")).getDevOtpPreview());
    }

    private void stubLockedLookup(User user) {
        when(userRepository.findIdByEmail(user.getEmail())).thenReturn(Optional.of(user.getUserId()));
        when(userRepository.findByIdForUpdate(user.getUserId())).thenReturn(Optional.of(user));
    }

    private User stubActiveUser() {
        User user = User.builder()
                .userId("u-1")
                .name("User")
                .email("user@smartpc.vn")
                .role(UserRole.USER)
                .isActive(true)
                .build();
        stubLockedLookup(user);
        return user;
    }
}
