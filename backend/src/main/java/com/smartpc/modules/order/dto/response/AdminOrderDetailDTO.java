package com.smartpc.modules.order.dto.response;

import com.fasterxml.jackson.annotation.JsonFormat;
import com.fasterxml.jackson.annotation.JsonProperty;
import com.fasterxml.jackson.annotation.JsonRawValue;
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
public class AdminOrderDetailDTO {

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

    @JsonProperty("shipping_address")
    private String shippingAddress;

    private OrderStatus status;

    @JsonProperty("payment_method")
    private PaymentMethod paymentMethod;

    @JsonProperty("payment_status")
    private PaymentStatus paymentStatus;

    @JsonProperty("payment_gateway")
    private String paymentGateway;

    @JsonProperty("payment_channel")
    private String paymentChannel;

    @JsonFormat(pattern = "yyyy-MM-dd'T'HH:mm:ss")
    @JsonProperty("payment_expires_at")
    private LocalDateTime paymentExpiresAt;

    @JsonProperty("email_status")
    private EmailDeliveryStatus emailStatus;

    @JsonProperty("shipping_method")
    private ShippingMethod shippingMethod;

    @JsonProperty("shipping_carrier")
    private String shippingCarrier;

    @JsonProperty("tracking_code")
    private String trackingCode;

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

    @JsonProperty("points_earned")
    private long pointsEarned;

    @JsonFormat(pattern = "yyyy-MM-dd'T'HH:mm:ss")
    @JsonProperty("points_awarded_at")
    private LocalDateTime pointsAwardedAt;

    private String note;

    @JsonProperty("cancel_reason")
    private String cancelReason;

    @JsonProperty("admin_note")
    private String adminNote;

    @JsonProperty("stock_restored")
    private boolean stockRestored;

    @JsonProperty("compatibility_bypassed")
    private boolean compatibilityBypassed;

    /** Có khoản hoàn tiền lỗi, chưa rõ kết quả, hoặc tiền thu thừa chưa hoàn. */
    @JsonProperty("refund_attention")
    private boolean refundAttention;

    @JsonFormat(pattern = "yyyy-MM-dd'T'HH:mm:ss")
    @JsonProperty("created_at")
    private LocalDateTime createdAt;

    @JsonFormat(pattern = "yyyy-MM-dd'T'HH:mm:ss")
    @JsonProperty("updated_at")
    private LocalDateTime updatedAt;

    @JsonFormat(pattern = "yyyy-MM-dd'T'HH:mm:ss")
    @JsonProperty("paid_at")
    private LocalDateTime paidAt;

    @JsonFormat(pattern = "yyyy-MM-dd'T'HH:mm:ss")
    @JsonProperty("confirmed_at")
    private LocalDateTime confirmedAt;

    @JsonFormat(pattern = "yyyy-MM-dd'T'HH:mm:ss")
    @JsonProperty("shipped_at")
    private LocalDateTime shippedAt;

    @JsonFormat(pattern = "yyyy-MM-dd'T'HH:mm:ss")
    @JsonProperty("delivered_at")
    private LocalDateTime deliveredAt;

    @JsonFormat(pattern = "yyyy-MM-dd'T'HH:mm:ss")
    @JsonProperty("cancelled_at")
    private LocalDateTime cancelledAt;

    @JsonFormat(pattern = "yyyy-MM-dd'T'HH:mm:ss")
    @JsonProperty("refunded_at")
    private LocalDateTime refundedAt;

    @Builder.Default
    private List<OrderDetailItemDTO> items = new ArrayList<>();

    /** JSON đã lưu lúc đặt hàng, trả nguyên dạng object. */
    @JsonRawValue
    @JsonProperty("compatibility_snapshot")
    private String compatibilitySnapshot;

    @Builder.Default
    @JsonProperty("payment_transactions")
    private List<AdminPaymentTransactionDTO> paymentTransactions = new ArrayList<>();

    @Builder.Default
    @JsonProperty("status_history")
    private List<OrderStatusHistoryDTO> statusHistory = new ArrayList<>();

    /** {@code null} với đơn của khách vãng lai. */
    @JsonProperty("customer_summary")
    private AdminOrderCustomerDTO customerSummary;
}
