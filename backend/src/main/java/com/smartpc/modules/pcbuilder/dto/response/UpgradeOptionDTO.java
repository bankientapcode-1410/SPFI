package com.smartpc.modules.pcbuilder.dto.response;

import com.fasterxml.jackson.annotation.JsonProperty;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.util.ArrayList;
import java.util.List;

/**
 * Một phương án nâng cấp đã được Rule Engine xác thực tương thích (UC3 / WBS 7.5.8).
 */
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class UpgradeOptionDTO {

    @JsonProperty("option_id")
    private String optionId;

    @JsonProperty("priority_rank")
    private Integer priorityRank;

    private String title;

    private String badge;

    @JsonProperty("is_combo")
    private boolean isCombo;

    @JsonProperty("total_upgrade_cost_vnd")
    private Long totalUpgradeCostVnd;

    @JsonProperty("remaining_budget_vnd")
    private Long remainingBudgetVnd;

    @JsonProperty("rule_engine_verified")
    private boolean ruleEngineVerified;

    @JsonProperty("remaining_warnings_count")
    private Integer remainingWarningsCount;

    @JsonProperty("score_gain")
    private Double scoreGain;

    @JsonProperty("before_metrics")
    private UpgradeMetricsSnapshotDTO beforeMetrics;

    @JsonProperty("after_metrics")
    private UpgradeMetricsSnapshotDTO afterMetrics;

    @Builder.Default
    private List<UpgradeActionItemDTO> actions = new ArrayList<>();

    @JsonProperty("compatibility_notes")
    @Builder.Default
    private List<String> compatibilityNotes = new ArrayList<>();

    @JsonProperty("ai_explanation")
    private String aiExplanation;
}
