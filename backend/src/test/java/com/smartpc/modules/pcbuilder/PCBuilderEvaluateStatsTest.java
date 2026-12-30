package com.smartpc.modules.pcbuilder;

import com.smartpc.modules.pcbuilder.controller.PCBuilderController;
import com.smartpc.modules.pcbuilder.dto.response.BuildTelemetryDTO;
import com.smartpc.modules.pcbuilder.dto.response.PCBuilderEvaluateResponse;
import com.smartpc.modules.pcbuilder.service.PCBuilderEvaluationService;
import com.smartpc.modules.ruleengine.dto.CompatibilityResult;
import com.smartpc.modules.ruleengine.repository.CompatCheckStatsRepository;
import com.smartpc.modules.ruleengine.service.CompatCheckStatsRecorder;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import java.util.List;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.argThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class PCBuilderEvaluateStatsTest {

    private final PCBuilderEvaluationService evaluationService = mock(PCBuilderEvaluationService.class);
    private final CompatCheckStatsRepository repository = mock(CompatCheckStatsRepository.class);
    private final CompatCheckStatsRecorder recorder = new CompatCheckStatsRecorder(repository);
    private final MockMvc mockMvc = MockMvcBuilders.standaloneSetup(
            new PCBuilderController(evaluationService, null, null, null, null, recorder)).build();

    @Test
    @DisplayName("TC-UC8-11: /evaluate ghi nhận một lượt kiểm tra")
    void recordsEvaluation() throws Exception {
        evaluate(CompatibilityResult.builder().isCompatible(true).build());
        recorder.flush();
        verify(repository).addAll(argThat(days -> days.values().iterator().next().totalChecks() == 1));
    }

    @Test
    @DisplayName("TC-UC8-11: Lỗi khi ghi nhận không làm hỏng /evaluate")
    void survivesBrokenStats() throws Exception {
        evaluate(CompatibilityResult.builder().isCompatible(true).errors(null).build());
        recorder.flush();
        verifyNoInteractions(repository);
    }

    private void evaluate(CompatibilityResult result) throws Exception {
        when(evaluationService.evaluateBuild(any())).thenReturn(PCBuilderEvaluateResponse.builder()
                .compatibility(result)
                .telemetry(BuildTelemetryDTO.builder().selectedCoreSlots(2).build())
                .stockIssues(List.of())
                .build());
        mockMvc.perform(post("/api/v1/pc-builder/evaluate").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"items\":[]}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.telemetry.selected_core_slots").value(2));
    }
}
