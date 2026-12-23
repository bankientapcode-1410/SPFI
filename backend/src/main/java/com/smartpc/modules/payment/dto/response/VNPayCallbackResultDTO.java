package com.smartpc.modules.payment.dto.response;

import com.fasterxml.jackson.annotation.JsonFormat;
import com.fasterxml.jackson.annotation.JsonProperty;
import com.smartpc.modules.order.model.OrderStatus;
import com.smartpc.modules.order.model.PaymentStatus;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.LocalDateTime;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class VNPayCallbackResultDTO {

    @JsonProperty("signature_valid")
    private boolean signatureValid;

    @JsonProperty("payment_succeeded")
    private boolean paymentSucceeded;

    @JsonProperty("order_id")
    private String orderId;

    @JsonProperty("order_code")
    private String orderCode;

    @JsonProperty("payment_status")
    private PaymentStatus paymentStatus;

    @JsonProperty("order_status")
    private OrderStatus orderStatus;

    private Long amount;

    @JsonProperty("vnp_txn_ref")
    private String vnpTxnRef;

    @JsonProperty("vnp_transaction_no")
    private String vnpTransactionNo;

    @JsonProperty("vnp_bank_code")
    private String vnpBankCode;

    @JsonProperty("vnp_card_type")
    private String vnpCardType;

    @JsonProperty("vnp_response_code")
    private String vnpResponseCode;

    @JsonProperty("response_message")
    private String responseMessage;

    @JsonFormat(pattern = "yyyy-MM-dd'T'HH:mm:ss")
    @JsonProperty("paid_at")
    private LocalDateTime paidAt;

    @JsonProperty("can_retry")
    private boolean canRetry;

    @JsonProperty("late_payment_detected")
    private boolean latePaymentDetected;

    /** VNPAY đã báo thành công trên Return URL nhưng IPN chưa về nên đơn chưa PAID. */
    @JsonProperty("awaiting_ipn")
    private boolean awaitingIpn;
}
