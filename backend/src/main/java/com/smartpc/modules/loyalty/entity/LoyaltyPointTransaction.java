package com.smartpc.modules.loyalty.entity;

import com.smartpc.modules.loyalty.model.LoyaltyTxType;
import jakarta.persistence.*;
import lombok.*;

import java.time.LocalDateTime;
import java.util.UUID;

@Entity
@Table(
        name = "loyalty_point_transactions",
        uniqueConstraints = {
                @UniqueConstraint(name = "uq_loyalty_tx_order_type", columnNames = {"order_id", "tx_type"})
        }
)
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class LoyaltyPointTransaction {

    @Id
    @Column(name = "tx_id", length = 36, nullable = false)
    private String txId;

    @Column(name = "user_id", length = 36, nullable = false)
    private String userId;

    @Column(name = "order_id", length = 36)
    private String orderId;

    @Enumerated(EnumType.STRING)
    @Column(name = "tx_type", length = 32, nullable = false)
    private LoyaltyTxType txType;

    @Column(name = "points_delta", nullable = false)
    private Long pointsDelta;

    @Column(name = "balance_after", nullable = false)
    private Long balanceAfter;

    @Column(name = "order_amount_vnd", nullable = false)
    @Builder.Default
    private Long orderAmountVnd = 0L;

    @Column(name = "description", length = 255, nullable = false)
    private String description;

    @Column(name = "created_at", nullable = false, updatable = false)
    private LocalDateTime createdAt;

    @PrePersist
    public void prePersist() {
        if (this.txId == null || this.txId.isBlank()) {
            this.txId = UUID.randomUUID().toString();
        }
        if (this.orderAmountVnd == null) {
            this.orderAmountVnd = 0L;
        }
        if (this.createdAt == null) {
            this.createdAt = LocalDateTime.now();
        }
    }
}
