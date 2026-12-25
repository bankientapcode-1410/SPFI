package com.smartpc.modules.pcbuilder.dto.response;

import com.fasterxml.jackson.annotation.JsonProperty;
import com.smartpc.modules.pcbuilder.model.UpgradeActionType;
import com.smartpc.modules.product.dto.response.ProductSummaryDTO;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

/**
 * Một hành động thay thế hoặc bổ sung linh kiện trong phương án nâng cấp (UC3 / WBS 7.5.8).
 */
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class UpgradeActionItemDTO {

    @JsonProperty("action_type")
    private UpgradeActionType actionType;

    @JsonProperty("slot_code")
    private String slotCode;

    @JsonProperty("current_product_id")
    private String currentProductId;

    @JsonProperty("current_product_name")
    private String currentProductName;

    @JsonProperty("recommended_product")
    private ProductSummaryDTO recommendedProduct;

    private Integer quantity;

    @JsonProperty("reason_tag")
    private String reasonTag;
}
