package com.smartpc.modules.order.dto.response;

import com.fasterxml.jackson.annotation.JsonFormat;
import com.fasterxml.jackson.annotation.JsonProperty;
import com.smartpc.modules.order.model.OrderActorType;
import com.smartpc.modules.order.model.OrderStatus;
import com.smartpc.modules.order.model.PaymentStatus;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.LocalDateTime;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class OrderStatusHistoryDTO {

    @JsonProperty("from_status")
    private OrderStatus fromStatus;

    @JsonProperty("to_status")
    private OrderStatus toStatus;

    @JsonProperty("from_payment_status")
    private PaymentStatus fromPaymentStatus;

    @JsonProperty("to_payment_status")
    private PaymentStatus toPaymentStatus;

    @JsonProperty("changed_by_name")
    private String changedByName;

    @JsonProperty("actor_type")
    private OrderActorType actorType;

    private String reason;

    @JsonProperty("shipping_carrier")
    private String shippingCarrier;

    @JsonProperty("tracking_code")
    private String trackingCode;

    @JsonFormat(pattern = "yyyy-MM-dd'T'HH:mm:ss")
    @JsonProperty("created_at")
    private LocalDateTime createdAt;
}
