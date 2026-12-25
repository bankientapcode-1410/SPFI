package com.smartpc.modules.pcbuilder.dto.response;

import com.fasterxml.jackson.annotation.JsonProperty;
import com.smartpc.modules.pcbuilder.model.BottleneckSeverity;
import com.smartpc.modules.pcbuilder.model.BottleneckType;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.util.ArrayList;
import java.util.List;

/**
 * Kết quả phân tích điểm nghẽn và tiềm năng nâng cấp cấu hình PC (UC3 / WBS 7.5.8).
 */
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class BottleneckAnalysisDTO {

    @JsonProperty("bottleneck_type")
    private BottleneckType bottleneckType;

    @JsonProperty("bottleneck_severity")
    private BottleneckSeverity bottleneckSeverity;

    @JsonProperty("bottleneck_slot")
    private String bottleneckSlot;

    @JsonProperty("bottleneck_percent")
    private Double bottleneckPercent;

    @JsonProperty("balance_index")
    private Integer balanceIndex;

    @JsonProperty("balance_label")
    private String balanceLabel;

    @JsonProperty("estimated_tdp_w")
    private Double estimatedTdpW;

    @JsonProperty("recommended_psu_w")
    private Integer recommendedPsuW;

    @JsonProperty("selected_psu_wattage_w")
    private Integer selectedPsuWattageW;

    @JsonProperty("psu_load_percent")
    private Double psuLoadPercent;

    @JsonProperty("upgrade_potential_score")
    private Integer upgradePotentialScore;

    @JsonProperty("platform_aging")
    private boolean platformAging;

    private String headline;

    @JsonProperty("component_assessments")
    @Builder.Default
    private List<ComponentAssessmentDTO> componentAssessments = new ArrayList<>();
}
