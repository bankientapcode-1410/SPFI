package com.smartpc.modules.pcbuilder;

import com.smartpc.modules.pcbuilder.dto.response.BottleneckAnalysisDTO;
import com.smartpc.modules.pcbuilder.dto.response.BuildTelemetryDTO;
import com.smartpc.modules.pcbuilder.dto.response.ComponentAssessmentDTO;
import com.smartpc.modules.pcbuilder.dto.response.PCBuilderEvaluateResponse;
import com.smartpc.modules.pcbuilder.model.BottleneckSeverity;
import com.smartpc.modules.pcbuilder.model.BottleneckType;
import com.smartpc.modules.pcbuilder.model.UpgradeGoal;
import com.smartpc.modules.pcbuilder.service.BuildBottleneckAnalyzer;
import com.smartpc.modules.product.entity.Category;
import com.smartpc.modules.product.entity.Product;
import com.smartpc.modules.ruleengine.dto.CompatibilityResult;
import com.smartpc.modules.ruleengine.dto.CompatibilityResult.ProductReference;
import com.smartpc.modules.ruleengine.dto.CompatibilityResult.ViolationDetail;
import com.smartpc.modules.ruleengine.model.RuleSeverity;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.util.*;

import static org.junit.jupiter.api.Assertions.*;

class BuildBottleneckAnalyzerTest {

    private BuildBottleneckAnalyzer analyzer;

    @BeforeEach
    void setUp() {
        analyzer = new BuildBottleneckAnalyzer();
    }

    @Test
    @DisplayName("TC-UC3-01: CPU mạnh (92) + GPU yếu (78.5) mục tiêu GAMING -> GPU_BOUND")
    void detectsGpuBound() {
        Product cpu = product("cpu-1", "CPU", "Intel Core i7-13700K", 92.0, Map.of("socket_type", "LGA1700"));
        Product gpu = product("gpu-1", "GPU", "RTX 4060 8GB", 78.5, Map.of("tdp_w", 115));
        Product ram = product("ram-1", "RAM", "RAM 16GB DDR5", 85.0, Map.of("capacity_gb", 16, "modules_per_kit", 2));
        Product ssd = product("ssd-1", "SSD_M2", "SSD 1TB NVMe", 88.0, Map.of("capacity_gb", 1000));
        Product psu = product("psu-1", "PSU", "PSU 650W", 82.0, Map.of("rated_wattage_w", 650));

        PCBuilderEvaluateResponse eval = evalWithTelemetry(72, "KHÁ TỐT", 320.0, 500, 650, 49.2, List.of());

        BottleneckAnalysisDTO result = analyzer.analyze(
                List.of(cpu, gpu, ram, ssd, psu),
                Map.of("cpu-1", 1, "gpu-1", 1, "ram-1", 1, "ssd-1", 1, "psu-1", 1),
                eval, UpgradeGoal.GAMING, true
        );

        assertEquals(BottleneckType.GPU_BOUND, result.getBottleneckType());
        assertEquals("GPU", result.getBottleneckSlot());
        assertEquals(BottleneckSeverity.HIGH, result.getBottleneckSeverity());
        assertTrue(result.getBottleneckPercent() >= 20.0);

        ComponentAssessmentDTO gpuAssessment = result.getComponentAssessments().stream()
                .filter(c -> "GPU".equals(c.getSlotCode()))
                .findFirst().orElseThrow();
        assertTrue(gpuAssessment.isBottleneck());
    }

    @Test
    @DisplayName("TC-UC3-02: GPU mạnh (96) + CPU yếu (80) mục tiêu CREATOR_WORKSTATION -> CPU_BOUND")
    void detectsCpuBound() {
        Product cpu = product("cpu-1", "CPU", "Core i5-12400F", 80.0, Map.of("socket_type", "LGA1700"));
        Product gpu = product("gpu-1", "GPU", "RTX 4080 SUPER", 96.0, Map.of("tdp_w", 320));
        Product psu = product("psu-1", "PSU", "PSU 850W", 90.0, Map.of("rated_wattage_w", 850));

        PCBuilderEvaluateResponse eval = evalWithTelemetry(68, "KHÁ TỐT", 450.0, 750, 850, 52.9, List.of());

        BottleneckAnalysisDTO result = analyzer.analyze(
                List.of(cpu, gpu, psu),
                Map.of("cpu-1", 1, "gpu-1", 1, "psu-1", 1),
                eval, UpgradeGoal.CREATOR_WORKSTATION, true
        );

        assertEquals(BottleneckType.CPU_BOUND, result.getBottleneckType());
        assertEquals("CPU", result.getBottleneckSlot());
        assertEquals(BottleneckSeverity.HIGH, result.getBottleneckSeverity());
    }

    @Test
    @DisplayName("TC-UC3-03: Không có GPU với mục tiêu GAMING -> MISSING_GPU HIGH")
    void detectsMissingGpu() {
        Product cpu = product("cpu-1", "CPU", "Core i5-12400F", 82.0, Map.of("integrated_graphics", false));
        PCBuilderEvaluateResponse eval = evalWithTelemetry(70, "KHÁ TỐT", 115.0, 450, null, null, List.of());

        BottleneckAnalysisDTO result = analyzer.analyze(
                List.of(cpu), Map.of("cpu-1", 1), eval, UpgradeGoal.GAMING, true
        );

        assertEquals(BottleneckType.MISSING_GPU, result.getBottleneckType());
        assertEquals(BottleneckSeverity.HIGH, result.getBottleneckSeverity());
        assertEquals("GPU", result.getBottleneckSlot());
    }

