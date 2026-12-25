package com.smartpc.modules.pcbuilder;

import com.smartpc.common.exception.BusinessException;
import com.smartpc.common.exception.ErrorCode;
import com.smartpc.modules.pcbuilder.dto.request.BuildItemInput;
import com.smartpc.modules.pcbuilder.dto.request.UpgradeSuggestionRequest;
import com.smartpc.modules.pcbuilder.dto.response.UpgradeOptionDTO;
import com.smartpc.modules.pcbuilder.dto.response.UpgradeSuggestionResponse;
import com.smartpc.modules.pcbuilder.model.UpgradeGoal;
import com.smartpc.modules.pcbuilder.model.UpgradeOutcomeStatus;
import com.smartpc.modules.pcbuilder.service.BuildBottleneckAnalyzer;
import com.smartpc.modules.pcbuilder.service.PCBuilderEvaluationService;
import com.smartpc.modules.pcbuilder.service.PCBuilderUpgradeService;
import com.smartpc.modules.pcbuilder.service.UpgradeAdviceAiNarrator;
import com.smartpc.modules.pcbuilder.validator.PCBuilderRequestValidator;
import com.smartpc.modules.product.entity.Category;
import com.smartpc.modules.product.entity.Product;
import com.smartpc.modules.product.mapper.ProductMapper;
import com.smartpc.modules.product.repository.ProductRepository;
import com.smartpc.modules.product.schema.CategorySpecSchemaRegistry;
import com.smartpc.modules.ruleengine.calculator.AggregateCalculator;
import com.smartpc.modules.ruleengine.entity.CompatRule;
import com.smartpc.modules.ruleengine.evaluator.RuleEvaluator;
import com.smartpc.modules.ruleengine.model.PreIndexedRuleCache;
import com.smartpc.modules.ruleengine.model.RuleOperator;
import com.smartpc.modules.ruleengine.model.RuleSeverity;
import com.smartpc.modules.ruleengine.service.CompatibilityService;
import com.smartpc.modules.ruleengine.service.RuleCacheManager;
import com.smartpc.modules.ruleengine.strategy.*;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.*;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class PCBuilderUpgradeServiceTest {

    @Mock
    private ProductRepository productRepository;

    @Mock
    private RuleCacheManager ruleCacheManager;

    @Mock
    private UpgradeAdviceAiNarrator aiNarrator;

    private PCBuilderUpgradeService upgradeService;

    @BeforeEach
    void setUp() {
        AggregateCalculator aggregateCalculator = new AggregateCalculator();
        EqualsOperatorStrategy equalsStrategy = new EqualsOperatorStrategy();
        InOperatorStrategy inStrategy = new InOperatorStrategy(equalsStrategy);
        NotInOperatorStrategy notInStrategy = new NotInOperatorStrategy(inStrategy);
        LteOperatorStrategy lteStrategy = new LteOperatorStrategy();
        GteOperatorStrategy gteStrategy = new GteOperatorStrategy();
        RangeOperatorStrategy rangeStrategy = new RangeOperatorStrategy();

        RuleEvaluator ruleEvaluator = new RuleEvaluator(List.of(
                equalsStrategy, inStrategy, notInStrategy, lteStrategy, gteStrategy, rangeStrategy
        ));
        CompatibilityService compatibilityService = new CompatibilityService(
                productRepository, ruleCacheManager, aggregateCalculator, ruleEvaluator
        );
        PCBuilderRequestValidator validator = new PCBuilderRequestValidator();
        PCBuilderEvaluationService evaluationService = new PCBuilderEvaluationService(
                productRepository, compatibilityService, aggregateCalculator, validator
        );
        BuildBottleneckAnalyzer analyzer = new BuildBottleneckAnalyzer();

        upgradeService = new PCBuilderUpgradeService(
                productRepository, new ProductMapper(new CategorySpecSchemaRegistry()), validator, evaluationService,
                compatibilityService, analyzer, aiNarrator
        );

        lenient().when(aiNarrator.narrate(any(), any(), any(), any(), any()))
                .thenReturn(new UpgradeAdviceAiNarrator.NarrationResult("Tóm tắt", Map.of(), "Gợi ý", true));

        CompatRule socketRule = CompatRule.builder()
                .ruleId("r-socket")
                .ruleName("CPU-Motherboard Socket Match")
                .sourceCategory("CPU")
                .targetCategory("MOTHERBOARD")
                .sourceSpecKey("socket_type")
                .targetSpecKey("supported_sockets")
                .operator(RuleOperator.IN)
                .severity(RuleSeverity.ERROR)
                .errorMessageTemplate("CPU socket {source_value} không khớp Mainboard ({target_value})")
                .isActive(true)
                .priority(1)
                .build();
        CompatRule ramTypeRule = CompatRule.builder()
                .ruleId("r-ram")
                .ruleName("RAM Type Compatibility")
                .sourceCategory("RAM")
                .targetCategory("MOTHERBOARD")
                .sourceSpecKey("memory_type")
                .targetSpecKey("supported_memory_types")
                .operator(RuleOperator.IN)
                .severity(RuleSeverity.ERROR)
                .errorMessageTemplate("RAM {source_value} không khớp Mainboard ({target_value})")
                .isActive(true)
                .priority(2)
                .build();
        CompatRule psuRule = CompatRule.builder()
                .ruleId("r-psu")
                .ruleName("PSU Wattage Sufficiency")
                .sourceCategory("_SYSTEM")
                .targetCategory("PSU")
                .sourceSpecKey("_total_tdp_w")
                .targetSpecKey("rated_wattage_w")
                .operator(RuleOperator.LTE)
                .severity(RuleSeverity.WARNING)
                .errorMessageTemplate("Tổng TDP ({source_value}W) vượt nguồn ({target_value}W)")
                .isActive(true)
                .priority(3)
                .build();

        Map<String, List<CompatRule>> index = Map.of(
                "CPU:MOTHERBOARD", List.of(socketRule),
                "RAM:MOTHERBOARD", List.of(ramTypeRule),
                "_SYSTEM:PSU", List.of(psuRule)
        );
        lenient().when(ruleCacheManager.getPreIndexedRules()).thenReturn(
                new PreIndexedRuleCache(index, List.of(socketRule, ramTypeRule, psuRule))
        );
    }

    @Test
    @DisplayName("TC-UC3-06: Ngân sách đủ nâng GPU đơn lẻ tương thích -> UPGRADE_AVAILABLE")
    void suggestsSingleGpuUpgrade() {
        Product cpu = make("cpu-1", "CPU", "Core i5-13600K", 7_000_000, 91.0, Map.of("socket_type", "LGA1700", "tdp_w", 125));
        Product mb = make("mb-1", "MOTHERBOARD", "B760 DDR4", 3_500_000, 82.0, Map.of("supported_sockets", List.of("LGA1700"), "supported_memory_types", List.of("DDR4"), "m2_slots", 2));
        Product ram = make("ram-1", "RAM", "RAM 16GB DDR4", 1_100_000, 80.0, Map.of("memory_type", "DDR4", "capacity_gb", 16, "modules_per_kit", 2));
        Product gpuOld = make("gpu-old", "GPU", "GTX 1660 Super", 4_500_000, 74.0, Map.of("tdp_w", 125, "recommended_psu_w", 450));
        Product gpuNew = make("gpu-new", "GPU", "RTX 4060 8GB", 8_000_000, 88.0, Map.of("tdp_w", 115, "recommended_psu_w", 550));
        Product psu = make("psu-1", "PSU", "PSU 650W", 1_500_000, 82.0, Map.of("rated_wattage_w", 650));

        when(productRepository.findAllWithCategoryByIds(anyCollection()))
                .thenReturn(List.of(cpu, mb, ram, gpuOld, psu));
        when(productRepository.findByIsActiveTrueAndDeletedAtIsNull())
                .thenReturn(List.of(cpu, mb, ram, gpuOld, gpuNew, psu));

        UpgradeSuggestionResponse resp = upgradeService.suggestUpgrades(
                UpgradeSuggestionRequest.builder()
                        .currentItems(List.of(
                                item("cpu-1", "CPU"), item("mb-1", "MOTHERBOARD"),
                                item("ram-1", "RAM"), item("gpu-old", "GPU"), item("psu-1", "PSU")))
                        .budgetVnd(10_000_000L)
                        .goal(UpgradeGoal.GAMING)
                        .build()
        );

        assertEquals(UpgradeOutcomeStatus.UPGRADE_AVAILABLE, resp.getOutcomeStatus());
        assertFalse(resp.getOptions().isEmpty());
        UpgradeOptionDTO top = resp.getOptions().get(0);
        assertTrue(top.isRuleEngineVerified());
        assertTrue(top.getTotalUpgradeCostVnd() <= 10_000_000L);
        assertEquals("gpu-new", top.getActions().get(0).getRecommendedProduct().getProductId());
    }

    @Test
    @DisplayName("TC-UC3-07: Nâng GPU làm thiếu công suất PSU cũ -> tự động ghép Combo GPU + PSU")
    void pairsPsuWhenNewGpuExceedsWattage() {
        Product cpu = make("cpu-1", "CPU", "Core i5-13600K", 7_000_000, 92.0, Map.of("socket_type", "LGA1700", "tdp_w", 150));
        Product mb = make("mb-1", "MOTHERBOARD", "B760 DDR4", 3_500_000, 82.0, Map.of("supported_sockets", List.of("LGA1700"), "supported_memory_types", List.of("DDR4"), "m2_slots", 2));
        Product ram = make("ram-1", "RAM", "RAM 16GB DDR4", 1_100_000, 80.0, Map.of("memory_type", "DDR4", "capacity_gb", 16, "modules_per_kit", 2));
        Product gpuOld = make("gpu-old", "GPU", "GTX 1650", 3_500_000, 70.0, Map.of("tdp_w", 75, "recommended_psu_w", 350));
        Product gpuNew = make("gpu-new", "GPU", "RTX 4070", 15_000_000, 92.0, Map.of("tdp_w", 280, "recommended_psu_w", 700));
        Product psuOld = make("psu-old", "PSU", "PSU 450W", 900_000, 70.0, Map.of("rated_wattage_w", 450));
        Product psuNew = make("psu-new", "PSU", "PSU 750W Gold", 2_500_000, 90.0, Map.of("rated_wattage_w", 750));

        when(productRepository.findAllWithCategoryByIds(anyCollection()))
                .thenReturn(List.of(cpu, mb, ram, gpuOld, psuOld));
        when(productRepository.findByIsActiveTrueAndDeletedAtIsNull())
                .thenReturn(List.of(cpu, mb, ram, gpuOld, gpuNew, psuOld, psuNew));

        UpgradeSuggestionResponse resp = upgradeService.suggestUpgrades(
                UpgradeSuggestionRequest.builder()
                        .currentItems(List.of(
                                item("cpu-1", "CPU"), item("mb-1", "MOTHERBOARD"),
                                item("ram-1", "RAM"), item("gpu-old", "GPU"), item("psu-old", "PSU")))
                        .budgetVnd(20_000_000L)
                        .goal(UpgradeGoal.GAMING)
                        .build()
        );

        assertEquals(UpgradeOutcomeStatus.UPGRADE_AVAILABLE, resp.getOutcomeStatus());
        UpgradeOptionDTO combo = resp.getOptions().stream()
                .filter(UpgradeOptionDTO::isCombo)
                .findFirst().orElseThrow();
        assertEquals(0, combo.getRemainingWarningsCount());
        assertTrue(combo.getActions().stream().anyMatch(a -> "GPU".equals(a.getSlotCode())));
        assertTrue(combo.getActions().stream().anyMatch(a -> "PSU".equals(a.getSlotCode())));
    }

    @Test
    @DisplayName("TC-UC3-08: Nâng CPU khác socket Mainboard cũ -> tự động ghép Combo CPU + Mainboard + RAM")
    void buildsPlatformComboWhenSocketDiffers() {
        Product cpuOld = make("cpu-old", "CPU", "Core i3-12100F", 2_000_000, 74.0, Map.of("socket_type", "LGA1700", "tdp_w", 60));
        Product mbOld = make("mb-old", "MOTHERBOARD", "H610 DDR4", 1_800_000, 72.0, Map.of("supported_sockets", List.of("LGA1700"), "supported_memory_types", List.of("DDR4"), "m2_slots", 1));
        Product ramOld = make("ram-old", "RAM", "RAM 16GB DDR4", 1_000_000, 78.0, Map.of("memory_type", "DDR4", "capacity_gb", 16, "modules_per_kit", 2));
        Product gpu = make("gpu-1", "GPU", "RTX 4070 Ti", 20_000_000, 94.0, Map.of("tdp_w", 285, "recommended_psu_w", 750));
        Product psu = make("psu-1", "PSU", "PSU 850W", 3_000_000, 90.0, Map.of("rated_wattage_w", 850));

        Product cpuNew = make("cpu-am5", "CPU", "Ryzen 7 7800X3D", 10_000_000, 96.0, Map.of("socket_type", "AM5", "tdp_w", 120));
        Product mbAm5 = make("mb-am5", "MOTHERBOARD", "B650 DDR5", 5_000_000, 88.0, Map.of("supported_sockets", List.of("AM5"), "supported_memory_types", List.of("DDR5"), "m2_slots", 2));
        Product ramDdr5 = make("ram-d5", "RAM", "RAM 16GB DDR5", 1_500_000, 88.0, Map.of("memory_type", "DDR5", "capacity_gb", 16, "modules_per_kit", 1));

        when(productRepository.findAllWithCategoryByIds(anyCollection()))
                .thenReturn(List.of(cpuOld, mbOld, ramOld, gpu, psu));
        when(productRepository.findByIsActiveTrueAndDeletedAtIsNull())
                .thenReturn(List.of(cpuOld, mbOld, ramOld, gpu, psu, cpuNew, mbAm5, ramDdr5));

        UpgradeSuggestionResponse resp = upgradeService.suggestUpgrades(
                UpgradeSuggestionRequest.builder()
                        .currentItems(List.of(
                                item("cpu-old", "CPU"), item("mb-old", "MOTHERBOARD"),
                                item("ram-old", "RAM"), item("gpu-1", "GPU"), item("psu-1", "PSU")))
                        .budgetVnd(18_000_000L)
                        .goal(UpgradeGoal.GAMING)
                        .build()
        );

        assertEquals(UpgradeOutcomeStatus.UPGRADE_AVAILABLE, resp.getOutcomeStatus());
        UpgradeOptionDTO combo = resp.getOptions().stream().filter(UpgradeOptionDTO::isCombo).findFirst().orElseThrow();
        assertTrue(combo.getActions().stream().anyMatch(a -> "CPU".equals(a.getSlotCode())));
        assertTrue(combo.getActions().stream().anyMatch(a -> "MOTHERBOARD".equals(a.getSlotCode())));
        assertTrue(combo.getActions().stream().anyMatch(a -> "RAM".equals(a.getSlotCode())));
    }

    @Test
    @DisplayName("TC-UC3-09: Ngân sách quá thấp -> BUDGET_TOO_LOW kèm mức tối thiểu khuyến nghị")
    void returnsBudgetTooLow() {
        Product cpu = make("cpu-1", "CPU", "Core i5-13600K", 7_000_000, 91.0, Map.of("socket_type", "LGA1700", "tdp_w", 125));
        Product mb = make("mb-1", "MOTHERBOARD", "B760 DDR4", 3_500_000, 82.0, Map.of("supported_sockets", List.of("LGA1700"), "supported_memory_types", List.of("DDR4"), "m2_slots", 2));
        Product gpuOld = make("gpu-old", "GPU", "GTX 1660", 4_500_000, 74.0, Map.of("tdp_w", 125));
        Product gpuNew = make("gpu-new", "GPU", "RTX 4060", 8_000_000, 88.0, Map.of("tdp_w", 115));
        Product psu = make("psu-1", "PSU", "PSU 650W", 1_500_000, 82.0, Map.of("rated_wattage_w", 650));

        when(productRepository.findAllWithCategoryByIds(anyCollection()))
                .thenReturn(List.of(cpu, mb, gpuOld, psu));
        when(productRepository.findByIsActiveTrueAndDeletedAtIsNull())
                .thenReturn(List.of(cpu, mb, gpuOld, gpuNew, psu));

        UpgradeSuggestionResponse resp = upgradeService.suggestUpgrades(
                UpgradeSuggestionRequest.builder()
                        .currentItems(List.of(item("cpu-1", "CPU"), item("mb-1", "MOTHERBOARD"), item("gpu-old", "GPU"), item("psu-1", "PSU")))
                        .budgetVnd(1_000_000L)
                        .goal(UpgradeGoal.GAMING)
                        .build()
        );

        assertEquals(UpgradeOutcomeStatus.BUDGET_TOO_LOW, resp.getOutcomeStatus());
        assertNotNull(resp.getMinimumRecommendedBudgetVnd());
        assertTrue(resp.getMinimumRecommendedBudgetVnd() > 1_000_000L);
        assertTrue(resp.getAdditionalBudgetNeededVnd() > 0L);
    }

    @Test
    @DisplayName("TC-UC3-10: Nền tảng cũ hết CPU nâng lẻ, combo vượt ngân sách -> PLATFORM_END_OF_LIFE")
    void returnsPlatformEndOfLife() {
        Product cpuOld = make("cpu-old", "CPU", "Core i3-10100", 2_000_000, 72.0, Map.of("socket_type", "LGA1200", "tdp_w", 65));
        Product mbOld = make("mb-old", "MOTHERBOARD", "H410 DDR4", 1_500_000, 70.0, Map.of("supported_sockets", List.of("LGA1200"), "supported_memory_types", List.of("DDR4"), "m2_slots", 1));
        Product ramOld = make("ram-old", "RAM", "RAM 16GB DDR4", 1_000_000, 78.0, Map.of("memory_type", "DDR4", "capacity_gb", 16, "modules_per_kit", 2));
        Product gpu = make("gpu-1", "GPU", "RTX 4070", 16_000_000, 92.0, Map.of("tdp_w", 200));
        Product psu = make("psu-1", "PSU", "PSU 750W", 2_500_000, 90.0, Map.of("rated_wattage_w", 750));

        Product cpuNew = make("cpu-am5", "CPU", "Ryzen 7 7800X3D", 10_000_000, 96.0, Map.of("socket_type", "AM5", "tdp_w", 120));
        Product mbAm5 = make("mb-am5", "MOTHERBOARD", "B650 DDR5", 5_000_000, 88.0, Map.of("supported_sockets", List.of("AM5"), "supported_memory_types", List.of("DDR5"), "m2_slots", 2));
        Product ramDdr5 = make("ram-d5", "RAM", "RAM 16GB DDR5", 1_500_000, 88.0, Map.of("memory_type", "DDR5", "capacity_gb", 16, "modules_per_kit", 1));

        when(productRepository.findAllWithCategoryByIds(anyCollection()))
                .thenReturn(List.of(cpuOld, mbOld, ramOld, gpu, psu));
        when(productRepository.findByIsActiveTrueAndDeletedAtIsNull())
                .thenReturn(List.of(cpuOld, mbOld, ramOld, gpu, psu, cpuNew, mbAm5, ramDdr5));

        UpgradeSuggestionResponse resp = upgradeService.suggestUpgrades(
                UpgradeSuggestionRequest.builder()
                        .currentItems(List.of(item("cpu-old", "CPU"), item("mb-old", "MOTHERBOARD"), item("ram-old", "RAM"), item("gpu-1", "GPU"), item("psu-1", "PSU")))
                        .budgetVnd(5_000_000L)
                        .goal(UpgradeGoal.GAMING)
                        .build()
        );

        assertEquals(UpgradeOutcomeStatus.PLATFORM_END_OF_LIFE, resp.getOutcomeStatus());
        assertNotNull(resp.getMinimumRecommendedBudgetVnd());
    }

    @Test
    @DisplayName("TC-UC3-11: Cấu hình rỗng hoặc budget < 500k -> ném đúng ErrorCode")
    void validatesEmptyItemsAndBudgetBounds() {
        BusinessException emptyEx = assertThrows(BusinessException.class, () ->
                upgradeService.suggestUpgrades(UpgradeSuggestionRequest.builder()
                        .currentItems(List.of())
                        .budgetVnd(5_000_000L)
                        .build())
        );
        assertEquals(ErrorCode.BUILDER_EMPTY_CONFIG.getCode(), emptyEx.getErrorCode());

        BusinessException budgetEx = assertThrows(BusinessException.class, () ->
                upgradeService.suggestUpgrades(UpgradeSuggestionRequest.builder()
                        .currentItems(List.of(item("cpu-1", "CPU")))
                        .budgetVnd(100_000L)
                        .build())
        );
        assertEquals(ErrorCode.BUILDER_UPGRADE_BUDGET_INVALID.getCode(), budgetEx.getErrorCode());
    }

    private BuildItemInput item(String id, String slot) {
        return BuildItemInput.builder().productId(id).quantity(1).slotCode(slot).build();
    }

    private Product make(String id, String catCode, String name, int price, double score, Map<String, Object> specs) {
        Category cat = Category.builder().categoryId("c-" + catCode).categoryCode(catCode).categoryName(catCode).build();
        return Product.builder()
                .productId(id)
                .name(name)
                .brand("TEST")
                .category(cat)
                .price(price)
                .stockQuantity(10)
                .benchmarkScore(score)
                .isActive(true)
                .specs(new LinkedHashMap<>(specs))
                .build();
    }
}
