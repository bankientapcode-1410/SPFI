package com.smartpc.modules.user.controller;

import com.smartpc.common.exception.BusinessException;
import com.smartpc.common.exception.ErrorCode;
import com.smartpc.common.response.ApiResponse;
import com.smartpc.common.response.PageResponse;
import com.smartpc.modules.auth.dto.response.UserProfileDTO;
import com.smartpc.modules.user.dto.request.ChangePasswordRequest;
import com.smartpc.modules.user.dto.request.UpdateProfileRequest;
import com.smartpc.modules.user.dto.response.UserOrderSummaryDTO;
import com.smartpc.modules.user.service.UserProfileService;
import com.smartpc.security.UserPrincipal;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/users/me")
@RequiredArgsConstructor
public class UserProfileController {

    private final UserProfileService userProfileService;

    @GetMapping
    public ApiResponse<UserProfileDTO> getMyProfile(@AuthenticationPrincipal UserPrincipal principal) {
        UserProfileDTO profile = userProfileService.getMyProfile(requireUserId(principal));
        return ApiResponse.success(profile, "Lấy hồ sơ cá nhân thành công");
    }

    @PutMapping
    public ApiResponse<UserProfileDTO> updateMyProfile(
            @AuthenticationPrincipal UserPrincipal principal,
            @Valid @RequestBody UpdateProfileRequest request
    ) {
        UserProfileDTO updated = userProfileService.updateMyProfile(requireUserId(principal), request);
        return ApiResponse.success(updated, "Cập nhật hồ sơ cá nhân thành công");
    }

    @PatchMapping("/password")
    public ApiResponse<Void> changeMyPassword(
            @AuthenticationPrincipal UserPrincipal principal,
            @Valid @RequestBody ChangePasswordRequest request
    ) {
        userProfileService.changeMyPassword(requireUserId(principal), request);
        return ApiResponse.success(null, "Đổi mật khẩu thành công");
    }

    @GetMapping("/orders")
    public ApiResponse<PageResponse<UserOrderSummaryDTO>> getMyOrders(
            @AuthenticationPrincipal UserPrincipal principal,
            @RequestParam(value = "page", defaultValue = "0") int page,
            @RequestParam(value = "size", defaultValue = "10") int size
    ) {
        PageResponse<UserOrderSummaryDTO> orders = userProfileService.getMyOrders(requireUserId(principal), page, size);
        return ApiResponse.success(orders, "Lấy lịch sử đơn hàng thành công");
    }

    private String requireUserId(UserPrincipal principal) {
        if (principal == null) {
            throw new BusinessException(ErrorCode.UNAUTHORIZED);
        }
        return principal.getUserId();
    }
}
