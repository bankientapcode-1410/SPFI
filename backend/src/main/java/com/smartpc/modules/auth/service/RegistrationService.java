package com.smartpc.modules.auth.service;

import com.smartpc.common.exception.BusinessException;
import com.smartpc.common.exception.ErrorCode;
import com.smartpc.modules.auth.dto.request.RegisterRequest;
import com.smartpc.modules.auth.dto.request.ResendRegistrationOtpRequest;
import com.smartpc.modules.auth.dto.request.VerifyRegistrationRequest;
import com.smartpc.modules.auth.dto.response.AuthResponse;
import com.smartpc.modules.auth.dto.response.RegistrationPendingResponse;
import com.smartpc.modules.auth.entity.AuthProvider;
import com.smartpc.modules.auth.entity.PendingRegistration;
import com.smartpc.modules.auth.entity.User;
import com.smartpc.modules.auth.entity.UserRole;
import com.smartpc.modules.auth.repository.PendingRegistrationRepository;
import com.smartpc.modules.auth.repository.UserRepository;
import com.smartpc.security.JwtTokenProvider;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.interceptor.TransactionAspectSupport;

import java.security.SecureRandom;
import java.time.Duration;
import java.time.LocalDateTime;
import java.time.temporal.ChronoUnit;

/** Đăng ký hai bước: giữ tạm thông tin và gửi OTP, chỉ tạo tài khoản khi OTP đúng. */
@Slf4j
@Service
@RequiredArgsConstructor
public class RegistrationService {

    private static final SecureRandom SECURE_RANDOM = new SecureRandom();
    private static final int MAX_OTP_ATTEMPTS = 5;

    private final PendingRegistrationRepository pendingRegistrationRepository;
    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;
    private final JwtTokenProvider jwtTokenProvider;
    private final AuthEmailService authEmailService;
    private final AuthService authService;

    @Value("${smartpc.auth.register-otp.expiration-minutes:5}")
    private int otpExpirationMinutes = 5;

    @Value("${smartpc.auth.register-otp.resend-cooldown-seconds:60}")
    private int resendCooldownSeconds = 60;

    @Value("${smartpc.auth.register-otp.retention-hours:24}")
    private int retentionHours = 24;

    @Transactional
    public RegistrationPendingResponse startRegistration(RegisterRequest request) {
        String email = request.getEmail().trim().toLowerCase();
        if (!request.getPassword().equals(request.getConfirmPassword())) {
            throw new BusinessException(ErrorCode.AUTH_PASSWORD_CONFIRM_MISMATCH);
        }
        if (userRepository.existsByEmailIgnoreCase(email)) {
            throw new BusinessException(ErrorCode.AUTH_EMAIL_ALREADY_EXISTS);
        }
        LocalDateTime now = currentTime();
        pendingRegistrationRepository.findTopByEmailOrderByLastSentAtDesc(email)
                .ifPresent(latest -> assertCooldownPassed(latest, now));

        // Mỗi lần đăng ký là một bản ghi riêng: ghi đè theo email sẽ cho phép người khác
        // cài mật khẩu của họ vào yêu cầu mà chủ email sắp xác thực.
        PendingRegistration pending = PendingRegistration.builder()
                .name(request.getName().trim())
                .email(email)
                .passwordHash(passwordEncoder.encode(request.getPassword()))
                .phone(trimToNull(request.getPhone()))
                .address(trimToNull(request.getAddress()))
                .build();
        return issueOtp(pending, now);
    }

    @Transactional
    public RegistrationPendingResponse resendOtp(ResendRegistrationOtpRequest request) {
        PendingRegistration pending = findForUpdate(request.getRegistrationId());
        LocalDateTime now = currentTime();
        assertCooldownPassed(pending, now);
        return issueOtp(pending, now);
    }

    @Transactional(noRollbackFor = BusinessException.class)
    public AuthResponse verify(VerifyRegistrationRequest request) {
        PendingRegistration pending = findForUpdate(request.getRegistrationId());
        LocalDateTime now = LocalDateTime.now();

        if (pending.getAttemptCount() >= MAX_OTP_ATTEMPTS || !pending.getOtpExpiresAt().isAfter(now)) {
            throw new BusinessException(ErrorCode.AUTH_REGISTER_OTP_EXPIRED);
        }

        if (!jwtTokenProvider.hashToken(request.getOtpCode()).equals(pending.getOtpCodeHash())) {
            int attempts = pending.getAttemptCount() + 1;
            pending.setAttemptCount(attempts);
            pendingRegistrationRepository.save(pending);
            int remaining = MAX_OTP_ATTEMPTS - attempts;
            if (remaining <= 0) {
                throw new BusinessException(
                        ErrorCode.AUTH_REGISTER_OTP_EXPIRED,
                        "Bạn đã nhập sai " + MAX_OTP_ATTEMPTS + " lần. Vui lòng gửi lại mã mới"
                );
            }
            throw new BusinessException(
                    ErrorCode.AUTH_REGISTER_OTP_INVALID,
                    "Mã OTP không chính xác. Bạn còn " + remaining + " lần thử"
            );
        }

        String email = pending.getEmail();
        if (userRepository.existsByEmailIgnoreCase(email)) {
            pendingRegistrationRepository.deleteByEmail(email);
            throw new BusinessException(ErrorCode.AUTH_EMAIL_ALREADY_EXISTS);
        }

        User user = createUser(pending, now);
        pendingRegistrationRepository.deleteByEmail(email);
        return authService.issueTokens(user, false);
    }

