package com.smartpc.modules.order.dto.response;

import com.fasterxml.jackson.annotation.JsonFormat;
import com.fasterxml.jackson.annotation.JsonProperty;
import com.smartpc.modules.order.model.*;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.LocalDateTime;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class AdminOrderSummaryDTO {

    @JsonProperty("order_id")
    private String orderId;

    @JsonProperty("order_code")
    private String orderCode;

    @JsonProperty("user_id")
    private String userId;

    @JsonProperty("is_guest_order")
    private boolean guestOrder;

    @JsonProperty("recipient_name")
    private String recipientName;

    private String phone;

    @JsonProperty("recipient_email")
    private String recipientEmail;

    private OrderStatus status;

    @JsonProperty("payment_method")
    private PaymentMethod paymentMethod;

    @JsonProperty("payment_status")
    private PaymentStatus paymentStatus;

    @JsonProperty("payment_gateway")
    private String paymentGateway;

    @JsonProperty("shipping_method")
    private ShippingMethod shippingMethod;

    @JsonProperty("shipping_carrier")
    private String shippingCarrier;

    @JsonProperty("tracking_code")
    private String trackingCode;

    @JsonProperty("total_amount")
    private long totalAmount;

    @JsonProperty("discount_amount")
    private long discountAmount;

    @JsonProperty("item_count")
    private long itemCount;

    @JsonProperty("compatibility_bypassed")
    private boolean compatibilityBypassed;

    /** Có khoản hoàn tiền lỗi, chưa rõ kết quả, hoặc tiền thu thừa chưa hoàn. */
    @JsonProperty("refund_attention")
    private boolean refundAttention;

    @JsonProperty("email_status")
    private EmailDeliveryStatus emailStatus;

    @JsonFormat(pattern = "yyyy-MM-dd'T'HH:mm:ss")
    @JsonProperty("created_at")
    private LocalDateTime createdAt;

    @JsonFormat(pattern = "yyyy-MM-dd'T'HH:mm:ss")
    @JsonProperty("updated_at")
    private LocalDateTime updatedAt;
}
