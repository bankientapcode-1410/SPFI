package com.smartpc.modules.loyalty.controller;

import com.smartpc.common.response.ApiResponse;
import com.smartpc.common.response.PageResponse;
import com.smartpc.modules.cart.support.CurrentUserResolver;
import com.smartpc.modules.loyalty.dto.response.LoyaltySummaryDTO;
import com.smartpc.modules.loyalty.dto.response.LoyaltyTransactionDTO;
import com.smartpc.modules.loyalty.service.LoyaltyService;
import lombok.RequiredArgsConstructor;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/users/me/loyalty")
@RequiredArgsConstructor
public class LoyaltyController {

    private final LoyaltyService loyaltyService;
    private final CurrentUserResolver currentUserResolver;

    @GetMapping
    public ApiResponse<LoyaltySummaryDTO> getMyLoyaltySummary(Authentication authentication) {
        String userId = currentUserResolver.requireAuthenticatedUserId(authentication);
        return ApiResponse.success(loyaltyService.getLoyaltySummary(userId), "Lấy thông tin điểm thưởng thành công");
    }

    @GetMapping("/transactions")
    public ApiResponse<PageResponse<LoyaltyTransactionDTO>> getMyTransactions(
            Authentication authentication,
            @RequestParam(value = "page", defaultValue = "0") int page,
            @RequestParam(value = "size", defaultValue = "20") int size
    ) {
        String userId = currentUserResolver.requireAuthenticatedUserId(authentication);
        return ApiResponse.success(loyaltyService.getTransactions(userId, page, size), "Lấy lịch sử điểm thưởng thành công");
    }
}
