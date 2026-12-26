package com.smartpc.modules.order.dto.response;

import com.fasterxml.jackson.annotation.JsonFormat;
import com.fasterxml.jackson.annotation.JsonProperty;
import com.smartpc.modules.payment.dto.response.PaymentRefundDTO;
import com.smartpc.modules.payment.model.PaymentGateway;
import com.smartpc.modules.payment.model.PaymentTransactionStatus;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.LocalDateTime;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class AdminPaymentTransactionDTO {

    @JsonProperty("transaction_id")
    private String transactionId;

    private PaymentGateway gateway;

    @JsonProperty("vnp_txn_ref")
    private String vnpTxnRef;

    private Long amount;

    private PaymentTransactionStatus status;

    @JsonProperty("vnp_transaction_no")
    private String vnpTransactionNo;

    @JsonProperty("vnp_bank_code")
    private String vnpBankCode;

    @JsonProperty("vnp_response_code")
    private String vnpResponseCode;

    /** Admin được gửi hoặc gửi lại yêu cầu hoàn tiền cho giao dịch này. */
    private boolean refundable;

    /** {@code null} khi chưa có khoản hoàn tiền. */
    private PaymentRefundDTO refund;

    @JsonFormat(pattern = "yyyy-MM-dd'T'HH:mm:ss")
    @JsonProperty("created_at")
    private LocalDateTime createdAt;
}
