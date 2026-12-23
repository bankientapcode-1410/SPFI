package com.smartpc.modules.personalization.dto.response;

import com.fasterxml.jackson.annotation.JsonProperty;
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
public class RecommendationsResponseDTO {

    @JsonProperty("is_personalized")
    private boolean personalized;

    @JsonProperty("signal_counts")
    @Builder.Default
    private SignalCountsDTO signalCounts = new SignalCountsDTO();

    @Builder.Default
    private List<RecommendedProductDTO> items = new ArrayList<>();

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class SignalCountsDTO {
        private int purchased;
        private int bookmarked;
        private int watched;
    }
}
