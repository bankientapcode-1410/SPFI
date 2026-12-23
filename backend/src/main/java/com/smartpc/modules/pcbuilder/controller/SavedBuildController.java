package com.smartpc.modules.pcbuilder.controller;

import com.smartpc.common.response.ApiResponse;
import com.smartpc.modules.cart.support.CurrentUserResolver;
import com.smartpc.modules.pcbuilder.dto.request.SaveBuildRequest;
import com.smartpc.modules.pcbuilder.dto.response.SavedBuildDTO;
import com.smartpc.modules.pcbuilder.service.SavedBuildService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/**
 * REST Controller cho bản lưu cấu hình PC Builder theo tài khoản (WBS 7.5.7).
 * Đặt dưới /users/me để SecurityConfig bắt buộc đăng nhập (/pc-builder/** đang mở cho Guest).
 */
@RestController
@RequestMapping("/api/v1/users/me/pc-builds")
@RequiredArgsConstructor
public class SavedBuildController {

    private final SavedBuildService savedBuildService;
    private final CurrentUserResolver currentUserResolver;

    @GetMapping
    public ApiResponse<List<SavedBuildDTO>> listMyBuilds(Authentication authentication) {
        String userId = currentUserResolver.requireAuthenticatedUserId(authentication);
        return ApiResponse.success(savedBuildService.list(userId), "Lấy danh sách cấu hình đã lưu thành công");
    }

    @PutMapping("/{slotNo}")
    public ApiResponse<SavedBuildDTO> saveBuild(
            @PathVariable("slotNo") int slotNo,
            @Valid @RequestBody SaveBuildRequest request,
            Authentication authentication
    ) {
        String userId = currentUserResolver.requireAuthenticatedUserId(authentication);
        return ApiResponse.success(savedBuildService.save(userId, slotNo, request), "Đã lưu cấu hình PC");
    }

    @DeleteMapping("/{slotNo}")
    public ApiResponse<Void> deleteBuild(
            @PathVariable("slotNo") int slotNo,
            Authentication authentication
    ) {
        String userId = currentUserResolver.requireAuthenticatedUserId(authentication);
        savedBuildService.delete(userId, slotNo);
        return ApiResponse.success(null, "Đã xóa cấu hình đã lưu");
    }
}
