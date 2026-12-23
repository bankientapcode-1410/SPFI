package com.smartpc.modules.cart.dto.request;

import com.fasterxml.jackson.annotation.JsonProperty;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class VoucherPreviewRequest {

    @NotBlank(message = "Vui lòng nhập mã giảm giá")
    @JsonProperty("voucher_code")
    private String voucherCode;

    @Min(value = 0, message = "Tổng tiền tạm tính không hợp lệ")
    @JsonProperty("subtotal_amount")
    private long subtotalAmount;
}
