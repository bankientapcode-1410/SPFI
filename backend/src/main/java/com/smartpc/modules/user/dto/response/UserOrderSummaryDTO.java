package com.smartpc.modules.user.dto.response;

import com.fasterxml.jackson.annotation.JsonFormat;
import com.fasterxml.jackson.annotation.JsonProperty;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.LocalDateTime;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class UserOrderSummaryDTO {

    @JsonProperty("order_id")
    private String orderId;

    private String status;

    @JsonProperty("payment_method")
    private String paymentMethod;

    @JsonProperty("payment_status")
    private String paymentStatus;

    @JsonProperty("total_amount")
    private Integer totalAmount;

    @JsonProperty("discount_amount")
    private Integer discountAmount;

    @JsonProperty("shipping_address")
    private String shippingAddress;

    private String phone;

    @JsonProperty("item_count")
    private Long itemCount;

    @JsonProperty("created_at")
    @JsonFormat(pattern = "yyyy-MM-dd'T'HH:mm:ss")
    private LocalDateTime createdAt;
}
