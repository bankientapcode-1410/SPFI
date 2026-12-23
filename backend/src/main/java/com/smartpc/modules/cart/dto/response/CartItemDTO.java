package com.smartpc.modules.cart.dto.response;

import com.fasterxml.jackson.annotation.JsonProperty;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.util.LinkedHashMap;
import java.util.Map;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class CartItemDTO {

    @JsonProperty("cart_item_id")
    private String cartItemId;

    @JsonProperty("product_id")
    private String productId;

    private String name;
    private String brand;

    @JsonProperty("category_code")
    private String categoryCode;

    @JsonProperty("category_name")
    private String categoryName;

    @JsonProperty("image_url")
    private String imageUrl;

    @JsonProperty("unit_price")
    private long unitPrice;

    private int quantity;

    @JsonProperty("line_total")
    private long lineTotal;

    @JsonProperty("available_stock")
    private int availableStock;

    @JsonProperty("is_selected")
    private boolean isSelected;

    @JsonProperty("is_available")
    private boolean isAvailable;

    @JsonProperty("stock_insufficient")
    private boolean stockInsufficient;

    @JsonProperty("unavailable_reason")
    private String unavailableReason;

    @JsonProperty("key_specs")
    @Builder.Default
    private Map<String, Object> keySpecs = new LinkedHashMap<>();
}
