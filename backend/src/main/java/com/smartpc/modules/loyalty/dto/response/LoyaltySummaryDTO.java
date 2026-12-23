package com.smartpc.modules.loyalty.dto.response;

import com.fasterxml.jackson.annotation.JsonProperty;
import com.smartpc.modules.loyalty.model.MemberTier;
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
public class LoyaltySummaryDTO {

    @JsonProperty("loyalty_points")
    private long loyaltyPoints;

    @JsonProperty("lifetime_spent_vnd")
    private long lifetimeSpentVnd;

    @JsonProperty("member_tier")
    private MemberTier memberTier;

    @JsonProperty("next_tier")
    private MemberTier nextTier;

    @JsonProperty("points_to_next_tier")
    private long pointsToNextTier;

    @JsonProperty("progress_percent")
    private int progressPercent;

    @JsonProperty("earn_rate_vnd_per_point")
    private long earnRateVndPerPoint;

    @Builder.Default
    private List<TierThresholdDTO> tiers = new ArrayList<>();

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class TierThresholdDTO {
        private MemberTier tier;

        @JsonProperty("min_points")
        private long minPoints;

        @JsonProperty("max_points")
        private Long maxPoints;
    }
}
