package com.smartpc.modules.auth.controller;

import com.smartpc.common.exception.BusinessException;
import com.smartpc.common.exception.ErrorCode;
import com.smartpc.common.response.ApiResponse;
import com.smartpc.modules.auth.dto.request.*;
import com.smartpc.modules.auth.dto.response.AuthResponse;
import com.smartpc.modules.auth.dto.response.ForgotPasswordResponse;
import com.smartpc.modules.auth.dto.response.RegistrationPendingResponse;
import com.smartpc.modules.auth.dto.response.UserProfileDTO;
import com.smartpc.modules.auth.service.AuthService;
import com.smartpc.modules.auth.service.RegistrationService;
import com.smartpc.security.UserPrincipal;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/auth")
@RequiredArgsConstructor
public class AuthController {

    private final AuthService authService;
    private final RegistrationService registrationService;

    @PostMapping("/register")
    public ResponseEntity<ApiResponse<RegistrationPendingResponse>> register(
            @Valid @RequestBody RegisterRequest request
    ) {
        RegistrationPendingResponse response = registrationService.startRegistration(request);
        return ResponseEntity.ok(ApiResponse.success(response, "Mã xác thực đã được gửi tới email của bạn"));
    }

    @PostMapping("/register/verify")
    public ResponseEntity<ApiResponse<AuthResponse>> verifyRegistration(
            @Valid @RequestBody VerifyRegistrationRequest request
    ) {
        AuthResponse response = registrationService.verify(request);
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(ApiResponse.created(response, "Đăng ký tài khoản thành công"));
    }

    @PostMapping("/register/resend")
    public ResponseEntity<ApiResponse<RegistrationPendingResponse>> resendRegistrationOtp(
            @Valid @RequestBody ResendRegistrationOtpRequest request
    ) {
        RegistrationPendingResponse response = registrationService.resendOtp(request);
        return ResponseEntity.ok(ApiResponse.success(response, "Mã xác thực mới đã được gửi tới email của bạn"));
    }

    @PostMapping("/login")
    public ResponseEntity<ApiResponse<AuthResponse>> login(@Valid @RequestBody LoginRequest request) {
        AuthResponse response = authService.login(request);
        return ResponseEntity.ok(ApiResponse.success(response, "Đăng nhập thành công"));
    }

    @PostMapping("/refresh")
    public ResponseEntity<ApiResponse<AuthResponse>> refresh(@Valid @RequestBody RefreshTokenRequest request) {
        AuthResponse response = authService.refreshToken(request);
        return ResponseEntity.ok(ApiResponse.success(response, "Làm mới phiên đăng nhập thành công"));
    }

    @PostMapping("/logout")
    public ResponseEntity<ApiResponse<Void>> logout(
            @RequestBody(required = false) LogoutRequest request,
            @AuthenticationPrincipal UserPrincipal principal
    ) {
        String userId = principal != null ? principal.getUserId() : null;
        authService.logout(request, userId);
        return ResponseEntity.ok(ApiResponse.success(null, "Đăng xuất thành công"));
    }

    @PostMapping("/forgot-password")
    public ResponseEntity<ApiResponse<ForgotPasswordResponse>> forgotPassword(
            @Valid @RequestBody ForgotPasswordRequest request
    ) {
        ForgotPasswordResponse response = authService.forgotPassword(request);
        return ResponseEntity.ok(ApiResponse.success(response, response.getMessage()));
    }

    @PostMapping("/reset-password")
    public ResponseEntity<ApiResponse<Void>> resetPassword(@Valid @RequestBody ResetPasswordRequest request) {
        authService.resetPassword(request);
        return ResponseEntity.ok(ApiResponse.success(null, "Đặt lại mật khẩu thành công. Vui lòng đăng nhập lại."));
    }

    @GetMapping("/me")
    public ResponseEntity<ApiResponse<UserProfileDTO>> getCurrentUser(
            @AuthenticationPrincipal UserPrincipal principal
    ) {
        if (principal == null) {
            throw new BusinessException(ErrorCode.UNAUTHORIZED);
        }
        UserProfileDTO profile = authService.getCurrentUserProfile(principal.getUserId());
        return ResponseEntity.ok(ApiResponse.success(profile, "Lấy thông tin tài khoản thành công"));
    }
}
