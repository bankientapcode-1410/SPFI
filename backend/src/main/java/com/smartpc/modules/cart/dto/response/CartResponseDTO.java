package com.smartpc.modules.cart.dto.response;

import com.fasterxml.jackson.annotation.JsonProperty;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.util.ArrayList;
import java.util.List;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class CartResponseDTO {

    @JsonProperty("cart_id")
    private String cartId;

    @JsonProperty("total_items_count")
    private int totalItemsCount;

    @JsonProperty("selected_items_count")
    private int selectedItemsCount;

    @JsonProperty("selected_subtotal")
    private long selectedSubtotal;

    @JsonProperty("has_stock_issues")
    private boolean hasStockIssues;

    @Builder.Default
    private List<CartItemDTO> items = new ArrayList<>();
}