    /** Xóa thông tin cá nhân của những lượt đăng ký bỏ dở. */
    @Scheduled(fixedDelayString = "${smartpc.auth.register-otp.purge-interval-ms:3600000}")
    @Transactional
    public int purgeStaleRegistrations() {
        int deleted = pendingRegistrationRepository.deleteByLastSentAtBefore(
                LocalDateTime.now().minusHours(retentionHours)
        );
        if (deleted > 0) {
            log.info("Đã xóa {} lượt đăng ký chưa xác thực quá {} giờ", deleted, retentionHours);
        }
        return deleted;
    }

    // Gửi email ngay trong transaction: gửi lỗi thì rollback, mã cũ (nếu có) vẫn dùng được
    // và người dùng không vướng khoảng chờ.
    private RegistrationPendingResponse issueOtp(PendingRegistration pending, LocalDateTime now) {
        String otp = String.format("%06d", SECURE_RANDOM.nextInt(1_000_000));
        pending.setOtpCodeHash(jwtTokenProvider.hashToken(otp));
        pending.setOtpExpiresAt(now.plusMinutes(otpExpirationMinutes));
        pending.setAttemptCount(0);
        pending.setLastSentAt(now);
        PendingRegistration saved = pendingRegistrationRepository.saveAndFlush(pending);

        authEmailService.sendRegistrationOtpEmail(saved.getEmail(), saved.getName(), otp, otpExpirationMinutes);

        return RegistrationPendingResponse.builder()
                .registrationId(saved.getRegistrationId())
                .email(saved.getEmail())
                .expiresInSeconds(otpExpirationMinutes * 60L)
                .resendAfterSeconds(resendCooldownSeconds)
                .build();
    }

    private User createUser(PendingRegistration pending, LocalDateTime now) {
        User user = User.builder()
                .name(pending.getName())
                .email(pending.getEmail())
                .passwordHash(pending.getPasswordHash())
                .phone(pending.getPhone())
                .address(pending.getAddress())
                .role(UserRole.USER)
                .authProvider(AuthProvider.LOCAL)
                .isActive(true)
                .failedLoginAttempts(0)
                .lastLoginAt(now)
                .build();
        try {
            return userRepository.saveAndFlush(user);
        } catch (DataIntegrityViolationException ex) {
            // Email vừa được tạo tài khoản ở yêu cầu khác. Transaction đã hỏng nên phải tự đánh dấu
            // rollback, nếu không noRollbackFor sẽ cố commit và trả lỗi 500.
            TransactionAspectSupport.currentTransactionStatus().setRollbackOnly();
            throw new BusinessException(ErrorCode.AUTH_EMAIL_ALREADY_EXISTS);
        }
    }

    private PendingRegistration findForUpdate(String registrationId) {
        return pendingRegistrationRepository.findByIdForUpdate(registrationId.trim())
                .orElseThrow(() -> new BusinessException(ErrorCode.AUTH_REGISTRATION_NOT_FOUND));
    }

    private void assertCooldownPassed(PendingRegistration pending, LocalDateTime now) {
        long remaining = resendCooldownSeconds - Duration.between(pending.getLastSentAt(), now).getSeconds();
        if (remaining > 0) {
            throw new BusinessException(
                    ErrorCode.AUTH_OTP_RESEND_TOO_SOON,
                    "Mã vừa được gửi tới email này. Vui lòng đợi " + remaining + " giây để yêu cầu mã mới"
            );
        }
    }

    // Cột TIMESTAMP chỉ giữ tới giây và MySQL làm tròn lên, nên cắt phần lẻ trước khi lưu và so sánh.
    private static LocalDateTime currentTime() {
        return LocalDateTime.now().truncatedTo(ChronoUnit.SECONDS);
    }

    private static String trimToNull(String val) {
        if (val == null) return null;
        String trimmed = val.trim();
        return trimmed.isEmpty() ? null : trimmed;
    }
}
