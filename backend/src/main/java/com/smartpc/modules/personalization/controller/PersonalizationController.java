package com.smartpc.modules.personalization.controller;

import com.smartpc.common.response.ApiResponse;
import com.smartpc.common.response.PageResponse;
import com.smartpc.modules.cart.support.CurrentUserResolver;
import com.smartpc.modules.personalization.dto.response.BookmarkedProductDTO;
import com.smartpc.modules.personalization.dto.response.RecommendationsResponseDTO;
import com.smartpc.modules.personalization.dto.response.WatchHistoryItemDTO;
import com.smartpc.modules.personalization.service.BookmarkService;
import com.smartpc.modules.personalization.service.RecommendationService;
import com.smartpc.modules.personalization.service.WatchHistoryService;
import lombok.RequiredArgsConstructor;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.util.List;

/**
 * REST Controller quản lý Bookmarks, Watch History và Personalized Recommendations (UC9: WBS 7.9.3 & 7.9.4).
 */
@RestController
@RequestMapping("/api/v1/users/me")
@RequiredArgsConstructor
public class PersonalizationController {

    private final BookmarkService bookmarkService;
    private final WatchHistoryService watchHistoryService;
    private final RecommendationService recommendationService;
    private final CurrentUserResolver currentUserResolver;

    @GetMapping("/bookmarks/ids")
    public ApiResponse<List<String>> getMyBookmarkIds(Authentication authentication) {
        String userId = currentUserResolver.requireAuthenticatedUserId(authentication);
        return ApiResponse.success(bookmarkService.getBookmarkIds(userId), "Lấy danh sách sản phẩm đã lưu thành công");
    }

    @GetMapping("/bookmarks")
    public ApiResponse<PageResponse<BookmarkedProductDTO>> getMyBookmarks(
            Authentication authentication,
            @RequestParam(value = "page", defaultValue = "0") int page,
            @RequestParam(value = "size", defaultValue = "20") int size
    ) {
        String userId = currentUserResolver.requireAuthenticatedUserId(authentication);
        return ApiResponse.success(bookmarkService.getBookmarks(userId, page, size), "Lấy danh sách yêu thích thành công");
    }

    @PostMapping("/bookmarks/{productId}")
    public ApiResponse<BookmarkedProductDTO> addBookmark(
            Authentication authentication,
            @PathVariable("productId") String productId
    ) {
        String userId = currentUserResolver.requireAuthenticatedUserId(authentication);
        return ApiResponse.success(bookmarkService.addBookmark(userId, productId), "Đã lưu sản phẩm vào danh sách yêu thích");
    }

    @DeleteMapping("/bookmarks/{productId}")
    public ApiResponse<Void> removeBookmark(
            Authentication authentication,
            @PathVariable("productId") String productId
    ) {
        String userId = currentUserResolver.requireAuthenticatedUserId(authentication);
        bookmarkService.removeBookmark(userId, productId);
        return ApiResponse.success(null, "Đã bỏ lưu sản phẩm");
    }

    @GetMapping("/watch-history")
    public ApiResponse<PageResponse<WatchHistoryItemDTO>> getMyWatchHistory(
            Authentication authentication,
            @RequestParam(value = "page", defaultValue = "0") int page,
            @RequestParam(value = "size", defaultValue = "20") int size
    ) {
        String userId = currentUserResolver.requireAuthenticatedUserId(authentication);
        return ApiResponse.success(watchHistoryService.getWatchHistory(userId, page, size), "Lấy lịch sử xem thành công");
    }

    @PostMapping("/watch-history/{productId}")
    public ApiResponse<Void> recordView(
            Authentication authentication,
            @PathVariable("productId") String productId
    ) {
        String userId = currentUserResolver.requireAuthenticatedUserId(authentication);
        watchHistoryService.recordView(userId, productId);
        return ApiResponse.success(null, "Đã ghi nhận lượt xem sản phẩm");
    }

    @DeleteMapping("/watch-history/{productId}")
    public ApiResponse<Void> removeWatchItem(
            Authentication authentication,
            @PathVariable("productId") String productId
    ) {
        String userId = currentUserResolver.requireAuthenticatedUserId(authentication);
        watchHistoryService.removeItem(userId, productId);
        return ApiResponse.success(null, "Đã xóa sản phẩm khỏi lịch sử xem");
    }

    @DeleteMapping("/watch-history")
    public ApiResponse<Void> clearWatchHistory(Authentication authentication) {
        String userId = currentUserResolver.requireAuthenticatedUserId(authentication);
        watchHistoryService.clearAll(userId);
        return ApiResponse.success(null, "Đã xóa toàn bộ lịch sử xem");
    }

    @GetMapping("/recommendations")
    public ApiResponse<RecommendationsResponseDTO> getMyRecommendations(
            Authentication authentication,
            @RequestParam(value = "limit", defaultValue = "8") int limit
    ) {
        String userId = currentUserResolver.requireAuthenticatedUserId(authentication);
        return ApiResponse.success(
                recommendationService.getRecommendations(userId, limit),
                "Lấy danh sách gợi ý cá nhân hóa thành công"
        );
    }
}
