package com.smartpc.modules.cart.dto.response;

import com.fasterxml.jackson.annotation.JsonProperty;
import com.smartpc.modules.cart.model.VoucherDiscountType;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class VoucherPreviewResponseDTO {

    @JsonProperty("voucher_code")
    private String voucherCode;

    private String description;

    @JsonProperty("discount_type")
    private VoucherDiscountType discountType;

    @JsonProperty("discount_amount")
    private long discountAmount;

    @JsonProperty("subtotal_amount")
    private long subtotalAmount;

    @JsonProperty("final_amount")
    private long finalAmount;
}
