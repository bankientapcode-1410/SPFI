package com.smartpc.modules.order.dto.response;

import com.fasterxml.jackson.annotation.JsonProperty;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class AdminOrderStatsDTO {

    @JsonProperty("total_orders")
    private long totalOrders;

    @JsonProperty("pending_count")
    private long pendingCount;

    @JsonProperty("confirmed_count")
    private long confirmedCount;

    @JsonProperty("shipping_count")
    private long shippingCount;

    @JsonProperty("delivered_count")
    private long deliveredCount;

    @JsonProperty("cancelled_count")
    private long cancelledCount;

    @JsonProperty("unpaid_vnpay_count")
    private long unpaidVnpayCount;

    @JsonProperty("compatibility_bypassed_count")
    private long compatibilityBypassedCount;

    @JsonProperty("refund_attention_count")
    private long refundAttentionCount;
}
