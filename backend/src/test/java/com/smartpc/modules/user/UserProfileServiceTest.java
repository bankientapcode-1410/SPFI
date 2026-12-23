package com.smartpc.modules.user;

import com.smartpc.common.exception.BusinessException;
import com.smartpc.common.exception.ErrorCode;
import com.smartpc.modules.auth.dto.response.UserProfileDTO;
import com.smartpc.modules.auth.entity.AuthProvider;
import com.smartpc.modules.auth.entity.User;
import com.smartpc.modules.auth.entity.UserRole;
import com.smartpc.modules.auth.repository.RefreshTokenRepository;
import com.smartpc.modules.auth.repository.UserRepository;
import com.smartpc.modules.user.dto.request.ChangePasswordRequest;
import com.smartpc.modules.user.dto.request.UpdateProfileRequest;
import com.smartpc.modules.user.repository.UserOrderReadRepository;
import com.smartpc.modules.user.service.UserProfileService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;

import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class UserProfileServiceTest {

    @Mock
    private UserRepository userRepository;

    @Mock
    private RefreshTokenRepository refreshTokenRepository;

    @Mock
    private UserOrderReadRepository userOrderReadRepository;

    private PasswordEncoder passwordEncoder;
    private UserProfileService userProfileService;

    @BeforeEach
    void setUp() {
        passwordEncoder = new BCryptPasswordEncoder(4);
        userProfileService = new UserProfileService(
                userRepository,
                refreshTokenRepository,
                userOrderReadRepository,
                passwordEncoder
        );
    }

    @Test
    @DisplayName("TC-AUTH-10a: Cập nhật thông tin hồ sơ cá nhân thành công")
    void testUpdateMyProfile() {
        User user = User.builder()
                .userId("u-1")
                .name("Old Name")
                .email("user@smartpc.vn")
                .role(UserRole.USER)
                .authProvider(AuthProvider.LOCAL)
                .isActive(true)
                .build();

        when(userRepository.findById("u-1")).thenReturn(Optional.of(user));
        when(userRepository.save(any(User.class))).thenAnswer(inv -> inv.getArgument(0));

        UserProfileDTO updated = userProfileService.updateMyProfile("u-1", UpdateProfileRequest.builder()
                .name("Nguyễn Văn An")
                .phone("0901234567")
                .address("Hà Nội")
                .build());

        assertEquals("Nguyễn Văn An", updated.getName());
        assertEquals("0901234567", updated.getPhone());
        assertEquals("Hà Nội", updated.getAddress());
    }

    @Test
    @DisplayName("TC-AUTH-10b: Đổi mật khẩu kiểm tra mật khẩu hiện tại và thu hồi phiên cũ")
    void testChangeMyPassword() {
        User user = User.builder()
                .userId("u-1")
                .name("User")
                .email("user@smartpc.vn")
                .passwordHash(passwordEncoder.encode("OldPass@123"))
                .role(UserRole.USER)
                .isActive(true)
                .build();

        when(userRepository.findById("u-1")).thenReturn(Optional.of(user));
        when(userRepository.save(any(User.class))).thenAnswer(inv -> inv.getArgument(0));

        // Sai mật khẩu hiện tại -> báo lỗi
        BusinessException wrongEx = assertThrows(BusinessException.class, () ->
                userProfileService.changeMyPassword("u-1", ChangePasswordRequest.builder()
                        .currentPassword("WrongPass")
                        .newPassword("NewPass@123")
                        .confirmPassword("NewPass@123")
                        .build()));
        assertEquals(ErrorCode.AUTH_PASSWORD_MISMATCH.getCode(), wrongEx.getErrorCode());

        // Đúng mật khẩu hiện tại -> thành công & revoke tokens
        userProfileService.changeMyPassword("u-1", ChangePasswordRequest.builder()
                .currentPassword("OldPass@123")
                .newPassword("NewPass@123")
                .confirmPassword("NewPass@123")
                .build());

        assertTrue(passwordEncoder.matches("NewPass@123", user.getPasswordHash()));
        verify(refreshTokenRepository).revokeAllActiveTokensByUserId("u-1");
    }
}
