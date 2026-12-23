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
public class OrderDetailItemDTO {

    @JsonProperty("order_detail_id")
    private String orderDetailId;

    @JsonProperty("product_id")
    private String productId;

    @JsonProperty("product_name")
    private String productName;

    @JsonProperty("category_code")
    private String categoryCode;

    @JsonProperty("image_url")
    private String imageUrl;

    private int quantity;

    @JsonProperty("unit_price")
    private long unitPrice;

    @JsonProperty("line_total")
    private long lineTotal;
}
