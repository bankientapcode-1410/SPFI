package com.smartpc.modules.payment.controller;

import com.smartpc.common.response.ApiResponse;
import com.smartpc.modules.cart.support.CurrentUserResolver;
import com.smartpc.modules.payment.dto.request.RetryPaymentRequest;
import com.smartpc.modules.payment.dto.response.VNPayCallbackResultDTO;
import com.smartpc.modules.payment.dto.response.VNPayIpnResponseDTO;
import com.smartpc.modules.payment.dto.response.VNPayPaymentInitDTO;
import com.smartpc.modules.payment.model.PaymentChannel;
import com.smartpc.modules.payment.service.VNPayPaymentService;
import com.smartpc.modules.payment.util.VNPayCryptoUtil;
import jakarta.servlet.http.HttpServletRequest;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.util.Enumeration;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * REST Controller tích hợp cổng thanh toán VNPAY Sandbox (UC4: WBS 7.7.6).
 */
@Slf4j
@RestController
@RequestMapping("/api/v1/payments/vnpay")
@RequiredArgsConstructor
public class PaymentController {

    private final VNPayPaymentService vnpayPaymentService;
    private final CurrentUserResolver currentUserResolver;

    /**
     * Webhook IPN Server-to-Server chuẩn VNPAY v2.1.0 — trả JSON gốc {"RspCode","Message"}.
     * Bắt lỗi ở đây (ngoài transaction) để dữ liệu được rollback trọn vẹn và lỗi lúc commit vẫn trả mã 99.
     */
    @GetMapping("/ipn")
    public ResponseEntity<VNPayIpnResponseDTO> handleIpn(HttpServletRequest request) {
        try {
            return ResponseEntity.ok(vnpayPaymentService.processIpnCallback(extractQueryParams(request)));
        } catch (Exception ex) {
            log.error("Unhandled error processing VNPAY IPN", ex);
            return ResponseEntity.ok(VNPayIpnResponseDTO.of("99", "Unknown error"));
        }
    }

    /**
     * Xác thực Browser ReturnURL từ Frontend /payments/vnpay/return.
     */
    @GetMapping("/return")
    public ResponseEntity<ApiResponse<VNPayCallbackResultDTO>> handleReturn(HttpServletRequest request) {
        Map<String, String> params = extractQueryParams(request);
        VNPayCallbackResultDTO result = vnpayPaymentService.processReturnCallback(params);
        return ResponseEntity.ok(ApiResponse.success(result, result.getResponseMessage()));
    }

    /**
     * Khởi tạo phiên thanh toán VNPAY mới cho đơn hàng chưa thanh toán (hỗ trợ đổi kênh QR/Thẻ).
     */
    @PostMapping("/retry/{orderId}")
    public ResponseEntity<ApiResponse<VNPayPaymentInitDTO>> retryPayment(
            @PathVariable("orderId") String orderId,
            @RequestBody(required = false) RetryPaymentRequest body,
            HttpServletRequest request,
            Authentication authentication
    ) {
        String userId = currentUserResolver.resolveOptionalUserId(authentication).orElse(null);
        boolean isAdmin = currentUserResolver.isAdmin(authentication);
        String guestToken = currentUserResolver.extractGuestToken(request);
        PaymentChannel channel = body != null ? body.getPaymentChannel() : null;
        String clientIp = VNPayCryptoUtil.normalizeClientIp(request);

        VNPayPaymentInitDTO init = vnpayPaymentService.retryPaymentForOrder(
                orderId, userId, isAdmin, guestToken, channel, clientIp
        );
        return ResponseEntity.ok(ApiResponse.success(init, "Khởi tạo liên kết thanh toán VNPAY thành công"));
    }

    private Map<String, String> extractQueryParams(HttpServletRequest request) {
        Map<String, String> params = new LinkedHashMap<>();
        if (request == null) {
            return params;
        }
        Enumeration<String> names = request.getParameterNames();
        while (names != null && names.hasMoreElements()) {
            String key = names.nextElement();
            String value = request.getParameter(key);
            if (key != null && value != null) {
                params.put(key, value);
            }
        }
        return params;
    }
}
