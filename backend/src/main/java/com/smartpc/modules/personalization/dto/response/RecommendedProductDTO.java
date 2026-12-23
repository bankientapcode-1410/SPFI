package com.smartpc.modules.personalization.dto.response;

import com.fasterxml.jackson.annotation.JsonProperty;
import com.smartpc.modules.personalization.model.RecommendationReasonSource;
import com.smartpc.modules.product.dto.response.ProductSummaryDTO;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class RecommendedProductDTO {

    private ProductSummaryDTO product;

    private double score;

    @JsonProperty("reason_source")
    private RecommendationReasonSource reasonSource;

    @JsonProperty("reason_text")
    private String reasonText;
}
