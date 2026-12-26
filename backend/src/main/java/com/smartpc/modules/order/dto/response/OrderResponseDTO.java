package com.smartpc.modules.order.dto.response;

import com.fasterxml.jackson.annotation.JsonFormat;
import com.fasterxml.jackson.annotation.JsonProperty;
import com.smartpc.modules.order.model.*;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class OrderResponseDTO {

    @JsonProperty("order_id")
    private String orderId;

    @JsonProperty("order_code")
    private String orderCode;

    private OrderStatus status;

    @JsonProperty("payment_method")
    private PaymentMethod paymentMethod;

    @JsonProperty("payment_status")
    private PaymentStatus paymentStatus;

    @JsonProperty("payment_gateway")
    private String paymentGateway;

    @JsonProperty("payment_channel")
    private String paymentChannel;

    @JsonProperty("payment_url")
    private String paymentUrl;

    @JsonFormat(pattern = "yyyy-MM-dd'T'HH:mm:ss")
    @JsonProperty("payment_expires_at")
    private LocalDateTime paymentExpiresAt;

    @JsonFormat(pattern = "yyyy-MM-dd'T'HH:mm:ss")
    @JsonProperty("paid_at")
    private LocalDateTime paidAt;

    @JsonProperty("vnp_transaction_no")
    private String vnpTransactionNo;

    @JsonProperty("shipping_method")
    private ShippingMethod shippingMethod;

    @JsonProperty("shipping_carrier")
    private String shippingCarrier;

    @JsonProperty("tracking_code")
    private String trackingCode;

    @JsonProperty("recipient_name")
    private String recipientName;

    private String phone;

    @JsonProperty("recipient_email")
    private String recipientEmail;

    @JsonProperty("shipping_address")
    private String shippingAddress;

    @JsonProperty("subtotal_amount")
    private long subtotalAmount;

    @JsonProperty("discount_amount")
    private long discountAmount;

    @JsonProperty("shipping_fee")
    private long shippingFee;

    @JsonProperty("total_amount")
    private long totalAmount;

    @JsonProperty("voucher_code")
    private String voucherCode;

    private String note;

    @JsonProperty("cancel_reason")
    private String cancelReason;

    @JsonProperty("compatibility_bypassed")
    private boolean compatibilityBypassed;

    @JsonProperty("email_status")
    private EmailDeliveryStatus emailStatus;

    @JsonProperty("points_earned")
    private long pointsEarned;

    @JsonProperty("guest_access_token")
    private String guestAccessToken;

    @JsonFormat(pattern = "yyyy-MM-dd'T'HH:mm:ss")
    @JsonProperty("created_at")
    private LocalDateTime createdAt;

    @Builder.Default
    private List<OrderDetailItemDTO> items = new ArrayList<>();
}
