package com.smartpc.modules.payment.entity;

import com.smartpc.modules.order.entity.Order;
import com.smartpc.modules.payment.model.PaymentGateway;
import com.smartpc.modules.payment.model.PaymentTransactionStatus;
import jakarta.persistence.*;
import lombok.*;

import java.time.LocalDateTime;
import java.util.UUID;

@Entity
@Table(
    name = "payment_transactions",
    uniqueConstraints = @UniqueConstraint(name = "uq_payment_tx_vnp_txn_ref", columnNames = "vnp_txn_ref")
)
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class PaymentTransaction {

    @Id
    @Column(name = "transaction_id", length = 36, nullable = false)
    private String transactionId;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "order_id", nullable = false)
    private Order order;

    @Enumerated(EnumType.STRING)
    @Column(name = "gateway", nullable = false, length = 32)
    @Builder.Default
    private PaymentGateway gateway = PaymentGateway.VNPAY;

    @Column(name = "bank_code_requested", length = 32)
    private String bankCodeRequested;

    @Column(name = "vnp_txn_ref", length = 64, nullable = false, unique = true)
    private String vnpTxnRef;

    /** {@code vnp_CreateDate} đã gửi lúc thanh toán; API hoàn tiền phải gửi lại đúng giá trị này. */
    @Column(name = "vnp_create_date", length = 14)
    private String vnpCreateDate;

    @Column(name = "amount", nullable = false)
    private Long amount;

    @Enumerated(EnumType.STRING)
    @Column(name = "status", nullable = false, length = 32)
    @Builder.Default
    private PaymentTransactionStatus status = PaymentTransactionStatus.PENDING;

    @Column(name = "vnp_transaction_no", length = 64)
    private String vnpTransactionNo;

    @Column(name = "vnp_bank_code", length = 32)
    private String vnpBankCode;

    @Column(name = "vnp_card_type", length = 32)
    private String vnpCardType;

    @Column(name = "vnp_response_code", length = 16)
    private String vnpResponseCode;

    @Column(name = "vnp_transaction_status", length = 16)
    private String vnpTransactionStatus;

    @Column(name = "vnp_pay_date", length = 20)
    private String vnpPayDate;

    @Column(name = "raw_callback_params", columnDefinition = "json")
    private String rawCallbackParams;

    @Column(name = "expires_at", nullable = false)
    private LocalDateTime expiresAt;

    @Column(name = "created_at", updatable = false)
    private LocalDateTime createdAt;

    @Column(name = "updated_at")
    private LocalDateTime updatedAt;

    @PrePersist
    public void prePersist() {
        if (this.transactionId == null || this.transactionId.isBlank()) {
            this.transactionId = UUID.randomUUID().toString();
        }
        if (this.gateway == null) {
            this.gateway = PaymentGateway.VNPAY;
        }
        if (this.status == null) {
            this.status = PaymentTransactionStatus.PENDING;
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
