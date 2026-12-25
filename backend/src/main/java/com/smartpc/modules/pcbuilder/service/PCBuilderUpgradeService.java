package com.smartpc.modules.pcbuilder.service;

import com.smartpc.common.exception.BusinessException;
import com.smartpc.common.exception.ErrorCode;
import com.smartpc.modules.pcbuilder.dto.request.UpgradeSuggestionRequest;
import com.smartpc.modules.pcbuilder.dto.response.*;
import com.smartpc.modules.pcbuilder.model.*;
import com.smartpc.modules.pcbuilder.validator.PCBuilderRequestValidator;
import com.smartpc.modules.product.entity.Product;
import com.smartpc.modules.product.mapper.ProductMapper;
import com.smartpc.modules.product.repository.ProductRepository;
import com.smartpc.modules.ruleengine.dto.CompatibilityResult.ViolationDetail;
import com.smartpc.modules.ruleengine.service.CompatibilityService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

import java.util.*;
import java.util.stream.Collectors;

/**
 * Service đề xuất lộ trình nâng cấp PC được xác thực trực tiếp bởi Rule Engine (UC6)
 * kết hợp lớp suy luận giải thích AI (UC3 / WBS 7.5.8).
 * KHÔNG gắn @Transactional ở phương thức ngoài để không giữ kết nối DB trong khi gọi LLM.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class PCBuilderUpgradeService {

    public static final long MIN_BUDGET_VND = 500_000L;
    public static final long MAX_BUDGET_VND = 500_000_000L;
    private static final int DEFAULT_MAX_OPTIONS = 3;
    private static final int MAX_OPTIONS_LIMIT = 5;
    private static final double MIN_BENCHMARK_GAIN = 2.0;
    private static final double MAX_SAFE_PSU_LOAD_PERCENT = 85.0;

    private final ProductRepository productRepository;
    private final ProductMapper productMapper;
    private final PCBuilderRequestValidator requestValidator;
    private final PCBuilderEvaluationService evaluationService;
    @SuppressWarnings("unused")
    private final CompatibilityService compatibilityService;
    private final BuildBottleneckAnalyzer bottleneckAnalyzer;
    private final UpgradeAdviceAiNarrator aiNarrator;

    public UpgradeSuggestionResponse suggestUpgrades(UpgradeSuggestionRequest request) {
        long startNs = System.nanoTime();

        if (request == null) {
            throw new BusinessException(ErrorCode.BUILDER_EMPTY_CONFIG);
        }
        Map<String, Integer> qtyMap = requestValidator.validateEvaluateItems(request.getCurrentItems(), true);

        Long budgetVnd = request.getBudgetVnd();
        if (budgetVnd == null || budgetVnd < MIN_BUDGET_VND || budgetVnd > MAX_BUDGET_VND) {
            throw new BusinessException(ErrorCode.BUILDER_UPGRADE_BUDGET_INVALID);
        }

        UpgradeGoal goal = UpgradeGoal.fromNullable(request.getGoal());
        int maxOptions = clampMaxOptions(request.getMaxOptions());

        // Đọc nhanh dữ liệu DB rồi giải phóng kết nối trước khi chạy mô phỏng và AI.
        List<Product> fetchedCurrent = productRepository.findAllWithCategoryByIds(qtyMap.keySet());
        List<Product> currentProducts = fetchedCurrent != null ? fetchedCurrent : Collections.emptyList();
        if (currentProducts.isEmpty()) {
            throw new BusinessException(ErrorCode.BUILDER_EMPTY_CONFIG);
        }

        Set<String> foundIds = currentProducts.stream()
                .map(Product::getProductId)
                .collect(Collectors.toSet());
        List<String> unresolvedIds = qtyMap.keySet().stream()
                .filter(id -> !foundIds.contains(id))
                .toList();

        Map<String, Product> entityIndex = new HashMap<>();
        for (Product p : currentProducts) {
            if (p != null && p.getProductId() != null) {
                entityIndex.put(p.getProductId(), p);
            }
        }

        List<Product> catalogRaw = productRepository.findByIsActiveTrueAndDeletedAtIsNull();
        Map<String, List<Product>> inStockBySlot = groupInStockBySlot(catalogRaw, entityIndex);

        PCBuilderEvaluateResponse baseEval = evaluationService.evaluateFetchedProducts(currentProducts, qtyMap, unresolvedIds);

        Map<String, List<Product>> currentBySlot = groupBySlot(currentProducts);
        boolean hasCompatibleStrongerCpu = checkHasCompatibleStrongerCpu(
                currentProducts, qtyMap, currentBySlot, inStockBySlot
        );

        BottleneckAnalysisDTO analysis = bottleneckAnalyzer.analyze(
                currentProducts, qtyMap, baseEval, goal, hasCompatibleStrongerCpu
        );

        List<String> targetSlots = resolveTargetSlots(analysis, goal);
        UpgradeMetricsSnapshotDTO beforeMetrics = toSnapshot(baseEval);

        List<CandidateOption> allValidOptions = new ArrayList<>();
        boolean foundSingleCompatibleForPrimary = false;
        boolean encounteredPlatformBarrier = false;

        Set<String> visitedPrimarySlots = new LinkedHashSet<>(targetSlots);
        for (String slot : visitedPrimarySlots) {
            SlotExploration exploration = exploreSlot(
                    slot, currentProducts, qtyMap, currentBySlot, inStockBySlot,
                    baseEval, beforeMetrics, analysis, entityIndex
            );
            allValidOptions.addAll(exploration.validOptions());
            if (slot.equals(analysis.getBottleneckSlot())) {
                foundSingleCompatibleForPrimary = exploration.foundSingleCompatible();
                encounteredPlatformBarrier = exploration.encounteredPlatformBarrier();
            }
        }

        // Lọc các phương án trong ngân sách & xếp hạng
        List<CandidateOption> withinBudget = allValidOptions.stream()
                .filter(opt -> opt.totalCostVnd() <= budgetVnd)
                .toList();

        List<CandidateOption> selected = selectDiverseTopOptions(withinBudget, maxOptions);
        Long cheapestUnbounded = allValidOptions.stream()
                .map(CandidateOption::totalCostVnd)
                .min(Long::compareTo)
                .orElse(null);

        Long cheapestPrimaryUnbounded = allValidOptions.stream()
                .filter(opt -> opt.touchesPrimarySlot())
                .map(CandidateOption::totalCostVnd)
                .min(Long::compareTo)
                .orElse(cheapestUnbounded);

        UpgradeOutcomeStatus outcomeStatus;
        Long minRecommendedBudget = null;
        Long additionalBudgetNeeded = null;

        if (!selected.isEmpty()) {
            outcomeStatus = UpgradeOutcomeStatus.UPGRADE_AVAILABLE;
        } else if (analysis.getBottleneckType() == BottleneckType.BALANCED && allValidOptions.isEmpty()) {
            outcomeStatus = UpgradeOutcomeStatus.ALREADY_BALANCED;
        } else if (isCorePlatformBottleneck(analysis.getBottleneckType())
                && !foundSingleCompatibleForPrimary
                && (encounteredPlatformBarrier || !hasCompatibleStrongerCpu)) {
            outcomeStatus = UpgradeOutcomeStatus.PLATFORM_END_OF_LIFE;
            Long refMin = cheapestPrimaryUnbounded != null ? cheapestPrimaryUnbounded : cheapestUnbounded;
            if (refMin != null && refMin > budgetVnd) {
                minRecommendedBudget = refMin;
                additionalBudgetNeeded = refMin - budgetVnd;
            }
        } else if (cheapestUnbounded != null && cheapestUnbounded > budgetVnd) {
            outcomeStatus = UpgradeOutcomeStatus.BUDGET_TOO_LOW;
            minRecommendedBudget = cheapestPrimaryUnbounded != null ? cheapestPrimaryUnbounded : cheapestUnbounded;
            additionalBudgetNeeded = minRecommendedBudget - budgetVnd;
        } else {
            outcomeStatus = UpgradeOutcomeStatus.ALREADY_BALANCED;
        }

        List<UpgradeOptionDTO> optionDTOs = materializeOptions(selected, budgetVnd);

        UpgradeAdviceAiNarrator.NarrationResult narration = aiNarrator.narrate(
                analysis, optionDTOs, request, outcomeStatus, minRecommendedBudget
        );

        for (UpgradeOptionDTO dto : optionDTOs) {
            String explanation = narration.optionExplanations().get(dto.getOptionId());
            if (explanation != null && !explanation.isBlank()) {
                dto.setAiExplanation(explanation);
            }
        }

        double evalTimeMs = Math.round(((System.nanoTime() - startNs) / 1_000_000.0) * 100.0) / 100.0;

        return UpgradeSuggestionResponse.builder()
                .outcomeStatus(outcomeStatus)
                .budgetVnd(budgetVnd)
                .goal(goal)
                .analysis(analysis)
                .options(optionDTOs)
                .minimumRecommendedBudgetVnd(minRecommendedBudget)
                .additionalBudgetNeededVnd(additionalBudgetNeeded)
                .aiSummary(narration.summary())
                .aiGuidance(narration.guidance())
                .aiFallback(narration.aiFallback())
                .evaluationTimeMs(evalTimeMs)
                .build();
    }

    private SlotExploration exploreSlot(
            String slot,
            List<Product> currentProducts,
            Map<String, Integer> qtyMap,
            Map<String, List<Product>> currentBySlot,
            Map<String, List<Product>> inStockBySlot,
            PCBuilderEvaluateResponse baseEval,
            UpgradeMetricsSnapshotDTO beforeMetrics,
            BottleneckAnalysisDTO analysis,
            Map<String, Product> entityIndex
    ) {
        List<Product> pool = inStockBySlot.getOrDefault(slot, Collections.emptyList());
        if (pool.isEmpty()) {
            return new SlotExploration(Collections.emptyList(), false, false);
        }

        List<Product> existingInSlot = currentBySlot.getOrDefault(slot, Collections.emptyList());
        Product currentPart = existingInSlot.isEmpty() ? null : existingInSlot.get(0);
        boolean isPrimarySlot = slot.equals(analysis.getBottleneckSlot());

        List<Product> eligibleCandidates = filterStrictlyBetterCandidates(
                slot, existingInSlot, qtyMap, pool, baseEval
        );

        List<CandidateOption> validOptions = new ArrayList<>();
        boolean foundSingleCompatible = false;
        boolean encounteredPlatformBarrier = false;

        for (Product candidate : eligibleCandidates) {
            UpgradeActionType actionType = currentPart == null ? UpgradeActionType.ADD : UpgradeActionType.REPLACE;
            if ("SSD_M2".equals(slot) && currentPart == null) {
                actionType = UpgradeActionType.ADD;
            }
            int actionQty = ("RAM".equals(slot) || "SSD_M2".equals(slot)) ? 1 : 1;

            List<UpgradeActionItemDTO> baseActions = new ArrayList<>();
            baseActions.add(buildAction(
                    actionType, slot, currentPart, candidate, actionQty,
                    buildReasonTag(slot, isPrimarySlot, actionType, analysis)
            ));

            SimulationBuild simBuild = buildSimulatedConfiguration(
                    currentProducts, qtyMap, baseActions, entityIndex
            );
            PCBuilderEvaluateResponse simEval = evaluationService.evaluateFetchedProducts(
                    simBuild.products(), simBuild.qtyMap(), Collections.emptyList()
            );

            List<ViolationDetail> errors = safeErrors(simEval);
            if (errors.isEmpty()) {
                if (!needsPsuUpgrade(simEval)) {
                    foundSingleCompatible = true;
                    validOptions.add(buildCandidateOption(
                            slot, baseActions, false, beforeMetrics, baseEval, simEval, analysis, isPrimarySlot,
                            buildCompatibilityNotes(simEval, false, false), entityIndex
                    ));
                } else {
                    // Nhánh 2 (UC3 bước 7): Tự động ghép thêm PSU đủ tải
                    Product currentPsu = first(currentBySlot.get("PSU"));
                    int requiredPsuW = simEval.getTelemetry() != null
                            ? simEval.getTelemetry().getRecommendedPsuW() : 0;
                    Product pairedPsu = findCheapestCompatiblePsu(inStockBySlot.get("PSU"), currentPsu, requiredPsuW);
                    if (pairedPsu != null) {
                        List<UpgradeActionItemDTO> comboActions = new ArrayList<>(baseActions);
                        comboActions.add(buildAction(
                                currentPsu == null ? UpgradeActionType.ADD : UpgradeActionType.REPLACE,
                                "PSU", currentPsu, pairedPsu, 1,
                                "Đồng bộ nguồn " + extractInt(pairedPsu.getSpecs(), "rated_wattage_w", requiredPsuW) + "W đủ tải"
                        ));
                        SimulationBuild comboBuild = buildSimulatedConfiguration(currentProducts, qtyMap, comboActions, entityIndex);
                        PCBuilderEvaluateResponse comboEval = evaluationService.evaluateFetchedProducts(
                                comboBuild.products(), comboBuild.qtyMap(), Collections.emptyList()
                        );
                        if (safeErrors(comboEval).isEmpty() && !needsPsuUpgrade(comboEval)) {
                            foundSingleCompatible = true;
                            validOptions.add(buildCandidateOption(
                                    slot, comboActions, true, beforeMetrics, baseEval, comboEval, analysis, isPrimarySlot,
                                    buildCompatibilityNotes(comboEval, true, false), entityIndex
                            ));
                        }
                    }
                }
            } else if ("CPU".equals(slot) && hasCpuMotherboardError(errors)) {
                // Nhánh 3 (UC3 ngoại lệ 3b): Tự động ghép combo nền tảng CPU + Mainboard (+ RAM + PSU nếu cần)
                encounteredPlatformBarrier = true;
                CandidateOption comboOption = tryBuildPlatformCombo(
                        candidate, currentProducts, qtyMap, currentBySlot, inStockBySlot,
                        baseActions, beforeMetrics, baseEval, analysis, isPrimarySlot, entityIndex
                );
                if (comboOption != null) {
                    validOptions.add(comboOption);
                }
            }
        }

        return new SlotExploration(validOptions, foundSingleCompatible, encounteredPlatformBarrier);
    }

    private CandidateOption tryBuildPlatformCombo(
            Product candidateCpu,
            List<Product> currentProducts,
            Map<String, Integer> qtyMap,
            Map<String, List<Product>> currentBySlot,
            Map<String, List<Product>> inStockBySlot,
            List<UpgradeActionItemDTO> baseActions,
            UpgradeMetricsSnapshotDTO beforeMetrics,
            PCBuilderEvaluateResponse baseEval,
            BottleneckAnalysisDTO analysis,
            boolean isPrimarySlot,
            Map<String, Product> entityIndex
    ) {
        String cpuSocket = extractString(candidateCpu.getSpecs(), "socket_type");
        if (cpuSocket.isEmpty()) {
            return null;
        }
        Product currentMb = first(currentBySlot.get("MOTHERBOARD"));
        Product currentRam = first(currentBySlot.get("RAM"));
        Product currentCase = first(currentBySlot.get("CASE"));
        Product currentPsu = first(currentBySlot.get("PSU"));

        String currentRamType = currentRam != null ? extractString(currentRam.getSpecs(), "memory_type") : "";
        Set<String> caseFormFactors = currentCase != null
                ? extractStringSet(currentCase.getSpecs(), "supported_form_factors")
                : Collections.emptySet();

        List<Product> compatibleMbs = inStockBySlot.getOrDefault("MOTHERBOARD", Collections.emptyList()).stream()
                .filter(mb -> currentMb == null || !mb.getProductId().equals(currentMb.getProductId()))
                .filter(mb -> supportsValue(mb.getSpecs(), "supported_sockets", cpuSocket))
                .sorted(Comparator
                        .comparing((Product mb) -> !(currentRamType.isEmpty() || supportsValue(mb.getSpecs(), "supported_memory_types", currentRamType)))
                        .thenComparing(mb -> !(caseFormFactors.isEmpty() || caseFormFactors.contains(extractString(mb.getSpecs(), "form_factor"))))
                        .thenComparingInt(Product::getPrice))
                .toList();

        int currentRamGb = sumCapacityGb(currentBySlot.getOrDefault("RAM", Collections.emptyList()), qtyMap);

        for (Product mb : compatibleMbs.stream().limit(4).toList()) {
            List<UpgradeActionItemDTO> comboActions = new ArrayList<>(baseActions);
            comboActions.add(buildAction(
                    currentMb == null ? UpgradeActionType.ADD : UpgradeActionType.REPLACE,
                    "MOTHERBOARD", currentMb, mb, 1,
                    "Đổi Mainboard hỗ trợ socket " + cpuSocket
            ));

            boolean needsRamSwap = !currentRamType.isEmpty()
                    && !supportsValue(mb.getSpecs(), "supported_memory_types", currentRamType);
            if (needsRamSwap) {
                Set<String> mbMemTypes = extractStringSet(mb.getSpecs(), "supported_memory_types");
                int targetMinGb = Math.max(16, currentRamGb);
                Product pairedRam = inStockBySlot.getOrDefault("RAM", Collections.emptyList()).stream()
                        .filter(ram -> mbMemTypes.contains(extractString(ram.getSpecs(), "memory_type")))
                        .filter(ram -> extractInt(ram.getSpecs(), "capacity_gb", 0) >= targetMinGb)
                        .min(Comparator.comparingInt(Product::getPrice))
                        .orElse(null);
                if (pairedRam == null) {
                    continue;
                }
                comboActions.add(buildAction(
                        UpgradeActionType.REPLACE,
                        "RAM", currentRam, pairedRam, 1,
                        "Đồng bộ RAM chuẩn " + extractString(pairedRam.getSpecs(), "memory_type")
                ));
            }

            SimulationBuild simBuild = buildSimulatedConfiguration(currentProducts, qtyMap, comboActions, entityIndex);
            PCBuilderEvaluateResponse simEval = evaluationService.evaluateFetchedProducts(
                    simBuild.products(), simBuild.qtyMap(), Collections.emptyList()
            );

            if (safeErrors(simEval).isEmpty()) {
                if (needsPsuUpgrade(simEval)) {
                    int reqPsuW = simEval.getTelemetry() != null
                            ? simEval.getTelemetry().getRecommendedPsuW() : 0;
                    Product pairedPsu = findCheapestCompatiblePsu(inStockBySlot.get("PSU"), currentPsu, reqPsuW);
                    if (pairedPsu == null) {
                        continue;
                    }
                    comboActions.add(buildAction(
                            currentPsu == null ? UpgradeActionType.ADD : UpgradeActionType.REPLACE,
                            "PSU", currentPsu, pairedPsu, 1,
                            "Đồng bộ nguồn đủ tải cho nền tảng mới"
                    ));
                    SimulationBuild withPsuBuild = buildSimulatedConfiguration(currentProducts, qtyMap, comboActions, entityIndex);
                    simEval = evaluationService.evaluateFetchedProducts(
                            withPsuBuild.products(), withPsuBuild.qtyMap(), Collections.emptyList()
                    );
                }

                if (safeErrors(simEval).isEmpty()) {
                    return buildCandidateOption(
                            "CPU", comboActions, true, beforeMetrics, baseEval, simEval, analysis, isPrimarySlot,
                            buildCompatibilityNotes(simEval, false, true), entityIndex
                    );
                }
            }
        }
        return null;
    }

    private List<Product> filterStrictlyBetterCandidates(
            String slot,
            List<Product> existingInSlot,
            Map<String, Integer> qtyMap,
            List<Product> pool,
            PCBuilderEvaluateResponse baseEval
    ) {
        Product current = existingInSlot.isEmpty() ? null : existingInSlot.get(0);
        double currentScore = current != null && current.getBenchmarkScore() != null ? current.getBenchmarkScore() : 0.0;
        int currentRamGb = "RAM".equals(slot) ? sumCapacityGb(existingInSlot, qtyMap) : 0;
        int currentSsdGb = "SSD_M2".equals(slot) ? sumCapacityGb(existingInSlot, qtyMap) : 0;
        int currentPsuW = ("PSU".equals(slot) && current != null)
                ? extractInt(current.getSpecs(), "rated_wattage_w", 0) : 0;
        int requiredPsuW = baseEval.getTelemetry() != null
                ? baseEval.getTelemetry().getRecommendedPsuW() : 0;

        Set<String> existingIds = existingInSlot.stream().map(Product::getProductId).collect(Collectors.toSet());

        return pool.stream()
                .filter(p -> !existingIds.contains(p.getProductId()))
                .filter(p -> {
                    double candScore = p.getBenchmarkScore() != null ? p.getBenchmarkScore() : 0.0;
                    if (current == null) {
                        return true;
                    }
                    return switch (slot) {
                        case "PSU" -> {
                            int candW = extractInt(p.getSpecs(), "rated_wattage_w", 0);
                            yield candW >= Math.max(currentPsuW + 100, requiredPsuW);
                        }
                        case "RAM" -> {
                            int candGb = extractInt(p.getSpecs(), "capacity_gb", 0);
                            yield candGb > currentRamGb || candScore >= currentScore + 4.0;
                        }
                        case "SSD_M2" -> {
                            int candGb = extractInt(p.getSpecs(), "capacity_gb", 0);
                            yield candGb > currentSsdGb || candScore >= currentScore + 4.0;
                        }
                        default -> candScore >= currentScore + MIN_BENCHMARK_GAIN;
                    };
                })
                .sorted(Comparator.comparingInt(Product::getPrice))
                .toList();
    }

    private CandidateOption buildCandidateOption(
            String primarySlot,
            List<UpgradeActionItemDTO> actions,
            boolean isCombo,
            UpgradeMetricsSnapshotDTO beforeMetrics,
            PCBuilderEvaluateResponse baseEval,
            PCBuilderEvaluateResponse simEval,
            BottleneckAnalysisDTO analysis,
            boolean touchesPrimarySlot,
            List<String> compatNotes,
            Map<String, Product> entityIndex
    ) {
        long totalCost = actions.stream()
                .mapToLong(a -> {
                    long unit = a.getRecommendedProduct() != null && a.getRecommendedProduct().getPrice() != null
                            ? a.getRecommendedProduct().getPrice() : 0L;
                    int qty = a.getQuantity() != null ? a.getQuantity() : 1;
                    return unit * qty;
                })
                .sum();

        int remainingWarnings = simEval.getCompatibility() != null && simEval.getCompatibility().getWarnings() != null
                ? simEval.getCompatibility().getWarnings().size() : 0;

        UpgradeMetricsSnapshotDTO afterMetrics = toSnapshot(simEval);
        int beforeBalance = beforeMetrics.getBalanceIndex() != null ? beforeMetrics.getBalanceIndex() : 0;
        int afterBalance = afterMetrics.getBalanceIndex() != null ? afterMetrics.getBalanceIndex() : beforeBalance;

        double primaryGain = computePrimaryScoreGain(primarySlot, actions, entityIndex);
        double rankScore = (touchesPrimarySlot ? 100.0 : 25.0)
                + (afterBalance - beforeBalance) * 1.5
                + primaryGain * 3.0
                + (remainingWarnings == 0 ? 15.0 : -10.0)
                - (isCombo ? 3.0 : 0.0)
                - (totalCost / 10_000_000.0);

        String title = buildOptionTitle(actions, isCombo);
        String productSignature = actions.stream()
                .map(a -> a.getRecommendedProduct() != null ? a.getRecommendedProduct().getProductId() : "")
                .sorted()
                .collect(Collectors.joining("+"));
        String slotSignature = actions.stream()
                .map(UpgradeActionItemDTO::getSlotCode)
                .sorted()
                .collect(Collectors.joining("+"));

        return new CandidateOption(
                title,
                slotSignature,
                productSignature,
                isCombo,
                totalCost,
                remainingWarnings,
                Math.round(primaryGain * 10.0) / 10.0,
                rankScore,
                touchesPrimarySlot,
                beforeMetrics,
                afterMetrics,
                actions,
                compatNotes
        );
    }

    private List<CandidateOption> selectDiverseTopOptions(List<CandidateOption> withinBudget, int maxOptions) {
        if (withinBudget.isEmpty()) {
            return Collections.emptyList();
        }
        List<CandidateOption> sorted = withinBudget.stream()
                .sorted(Comparator.comparingDouble(CandidateOption::rankScore).reversed()
                        .thenComparingLong(CandidateOption::totalCostVnd))
                .toList();

        List<CandidateOption> chosen = new ArrayList<>();
        Set<String> seenProducts = new HashSet<>();
        Map<String, Integer> slotSigCount = new HashMap<>();

        for (CandidateOption opt : sorted) {
            if (chosen.size() >= maxOptions) {
                break;
            }
            if (seenProducts.contains(opt.productSignature())) {
                continue;
            }
            int currentCount = slotSigCount.getOrDefault(opt.slotSignature(), 0);
            if (currentCount >= 2) {
                continue;
            }
            chosen.add(opt);
            seenProducts.add(opt.productSignature());
            slotSigCount.put(opt.slotSignature(), currentCount + 1);
        }

        // Bổ sung nếu còn thiếu slot
        for (CandidateOption opt : sorted) {
            if (chosen.size() >= maxOptions) {
                break;
            }
            if (!seenProducts.contains(opt.productSignature())) {
                chosen.add(opt);
                seenProducts.add(opt.productSignature());
            }
        }
        return chosen;
    }

    private List<UpgradeOptionDTO> materializeOptions(List<CandidateOption> chosen, long budgetVnd) {
        List<UpgradeOptionDTO> result = new ArrayList<>(chosen.size());
        for (int i = 0; i < chosen.size(); i++) {
            CandidateOption opt = chosen.get(i);
            int rank = i + 1;
            String badge = switch (rank) {
                case 1 -> opt.touchesPrimarySlot() ? "ƯU TIÊN #1 · GIẢI QUYẾT NGHẼN" : "ƯU TIÊN #1 · KHUYẾN NGHỊ";
                case 2 -> opt.isCombo() ? "ƯU TIÊN #2 · COMBO ĐỒNG BỘ" : "ƯU TIÊN #2 · TỐI ƯU NGÂN SÁCH";
                default -> "ƯU TIÊN #" + rank + " · MỞ RỘNG HIỆU NĂNG";
            };
            result.add(UpgradeOptionDTO.builder()
                    .optionId("OPT-" + rank)
                    .priorityRank(rank)
                    .title(opt.title())
                    .badge(badge)
                    .isCombo(opt.isCombo())
                    .totalUpgradeCostVnd(opt.totalCostVnd())
                    .remainingBudgetVnd(Math.max(0L, budgetVnd - opt.totalCostVnd()))
                    .ruleEngineVerified(true)
                    .remainingWarningsCount(opt.remainingWarningsCount())
                    .scoreGain(opt.scoreGain())
                    .beforeMetrics(opt.beforeMetrics())
                    .afterMetrics(opt.afterMetrics())
                    .actions(opt.actions())
                    .compatibilityNotes(opt.compatibilityNotes())
                    .aiExplanation("")
                    .build());
        }
        return result;
    }

    private SimulationBuild buildSimulatedConfiguration(
            List<Product> currentProducts,
            Map<String, Integer> currentQtyMap,
            List<UpgradeActionItemDTO> actions,
            Map<String, Product> entityIndex
    ) {
        Map<String, Product> productMap = new LinkedHashMap<>();
        Map<String, Integer> qtyMap = new LinkedHashMap<>();
        for (Product p : currentProducts) {
            productMap.put(p.getProductId(), p);
            qtyMap.put(p.getProductId(), Math.max(1, currentQtyMap.getOrDefault(p.getProductId(), 1)));
        }

        for (UpgradeActionItemDTO action : actions) {
            if (action.getActionType() == UpgradeActionType.REPLACE && action.getCurrentProductId() != null) {
                productMap.remove(action.getCurrentProductId());
                qtyMap.remove(action.getCurrentProductId());
            }
            if (action.getRecommendedProduct() != null) {
                String recId = action.getRecommendedProduct().getProductId();
                Product recProduct = entityIndex.get(recId);
                if (recProduct != null) {
                    productMap.put(recId, recProduct);
                    int qty = action.getQuantity() != null ? action.getQuantity() : 1;
                    qtyMap.put(recId, qtyMap.getOrDefault(recId, 0) + qty);
                }
            }
        }
        return new SimulationBuild(new ArrayList<>(productMap.values()), qtyMap);
    }

    private Map<String, List<Product>> groupInStockBySlot(List<Product> catalogRaw, Map<String, Product> entityIndex) {
        Map<String, List<Product>> result = new LinkedHashMap<>();
        if (catalogRaw == null) {
            return result;
        }
        for (Product p : catalogRaw) {
            if (p == null || !Boolean.TRUE.equals(p.getIsActive()) || p.getDeletedAt() != null) {
                continue;
            }
            int stock = p.getStockQuantity() != null ? p.getStockQuantity() : 0;
            if (stock <= 0) {
                continue;
            }
            entityIndex.put(p.getProductId(), p);
            result.computeIfAbsent(resolveCategoryCode(p), k -> new ArrayList<>()).add(p);
        }
        return result;
    }

    private Map<String, List<Product>> groupBySlot(List<Product> products) {
        Map<String, List<Product>> result = new LinkedHashMap<>();
        for (Product p : products) {
            if (p == null) {
                continue;
            }
            result.computeIfAbsent(resolveCategoryCode(p), k -> new ArrayList<>()).add(p);
        }
        return result;
    }

    private boolean checkHasCompatibleStrongerCpu(
            List<Product> currentProducts,
            Map<String, Integer> qtyMap,
            Map<String, List<Product>> currentBySlot,
            Map<String, List<Product>> inStockBySlot
    ) {
        Product currentCpu = first(currentBySlot.get("CPU"));
        Product currentMb = first(currentBySlot.get("MOTHERBOARD"));
        if (currentCpu == null || currentMb == null) {
            return true;
        }
        double currentScore = currentCpu.getBenchmarkScore() != null ? currentCpu.getBenchmarkScore() : 0.0;
        for (Product cand : inStockBySlot.getOrDefault("CPU", Collections.emptyList())) {
            if (cand.getProductId().equals(currentCpu.getProductId())) {
                continue;
            }
            double candScore = cand.getBenchmarkScore() != null ? cand.getBenchmarkScore() : 0.0;
            if (candScore < currentScore + MIN_BENCHMARK_GAIN) {
                continue;
            }
            String candSocket = extractString(cand.getSpecs(), "socket_type");
            if (!candSocket.isEmpty() && supportsValue(currentMb.getSpecs(), "supported_sockets", candSocket)) {
                return true;
            }
        }
        return false;
    }

    private List<String> resolveTargetSlots(BottleneckAnalysisDTO analysis, UpgradeGoal goal) {
        LinkedHashSet<String> slots = new LinkedHashSet<>();
        if (analysis.getBottleneckSlot() != null && !analysis.getBottleneckSlot().isBlank()) {
            slots.add(analysis.getBottleneckSlot());
        }
        List<String> byGoal = switch (goal) {
            case GAMING -> List.of("GPU", "CPU", "RAM", "SSD_M2", "PSU");
            case CREATOR_WORKSTATION -> List.of("CPU", "RAM", "GPU", "SSD_M2", "PSU");
            case STREAMING -> List.of("CPU", "RAM", "GPU", "SSD_M2", "PSU");
            case OFFICE_MULTITASK -> List.of("RAM", "SSD_M2", "CPU", "GPU");
        };
        slots.addAll(byGoal);
        return new ArrayList<>(slots);
    }

    private Product findCheapestCompatiblePsu(List<Product> psuPool, Product currentPsu, int requiredWattageW) {
        if (psuPool == null || psuPool.isEmpty()) {
            return null;
        }
        return psuPool.stream()
                .filter(p -> currentPsu == null || !p.getProductId().equals(currentPsu.getProductId()))
                .filter(p -> extractInt(p.getSpecs(), "rated_wattage_w", 0) >= Math.max(500, requiredWattageW))
                .min(Comparator.comparingInt(Product::getPrice))
                .orElse(null);
    }

    private boolean needsPsuUpgrade(PCBuilderEvaluateResponse eval) {
        if (eval == null) {
            return false;
        }
        BuildTelemetryDTO tel = eval.getTelemetry();
        if (tel != null) {
            if (tel.getPsuLoadPercent() != null && tel.getPsuLoadPercent() > MAX_SAFE_PSU_LOAD_PERCENT) {
                return true;
            }
            if (tel.getSelectedPsuWattageW() != null
                    && tel.getSelectedPsuWattageW() < tel.getRecommendedPsuW()) {
                return true;
            }
        }
        if (eval.getCompatibility() != null && eval.getCompatibility().getWarnings() != null) {
            for (ViolationDetail v : eval.getCompatibility().getWarnings()) {
                if (v == null) {
                    continue;
                }
                if (v.getTargetProduct() != null && "PSU".equalsIgnoreCase(v.getTargetProduct().getCategoryCode())) {
                    return true;
                }
                String name = v.getRuleName() != null ? v.getRuleName().toLowerCase(Locale.ROOT) : "";
                if (name.contains("psu") || name.contains("watt")) {
                    return true;
                }
            }
        }
        return false;
    }

    private boolean hasCpuMotherboardError(List<ViolationDetail> errors) {
        for (ViolationDetail v : errors) {
            if (v == null) {
                continue;
            }
            String src = v.getSourceProduct() != null ? v.getSourceProduct().getCategoryCode() : "";
            String tgt = v.getTargetProduct() != null ? v.getTargetProduct().getCategoryCode() : "";
            boolean involvesCpuAndMb = ("CPU".equalsIgnoreCase(src) && "MOTHERBOARD".equalsIgnoreCase(tgt))
                    || ("MOTHERBOARD".equalsIgnoreCase(src) && "CPU".equalsIgnoreCase(tgt));
            if (involvesCpuAndMb) {
                return true;
            }
        }
        return false;
    }

    private UpgradeActionItemDTO buildAction(
            UpgradeActionType actionType,
            String slotCode,
            Product currentPart,
            Product recommended,
            int quantity,
            String reasonTag
    ) {
        return UpgradeActionItemDTO.builder()
                .actionType(actionType)
                .slotCode(slotCode)
                .currentProductId(currentPart != null ? currentPart.getProductId() : null)
                .currentProductName(currentPart != null ? currentPart.getName() : null)
                .recommendedProduct(productMapper.toSummaryDto(recommended))
                .quantity(quantity)
                .reasonTag(reasonTag)
                .build();
    }

    private String buildOptionTitle(List<UpgradeActionItemDTO> actions, boolean isCombo) {
        String joined = actions.stream()
                .map(a -> slotVietnameseLabel(a.getSlotCode()))
                .distinct()
                .collect(Collectors.joining(" + "));
        return (isCombo ? "Combo nâng cấp " : "Nâng cấp ") + joined;
    }

    private String buildReasonTag(
            String slot, boolean isPrimary, UpgradeActionType actionType, BottleneckAnalysisDTO analysis
    ) {
        if (isPrimary) {
            return switch (analysis.getBottleneckType()) {
                case MISSING_GPU -> "Bổ sung Card đồ họa rời";
                case GPU_BOUND -> "Giải quyết điểm nghẽn GPU";
                case CPU_BOUND -> "Giải quyết điểm nghẽn CPU";
                case PSU_HEADROOM_LOW -> "Tăng dư tải nguồn an toàn";
                case RAM_LIMITED -> "Mở rộng dung lượng RAM";
                case STORAGE_LIMITED -> "Tăng dung lượng / tốc độ SSD";
                default -> "Nâng cấp hiệu năng chính";
            };
        }
        return actionType == UpgradeActionType.ADD
                ? "Bổ sung " + slotVietnameseLabel(slot)
                : "Nâng cấp " + slotVietnameseLabel(slot);
    }

    private List<String> buildCompatibilityNotes(
            PCBuilderEvaluateResponse simEval, boolean addedPsu, boolean isPlatformCombo
    ) {
        List<String> notes = new ArrayList<>();
        notes.add("Rule Engine xác nhận 0 lỗi xung đột phần cứng");
        BuildTelemetryDTO tel = simEval.getTelemetry();
        if (tel != null && tel.getSelectedPsuWattageW() != null && tel.getPsuLoadPercent() != null) {
            notes.add("Nguồn " + tel.getSelectedPsuWattageW() + "W đáp ứng mức tải ~"
                    + Math.round(tel.getPsuLoadPercent()) + "%");
        }
        if (addedPsu) {
            notes.add("Đã tự động ghép kèm PSU đủ tải để đảm bảo ổn định");
        }
        if (isPlatformCombo) {
            notes.add("Đã đồng bộ socket Mainboard (và RAM nếu cần) với CPU mới");
        }
        return notes;
    }

    private double computePrimaryScoreGain(
            String primarySlot, List<UpgradeActionItemDTO> actions, Map<String, Product> entityIndex
    ) {
        for (UpgradeActionItemDTO a : actions) {
            if (primarySlot.equals(a.getSlotCode())) {
                double recScore = a.getRecommendedProduct() != null && a.getRecommendedProduct().getBenchmarkScore() != null
                        ? a.getRecommendedProduct().getBenchmarkScore() : 0.0;
                Product oldEntity = a.getCurrentProductId() != null ? entityIndex.get(a.getCurrentProductId()) : null;
                double oldScore = oldEntity != null && oldEntity.getBenchmarkScore() != null
                        ? oldEntity.getBenchmarkScore() : 0.0;
                return oldScore > 0.0 ? Math.max(0.0, recScore - oldScore) : 10.0;
            }
        }
        return 0.0;
    }

    private boolean isCorePlatformBottleneck(BottleneckType type) {
        return type == BottleneckType.CPU_BOUND || type == BottleneckType.GPU_BOUND || type == BottleneckType.MISSING_GPU;
    }

    private UpgradeMetricsSnapshotDTO toSnapshot(PCBuilderEvaluateResponse eval) {
        BuildTelemetryDTO tel = eval != null ? eval.getTelemetry() : null;
        return UpgradeMetricsSnapshotDTO.builder()
                .balanceIndex(tel != null ? tel.getBalanceIndex() : null)
                .estimatedTdpW(tel != null ? tel.getEstimatedTdpW() : 0.0)
                .recommendedPsuW(tel != null ? tel.getRecommendedPsuW() : 0)
                .build();
    }

    private List<ViolationDetail> safeErrors(PCBuilderEvaluateResponse eval) {
        if (eval == null || eval.getCompatibility() == null || eval.getCompatibility().getErrors() == null) {
            return Collections.emptyList();
        }
        return eval.getCompatibility().getErrors();
    }

    private int sumCapacityGb(List<Product> products, Map<String, Integer> qtyMap) {
        int total = 0;
        for (Product p : products) {
            int qty = Math.max(1, qtyMap.getOrDefault(p.getProductId(), 1));
            total += qty * extractInt(p.getSpecs(), "capacity_gb", 0);
        }
        return total;
    }

    private boolean supportsValue(Map<String, Object> specs, String key, String expected) {
        if (expected == null || expected.isBlank()) {
            return false;
        }
        return extractStringSet(specs, key).contains(expected.trim().toUpperCase(Locale.ROOT));
    }

    private Set<String> extractStringSet(Map<String, Object> specs, String key) {
        Set<String> result = new HashSet<>();
        if (specs == null || specs.get(key) == null) {
            return result;
        }
        Object raw = specs.get(key);
        if (raw instanceof Collection<?> col) {
            for (Object item : col) {
                if (item != null && !item.toString().isBlank()) {
                    result.add(item.toString().trim().toUpperCase(Locale.ROOT));
                }
            }
        } else {
            for (String token : raw.toString().split(",")) {
                if (!token.isBlank()) {
                    result.add(token.trim().toUpperCase(Locale.ROOT));
                }
            }
        }
        return result;
    }

    private String extractString(Map<String, Object> specs, String key) {
        if (specs == null || specs.get(key) == null) {
            return "";
        }
        return specs.get(key).toString().trim().toUpperCase(Locale.ROOT);
    }

    private int extractInt(Map<String, Object> specs, String key, int defaultValue) {
        if (specs == null || specs.get(key) == null) {
            return defaultValue;
        }
        Object val = specs.get(key);
        if (val instanceof Number n) {
            double d = n.doubleValue();
            return Double.isFinite(d) ? n.intValue() : defaultValue;
        }
        try {
            return (int) Math.round(Double.parseDouble(val.toString().trim()));
        } catch (NumberFormatException e) {
            return defaultValue;
        }
    }

    private int clampMaxOptions(Integer raw) {
        if (raw == null) {
            return DEFAULT_MAX_OPTIONS;
        }
        return Math.max(1, Math.min(MAX_OPTIONS_LIMIT, raw));
    }

    private Product first(List<Product> list) {
        return (list != null && !list.isEmpty()) ? list.get(0) : null;
    }

    private String resolveCategoryCode(Product product) {
        if (product.getCategory() != null && product.getCategory().getCategoryCode() != null) {
            return product.getCategory().getCategoryCode().trim().toUpperCase(Locale.ROOT);
        }
        return "UNKNOWN";
    }

    private String slotVietnameseLabel(String slot) {
        return switch (slot) {
            case "CPU" -> "CPU";
            case "GPU" -> "Card đồ họa";
            case "MOTHERBOARD" -> "Mainboard";
            case "RAM" -> "RAM";
            case "SSD_M2" -> "SSD NVMe";
            case "PSU" -> "Nguồn (PSU)";
            default -> slot;
        };
    }

    private record SimulationBuild(List<Product> products, Map<String, Integer> qtyMap) {
    }

    private record SlotExploration(
            List<CandidateOption> validOptions,
            boolean foundSingleCompatible,
            boolean encounteredPlatformBarrier
    ) {
    }

    private record CandidateOption(
            String title,
            String slotSignature,
            String productSignature,
            boolean isCombo,
            long totalCostVnd,
            int remainingWarningsCount,
            double scoreGain,
            double rankScore,
            boolean touchesPrimarySlot,
            UpgradeMetricsSnapshotDTO beforeMetrics,
            UpgradeMetricsSnapshotDTO afterMetrics,
            List<UpgradeActionItemDTO> actions,
            List<String> compatibilityNotes
    ) {
    }
}
