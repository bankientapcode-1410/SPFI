package com.smartpc.modules.user.service;

import com.smartpc.common.exception.BusinessException;
import com.smartpc.common.exception.ErrorCode;
import com.smartpc.common.response.PageResponse;
import com.smartpc.modules.auth.entity.User;
import com.smartpc.modules.auth.entity.UserRole;
import com.smartpc.modules.auth.repository.RefreshTokenRepository;
import com.smartpc.modules.auth.repository.UserRepository;
import com.smartpc.modules.auth.service.AuthEmailService;
import com.smartpc.modules.user.dto.request.UpdateUserRoleRequest;
import com.smartpc.modules.user.dto.request.UpdateUserStatusRequest;
import com.smartpc.modules.user.dto.request.UserFilterCriteria;
import com.smartpc.modules.user.dto.UserOrderStats;
import com.smartpc.modules.user.dto.response.AdminUserDTO;
import com.smartpc.modules.user.repository.UserOrderReadRepository;
import com.smartpc.modules.user.repository.UserSpecifications;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Map;

@Service
@RequiredArgsConstructor
public class UserAdminService {

    private final UserRepository userRepository;
    private final RefreshTokenRepository refreshTokenRepository;
    private final UserOrderReadRepository userOrderReadRepository;
    private final AuthEmailService authEmailService;

    @Transactional(readOnly = true)
    public PageResponse<AdminUserDTO> getUsers(UserFilterCriteria criteria, int page, int size) {
        int safePage = Math.max(0, page);
        int safeSize = Math.min(Math.max(1, size), 100);
        Pageable pageable = PageRequest.of(safePage, safeSize, Sort.by(Sort.Direction.DESC, "createdAt"));

        Page<User> userPage = userRepository.findAll(UserSpecifications.buildFilter(criteria), pageable);
        List<String> userIds = userPage.getContent().stream().map(User::getUserId).toList();
        Map<String, UserOrderStats> orderStats = userOrderReadRepository.countOrderStatsByUserIds(userIds);

        return PageResponse.from(userPage,
                u -> AdminUserDTO.fromEntity(u, orderStats.getOrDefault(u.getUserId(), UserOrderStats.EMPTY)));
    }

    @Transactional(readOnly = true)
    public AdminUserDTO getUserDetail(String userId) {
        User user = findUserOrThrow(userId);
        return toDto(user);
    }

    @Transactional
    public AdminUserDTO updateUserStatus(String adminUserId, String targetUserId, UpdateUserStatusRequest request) {
        User target = findUserOrThrow(targetUserId);
        boolean nextActive = Boolean.TRUE.equals(request.getIsActive());

        if (!nextActive) {
            if (target.getUserId().equals(adminUserId)) {
                throw new BusinessException(ErrorCode.USER_SELF_LOCK_FORBIDDEN);
            }
            if (target.getRole() == UserRole.ADMIN && Boolean.TRUE.equals(target.getIsActive())) {
                long activeAdmins = userRepository.countByRoleAndIsActiveTrue(UserRole.ADMIN);
                if (activeAdmins <= 1) {
                    throw new BusinessException(ErrorCode.USER_LAST_ADMIN_FORBIDDEN);
                }
            }
        }

        target.setIsActive(nextActive);
        if (nextActive) {
            target.setFailedLoginAttempts(0);
            target.setLockedUntil(null);
        } else {
            // Thu hồi toàn bộ refresh token ngay khi khóa tài khoản (UC7 - 7b & UC0 - 0b)
            refreshTokenRepository.revokeAllActiveTokensByUserId(targetUserId);
        }

        User saved = userRepository.save(target);
        authEmailService.sendAccountStatusChangedEmail(saved.getEmail(), saved.getName(), nextActive, request.getReason());

        return toDto(saved);
    }

    @Transactional
    public AdminUserDTO updateUserRole(String adminUserId, String targetUserId, UpdateUserRoleRequest request) {
        User target = findUserOrThrow(targetUserId);
        UserRole nextRole = request.getRole();

        if (target.getUserId().equals(adminUserId) && nextRole != UserRole.ADMIN) {
            throw new BusinessException(ErrorCode.USER_SELF_LOCK_FORBIDDEN);
        }

        if (target.getRole() == UserRole.ADMIN && nextRole != UserRole.ADMIN && Boolean.TRUE.equals(target.getIsActive())) {
            long activeAdmins = userRepository.countByRoleAndIsActiveTrue(UserRole.ADMIN);
            if (activeAdmins <= 1) {
                throw new BusinessException(ErrorCode.USER_LAST_ADMIN_FORBIDDEN);
            }
        }

        target.setRole(nextRole);
        User saved = userRepository.save(target);
        return toDto(saved);
    }

    @Transactional
    public AdminUserDTO unlockUserTempLock(String targetUserId) {
        User target = findUserOrThrow(targetUserId);
        target.setFailedLoginAttempts(0);
        target.setLockedUntil(null);
        User saved = userRepository.save(target);
        return toDto(saved);
    }

    private AdminUserDTO toDto(User user) {
        UserOrderStats stats = userOrderReadRepository.countOrderStatsByUserIds(List.of(user.getUserId()))
                .getOrDefault(user.getUserId(), UserOrderStats.EMPTY);
        return AdminUserDTO.fromEntity(user, stats);
    }

    private User findUserOrThrow(String userId) {
        return userRepository.findById(userId)
                .orElseThrow(() -> new BusinessException(ErrorCode.USER_NOT_FOUND));
    }
}
