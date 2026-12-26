package com.smartpc.modules.payment.dto.request;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import lombok.Getter;
import lombok.NoArgsConstructor;

@Getter
@NoArgsConstructor
public class ManualRefundRequest {

    private static final String REFERENCE_MESSAGE = "Vui lòng nhập mã giao dịch hoàn tiền (từ 3 đến 100 ký tự)";

    @NotNull(message = REFERENCE_MESSAGE)
    @Size(min = 3, max = 100, message = REFERENCE_MESSAGE)
    private String reference;

    /** Cắt khoảng trắng trước khi kiểm tra độ dài. */
    public void setReference(String reference) {
        this.reference = reference == null ? null : reference.trim();
    }
}
