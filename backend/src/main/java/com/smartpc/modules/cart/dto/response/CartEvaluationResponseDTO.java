package com.smartpc.modules.cart.dto.response;

import com.fasterxml.jackson.annotation.JsonProperty;
import com.smartpc.modules.ruleengine.dto.CompatibilityResult;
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
public class CartEvaluationResponseDTO {

    private CompatibilityResult compatibility;

    @JsonProperty("violating_product_ids")
    @Builder.Default
    private List<String> violatingProductIds = new ArrayList<>();

    @JsonProperty("requires_bypass_on_checkout")
    private boolean requiresBypassOnCheckout;

    @JsonProperty("has_hardware_items")
    private boolean hasHardwareItems;

    @JsonProperty("power_telemetry")
    private PowerTelemetryDTO powerTelemetry;

    @JsonProperty("builder_fix_url")
    private String builderFixUrl;

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class PowerTelemetryDTO {
        @JsonProperty("estimated_tdp_w")
        private double estimatedTdpW;

        @JsonProperty("recommended_psu_w")
        private int recommendedPsuW;

        @JsonProperty("selected_psu_wattage_w")
        private Integer selectedPsuWattageW;

        @JsonProperty("psu_load_percent")
        private Double psuLoadPercent;

        @JsonProperty("power_status")
        private String powerStatus;
    }
}
