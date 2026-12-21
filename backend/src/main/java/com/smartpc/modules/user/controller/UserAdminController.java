package com.smartpc.modules.user.controller;

import com.smartpc.common.response.ApiResponse;
import com.smartpc.common.response.PageResponse;
import com.smartpc.modules.auth.entity.AuthProvider;
import com.smartpc.modules.auth.entity.UserRole;
import com.smartpc.modules.user.dto.request.UpdateUserRoleRequest;
import com.smartpc.modules.user.dto.request.UpdateUserStatusRequest;
import com.smartpc.modules.user.dto.request.UserFilterCriteria;
import com.smartpc.modules.user.dto.response.AdminUserDTO;
import com.smartpc.modules.user.service.UserAdminService;
import com.smartpc.security.UserPrincipal;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/admin/users")
@PreAuthorize("hasRole('ADMIN')")
@RequiredArgsConstructor
public class UserAdminController {

    private final UserAdminService userAdminService;

    @GetMapping
    public ApiResponse<PageResponse<AdminUserDTO>> getUsers(
            @RequestParam(value = "search", required = false) String search,
            @RequestParam(value = "role", required = false) UserRole role,
            @RequestParam(value = "is_active", required = false) Boolean isActive,
            @RequestParam(value = "auth_provider", required = false) AuthProvider authProvider,
            @RequestParam(value = "temp_locked_only", required = false) Boolean tempLockedOnly,
            @RequestParam(value = "page", defaultValue = "0") int page,
            @RequestParam(value = "size", defaultValue = "20") int size
    ) {
        UserFilterCriteria criteria = UserFilterCriteria.builder()
                .search(search)
                .role(role)
                .isActive(isActive)
                .authProvider(authProvider)
                .tempLockedOnly(tempLockedOnly)
                .build();

        PageResponse<AdminUserDTO> res = userAdminService.getUsers(criteria, page, size);
        return ApiResponse.success(res, "Lấy danh sách tài khoản thành công");
    }

    @GetMapping("/{userId}")
    public ApiResponse<AdminUserDTO> getUserDetail(@PathVariable("userId") String userId) {
        AdminUserDTO user = userAdminService.getUserDetail(userId);
        return ApiResponse.success(user, "Lấy chi tiết tài khoản thành công");
    }

    @PatchMapping("/{userId}/status")
    public ApiResponse<AdminUserDTO> updateUserStatus(
            @PathVariable("userId") String userId,
            @Valid @RequestBody UpdateUserStatusRequest request,
            @AuthenticationPrincipal UserPrincipal principal
    ) {
        String adminId = principal != null ? principal.getUserId() : null;
        AdminUserDTO updated = userAdminService.updateUserStatus(adminId, userId, request);
        String msg = Boolean.TRUE.equals(request.getIsActive())
                ? "Mở khóa tài khoản thành công"
                : "Đã khóa tài khoản người dùng";
        return ApiResponse.success(updated, msg);
    }

    @PatchMapping("/{userId}/role")
    public ApiResponse<AdminUserDTO> updateUserRole(
            @PathVariable("userId") String userId,
            @Valid @RequestBody UpdateUserRoleRequest request,
            @AuthenticationPrincipal UserPrincipal principal
    ) {
        String adminId = principal != null ? principal.getUserId() : null;
        AdminUserDTO updated = userAdminService.updateUserRole(adminId, userId, request);
        return ApiResponse.success(updated, "Cập nhật vai trò tài khoản thành công");
    }

    @PostMapping("/{userId}/unlock")
    public ApiResponse<AdminUserDTO> unlockTempLock(@PathVariable("userId") String userId) {
        AdminUserDTO updated = userAdminService.unlockUserTempLock(userId);
        return ApiResponse.success(updated, "Đã gỡ khóa tạm thời cho tài khoản");
    }
}
