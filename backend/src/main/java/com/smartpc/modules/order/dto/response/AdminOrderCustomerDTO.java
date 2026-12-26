package com.smartpc.modules.order.dto.response;

import com.fasterxml.jackson.annotation.JsonProperty;
import com.smartpc.modules.loyalty.model.MemberTier;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class AdminOrderCustomerDTO {

    @JsonProperty("user_id")
    private String userId;

    private String name;

    private String email;

    private String phone;

    @JsonProperty("is_active")
    private boolean active;

    @JsonProperty("member_tier")
    private MemberTier memberTier;

    @JsonProperty("loyalty_points")
    private long loyaltyPoints;

    @JsonProperty("total_orders")
    private long totalOrders;

    @JsonProperty("cancelled_orders")
    private long cancelledOrders;

    @JsonProperty("delivered_orders")
    private long deliveredOrders;

    @JsonProperty("failed_deliveries")
    private long failedDeliveries;

    @JsonProperty("high_cancel_risk")
    private boolean highCancelRisk;
}
