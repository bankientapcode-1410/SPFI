package com.smartpc.modules.payment.entity;

import com.smartpc.modules.payment.model.RefundStatus;
import jakarta.persistence.*;
import lombok.*;

import java.time.LocalDateTime;
import java.util.UUID;

/** Mỗi giao dịch thanh toán có tối đa một dòng; gửi lại là cập nhật chính dòng đó. */
@Entity
@Table(
    name = "payment_refunds",
    uniqueConstraints = @UniqueConstraint(name = "uq_payment_refund_tx", columnNames = "transaction_id")
)
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class PaymentRefund {

    @Id
    @Column(name = "refund_id", length = 36, nullable = false)
    private String refundId;

    @Column(name = "transaction_id", length = 36, nullable = false, updatable = false)
    private String transactionId;

    @Column(name = "order_id", length = 36, nullable = false, updatable = false)
    private String orderId;

    @Column(name = "amount", nullable = false, updatable = false)
    private Long amount;

    @Enumerated(EnumType.STRING)
    @Column(name = "status", nullable = false, length = 32)
    @Builder.Default
    private RefundStatus status = RefundStatus.PENDING;

    @Column(name = "request_id", length = 32)
    private String requestId;

    @Column(name = "attempt_count", nullable = false)
    private int attemptCount;

    @Column(name = "vnp_response_code", length = 16)
    private String vnpResponseCode;

    @Column(name = "vnp_transaction_status", length = 16)
    private String vnpTransactionStatus;

    @Column(name = "vnp_refund_transaction_no", length = 64)
    private String vnpRefundTransactionNo;

    @Column(name = "message")
    private String message;

    @Column(name = "manual_reference", length = 100)
    private String manualReference;

    @Column(name = "requested_by_user_id", length = 36)
    private String requestedByUserId;

    @Column(name = "requested_by_name", nullable = false)
    private String requestedByName;

    @Column(name = "last_attempt_at")
    private LocalDateTime lastAttemptAt;

    @Column(name = "completed_at")
    private LocalDateTime completedAt;

    @Column(name = "created_at", nullable = false, updatable = false)
    private LocalDateTime createdAt;

    @Column(name = "updated_at", nullable = false)
    private LocalDateTime updatedAt;

    @PrePersist
    public void prePersist() {
        if (this.refundId == null || this.refundId.isBlank()) {
            this.refundId = UUID.randomUUID().toString();
        }
        LocalDateTime now = LocalDateTime.now();
        this.createdAt = now;
        this.updatedAt = now;
    }

    @PreUpdate
    public void preUpdate() {
        this.updatedAt = LocalDateTime.now();
    }
}
