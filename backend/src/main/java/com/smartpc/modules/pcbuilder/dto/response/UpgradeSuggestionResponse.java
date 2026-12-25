package com.smartpc.modules.pcbuilder.dto.response;

import com.fasterxml.jackson.annotation.JsonProperty;
import com.smartpc.modules.pcbuilder.model.UpgradeGoal;
import com.smartpc.modules.pcbuilder.model.UpgradeOutcomeStatus;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.util.ArrayList;
import java.util.List;

/**
 * Phản hồi đầy đủ của API phân tích điểm nghẽn & đề xuất nâng cấp PC (UC3 / WBS 7.5.8).
 */
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class UpgradeSuggestionResponse {

    @JsonProperty("outcome_status")
    private UpgradeOutcomeStatus outcomeStatus;

    @JsonProperty("budget_vnd")
    private Long budgetVnd;

    private UpgradeGoal goal;

    private BottleneckAnalysisDTO analysis;

    @Builder.Default
    private List<UpgradeOptionDTO> options = new ArrayList<>();

    @JsonProperty("minimum_recommended_budget_vnd")
    private Long minimumRecommendedBudgetVnd;

    @JsonProperty("additional_budget_needed_vnd")
    private Long additionalBudgetNeededVnd;

    @JsonProperty("ai_summary")
    private String aiSummary;

    @JsonProperty("ai_guidance")
    private String aiGuidance;

    @JsonProperty("ai_fallback")
    private boolean aiFallback;

    @JsonProperty("evaluation_time_ms")
    private Double evaluationTimeMs;
}
