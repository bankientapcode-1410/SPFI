package com.smartpc.modules.auth.service;

import com.smartpc.common.exception.BusinessException;
import com.smartpc.common.exception.ErrorCode;
import com.smartpc.modules.auth.dto.request.*;
import com.smartpc.modules.auth.dto.response.AuthResponse;
import com.smartpc.modules.auth.dto.response.ForgotPasswordResponse;
import com.smartpc.modules.auth.dto.response.UserProfileDTO;
import com.smartpc.modules.auth.entity.*;
import com.smartpc.modules.auth.repository.PasswordResetTokenRepository;
import com.smartpc.modules.auth.repository.RefreshTokenRepository;
import com.smartpc.modules.auth.repository.UserRepository;
import com.smartpc.security.JwtTokenProvider;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

import java.security.SecureRandom;
import java.time.Duration;
import java.time.LocalDateTime;
import java.time.temporal.ChronoUnit;
import java.util.Optional;

@Service
public class AuthService {

    private static final SecureRandom SECURE_RANDOM = new SecureRandom();
    private static final int MAX_OTP_ATTEMPTS = 5;

    private final UserRepository userRepository;
    private final RefreshTokenRepository refreshTokenRepository;
    private final PasswordResetTokenRepository passwordResetTokenRepository;
    private final PasswordEncoder passwordEncoder;
    private final JwtTokenProvider jwtTokenProvider;
    private final AuthEmailService authEmailService;

    @Value("${smartpc.auth.max-failed-attempts:5}")
    private int maxFailedAttempts = 5;

    @Value("${smartpc.auth.lock-duration-minutes:15}")
    private int lockDurationMinutes = 15;

    @Value("${smartpc.auth.otp-expiration-minutes:15}")
    private int otpExpirationMinutes = 15;

    @Value("${smartpc.auth.otp-resend-cooldown-seconds:60}")
    private int otpResendCooldownSeconds = 60;

    @Value("${smartpc.jwt.refresh-expiration-ms:86400000}")
    private long refreshExpirationMs = 86_400_000L;

    @Value("${smartpc.jwt.remember-me-expiration-ms:2592000000}")
    private long rememberMeExpirationMs = 2_592_000_000L;

    @Value("${smartpc.auth.expose-dev-otp:false}")
    private boolean exposeDevOtp = false;

    public AuthService(
            UserRepository userRepository,
            RefreshTokenRepository refreshTokenRepository,
            PasswordResetTokenRepository passwordResetTokenRepository,
            PasswordEncoder passwordEncoder,
            JwtTokenProvider jwtTokenProvider,
            AuthEmailService authEmailService
    ) {
        this.userRepository = userRepository;
        this.refreshTokenRepository = refreshTokenRepository;
        this.passwordResetTokenRepository = passwordResetTokenRepository;
        this.passwordEncoder = passwordEncoder;
        this.jwtTokenProvider = jwtTokenProvider;
        this.authEmailService = authEmailService;
    }

    @Transactional(noRollbackFor = BusinessException.class)
    public AuthResponse login(LoginRequest request) {
        User user = findByEmailForUpdate(request.getEmail())
                .orElseThrow(() -> new BusinessException(ErrorCode.AUTH_INVALID_CREDENTIALS));

        if (!Boolean.TRUE.equals(user.getIsActive())) {
            throw new BusinessException(ErrorCode.AUTH_ACCOUNT_BANNED);
        }

        LocalDateTime now = LocalDateTime.now();
        if (user.isCurrentlyTempLocked(now)) {
            long minutesLeft = Math.max(1L, ChronoUnit.MINUTES.between(now, user.getLockedUntil()) + 1);
            throw new BusinessException(
                    ErrorCode.AUTH_ACCOUNT_TEMP_LOCKED,
                    "Tài khoản tạm thời bị khóa do đăng nhập sai quá 5 lần. Vui lòng thử lại sau khoảng " + minutesLeft + " phút."
            );
        }

        // Nếu thời gian khóa tạm cũ đã qua, reset bộ đếm trước khi kiểm tra lần này
        if (user.getLockedUntil() != null) {
            user.setLockedUntil(null);
            user.setFailedLoginAttempts(0);
        }

        if (user.getPasswordHash() == null || !passwordEncoder.matches(request.getPassword(), user.getPasswordHash())) {
            int attempts = (user.getFailedLoginAttempts() != null ? user.getFailedLoginAttempts() : 0) + 1;
            user.setFailedLoginAttempts(attempts);

            if (attempts >= maxFailedAttempts) {
                user.setLockedUntil(now.plusMinutes(lockDurationMinutes));
                userRepository.save(user);
                authEmailService.sendAccountTempLockedEmail(user.getEmail(), user.getName(), lockDurationMinutes);
                throw new BusinessException(
                        ErrorCode.AUTH_ACCOUNT_TEMP_LOCKED,
                        "Bạn đã nhập sai mật khẩu " + maxFailedAttempts + " lần liên tiếp. Tài khoản tạm khóa " + lockDurationMinutes + " phút và đã gửi email cảnh báo."
                );
            }

            userRepository.save(user);
            throw new BusinessException(ErrorCode.AUTH_INVALID_CREDENTIALS);
        }

        user.setFailedLoginAttempts(0);
        user.setLockedUntil(null);
        user.setLastLoginAt(now);
        User saved = userRepository.save(user);

        boolean rememberMe = Boolean.TRUE.equals(request.getRememberMe());
        return issueTokens(saved, rememberMe);
    }

