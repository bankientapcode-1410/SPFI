package com.smartpc.modules.pcbuilder;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.smartpc.modules.ai.service.LlmClient;
import com.smartpc.modules.ai.service.LlmClient.LlmCallException;
import com.smartpc.modules.ai.service.LlmClient.ModelReply;
import com.smartpc.modules.ai.service.LlmClient.Provider;
import com.smartpc.modules.pcbuilder.dto.request.BuildItemInput;
import com.smartpc.modules.pcbuilder.dto.request.UpgradeSuggestionRequest;
import com.smartpc.modules.pcbuilder.dto.response.BottleneckAnalysisDTO;
import com.smartpc.modules.pcbuilder.dto.response.UpgradeActionItemDTO;
import com.smartpc.modules.pcbuilder.dto.response.UpgradeOptionDTO;
import com.smartpc.modules.pcbuilder.model.*;
import com.smartpc.modules.pcbuilder.service.UpgradeAdviceAiNarrator;
import com.smartpc.modules.product.dto.response.ProductSummaryDTO;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.List;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class UpgradeAdviceAiNarratorTest {

    @Mock
    private LlmClient llmClient;

    @Test
    @DisplayName("TC-UC3-12a: LLM trả JSON hợp lệ -> aiFallback = false và map đúng giải thích")
    void parsesValidAiJson() throws Exception {
        UpgradeAdviceAiNarrator narrator = new UpgradeAdviceAiNarrator(llmClient, new ObjectMapper());
        when(llmClient.isConfigured(Provider.GEMINI)).thenReturn(true);
        when(llmClient.call(any(), any(), any(), any())).thenReturn(new ModelReply(
                """
                ```json
                {
                  "summary": "GPU đang là điểm nghẽn chính cho Gaming.",
                  "option_explanations": {
                    "OPT-1": "RTX 4060 giúp tăng mạnh FPS 1080p và tương thích tốt với nguồn cũ."
                  },
                  "guidance": "Ưu tiên OPT-1 ngay."
                }
                ```
                """, true
        ));

        UpgradeAdviceAiNarrator.NarrationResult result = narrator.narrate(
                sampleAnalysis(), List.of(sampleOption()), sampleRequest(),
                UpgradeOutcomeStatus.UPGRADE_AVAILABLE, null
        );

        assertFalse(result.aiFallback());
        assertEquals("GPU đang là điểm nghẽn chính cho Gaming.", result.summary());
        assertEquals("RTX 4060 giúp tăng mạnh FPS 1080p và tương thích tốt với nguồn cũ.",
                result.optionExplanations().get("OPT-1"));
        assertEquals("Ưu tiên OPT-1 ngay.", result.guidance());
    }

    @Test
    @DisplayName("TC-UC3-12b: Không có API key hoặc LLM lỗi -> aiFallback = true, không crash")
    void fallsBackGracefullyWhenUnconfiguredOrFailing() throws Exception {
        UpgradeAdviceAiNarrator narrator = new UpgradeAdviceAiNarrator(llmClient, new ObjectMapper());
        when(llmClient.isConfigured(any())).thenReturn(false);

        UpgradeAdviceAiNarrator.NarrationResult unconfigured = narrator.narrate(
                sampleAnalysis(), List.of(sampleOption()), sampleRequest(),
                UpgradeOutcomeStatus.UPGRADE_AVAILABLE, null
        );
        assertTrue(unconfigured.aiFallback());
        assertFalse(unconfigured.summary().isBlank());
        assertFalse(unconfigured.summary().contains("Rule Engine"));
        assertFalse(unconfigured.optionExplanations().get("OPT-1").isBlank());

        when(llmClient.isConfigured(Provider.GEMINI)).thenReturn(true);
        when(llmClient.call(any(), any(), any(), any())).thenThrow(new LlmCallException(503, "overload"));

        UpgradeAdviceAiNarrator.NarrationResult failed = narrator.narrate(
                sampleAnalysis(), List.of(sampleOption()), sampleRequest(),
                UpgradeOutcomeStatus.BUDGET_TOO_LOW, 8_000_000L
        );
        assertTrue(failed.aiFallback());
        assertTrue(failed.guidance().contains("8.000.000đ"));
    }

    private BottleneckAnalysisDTO sampleAnalysis() {
        return BottleneckAnalysisDTO.builder()
                .bottleneckType(BottleneckType.GPU_BOUND)
                .bottleneckSeverity(BottleneckSeverity.MEDIUM)
                .bottleneckSlot("GPU")
                .bottleneckPercent(22.0)
                .balanceIndex(74)
                .upgradePotentialScore(85)
                .headline("Phát hiện điểm nghẽn đồ họa (GPU Bound)")
                .build();
    }

    private UpgradeOptionDTO sampleOption() {
        return UpgradeOptionDTO.builder()
                .optionId("OPT-1")
                .title("Nâng cấp Card đồ họa")
                .totalUpgradeCostVnd(7_990_000L)
                .actions(List.of(UpgradeActionItemDTO.builder()
                        .actionType(UpgradeActionType.REPLACE)
                        .slotCode("GPU")
                        .reasonTag("Giải quyết điểm nghẽn GPU")
                        .recommendedProduct(ProductSummaryDTO.builder()
                                .productId("gpu-1").name("RTX 4060").price(7_990_000).build())
                        .build()))
                .build();
    }

    private UpgradeSuggestionRequest sampleRequest() {
        return UpgradeSuggestionRequest.builder()
                .currentItems(List.of(BuildItemInput.builder().productId("cpu-1").quantity(1).slotCode("CPU").build()))
                .budgetVnd(10_000_000L)
                .goal(UpgradeGoal.GAMING)
                .build();
    }
}
