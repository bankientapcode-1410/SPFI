package com.smartpc.modules.order.controller;

import com.smartpc.common.response.ApiResponse;
import com.smartpc.common.response.PageResponse;
import com.smartpc.modules.order.dto.request.AdminOrderFilterCriteria;
import com.smartpc.modules.order.dto.request.CancelOrderRequest;
import com.smartpc.modules.order.dto.request.UpdateOrderNoteRequest;
import com.smartpc.modules.order.dto.request.UpdateOrderStatusRequest;
import com.smartpc.modules.order.dto.response.AdminOrderDetailDTO;
import com.smartpc.modules.order.dto.response.AdminOrderStatsDTO;
import com.smartpc.modules.order.dto.response.AdminOrderSummaryDTO;
import com.smartpc.modules.order.model.OrderActor;
import com.smartpc.modules.order.model.OrderStatus;
import com.smartpc.modules.order.model.PaymentMethod;
import com.smartpc.modules.order.model.PaymentStatus;
import com.smartpc.modules.order.service.OrderAdminQueryService;
import com.smartpc.modules.order.service.OrderAdminWorkflowService;
import com.smartpc.security.UserPrincipal;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/admin/orders")
@PreAuthorize("hasRole('ADMIN')")
@RequiredArgsConstructor
public class OrderAdminController {

    private final OrderAdminQueryService queryService;
    private final OrderAdminWorkflowService workflowService;

    @GetMapping
    public ApiResponse<PageResponse<AdminOrderSummaryDTO>> getOrders(
            @RequestParam(value = "search", required = false) String search,
            @RequestParam(value = "status", required = false) OrderStatus status,
            @RequestParam(value = "payment_status", required = false) PaymentStatus paymentStatus,
            @RequestParam(value = "payment_method", required = false) PaymentMethod paymentMethod,
            @RequestParam(value = "user_id", required = false) String userId,
            @RequestParam(value = "compatibility_bypassed", required = false) Boolean compatibilityBypassed,
            @RequestParam(value = "refund_attention", defaultValue = "false") boolean refundAttention,
            @RequestParam(value = "from_date", required = false) String fromDate,
            @RequestParam(value = "to_date", required = false) String toDate,
            @RequestParam(value = "sort", required = false) String sort,
            @RequestParam(value = "page", defaultValue = "0") int page,
            @RequestParam(value = "size", defaultValue = "20") int size
    ) {
        AdminOrderFilterCriteria criteria = AdminOrderFilterCriteria.builder()
                .search(search)
                .status(status)
                .paymentStatus(paymentStatus)
                .paymentMethod(paymentMethod)
                .userId(userId)
                .compatibilityBypassed(compatibilityBypassed)
                .refundAttention(refundAttention)
                .fromDate(fromDate)
                .toDate(toDate)
                .sort(sort)
                .build();
        return ApiResponse.success(queryService.getOrders(criteria, page, size), "Lấy danh sách đơn hàng thành công");
    }

    @GetMapping("/stats")
    public ApiResponse<AdminOrderStatsDTO> getOrderStats() {
        return ApiResponse.success(queryService.getOrderStats(), "Lấy thống kê đơn hàng thành công");
    }

    @GetMapping("/{orderId}")
    public ApiResponse<AdminOrderDetailDTO> getOrderDetail(@PathVariable("orderId") String orderId) {
        return ApiResponse.success(queryService.getOrderDetail(orderId), "Lấy chi tiết đơn hàng thành công");
    }

    @PatchMapping("/{orderId}/note")
    public ApiResponse<AdminOrderDetailDTO> updateAdminNote(
            @PathVariable("orderId") String orderId,
            @Valid @RequestBody UpdateOrderNoteRequest request
    ) {
        return ApiResponse.success(
                queryService.updateAdminNote(orderId, request.getAdminNote()), "Đã lưu ghi chú nội bộ");
    }

    @PatchMapping("/{orderId}/status")
    public ApiResponse<AdminOrderDetailDTO> updateOrderStatus(
            @PathVariable("orderId") String orderId,
            @Valid @RequestBody UpdateOrderStatusRequest request,
            @AuthenticationPrincipal UserPrincipal principal
    ) {
        return ApiResponse.success(
                workflowService.updateOrderStatus(orderId, request, actorOf(principal)), "Đã cập nhật trạng thái đơn hàng");
    }

    @PostMapping("/{orderId}/cancel")
    public ApiResponse<AdminOrderDetailDTO> cancelOrder(
            @PathVariable("orderId") String orderId,
            @RequestBody CancelOrderRequest request,
            @AuthenticationPrincipal UserPrincipal principal
    ) {
        return ApiResponse.success(
                workflowService.cancelOrder(orderId, request.getCancelReason(), actorOf(principal)), "Đã hủy đơn hàng");
    }

    private static OrderActor actorOf(UserPrincipal principal) {
        return OrderActor.admin(principal.getUserId(), principal.getName());
    }
}
