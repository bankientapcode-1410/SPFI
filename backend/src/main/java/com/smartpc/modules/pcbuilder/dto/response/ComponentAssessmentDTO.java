package com.smartpc.modules.pcbuilder.dto.response;

import com.fasterxml.jackson.annotation.JsonProperty;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

/**
 * Đánh giá phân khúc và vai trò của từng linh kiện hiện có trong cấu hình (UC3 / WBS 7.5.8).
 */
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class ComponentAssessmentDTO {

    @JsonProperty("slot_code")
    private String slotCode;

    @JsonProperty("product_id")
    private String productId;

    @JsonProperty("product_name")
    private String productName;

    @JsonProperty("benchmark_score")
    private Double benchmarkScore;

    @JsonProperty("tier_label")
    private String tierLabel;

    @JsonProperty("is_bottleneck")
    private boolean isBottleneck;

    private String note;
}
