package com.smartpc.modules.order.controller;

import com.smartpc.common.response.ApiResponse;
import com.smartpc.common.response.PageResponse;
import com.smartpc.modules.cart.support.CurrentUserResolver;
import com.smartpc.modules.order.dto.request.CheckoutRequest;
import com.smartpc.modules.order.dto.response.OrderResponseDTO;
import com.smartpc.modules.order.service.OrderCheckoutService;
import com.smartpc.modules.order.service.OrderCheckoutService.CheckoutOutcome;
import com.smartpc.modules.order.service.OrderQueryService;
import com.smartpc.modules.payment.util.VNPayCryptoUtil;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

/**
 * REST Controller xử lý Đặt hàng ACID & Tra cứu Đơn hàng (UC4: WBS 7.7.4 & 7.7.5).
 */
@RestController
@RequestMapping("/api/v1/orders")
@RequiredArgsConstructor
public class OrderController {

    private final OrderCheckoutService checkoutService;
    private final OrderQueryService orderQueryService;
    private final CurrentUserResolver currentUserResolver;

    @PostMapping("/checkout")
    public ResponseEntity<ApiResponse<OrderResponseDTO>> checkout(
            @RequestHeader(value = "Idempotency-Key", required = false) String idempotencyHeader,
            @Valid @RequestBody CheckoutRequest body,
            HttpServletRequest request,
            Authentication authentication
    ) {
        String userId = currentUserResolver.resolveOptionalUserId(authentication).orElse(null);
        String clientIp = VNPayCryptoUtil.normalizeClientIp(request);
        CheckoutOutcome outcome = checkoutService.checkout(userId, body, idempotencyHeader, clientIp);

        if (outcome.idempotentReplay()) {
            return ResponseEntity.ok(ApiResponse.success(outcome.order(), "Đơn hàng đã được ghi nhận trước đó"));
        }
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(ApiResponse.created(outcome.order(), "Đặt hàng thành công"));
    }

    @PostMapping("/{orderId}/cancel-unpaid")
    public ResponseEntity<ApiResponse<OrderResponseDTO>> cancelUnpaidOrder(
            @PathVariable("orderId") String orderId,
            HttpServletRequest request,
            Authentication authentication
    ) {
        String userId = currentUserResolver.resolveOptionalUserId(authentication).orElse(null);
        boolean isAdmin = currentUserResolver.isAdmin(authentication);
        String guestToken = currentUserResolver.extractGuestToken(request);
        OrderResponseDTO data = checkoutService.cancelUnpaidOrder(orderId, userId, isAdmin, guestToken);
        return ResponseEntity.ok(ApiResponse.success(data, "Đã hủy đơn hàng chưa thanh toán và hoàn lại tồn kho"));
    }

    @GetMapping("/{orderId}")
    public ResponseEntity<ApiResponse<OrderResponseDTO>> getOrderDetail(
            @PathVariable("orderId") String orderId,
            HttpServletRequest request,
            Authentication authentication
    ) {
        String userId = currentUserResolver.resolveOptionalUserId(authentication).orElse(null);
        boolean isAdmin = currentUserResolver.isAdmin(authentication);
        String guestToken = currentUserResolver.extractGuestToken(request);
        OrderResponseDTO data = orderQueryService.getOrderById(orderId, userId, isAdmin, guestToken);
        return ResponseEntity.ok(ApiResponse.success(data, "Lấy thông tin đơn hàng thành công"));
    }

    @GetMapping("/my")
    public ResponseEntity<ApiResponse<PageResponse<OrderResponseDTO>>> getMyOrders(
            @RequestParam(value = "page", defaultValue = "0") int page,
            @RequestParam(value = "size", defaultValue = "10") int size,
            Authentication authentication
    ) {
        String userId = currentUserResolver.requireAuthenticatedUserId(authentication);
        PageResponse<OrderResponseDTO> data = orderQueryService.getMyOrders(userId, page, size);
        return ResponseEntity.ok(ApiResponse.success(data, "Lấy danh sách đơn hàng thành công"));
    }
}
