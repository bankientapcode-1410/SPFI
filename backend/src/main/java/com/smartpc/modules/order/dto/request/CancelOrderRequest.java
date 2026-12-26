package com.smartpc.modules.order.dto.request;

import com.fasterxml.jackson.annotation.JsonProperty;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

/** Lý do hủy do {@code OrderStatusTransitionValidator} kiểm tra để trả đúng mã ORDER_CANCEL_REASON_REQUIRED. */
@Data
@NoArgsConstructor
@AllArgsConstructor
public class CancelOrderRequest {

    @JsonProperty("cancel_reason")
    private String cancelReason;
}
