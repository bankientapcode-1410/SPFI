package com.smartpc.modules.order.dto.request;

import com.fasterxml.jackson.annotation.JsonProperty;
import com.smartpc.modules.order.model.OrderStatus;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class UpdateOrderStatusRequest {

    @NotNull(message = "Vui lòng chọn trạng thái đơn hàng")
    private OrderStatus status;

    @Size(max = 100, message = "Đơn vị vận chuyển tối đa 100 ký tự")
    @JsonProperty("shipping_carrier")
    private String shippingCarrier;

    @Size(max = 100, message = "Mã vận đơn tối đa 100 ký tự")
    @JsonProperty("tracking_code")
    private String trackingCode;

    @Size(max = 500, message = "Ghi chú tối đa 500 ký tự")
    private String note;
}
