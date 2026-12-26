package com.smartpc.modules.order.entity;

import com.smartpc.modules.order.model.*;
import jakarta.persistence.*;
import lombok.*;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

@Entity
@Table(
    name = "orders",
    uniqueConstraints = {
        @UniqueConstraint(name = "uq_orders_order_code", columnNames = "order_code"),
        @UniqueConstraint(name = "uq_orders_idempotency_key", columnNames = "idempotency_key")
    }
)
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class Order {

    @Id
    @Column(name = "order_id", length = 36, nullable = false)
    private String orderId;

    @Column(name = "order_code", length = 32, nullable = false, unique = true)
    private String orderCode;

    @Column(name = "user_id", length = 36)
    private String userId;

    @Column(name = "recipient_name", length = 255, nullable = false)
    private String recipientName;

    @Column(name = "shipping_address", columnDefinition = "text", nullable = false)
    private String shippingAddress;

    @Column(name = "phone", length = 20, nullable = false)
    private String phone;

    @Column(name = "recipient_email", length = 255, nullable = false)
    private String recipientEmail;

    @Enumerated(EnumType.STRING)
    @Column(name = "shipping_method", nullable = false, length = 32)
    @Builder.Default
    private ShippingMethod shippingMethod = ShippingMethod.SMARTSPEED_2H;

    @Column(name = "shipping_carrier", length = 100)
    private String shippingCarrier;

    @Column(name = "tracking_code", length = 100)
    private String trackingCode;

    @Enumerated(EnumType.STRING)
    @Column(name = "payment_method", nullable = false, length = 32)
    @Builder.Default
    private PaymentMethod paymentMethod = PaymentMethod.COD;

    @Enumerated(EnumType.STRING)
    @Column(name = "payment_status", nullable = false, length = 32)
    @Builder.Default
    private PaymentStatus paymentStatus = PaymentStatus.UNPAID;

    @Column(name = "payment_gateway", length = 32)
    private String paymentGateway;

    @Column(name = "payment_channel", length = 32)
    private String paymentChannel;

    @Column(name = "paid_at")
    private LocalDateTime paidAt;

    @Column(name = "confirmed_at")
    private LocalDateTime confirmedAt;

    @Column(name = "shipped_at")
    private LocalDateTime shippedAt;

    @Column(name = "delivered_at")
    private LocalDateTime deliveredAt;

    @Column(name = "cancelled_at")
    private LocalDateTime cancelledAt;

    @Column(name = "refunded_at")
    private LocalDateTime refundedAt;

    @Column(name = "payment_expires_at")
    private LocalDateTime paymentExpiresAt;

    @Enumerated(EnumType.STRING)
    @Column(name = "status", nullable = false, length = 32)
    @Builder.Default
    private OrderStatus status = OrderStatus.PENDING;

    @Column(name = "subtotal_amount", nullable = false)
    @Builder.Default
    private Long subtotalAmount = 0L;

    @Column(name = "total_amount", nullable = false)
    @Builder.Default
    private Long totalAmount = 0L;

    @Column(name = "discount_amount", nullable = false)
    @Builder.Default
    private Long discountAmount = 0L;

    @Column(name = "shipping_fee", nullable = false)
    @Builder.Default
    private Long shippingFee = 0L;

    @Column(name = "voucher_code", length = 50)
    private String voucherCode;

    @Column(name = "note", columnDefinition = "text")
    private String note;

    /** Khách đọc được trên trang đơn hàng và trong email hủy đơn. */
    @Column(name = "cancel_reason", length = 500)
    private String cancelReason;

    /** Ghi chú nội bộ, không đưa vào email hay DTO của khách. */
    @Column(name = "admin_note", columnDefinition = "text")
    private String adminNote;

    @Column(name = "compatibility_bypassed", nullable = false)
    @Builder.Default
    private Boolean compatibilityBypassed = false;

    /** Chống cộng lại tồn kho 2 lần khi hủy đơn. */
    @Column(name = "stock_restored", nullable = false)
    @Builder.Default
    private Boolean stockRestored = false;

    @Column(name = "compatibility_snapshot", columnDefinition = "json")
    private String compatibilitySnapshot;

    @Column(name = "idempotency_key", length = 64)
    private String idempotencyKey;

    @Column(name = "guest_access_token_hash", length = 64)
    private String guestAccessTokenHash;

    @Column(name = "points_earned", nullable = false)
    @Builder.Default
    private Long pointsEarned = 0L;

    @Column(name = "points_awarded_at")
    private LocalDateTime pointsAwardedAt;

    @Enumerated(EnumType.STRING)
    @Column(name = "email_status", nullable = false, length = 16)
    @Builder.Default
    private EmailDeliveryStatus emailStatus = EmailDeliveryStatus.PENDING;

    @Column(name = "created_at", updatable = false)
    private LocalDateTime createdAt;

    @Column(name = "updated_at")
    private LocalDateTime updatedAt;

    @OneToMany(mappedBy = "order", cascade = CascadeType.ALL, orphanRemoval = true)
    @Builder.Default
    private List<OrderDetail> orderDetails = new ArrayList<>();

    public void addOrderDetail(OrderDetail detail) {
        if (detail == null) {
            return;
        }
        detail.setOrder(this);
        this.orderDetails.add(detail);
    }

    @PrePersist
    public void prePersist() {
        if (this.orderId == null || this.orderId.isBlank()) {
            this.orderId = UUID.randomUUID().toString();
        }
        if (this.shippingMethod == null) {
            this.shippingMethod = ShippingMethod.SMARTSPEED_2H;
        }
        if (this.paymentMethod == null) {
            this.paymentMethod = PaymentMethod.COD;
        }
        if (this.paymentStatus == null) {
            this.paymentStatus = PaymentStatus.UNPAID;
        }
        if (this.status == null) {
            this.status = OrderStatus.PENDING;
        }
        if (this.subtotalAmount == null) {
            this.subtotalAmount = 0L;
        }
        if (this.totalAmount == null) {
            this.totalAmount = 0L;
        }
        if (this.discountAmount == null) {
            this.discountAmount = 0L;
        }
        if (this.shippingFee == null) {
            this.shippingFee = 0L;
        }
        if (this.compatibilityBypassed == null) {
            this.compatibilityBypassed = false;
        }
        if (this.stockRestored == null) {
            this.stockRestored = false;
        }
        if (this.pointsEarned == null) {
            this.pointsEarned = 0L;
        }
        if (this.emailStatus == null) {
            this.emailStatus = EmailDeliveryStatus.PENDING;
        }
        LocalDateTime now = LocalDateTime.now();
        if (this.createdAt == null) {
            this.createdAt = now;
        }
        if (this.updatedAt == null) {
            this.updatedAt = now;
        }
    }

    @PreUpdate
    public void preUpdate() {
        this.updatedAt = LocalDateTime.now();
    }
}
