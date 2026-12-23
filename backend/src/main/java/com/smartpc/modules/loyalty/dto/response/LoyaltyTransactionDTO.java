package com.smartpc.modules.loyalty.dto.response;

import com.fasterxml.jackson.annotation.JsonFormat;
import com.fasterxml.jackson.annotation.JsonProperty;
import com.smartpc.modules.loyalty.entity.LoyaltyPointTransaction;
import com.smartpc.modules.loyalty.model.LoyaltyTxType;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.LocalDateTime;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class LoyaltyTransactionDTO {

    @JsonProperty("tx_id")
    private String txId;

    @JsonProperty("order_id")
    private String orderId;

    @JsonProperty("tx_type")
    private LoyaltyTxType txType;

    @JsonProperty("points_delta")
    private long pointsDelta;

    @JsonProperty("balance_after")
    private long balanceAfter;

    @JsonProperty("order_amount_vnd")
    private long orderAmountVnd;

    private String description;

    @JsonFormat(pattern = "yyyy-MM-dd'T'HH:mm:ss")
    @JsonProperty("created_at")
    private LocalDateTime createdAt;

    public static LoyaltyTransactionDTO fromEntity(LoyaltyPointTransaction tx) {
        if (tx == null) {
            return null;
        }
        return LoyaltyTransactionDTO.builder()
                .txId(tx.getTxId())
                .orderId(tx.getOrderId())
                .txType(tx.getTxType())
                .pointsDelta(tx.getPointsDelta() != null ? tx.getPointsDelta() : 0L)
                .balanceAfter(tx.getBalanceAfter() != null ? tx.getBalanceAfter() : 0L)
                .orderAmountVnd(tx.getOrderAmountVnd() != null ? tx.getOrderAmountVnd() : 0L)
                .description(tx.getDescription())
                .createdAt(tx.getCreatedAt())
                .build();
    }
}
