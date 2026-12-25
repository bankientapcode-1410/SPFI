package com.smartpc.modules.auth;

import com.smartpc.common.exception.BusinessException;
import com.smartpc.common.exception.ErrorCode;
import com.smartpc.modules.auth.dto.request.RegisterRequest;
import com.smartpc.modules.auth.dto.request.ResendRegistrationOtpRequest;
import com.smartpc.modules.auth.dto.request.VerifyRegistrationRequest;
import com.smartpc.modules.auth.dto.response.AuthResponse;
import com.smartpc.modules.auth.dto.response.RegistrationPendingResponse;
import com.smartpc.modules.auth.entity.PendingRegistration;
import com.smartpc.modules.auth.entity.User;
import com.smartpc.modules.auth.entity.UserRole;
import com.smartpc.modules.auth.repository.PendingRegistrationRepository;
import com.smartpc.modules.auth.repository.UserRepository;
import com.smartpc.modules.auth.service.AuthEmailService;
import com.smartpc.modules.auth.service.AuthService;
import com.smartpc.modules.auth.service.RegistrationService;
import com.smartpc.security.JwtTokenProvider;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.MockedStatic;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.transaction.TransactionStatus;
import org.springframework.transaction.interceptor.TransactionAspectSupport;

import java.time.LocalDateTime;
import java.util.HashMap;
import java.util.Map;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class RegistrationServiceTest {

    private static final String EMAIL = "mock.user@gmail.com";

    @Mock
    private PendingRegistrationRepository pendingRepository;
    @Mock
    private UserRepository userRepository;
    @Mock
    private AuthEmailService authEmailService;
    @Mock
    private AuthService authService;

    private final PasswordEncoder passwordEncoder = new BCryptPasswordEncoder(4);
    private final JwtTokenProvider jwtTokenProvider = new JwtTokenProvider(
            "9a7b6c5d4e3f2a1b0c9d8e7f6a5b4c3d2e1f0a9b8c7d6e5f4a3b2c1d0e9f8a7b",
            3600000L
    );
    private final Map<String, PendingRegistration> store = new HashMap<>();
    private RegistrationService service;

    @BeforeEach
    void setUp() {
        service = new RegistrationService(
                pendingRepository, userRepository, passwordEncoder, jwtTokenProvider, authEmailService, authService);
        lenient().when(pendingRepository.saveAndFlush(any())).thenAnswer(inv -> {
            PendingRegistration p = inv.getArgument(0);
            p.prePersist();
            store.put(p.getRegistrationId(), p);
            return p;
        });
        lenient().when(pendingRepository.findByIdForUpdate(anyString()))
                .thenAnswer(inv -> Optional.ofNullable(store.get(inv.<String>getArgument(0))));
        lenient().when(userRepository.saveAndFlush(any(User.class))).thenAnswer(inv -> inv.getArgument(0));
    }

    @Test
    @DisplayName("TC-AUTH-14: Đăng ký hợp lệ chỉ lưu tạm và gửi OTP, chưa tạo tài khoản")
    void startStoresPendingOnly() {
        RegistrationPendingResponse res = service.startRegistration(request("  Mock.User@Gmail.com "));

        PendingRegistration pending = store.get(res.getRegistrationId());
        String otp = lastOtp(1);
        assertTrue(otp.matches("\\d{6}"));
        assertEquals(EMAIL, pending.getEmail());
        assertEquals(jwtTokenProvider.hashToken(otp), pending.getOtpCodeHash());
        assertTrue(passwordEncoder.matches("Password@123", pending.getPasswordHash()));
        assertEquals(300, res.getExpiresInSeconds());
        assertEquals(60, res.getResendAfterSeconds());
        verify(userRepository, never()).saveAndFlush(any());
        verifyNoInteractions(authService);
    }

    @Test
    @DisplayName("TC-AUTH-15: Email đã có tài khoản bị chặn và không gửi email")
    void startRejectsExistingEmail() {
        when(userRepository.existsByEmailIgnoreCase(EMAIL)).thenReturn(true);

        assertFails(ErrorCode.AUTH_EMAIL_ALREADY_EXISTS, () -> service.startRegistration(request(EMAIL)));
        verifyNoInteractions(authEmailService);
    }

    @Test
    @DisplayName("TC-AUTH-16: Đăng ký lại cùng email trong 60 giây bị từ chối, sau 60 giây thì được")
    void startEnforcesCooldown() {
        PendingRegistration first = start();
        when(pendingRepository.findTopByEmailOrderByLastSentAtDesc(EMAIL)).thenReturn(Optional.of(first));

        BusinessException ex = assertFails(
                ErrorCode.AUTH_OTP_RESEND_TOO_SOON, () -> service.startRegistration(request(EMAIL)));
        assertTrue(ex.getMessage().matches(".*đợi \\d+ giây.*"), ex.getMessage());

        first.setLastSentAt(LocalDateTime.now().minusSeconds(61));
        assertDoesNotThrow(() -> service.startRegistration(request(EMAIL)));
    }

    @Test
    @DisplayName("TC-AUTH-17: OTP đúng thì tạo tài khoản, xóa bản ghi tạm và cấp token")
    void verifyCreatesUser() {
        PendingRegistration pending = start();
        AuthResponse tokens = AuthResponse.builder().accessToken("tok").build();
        when(authService.issueTokens(any(User.class), eq(false))).thenReturn(tokens);

        assertSame(tokens, service.verify(verifyRequest(pending, lastOtp(1))));

        ArgumentCaptor<User> saved = ArgumentCaptor.forClass(User.class);
        verify(userRepository).saveAndFlush(saved.capture());
        assertEquals(EMAIL, saved.getValue().getEmail());
        assertEquals("Nguyễn Văn Mới", saved.getValue().getName());
        assertEquals("0909123456", saved.getValue().getPhone());
        assertEquals(UserRole.USER, saved.getValue().getRole());
        assertTrue(passwordEncoder.matches("Password@123", saved.getValue().getPasswordHash()));
        verify(pendingRepository).deleteByEmail(EMAIL);
    }

    @Test
    @DisplayName("TC-AUTH-17: Email vừa được tạo tài khoản ở nơi khác thì báo trùng email")
    void verifyRejectsEmailTakenMeanwhile() {
        PendingRegistration pending = start();
        String otp = lastOtp(1);
        when(userRepository.existsByEmailIgnoreCase(EMAIL)).thenReturn(true);
        assertFails(ErrorCode.AUTH_EMAIL_ALREADY_EXISTS, () -> service.verify(verifyRequest(pending, otp)));

        when(userRepository.existsByEmailIgnoreCase(EMAIL)).thenReturn(false);
        when(userRepository.saveAndFlush(any(User.class))).thenThrow(new DataIntegrityViolationException("dup"));
        TransactionStatus status = mock(TransactionStatus.class);
        try (MockedStatic<TransactionAspectSupport> tx = mockStatic(TransactionAspectSupport.class)) {
            tx.when(TransactionAspectSupport::currentTransactionStatus).thenReturn(status);
            assertFails(ErrorCode.AUTH_EMAIL_ALREADY_EXISTS, () -> service.verify(verifyRequest(pending, otp)));
        }
        verify(status).setRollbackOnly();
        verifyNoInteractions(authService);
    }

    @Test
    @DisplayName("TC-AUTH-18: Sai 5 lần thì mã bị vô hiệu, nhập đúng sau đó vẫn bị từ chối")
    void verifyLimitsAttempts() {
        PendingRegistration pending = start();
        String otp = lastOtp(1);
        String wrong = otp.equals("000000") ? "000001" : "000000";

        for (int remaining = 4; remaining >= 1; remaining--) {
            BusinessException ex = assertFails(
                    ErrorCode.AUTH_REGISTER_OTP_INVALID, () -> service.verify(verifyRequest(pending, wrong)));
            assertTrue(ex.getMessage().contains("còn " + remaining + " lần"), ex.getMessage());
        }
        assertFails(ErrorCode.AUTH_REGISTER_OTP_EXPIRED, () -> service.verify(verifyRequest(pending, wrong)));
        assertFails(ErrorCode.AUTH_REGISTER_OTP_EXPIRED, () -> service.verify(verifyRequest(pending, otp)));
        verify(userRepository, never()).saveAndFlush(any());
    }

    @Test
    @DisplayName("TC-AUTH-19: OTP quá 5 phút bị từ chối")
    void verifyRejectsExpiredOtp() {
        PendingRegistration pending = start();
        assertEquals(pending.getLastSentAt().plusMinutes(5), pending.getOtpExpiresAt());
        pending.setOtpExpiresAt(LocalDateTime.now().minusSeconds(1));

        assertFails(ErrorCode.AUTH_REGISTER_OTP_EXPIRED, () -> service.verify(verifyRequest(pending, lastOtp(1))));
    }

    @Test
    @DisplayName("TC-AUTH-20: Gửi lại mã thay mã cũ, đặt lại số lần sai và giữ khoảng chờ 60 giây")
    void resendReplacesOtp() {
        PendingRegistration pending = start();
        ResendRegistrationOtpRequest resend = new ResendRegistrationOtpRequest(pending.getRegistrationId());
        assertFails(ErrorCode.AUTH_OTP_RESEND_TOO_SOON, () -> service.resendOtp(resend));

        String oldHash = pending.getOtpCodeHash();
        pending.setAttemptCount(5);
        pending.setOtpExpiresAt(LocalDateTime.now().minusMinutes(1));
        pending.setLastSentAt(LocalDateTime.now().minusSeconds(61));
        service.resendOtp(resend);

        assertEquals(0, pending.getAttemptCount());
        assertEquals(jwtTokenProvider.hashToken(lastOtp(2)), pending.getOtpCodeHash());
        assertNotNull(oldHash);
        assertTrue(pending.getOtpExpiresAt().isAfter(LocalDateTime.now().plusMinutes(4)));
        assertFails(ErrorCode.AUTH_REGISTRATION_NOT_FOUND,
                () -> service.resendOtp(new ResendRegistrationOtpRequest("unknown")));
    }

    @Test
    @DisplayName("TC-AUTH-21: Mã của lần đăng ký này không dùng được cho lần đăng ký khác cùng email")
    void otpIsBoundToRegistration() {
        PendingRegistration victim = start();
        String victimOtp = lastOtp(1);
        PendingRegistration attacker = start();
        // Bảo đảm hai mã khác nhau dù ngẫu nhiên có thể trùng.
        attacker.setOtpCodeHash(jwtTokenProvider.hashToken(victimOtp.equals("123456") ? "654321" : "123456"));

        assertNotEquals(victim.getRegistrationId(), attacker.getRegistrationId());
        assertFails(ErrorCode.AUTH_REGISTER_OTP_INVALID, () -> service.verify(verifyRequest(attacker, victimOtp)));
    }

    @Test
    @DisplayName("TC-AUTH-22: Gửi email lỗi thì đăng ký thất bại với HTTP 500, không phải 502-504")
    void startPropagatesMailFailure() {
        doThrow(new BusinessException(ErrorCode.AUTH_OTP_SEND_FAILED))
                .when(authEmailService).sendRegistrationOtpEmail(anyString(), anyString(), anyString(), eq(5));

        BusinessException ex = assertFails(
                ErrorCode.AUTH_OTP_SEND_FAILED, () -> service.startRegistration(request(EMAIL)));
        assertEquals(500, ex.getHttpStatus().value());
    }

    private PendingRegistration start() {
        return store.get(service.startRegistration(request(EMAIL)).getRegistrationId());
    }

    private String lastOtp(int sentCount) {
        ArgumentCaptor<String> otp = ArgumentCaptor.forClass(String.class);
        verify(authEmailService, times(sentCount)).sendRegistrationOtpEmail(eq(EMAIL), anyString(), otp.capture(), eq(5));
        return otp.getValue();
    }

    private static BusinessException assertFails(ErrorCode expected, org.junit.jupiter.api.function.Executable call) {
        BusinessException ex = assertThrows(BusinessException.class, call);
        assertEquals(expected.getCode(), ex.getErrorCode());
        return ex;
    }

    private static VerifyRegistrationRequest verifyRequest(PendingRegistration pending, String otp) {
        return new VerifyRegistrationRequest(pending.getRegistrationId(), otp);
    }

    private static RegisterRequest request(String email) {
        return RegisterRequest.builder()
                .name("Nguyễn Văn Mới")
                .email(email)
                .password("Password@123")
                .confirmPassword("Password@123")
                .phone("0909123456")
                .build();
    }
}
