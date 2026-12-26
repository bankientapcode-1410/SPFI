package com.smartpc.modules.payment.dto.response;

import com.fasterxml.jackson.annotation.JsonFormat;
import com.fasterxml.jackson.annotation.JsonProperty;
import com.smartpc.modules.payment.entity.PaymentRefund;
import com.smartpc.modules.payment.model.RefundStatus;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.LocalDateTime;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class PaymentRefundDTO {

    private RefundStatus status;

    private Long amount;

    @JsonProperty("attempt_count")
    private int attemptCount;

    private String message;

    @JsonProperty("manual_reference")
    private String manualReference;

    @JsonProperty("requested_by_name")
    private String requestedByName;

    @JsonFormat(pattern = "yyyy-MM-dd'T'HH:mm:ss")
    @JsonProperty("last_attempt_at")
    private LocalDateTime lastAttemptAt;

    @JsonFormat(pattern = "yyyy-MM-dd'T'HH:mm:ss")
    @JsonProperty("completed_at")
    private LocalDateTime completedAt;

    public static PaymentRefundDTO from(PaymentRefund refund) {
        return PaymentRefundDTO.builder()
                .status(refund.getStatus())
                .amount(refund.getAmount())
                .attemptCount(refund.getAttemptCount())
                .message(refund.getMessage())
                .manualReference(refund.getManualReference())
                .requestedByName(refund.getRequestedByName())
                .lastAttemptAt(refund.getLastAttemptAt())
                .completedAt(refund.getCompletedAt())
                .build();
    }
}
