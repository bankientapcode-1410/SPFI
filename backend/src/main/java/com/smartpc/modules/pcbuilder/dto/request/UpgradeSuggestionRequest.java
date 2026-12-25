package com.smartpc.modules.pcbuilder.dto.request;

import com.fasterxml.jackson.annotation.JsonProperty;
import com.smartpc.modules.pcbuilder.model.UpgradeGoal;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Size;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.util.ArrayList;
import java.util.List;

/**
 * Request phân tích điểm nghẽn và đề xuất nâng cấp PC (UC3 / WBS 7.5.8).
 */
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class UpgradeSuggestionRequest {

    @Valid
    @JsonProperty("current_items")
    @Builder.Default
    private List<BuildItemInput> currentItems = new ArrayList<>();

    @JsonProperty("budget_vnd")
    private Long budgetVnd;

    private UpgradeGoal goal;

    @Size(max = 200, message = "Ghi chú nhu cầu tối đa 200 ký tự")
    @JsonProperty("goal_note")
    private String goalNote;

    @JsonProperty("max_options")
    private Integer maxOptions;
}
