package com.smartpc.modules.pcbuilder.dto.response;

import com.fasterxml.jackson.annotation.JsonProperty;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

/**
 * Ảnh chụp chỉ số hiệu năng & điện năng trước/sau khi áp dụng phương án nâng cấp (UC3 / WBS 7.5.8).
 */
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class UpgradeMetricsSnapshotDTO {

    @JsonProperty("balance_index")
    private Integer balanceIndex;

    @JsonProperty("estimated_tdp_w")
    private Double estimatedTdpW;

    @JsonProperty("recommended_psu_w")
    private Integer recommendedPsuW;
}
