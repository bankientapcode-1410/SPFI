package com.smartpc.modules.user;

import com.smartpc.common.exception.BusinessException;
import com.smartpc.common.exception.ErrorCode;
import com.smartpc.modules.auth.entity.AuthProvider;
import com.smartpc.modules.auth.entity.User;
import com.smartpc.modules.auth.entity.UserRole;
import com.smartpc.modules.auth.repository.RefreshTokenRepository;
import com.smartpc.modules.auth.repository.UserRepository;
import com.smartpc.modules.auth.service.AuthEmailService;
import com.smartpc.modules.user.dto.request.UpdateUserRoleRequest;
import com.smartpc.modules.user.dto.request.UpdateUserStatusRequest;
import com.smartpc.modules.user.dto.response.AdminUserDTO;
import com.smartpc.modules.user.repository.UserOrderReadRepository;
import com.smartpc.modules.user.service.UserAdminService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class UserAdminServiceTest {

    @Mock
    private UserRepository userRepository;

    @Mock
    private RefreshTokenRepository refreshTokenRepository;

    @Mock
    private UserOrderReadRepository userOrderReadRepository;

    @Mock
    private AuthEmailService authEmailService;

    private UserAdminService userAdminService;

    @BeforeEach
    void setUp() {
        userAdminService = new UserAdminService(
                userRepository,
                refreshTokenRepository,
                userOrderReadRepository,
                authEmailService
        );
    }

    @Test
    @DisplayName("TC-AUTH-09a: Admin khóa tài khoản User -> set is_active=false, thu hồi refresh token và gửi mail")
    void testAdminLockUserSuccess() {
        User target = User.builder()
                .userId("u-user-1")
                .name("Nguyễn Văn An")
                .email("user@smartpc.vn")
                .role(UserRole.USER)
                .authProvider(AuthProvider.LOCAL)
                .isActive(true)
                .build();

        when(userRepository.findById("u-user-1")).thenReturn(Optional.of(target));
        when(userRepository.save(any(User.class))).thenAnswer(inv -> inv.getArgument(0));
        when(userOrderReadRepository.countOrdersByUserId("u-user-1")).thenReturn(2L);

        AdminUserDTO result = userAdminService.updateUserStatus(
                "u-admin-1",
                "u-user-1",
                new UpdateUserStatusRequest(false, "Boom hàng 3 lần")
        );

        assertFalse(result.getIsActive());
        assertEquals(2L, result.getOrderCount());
        verify(refreshTokenRepository).revokeAllActiveTokensByUserId("u-user-1");
        verify(authEmailService).sendAccountStatusChangedEmail(
                eq("user@smartpc.vn"), eq("Nguyễn Văn An"), eq(false), eq("Boom hàng 3 lần")
        );
    }

    @Test
    @DisplayName("TC-AUTH-09b: Chặn Admin tự khóa chính mình hoặc khóa Admin hoạt động cuối cùng")
    void testPreventSelfLockAndLastAdminLock() {
        User admin = User.builder()
                .userId("u-admin-1")
                .name("Admin SmartPC")
                .email("admin@smartpc.vn")
                .role(UserRole.ADMIN)
                .isActive(true)
                .build();

        when(userRepository.findById("u-admin-1")).thenReturn(Optional.of(admin));

        BusinessException selfEx = assertThrows(BusinessException.class, () ->
                userAdminService.updateUserStatus("u-admin-1", "u-admin-1", new UpdateUserStatusRequest(false, null)));
        assertEquals(ErrorCode.USER_SELF_LOCK_FORBIDDEN.getCode(), selfEx.getErrorCode());

        when(userRepository.countByRoleAndIsActiveTrue(UserRole.ADMIN)).thenReturn(1L);
        BusinessException lastAdminEx = assertThrows(BusinessException.class, () ->
                userAdminService.updateUserRole("u-admin-2", "u-admin-1", new UpdateUserRoleRequest(UserRole.USER)));
        assertEquals(ErrorCode.USER_LAST_ADMIN_FORBIDDEN.getCode(), lastAdminEx.getErrorCode());
    }
}
