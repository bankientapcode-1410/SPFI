package com.smartpc.modules.payment.dto.request;

import com.fasterxml.jackson.annotation.JsonProperty;
import com.smartpc.modules.payment.model.PaymentChannel;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class RetryPaymentRequest {

    @JsonProperty("payment_channel")
    private PaymentChannel paymentChannel;
}
