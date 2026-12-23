package com.smartpc.modules.cart.controller;

import com.smartpc.common.response.ApiResponse;
import com.smartpc.modules.cart.dto.request.AddCartItemRequest;
import com.smartpc.modules.cart.dto.request.CartEvaluateRequest;
import com.smartpc.modules.cart.dto.request.MergeCartItemsRequest;
import com.smartpc.modules.cart.dto.request.SelectAllCartItemsRequest;
import com.smartpc.modules.cart.dto.request.UpdateCartItemRequest;
import com.smartpc.modules.cart.dto.response.CartEvaluationResponseDTO;
import com.smartpc.modules.cart.dto.response.CartResponseDTO;
import com.smartpc.modules.cart.service.CartCompatibilityService;
import com.smartpc.modules.cart.service.CartService;
import com.smartpc.modules.cart.support.CurrentUserResolver;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.util.LinkedHashMap;
import java.util.Map;

/**
 * REST Controller quản lý Giỏ hàng & Đánh giá tương thích Giỏ hàng (UC4: WBS 7.7.1 & 7.7.2).
 */
@RestController
@RequestMapping("/api/v1/cart")
@RequiredArgsConstructor
public class CartController {

    private final CartService cartService;
    private final CartCompatibilityService cartCompatibilityService;
    private final CurrentUserResolver currentUserResolver;

    @GetMapping
    public ResponseEntity<ApiResponse<CartResponseDTO>> getCart(
            HttpServletRequest request,
            Authentication authentication
    ) {
        String userId = currentUserResolver.resolveUserId(request, authentication);
        return ResponseEntity.ok(ApiResponse.success(cartService.getCart(userId), "Lấy giỏ hàng thành công"));
    }

    @PostMapping("/items")
    public ResponseEntity<ApiResponse<CartResponseDTO>> addItem(
            @Valid @RequestBody AddCartItemRequest body,
            HttpServletRequest request,
            Authentication authentication
    ) {
        String userId = currentUserResolver.resolveUserId(request, authentication);
        CartResponseDTO data = cartService.addItem(userId, body.getProductId(), body.getQuantity());
        return ResponseEntity.ok(ApiResponse.success(data, "Đã thêm sản phẩm vào giỏ hàng"));
    }

    @PostMapping("/items/merge")
    public ResponseEntity<ApiResponse<CartResponseDTO>> mergeItems(
            @Valid @RequestBody MergeCartItemsRequest body,
            HttpServletRequest request,
            Authentication authentication
    ) {
        String userId = currentUserResolver.resolveUserId(request, authentication);
        Map<String, Integer> qtyMap = new LinkedHashMap<>();
        if (body.getItems() != null) {
            for (MergeCartItemsRequest.MergeItemInput item : body.getItems()) {
                if (item != null && item.getProductId() != null) {
                    qtyMap.merge(item.getProductId().trim(), item.getQuantity(), Integer::sum);
                }
            }
        }
        CartResponseDTO data = cartService.mergeItems(userId, qtyMap);
        return ResponseEntity.ok(ApiResponse.success(data, "Đồng bộ giỏ hàng thành công"));
    }

    @PatchMapping("/items/{productId}")
    public ResponseEntity<ApiResponse<CartResponseDTO>> updateItem(
            @PathVariable("productId") String productId,
            @RequestBody(required = false) UpdateCartItemRequest body,
            HttpServletRequest request,
            Authentication authentication
    ) {
        String userId = currentUserResolver.resolveUserId(request, authentication);
        Integer qty = body != null ? body.getQuantity() : null;
        Boolean selected = body != null ? body.getIsSelected() : null;
        CartResponseDTO data = cartService.updateItem(userId, productId, qty, selected);
        return ResponseEntity.ok(ApiResponse.success(data, "Cập nhật giỏ hàng thành công"));
    }

    @PatchMapping("/select-all")
    public ResponseEntity<ApiResponse<CartResponseDTO>> selectAll(
            @Valid @RequestBody SelectAllCartItemsRequest body,
            HttpServletRequest request,
            Authentication authentication
    ) {
        String userId = currentUserResolver.resolveUserId(request, authentication);
        CartResponseDTO data = cartService.selectAll(userId, Boolean.TRUE.equals(body.getSelected()));
        return ResponseEntity.ok(ApiResponse.success(data, "Cập nhật trạng thái chọn giỏ hàng thành công"));
    }

    @DeleteMapping("/items/{productId}")
    public ResponseEntity<ApiResponse<CartResponseDTO>> removeItem(
            @PathVariable("productId") String productId,
            HttpServletRequest request,
            Authentication authentication
    ) {
        String userId = currentUserResolver.resolveUserId(request, authentication);
        CartResponseDTO data = cartService.removeItem(userId, productId);
        return ResponseEntity.ok(ApiResponse.success(data, "Đã xóa sản phẩm khỏi giỏ hàng"));
    }

    @DeleteMapping("/selected")
    public ResponseEntity<ApiResponse<CartResponseDTO>> removeSelected(
            HttpServletRequest request,
            Authentication authentication
    ) {
        String userId = currentUserResolver.resolveUserId(request, authentication);
        CartResponseDTO data = cartService.removeSelectedItems(userId);
        return ResponseEntity.ok(ApiResponse.success(data, "Đã xóa các sản phẩm đã chọn khỏi giỏ hàng"));
    }

    @PostMapping("/evaluate")
    public ResponseEntity<ApiResponse<CartEvaluationResponseDTO>> evaluateCart(
            @RequestBody(required = false) CartEvaluateRequest body,
            Authentication authentication
    ) {
        String userId = currentUserResolver.resolveOptionalUserId(authentication).orElse(null);
        CartEvaluationResponseDTO data = cartCompatibilityService.evaluateSelectedCartItems(
                userId,
                body != null ? body.getItems() : null,
                body != null ? body.getProductIds() : null
        );
        return ResponseEntity.ok(ApiResponse.success(data, "Đánh giá tương thích giỏ hàng thành công"));
    }
}