    @Transactional(noRollbackFor = BusinessException.class)
    public AuthResponse refreshToken(RefreshTokenRequest request) {
        String tokenHash = jwtTokenProvider.hashToken(request.getRefreshToken().trim());
        RefreshToken existing = refreshTokenRepository.findByTokenHash(tokenHash)
                .orElseThrow(() -> new BusinessException(ErrorCode.AUTH_REFRESH_TOKEN_REVOKED));

        if (Boolean.TRUE.equals(existing.getRevoked()) || existing.getExpiresAt().isBefore(LocalDateTime.now())) {
            throw new BusinessException(ErrorCode.AUTH_REFRESH_TOKEN_REVOKED);
        }

        User user = existing.getUser();
        if (!Boolean.TRUE.equals(user.getIsActive())) {
            refreshTokenRepository.revokeAllActiveTokensByUserId(user.getUserId());
            throw new BusinessException(ErrorCode.AUTH_ACCOUNT_BANNED);
        }

        // Refresh Token Rotation: thu hồi token cũ và cấp token mới
        existing.setRevoked(true);
        refreshTokenRepository.save(existing);

        return issueTokens(user, Boolean.TRUE.equals(existing.getRememberMe()));
    }

    @Transactional
    public void logout(LogoutRequest request, String currentUserId) {
        if (request != null && Boolean.TRUE.equals(request.getLogoutAll()) && currentUserId != null) {
            refreshTokenRepository.revokeAllActiveTokensByUserId(currentUserId);
            return;
        }
        if (request != null && request.getRefreshToken() != null && !request.getRefreshToken().isBlank()) {
            String hash = jwtTokenProvider.hashToken(request.getRefreshToken().trim());
            refreshTokenRepository.findByTokenHash(hash).ifPresent(rt -> {
                rt.setRevoked(true);
                refreshTokenRepository.save(rt);
            });
        } else if (currentUserId != null) {
            refreshTokenRepository.revokeAllActiveTokensByUserId(currentUserId);
        }
    }

    // READ_COMMITTED: sau khi chờ khóa tài khoản phải đọc được mã mới nhất vừa commit.
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public ForgotPasswordResponse forgotPassword(ForgotPasswordRequest request) {
        User user = findByEmailForUpdate(request.getEmail())
                .orElseThrow(() -> new BusinessException(ErrorCode.USER_NOT_FOUND, "Không tìm thấy tài khoản với email này"));

        if (!Boolean.TRUE.equals(user.getIsActive())) {
            throw new BusinessException(ErrorCode.AUTH_ACCOUNT_BANNED);
        }

        // MySQL làm tròn TIMESTAMP tới giây, nên cắt phần lẻ trước khi lưu và so sánh.
        LocalDateTime now = LocalDateTime.now().truncatedTo(ChronoUnit.SECONDS);
        passwordResetTokenRepository.findTopByUser_UserIdOrderByCreatedAtDesc(user.getUserId())
                .ifPresent(latest -> assertOtpCooldownPassed(latest.getCreatedAt(), now, otpResendCooldownSeconds));

        passwordResetTokenRepository.invalidateActiveTokensByUserId(user.getUserId());

        String otp = String.format("%06d", SECURE_RANDOM.nextInt(1_000_000));
        PasswordResetToken resetToken = PasswordResetToken.builder()
                .user(user)
                .otpCodeHash(jwtTokenProvider.hashToken(otp))
                .expiresAt(now.plusMinutes(otpExpirationMinutes))
                .used(false)
                .attemptCount(0)
                .createdAt(now)
                .build();
        passwordResetTokenRepository.saveAndFlush(resetToken);

        // Gửi trong transaction: gửi lỗi thì rollback, mã cũ vẫn dùng được và không vướng khoảng chờ.
        authEmailService.sendForgotPasswordOtpEmail(user.getEmail(), user.getName(), otp, otpExpirationMinutes);

        return ForgotPasswordResponse.builder()
                .message("Mã OTP khôi phục mật khẩu đã được gửi tới email " + user.getEmail())
                .expiresInMinutes(otpExpirationMinutes)
                .devOtpPreview(exposeDevOtp ? otp : null)
                .build();
    }

