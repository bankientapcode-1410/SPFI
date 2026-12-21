package com.smartpc.modules.user.service;

import com.smartpc.common.exception.BusinessException;
import com.smartpc.common.exception.ErrorCode;
import com.smartpc.common.response.PageResponse;
import com.smartpc.modules.auth.dto.response.UserProfileDTO;
import com.smartpc.modules.auth.entity.User;
import com.smartpc.modules.auth.repository.RefreshTokenRepository;
import com.smartpc.modules.auth.repository.UserRepository;
import com.smartpc.modules.user.dto.request.ChangePasswordRequest;
import com.smartpc.modules.user.dto.request.UpdateProfileRequest;
import com.smartpc.modules.user.dto.response.UserOrderSummaryDTO;
import com.smartpc.modules.user.repository.UserOrderReadRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@RequiredArgsConstructor
public class UserProfileService {

    private final UserRepository userRepository;
    private final RefreshTokenRepository refreshTokenRepository;
    private final UserOrderReadRepository userOrderReadRepository;
    private final PasswordEncoder passwordEncoder;

    @Transactional(readOnly = true)
    public UserProfileDTO getMyProfile(String userId) {
        User user = findUserOrThrow(userId);
        return UserProfileDTO.fromEntity(user);
    }

    @Transactional
    public UserProfileDTO updateMyProfile(String userId, UpdateProfileRequest request) {
        User user = findUserOrThrow(userId);
        user.setName(request.getName().trim());
        user.setPhone(trimToNull(request.getPhone()));
        user.setAddress(trimToNull(request.getAddress()));

        User saved = userRepository.save(user);
        return UserProfileDTO.fromEntity(saved);
    }

    @Transactional
    public void changeMyPassword(String userId, ChangePasswordRequest request) {
        if (!request.getNewPassword().equals(request.getConfirmPassword())) {
            throw new BusinessException(ErrorCode.AUTH_PASSWORD_CONFIRM_MISMATCH);
        }

        User user = findUserOrThrow(userId);
        boolean hasExistingPassword = user.getPasswordHash() != null && !user.getPasswordHash().isBlank();
        if (hasExistingPassword) {
            if (request.getCurrentPassword() == null || request.getCurrentPassword().isBlank()
                    || !passwordEncoder.matches(request.getCurrentPassword(), user.getPasswordHash())) {
                throw new BusinessException(ErrorCode.AUTH_PASSWORD_MISMATCH);
            }
        }

        user.setPasswordHash(passwordEncoder.encode(request.getNewPassword()));
        user.setFailedLoginAttempts(0);
        user.setLockedUntil(null);
        userRepository.save(user);

        // Thu hồi toàn bộ phiên cũ khi đổi mật khẩu
        refreshTokenRepository.revokeAllActiveTokensByUserId(userId);
    }

    @Transactional(readOnly = true)
    public PageResponse<UserOrderSummaryDTO> getMyOrders(String userId, int page, int size) {
        findUserOrThrow(userId);
        return userOrderReadRepository.findOrdersByUserId(userId, page, size);
    }

    private User findUserOrThrow(String userId) {
        return userRepository.findById(userId)
                .orElseThrow(() -> new BusinessException(ErrorCode.USER_NOT_FOUND));
    }

    private String trimToNull(String val) {
        if (val == null) return null;
        String trimmed = val.trim();
        return trimmed.isEmpty() ? null : trimmed;
    }
}
