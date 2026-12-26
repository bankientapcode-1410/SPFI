package com.smartpc.modules.payment.controller;

import com.smartpc.common.response.ApiResponse;
import com.smartpc.modules.order.dto.response.AdminOrderDetailDTO;
import com.smartpc.modules.order.model.OrderActor;
import com.smartpc.modules.order.service.OrderAdminQueryService;
import com.smartpc.modules.payment.dto.request.ManualRefundRequest;
import com.smartpc.modules.payment.dto.request.RetryRefundRequest;
import com.smartpc.modules.payment.service.PaymentRefundService;
import com.smartpc.security.UserPrincipal;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/admin/orders/{orderId}/payment-transactions/{transactionId}/refund")
@PreAuthorize("hasRole('ADMIN')")
@RequiredArgsConstructor
public class PaymentRefundAdminController {

    private final PaymentRefundService refundService;
    private final OrderAdminQueryService queryService;

    @PostMapping
    public ApiResponse<AdminOrderDetailDTO> requestRefund(
            @PathVariable("orderId") String orderId,
            @PathVariable("transactionId") String transactionId,
            @RequestBody(required = false) RetryRefundRequest request,
            @AuthenticationPrincipal UserPrincipal principal
    ) {
        boolean acknowledgeUnknown = request != null && request.isAcknowledgeUnknown();
        refundService.requestRefund(orderId, transactionId, acknowledgeUnknown, actorOf(principal));
        return ApiResponse.success(queryService.getOrderDetail(orderId), "Đã gửi yêu cầu hoàn tiền");
    }

    @PostMapping("/manual")
    public ApiResponse<AdminOrderDetailDTO> markManual(
            @PathVariable("orderId") String orderId,
            @PathVariable("transactionId") String transactionId,
            @Valid @RequestBody ManualRefundRequest request,
            @AuthenticationPrincipal UserPrincipal principal
    ) {
        refundService.markManual(orderId, transactionId, request.getReference(), actorOf(principal));
        return ApiResponse.success(queryService.getOrderDetail(orderId), "Đã ghi nhận hoàn tiền thủ công");
    }

    private static OrderActor actorOf(UserPrincipal principal) {
        return OrderActor.admin(principal.getUserId(), principal.getName());
    }
}