    // Khóa dòng tài khoản để các yêu cầu song song được xử lý lần lượt, không vượt được giới hạn số lần nhập sai.
    // Chỉ tra mã tài khoản trước khi khóa: nếu nạp User trước, Hibernate vẫn trả bản cũ sau khi chờ khóa.
    private Optional<User> findByEmailForUpdate(String email) {
        return userRepository.findIdByEmail(email.trim().toLowerCase()).flatMap(userRepository::findByIdForUpdate);
    }

    static void assertOtpCooldownPassed(LocalDateTime lastSentAt, LocalDateTime now, int cooldownSeconds) {
        long remaining = cooldownSeconds - Duration.between(lastSentAt, now).getSeconds();
        if (remaining > 0) {
            throw new BusinessException(
                    ErrorCode.AUTH_OTP_RESEND_TOO_SOON,
                    "Mã vừa được gửi tới email này. Vui lòng đợi " + remaining + " giây để yêu cầu mã mới"
            );
        }
    }

    @Transactional(isolation = Isolation.READ_COMMITTED, noRollbackFor = BusinessException.class)
    public void resetPassword(ResetPasswordRequest request) {
        if (!request.getNewPassword().equals(request.getConfirmPassword())) {
            throw new BusinessException(ErrorCode.AUTH_PASSWORD_CONFIRM_MISMATCH);
        }

        User user = findByEmailForUpdate(request.getEmail())
                .orElseThrow(() -> new BusinessException(ErrorCode.USER_NOT_FOUND, "Không tìm thấy tài khoản với email này"));

        PasswordResetToken token = passwordResetTokenRepository
                .findTopByUser_UserIdAndUsedFalseOrderByCreatedAtDesc(user.getUserId())
                .orElseThrow(() -> new BusinessException(ErrorCode.AUTH_RESET_OTP_INVALID));

        if (token.getExpiresAt().isBefore(LocalDateTime.now()) || token.getAttemptCount() >= MAX_OTP_ATTEMPTS) {
            token.setUsed(true);
            passwordResetTokenRepository.save(token);
            throw new BusinessException(ErrorCode.AUTH_RESET_OTP_INVALID);
        }

        String incomingHash = jwtTokenProvider.hashToken(request.getOtpCode().trim());
        if (!incomingHash.equals(token.getOtpCodeHash())) {
            token.setAttemptCount(token.getAttemptCount() + 1);
            if (token.getAttemptCount() >= MAX_OTP_ATTEMPTS) {
                token.setUsed(true);
            }
            passwordResetTokenRepository.save(token);
            throw new BusinessException(ErrorCode.AUTH_RESET_OTP_INVALID);
        }

        token.setUsed(true);
        passwordResetTokenRepository.save(token);

        user.setPasswordHash(passwordEncoder.encode(request.getNewPassword()));
        user.setFailedLoginAttempts(0);
        user.setLockedUntil(null);
        userRepository.save(user);

        // Thu hồi toàn bộ refresh token cũ để buộc đăng nhập lại bằng mật khẩu mới
        refreshTokenRepository.revokeAllActiveTokensByUserId(user.getUserId());
    }

    @Transactional(readOnly = true)
    public UserProfileDTO getCurrentUserProfile(String userId) {
        User user = userRepository.findById(userId)
                .orElseThrow(() -> new BusinessException(ErrorCode.USER_NOT_FOUND));
        return UserProfileDTO.fromEntity(user);
    }

    @Transactional
    public AuthResponse issueTokens(User user, boolean rememberMe) {
        String accessToken = jwtTokenProvider.generateAccessToken(user);
        String rawRefreshToken = jwtTokenProvider.generateOpaqueRefreshToken();
        long refreshDurationMs = rememberMe ? rememberMeExpirationMs : refreshExpirationMs;

        RefreshToken refreshEntity = RefreshToken.builder()
                .user(user)
                .tokenHash(jwtTokenProvider.hashToken(rawRefreshToken))
                .rememberMe(rememberMe)
                .expiresAt(LocalDateTime.now().plusNanos(refreshDurationMs * 1_000_000L))
                .revoked(false)
                .build();
        refreshTokenRepository.save(refreshEntity);

        String redirectTo = user.getRole() == UserRole.ADMIN ? "/admin/dashboard" : "/";

        return AuthResponse.builder()
                .accessToken(accessToken)
                .refreshToken(rawRefreshToken)
                .tokenType("Bearer")
                .expiresIn(jwtTokenProvider.getAccessExpirationSeconds())
                .redirectTo(redirectTo)
                .user(UserProfileDTO.fromEntity(user))
                .build();
    }
}
