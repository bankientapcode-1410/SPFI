package com.smartpc.modules.cart.dto.request;

import com.fasterxml.jackson.annotation.JsonProperty;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.util.List;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class CartEvaluateRequest {

    @JsonProperty("product_ids")
    private List<String> productIds;

    private List<CartItemInput> items;

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class CartItemInput {
        @JsonProperty("product_id")
        private String productId;

        private Integer quantity;
    }
}
