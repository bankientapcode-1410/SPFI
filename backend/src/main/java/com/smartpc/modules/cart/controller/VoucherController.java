package com.smartpc.modules.cart.controller;

import com.smartpc.common.response.ApiResponse;
import com.smartpc.modules.cart.dto.request.VoucherPreviewRequest;
import com.smartpc.modules.cart.dto.response.VoucherPreviewResponseDTO;
import com.smartpc.modules.cart.service.VoucherService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/vouchers")
@RequiredArgsConstructor
public class VoucherController {

    private final VoucherService voucherService;

    @PostMapping("/preview")
    public ResponseEntity<ApiResponse<VoucherPreviewResponseDTO>> previewVoucher(
            @Valid @RequestBody VoucherPreviewRequest request
    ) {
        VoucherPreviewResponseDTO result = voucherService.previewVoucher(
                request.getVoucherCode(),
                request.getSubtotalAmount()
        );
        return ResponseEntity.ok(ApiResponse.success(result, "Áp dụng mã giảm giá thành công"));
    }
}