    @Test
    @DisplayName("TC-UC3-04: PSU tải > 85% / có cảnh báo PSU -> PSU_HEADROOM_LOW HIGH")
    void detectsPsuHeadroomLow() {
        Product cpu = product("cpu-1", "CPU", "Core i5-13600K", 89.0, Map.of("socket_type", "LGA1700"));
        Product gpu = product("gpu-1", "GPU", "RTX 4070 Ti", 91.0, Map.of("tdp_w", 285));
        Product psu = product("psu-1", "PSU", "PSU 500W", 74.0, Map.of("rated_wattage_w", 500));

        ViolationDetail psuWarn = ViolationDetail.builder()
                .ruleId("r-psu")
                .ruleName("PSU Wattage Sufficiency")
                .severity(RuleSeverity.WARNING)
                .message("Nguồn thiếu tải")
                .targetProduct(ProductReference.builder().id("psu-1").name("PSU 500W").categoryCode("PSU").build())
                .build();

        PCBuilderEvaluateResponse eval = evalWithTelemetry(88, "CÂN BẰNG TỐT", 460.0, 650, 500, 92.0, List.of(psuWarn));

        BottleneckAnalysisDTO result = analyzer.analyze(
                List.of(cpu, gpu, psu),
                Map.of("cpu-1", 1, "gpu-1", 1, "psu-1", 1),
                eval, UpgradeGoal.GAMING, true
        );

        assertEquals(BottleneckType.PSU_HEADROOM_LOW, result.getBottleneckType());
        assertEquals(BottleneckSeverity.HIGH, result.getBottleneckSeverity());
        assertEquals("PSU", result.getBottleneckSlot());
    }

    @Test
    @DisplayName("TC-UC3-05: CPU & GPU cân bằng, RAM >= 16GB, SSD >= 500GB, PSU dư tải -> BALANCED NONE")
    void detectsBalancedBuild() {
        Product cpu = product("cpu-1", "CPU", "Core i5-13600K", 89.0, Map.of("socket_type", "LGA1700"));
        Product gpu = product("gpu-1", "GPU", "RTX 4070", 88.0, Map.of("tdp_w", 200));
        Product ram = product("ram-1", "RAM", "RAM 32GB DDR5", 90.0, Map.of("capacity_gb", 32, "modules_per_kit", 2));
        Product ssd = product("ssd-1", "SSD_M2", "SSD 1TB NVMe", 90.0, Map.of("capacity_gb", 1000));
        Product psu = product("psu-1", "PSU", "PSU 750W Gold", 90.0, Map.of("rated_wattage_w", 750));
        Product mb = product("mb-1", "MOTHERBOARD", "B760 DDR5", 85.0,
                Map.of("supported_sockets", List.of("LGA1700"), "supported_memory_types", List.of("DDR5"),
                        "max_pcie_gen", 5, "ram_slots", 4, "m2_slots", 2));

        PCBuilderEvaluateResponse eval = evalWithTelemetry(94, "CÂN BẰNG TỐT", 410.0, 600, 750, 54.7, List.of());

        BottleneckAnalysisDTO result = analyzer.analyze(
                List.of(cpu, gpu, ram, ssd, psu, mb),
                Map.of("cpu-1", 1, "gpu-1", 1, "ram-1", 1, "ssd-1", 1, "psu-1", 1, "mb-1", 1),
                eval, UpgradeGoal.GAMING, true
        );

        assertEquals(BottleneckType.BALANCED, result.getBottleneckType());
        assertEquals(BottleneckSeverity.NONE, result.getBottleneckSeverity());
        assertNull(result.getBottleneckSlot());
        assertTrue(result.getUpgradePotentialScore() >= 85);
    }

    private PCBuilderEvaluateResponse evalWithTelemetry(
            int balanceIndex, String label, double tdpW, int recPsuW,
            Integer selPsuW, Double loadPct, List<ViolationDetail> warnings
    ) {
        return PCBuilderEvaluateResponse.builder()
                .compatibility(CompatibilityResult.builder()
                        .isCompatible(true)
                        .errors(List.of())
                        .warnings(warnings)
                        .info(List.of())
                        .unresolvedProductIds(List.of())
                        .build())
                .telemetry(BuildTelemetryDTO.builder()
                        .totalPrice(25_000_000L)
                        .estimatedTdpW(tdpW)
                        .recommendedPsuW(recPsuW)
                        .selectedPsuWattageW(selPsuW)
                        .psuLoadPercent(loadPct)
                        .balanceIndex(balanceIndex)
                        .balanceLabel(label)
                        .selectedCoreSlots(5)
                        .totalCoreSlots(8)
                        .evaluationTimeMs(1.0)
                        .build())
                .build();
    }

    private Product product(String id, String catCode, String name, double score, Map<String, Object> specs) {
        Category cat = Category.builder().categoryId("cat-" + catCode).categoryCode(catCode).categoryName(catCode).build();
        return Product.builder()
                .productId(id)
                .name(name)
                .brand("TEST")
                .category(cat)
                .price(5_000_000)
                .stockQuantity(10)
                .benchmarkScore(score)
                .isActive(true)
                .specs(new LinkedHashMap<>(specs))
                .build();
    }
}
