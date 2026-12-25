package com.smartpc.modules.pcbuilder.service;

import com.smartpc.modules.pcbuilder.dto.response.BuildTelemetryDTO;
import com.smartpc.modules.pcbuilder.dto.response.BottleneckAnalysisDTO;
import com.smartpc.modules.pcbuilder.dto.response.ComponentAssessmentDTO;
import com.smartpc.modules.pcbuilder.dto.response.PCBuilderEvaluateResponse;
import com.smartpc.modules.pcbuilder.model.BottleneckSeverity;
import com.smartpc.modules.pcbuilder.model.BottleneckType;
import com.smartpc.modules.pcbuilder.model.UpgradeGoal;
import com.smartpc.modules.product.entity.Product;
import com.smartpc.modules.ruleengine.dto.CompatibilityResult.ViolationDetail;
import org.springframework.stereotype.Component;

import java.util.*;

/**
 * Phân tích điểm nghẽn (bottleneck), phân khúc linh kiện và tiềm năng nâng cấp
 * theo cách xác định (deterministic) trên dữ liệu sản phẩm và Rule Engine (UC3 / WBS 7.5.8).
 */
@Component
public class BuildBottleneckAnalyzer {

    private static final List<String> ASSESSMENT_SLOT_ORDER = List.of(
            "CPU", "GPU", "RAM", "MOTHERBOARD", "SSD_M2", "SSD_SATA", "PSU", "CASE", "CPU_COOLER"
    );

    public BottleneckAnalysisDTO analyze(
            List<Product> products,
            Map<String, Integer> qtyMap,
            PCBuilderEvaluateResponse baseEval,
            UpgradeGoal rawGoal,
            boolean hasCompatibleStrongerCpuInCatalog
    ) {
        UpgradeGoal goal = UpgradeGoal.fromNullable(rawGoal);
        List<Product> safeProducts = products != null ? products : Collections.emptyList();
        Map<String, Integer> safeQtyMap = qtyMap != null ? qtyMap : Collections.emptyMap();

        Map<String, List<Product>> bySlot = new LinkedHashMap<>();
        for (Product product : safeProducts) {
            if (product == null) {
                continue;
            }
            String slot = resolveCategoryCode(product);
            bySlot.computeIfAbsent(slot, k -> new ArrayList<>()).add(product);
        }

        Product cpu = first(bySlot.get("CPU"));
        Product gpu = first(bySlot.get("GPU"));
        Product mb = first(bySlot.get("MOTHERBOARD"));
        Product psu = first(bySlot.get("PSU"));
        Product pcCase = first(bySlot.get("CASE"));
        List<Product> rams = bySlot.getOrDefault("RAM", Collections.emptyList());
        List<Product> ssdM2s = bySlot.getOrDefault("SSD_M2", Collections.emptyList());
        List<Product> ssdSatas = bySlot.getOrDefault("SSD_SATA", Collections.emptyList());

        double cpuScore = scoreOf(cpu);
        double gpuScore = scoreOf(gpu);
        int totalRamGb = sumCapacityGb(rams, safeQtyMap);
        int totalRamModules = sumRamModules(rams, safeQtyMap);
        int totalSsdM2Gb = sumCapacityGb(ssdM2s, safeQtyMap);
        int totalSsdSataGb = sumCapacityGb(ssdSatas, safeQtyMap);
        int totalSsdGb = totalSsdM2Gb + totalSsdSataGb;

        BuildTelemetryDTO telemetry = baseEval != null ? baseEval.getTelemetry() : null;
        double estimatedTdpW = telemetry != null ? telemetry.getEstimatedTdpW() : 0.0;
        int recommendedPsuW = telemetry != null ? telemetry.getRecommendedPsuW() : 0;
        Integer selectedPsuWattageW = telemetry != null ? telemetry.getSelectedPsuWattageW() : null;
        Double psuLoadPercent = telemetry != null ? telemetry.getPsuLoadPercent() : null;
        Integer balanceIndex = telemetry != null ? telemetry.getBalanceIndex() : null;
        String balanceLabel = telemetry != null && telemetry.getBalanceLabel() != null
                ? telemetry.getBalanceLabel() : "CHƯA ĐỦ DỮ LIỆU";

        boolean hasPsuWarning = hasPsuWarning(baseEval);
        boolean cpuLacksIgpu = cpu != null && lacksIntegratedGraphics(cpu);
        int mbM2Slots = mb != null ? extractInt(mb.getSpecs(), "m2_slots", 0) : 0;

        BottleneckVerdict verdict = determineBottleneck(
                goal, cpu, gpu, psu, cpuScore, gpuScore,
                cpuLacksIgpu, selectedPsuWattageW, recommendedPsuW, psuLoadPercent, hasPsuWarning,
                totalRamGb, !rams.isEmpty(),
                totalSsdGb, !ssdM2s.isEmpty(), !ssdSatas.isEmpty(), mbM2Slots
        );

        int upgradePotential = computeUpgradePotential(
                mb, psu, pcCase, psuLoadPercent, totalRamModules, hasCompatibleStrongerCpuInCatalog, cpu != null
        );
        boolean platformAging = !hasCompatibleStrongerCpuInCatalog
                && mb != null && cpu != null && cpuScore < 90.0;

        List<ComponentAssessmentDTO> assessments = buildComponentAssessments(
                bySlot, safeQtyMap, verdict.slot(), verdict.type(), totalRamGb, totalSsdGb, psuLoadPercent, recommendedPsuW
        );

        return BottleneckAnalysisDTO.builder()
                .bottleneckType(verdict.type())
                .bottleneckSeverity(verdict.severity())
                .bottleneckSlot(verdict.slot())
                .bottleneckPercent(verdict.percent())
                .balanceIndex(balanceIndex)
                .balanceLabel(balanceLabel)
                .estimatedTdpW(estimatedTdpW)
                .recommendedPsuW(recommendedPsuW)
                .selectedPsuWattageW(selectedPsuWattageW)
                .psuLoadPercent(psuLoadPercent)
                .upgradePotentialScore(upgradePotential)
                .platformAging(platformAging)
                .headline(verdict.headline())
                .componentAssessments(assessments)
                .build();
    }

    private BottleneckVerdict determineBottleneck(
            UpgradeGoal goal,
            Product cpu,
            Product gpu,
            Product psu,
            double cpuScore,
            double gpuScore,
            boolean cpuLacksIgpu,
            Integer selectedPsuWattageW,
            int recommendedPsuW,
            Double psuLoadPercent,
            boolean hasPsuWarning,
            int totalRamGb,
            boolean hasRam,
            int totalSsdGb,
            boolean hasSsdM2,
            boolean hasSsdSata,
            int mbM2Slots
    ) {
        // 1. MISSING_GPU
        boolean goalNeedsGpu = goal == UpgradeGoal.GAMING
                || goal == UpgradeGoal.CREATOR_WORKSTATION
                || goal == UpgradeGoal.STREAMING;
        if (gpu == null && (goalNeedsGpu || cpuLacksIgpu)) {
            String headline = cpuLacksIgpu
                    ? "Thiếu Card đồ họa rời (CPU không có đồ họa tích hợp)"
                    : "Thiếu Card đồ họa rời cho mục tiêu " + goal.displayLabel();
            return new BottleneckVerdict(BottleneckType.MISSING_GPU, BottleneckSeverity.HIGH, "GPU", 45.0, headline);
        }

        // 2. PSU_HEADROOM_LOW
        boolean psuLow = psu != null && (
                (psuLoadPercent != null && psuLoadPercent > 85.0)
                        || (selectedPsuWattageW != null && recommendedPsuW > 0 && selectedPsuWattageW < recommendedPsuW)
                        || hasPsuWarning
        );
        if (psuLow) {
            double effectiveLoad = psuLoadPercent != null ? psuLoadPercent : 90.0;
            double percent = Math.min(50.0, Math.max(15.0, Math.round(Math.max(0.0, effectiveLoad - 75.0) * 1.5)));
            String headline = "Nguồn điện (PSU) đang sát hoặc vượt ngưỡng tải an toàn";
            return new BottleneckVerdict(BottleneckType.PSU_HEADROOM_LOW, BottleneckSeverity.HIGH, "PSU", percent, headline);
        }

        // 3. GPU_BOUND
        if (cpu != null && gpu != null && cpuScore > 0.0 && gpuScore > 0.0) {
            double cpuMinusGpu = cpuScore - gpuScore;
            boolean isGpuBound = cpuMinusGpu >= 6.0
                    || (goal == UpgradeGoal.GAMING && gpuScore < 82.0 && gpuScore <= cpuScore);
            if (isGpuBound) {
                BottleneckSeverity sev = cpuMinusGpu >= 12.0 ? BottleneckSeverity.HIGH : BottleneckSeverity.MEDIUM;
                double percent = Math.min(60.0, Math.max(10.0, Math.round(Math.abs(cpuMinusGpu) * 2.2)));
                String headline = "Phát hiện điểm nghẽn đồ họa (GPU Bound)";
                return new BottleneckVerdict(BottleneckType.GPU_BOUND, sev, "GPU", percent, headline);
            }

            // 4. CPU_BOUND
            double gpuMinusCpu = gpuScore - cpuScore;
            boolean isCpuBound = gpuMinusCpu >= 6.0
                    || (goal == UpgradeGoal.CREATOR_WORKSTATION && cpuScore < 84.0 && cpuScore < gpuScore);
            if (isCpuBound) {
                BottleneckSeverity sev = gpuMinusCpu >= 12.0 ? BottleneckSeverity.HIGH : BottleneckSeverity.MEDIUM;
                double percent = Math.min(60.0, Math.max(10.0, Math.round(Math.abs(gpuMinusCpu) * 2.2)));
                String headline = "Phát hiện điểm nghẽn vi xử lý (CPU Bound)";
                return new BottleneckVerdict(BottleneckType.CPU_BOUND, sev, "CPU", percent, headline);
            }
        }

        // 5. RAM_LIMITED
        if (hasRam) {
            boolean heavyGoal = goal == UpgradeGoal.CREATOR_WORKSTATION || goal == UpgradeGoal.STREAMING;
            if (totalRamGb > 0 && totalRamGb < 16) {
                return new BottleneckVerdict(
                        BottleneckType.RAM_LIMITED, BottleneckSeverity.HIGH, "RAM", 30.0,
                        "Dung lượng RAM thấp (" + totalRamGb + "GB), dễ nghẽn đa nhiệm"
                );
            }
            if (heavyGoal && totalRamGb > 0 && totalRamGb < 32) {
                return new BottleneckVerdict(
                        BottleneckType.RAM_LIMITED, BottleneckSeverity.MEDIUM, "RAM", 20.0,
                        "Nên nâng cấp RAM lên 32GB cho mục tiêu " + goal.displayLabel()
                );
            }
        }

        // 6. STORAGE_LIMITED
        boolean noSsd = !hasSsdM2 && !hasSsdSata;
        boolean lowSsd = totalSsdGb > 0 && totalSsdGb < 500;
        boolean sataOnlyWithM2Slot = !hasSsdM2 && hasSsdSata && mbM2Slots >= 1;
        if (noSsd || lowSsd) {
            String headline = noSsd
                    ? "Cấu hình chưa có ổ cứng SSD tốc độ cao"
                    : "Dung lượng SSD hiện tại (" + totalSsdGb + "GB) sắp chật";
            return new BottleneckVerdict(BottleneckType.STORAGE_LIMITED, BottleneckSeverity.MEDIUM, "SSD_M2", 20.0, headline);
        }
        if (sataOnlyWithM2Slot) {
            return new BottleneckVerdict(
                    BottleneckType.STORAGE_LIMITED, BottleneckSeverity.LOW, "SSD_M2", 20.0,
                    "Mainboard còn khe M.2 NVMe trống để tăng tốc độ đọc/ghi"
            );
        }

        // 7. BALANCED
        double gap = (cpu != null && gpu != null && cpuScore > 0.0 && gpuScore > 0.0)
                ? Math.min(12.0, Math.round(Math.abs(cpuScore - gpuScore)))
                : 0.0;
        return new BottleneckVerdict(
                BottleneckType.BALANCED, BottleneckSeverity.NONE, null, gap,
                "Cấu hình đang cân bằng tốt cho nhu cầu " + goal.displayLabel()
        );
    }

    private int computeUpgradePotential(
            Product mb,
            Product psu,
            Product pcCase,
            Double psuLoadPercent,
            int totalRamModules,
            boolean hasCompatibleStrongerCpuInCatalog,
            boolean hasCpu
    ) {
        int score = 50;
        if (mb != null && mb.getSpecs() != null) {
            if (supportsDdr5(mb.getSpecs())) {
                score += 15;
            }
            if (extractInt(mb.getSpecs(), "max_pcie_gen", 0) >= 4) {
                score += 10;
            }
            int ramSlots = extractInt(mb.getSpecs(), "ram_slots", 0);
            if (ramSlots >= 4 || (ramSlots > 0 && totalRamModules < ramSlots)) {
                score += 8;
            }
            if (extractInt(mb.getSpecs(), "m2_slots", 0) >= 2) {
                score += 7;
            }
        }
        if (psu != null && psuLoadPercent != null && psuLoadPercent <= 75.0) {
            score += 10;
        }
        if (pcCase != null && pcCase.getSpecs() != null
                && extractInt(pcCase.getSpecs(), "max_gpu_length_mm", 0) >= 320) {
            score += 10;
        }
        if (mb != null && hasCpu && !hasCompatibleStrongerCpuInCatalog) {
            score -= 20;
        }
        return Math.max(0, Math.min(100, score));
    }

    private List<ComponentAssessmentDTO> buildComponentAssessments(
            Map<String, List<Product>> bySlot,
            Map<String, Integer> qtyMap,
            String bottleneckSlot,
            BottleneckType bottleneckType,
            int totalRamGb,
            int totalSsdGb,
            Double psuLoadPercent,
            int recommendedPsuW
    ) {
        List<ComponentAssessmentDTO> list = new ArrayList<>();
        for (String slot : ASSESSMENT_SLOT_ORDER) {
            List<Product> slotProducts = bySlot.get(slot);
            if (slotProducts == null || slotProducts.isEmpty()) {
                continue;
            }
            Product representative = slotProducts.get(0);
            double score = scoreOf(representative);
            boolean isBottleneck = slot.equals(bottleneckSlot);
            String note = buildComponentNote(
                    slot, isBottleneck, bottleneckType, totalRamGb, totalSsdGb,
                    psuLoadPercent, recommendedPsuW, qtyMap.getOrDefault(representative.getProductId(), 1)
            );
            list.add(ComponentAssessmentDTO.builder()
                    .slotCode(slot)
                    .productId(representative.getProductId())
                    .productName(representative.getName())
                    .benchmarkScore(score)
                    .tierLabel(classifyTier(score))
                    .isBottleneck(isBottleneck)
                    .note(note)
                    .build());
        }
        return list;
    }

    private String buildComponentNote(
            String slot,
            boolean isBottleneck,
            BottleneckType bottleneckType,
            int totalRamGb,
            int totalSsdGb,
            Double psuLoadPercent,
            int recommendedPsuW,
            int qty
    ) {
        if (isBottleneck) {
            return switch (bottleneckType) {
                case GPU_BOUND -> "Hiệu năng GPU đang thấp hơn CPU, là nút thắt khung hình chính";
                case CPU_BOUND -> "CPU đang kìm hãm hiệu năng GPU hoặc tác vụ đa nhân";
                case PSU_HEADROOM_LOW -> "Công suất nguồn sát ngưỡng tải (khuyến nghị ≥ " + recommendedPsuW + "W)";
                case RAM_LIMITED -> "Tổng RAM hiện tại " + totalRamGb + "GB chưa đủ thoải mái";
                case STORAGE_LIMITED -> "Dung lượng/tốc độ SSD (" + totalSsdGb + "GB) nên được mở rộng";
                default -> "Cần ưu tiên nâng cấp linh kiện này";
            };
        }
        return switch (slot) {
            case "CPU" -> "Hoạt động ổn định, đáp ứng tốt cấu hình hiện tại";
            case "GPU" -> "Cân đối tốt với sức mạnh vi xử lý";
            case "RAM" -> "Tổng dung lượng " + (totalRamGb > 0 ? totalRamGb + "GB" : "×" + qty) + " đáp ứng mượt đa nhiệm";
            case "PSU" -> psuLoadPercent != null
                    ? "Mức tải ước tính khoảng " + Math.round(psuLoadPercent) + "% công suất định mức"
                    : "Sẵn sàng cung cấp nguồn ổn định";
            case "SSD_M2", "SSD_SATA" -> "Tổng dung lượng lưu trữ SSD hiện có " + totalSsdGb + "GB";
            case "MOTHERBOARD" -> "Nền tảng kết nối sẵn sàng cho nâng cấp";
            case "CASE" -> "Không gian lắp đặt linh kiện thông thoáng";
            case "CPU_COOLER" -> "Đảm bảo khả năng tản nhiệt cho CPU";
            default -> "Tình trạng hoạt động tốt";
        };
    }

    public static String classifyTier(double score) {
        if (score >= 90.0) {
            return "CAO CẤP";
        }
        if (score >= 82.0) {
            return "TẦM TRUNG CAO";
        }
        if (score >= 72.0) {
            return "PHỔ THÔNG";
        }
        return "CƠ BẢN";
    }

    private boolean hasPsuWarning(PCBuilderEvaluateResponse baseEval) {
        if (baseEval == null || baseEval.getCompatibility() == null
                || baseEval.getCompatibility().getWarnings() == null) {
            return false;
        }
        for (ViolationDetail detail : baseEval.getCompatibility().getWarnings()) {
            if (detail == null) {
                continue;
            }
            if (detail.getTargetProduct() != null
                    && "PSU".equalsIgnoreCase(detail.getTargetProduct().getCategoryCode())) {
                return true;
            }
            if (detail.getSourceProduct() != null
                    && "PSU".equalsIgnoreCase(detail.getSourceProduct().getCategoryCode())) {
                return true;
            }
            String ruleName = detail.getRuleName() != null ? detail.getRuleName().toLowerCase(Locale.ROOT) : "";
            if (ruleName.contains("psu") || ruleName.contains("watt")) {
                return true;
            }
        }
        return false;
    }

    private boolean supportsDdr5(Map<String, Object> specs) {
        Object supported = specs.get("supported_memory_types");
        if (supported instanceof Collection<?> col) {
            for (Object item : col) {
                if (item != null && item.toString().toUpperCase(Locale.ROOT).contains("DDR5")) {
                    return true;
                }
            }
        } else if (supported != null) {
            return supported.toString().toUpperCase(Locale.ROOT).contains("DDR5");
        }
        return false;
    }

    private boolean lacksIntegratedGraphics(Product cpu) {
        if (cpu.getSpecs() == null) {
            return false;
        }
        Object flag = cpu.getSpecs().get("integrated_graphics");
        return flag != null && "false".equalsIgnoreCase(flag.toString().trim());
    }

    private int sumCapacityGb(List<Product> products, Map<String, Integer> qtyMap) {
        int total = 0;
        for (Product product : products) {
            if (product == null) {
                continue;
            }
            int qty = Math.max(1, qtyMap.getOrDefault(product.getProductId(), 1));
            total += qty * extractInt(product.getSpecs(), "capacity_gb", 0);
        }
        return total;
    }

    private int sumRamModules(List<Product> rams, Map<String, Integer> qtyMap) {
        int total = 0;
        for (Product ram : rams) {
            if (ram == null) {
                continue;
            }
            int qty = Math.max(1, qtyMap.getOrDefault(ram.getProductId(), 1));
            int perKit = Math.max(1, extractInt(ram.getSpecs(), "modules_per_kit", 1));
            total += qty * perKit;
        }
        return total;
    }

    private double scoreOf(Product product) {
        if (product == null || product.getBenchmarkScore() == null) {
            return 0.0;
        }
        return product.getBenchmarkScore();
    }

    private int extractInt(Map<String, Object> specs, String key, int defaultValue) {
        if (specs == null || !specs.containsKey(key) || specs.get(key) == null) {
            return defaultValue;
        }
        Object value = specs.get(key);
        if (value instanceof Number n) {
            double d = n.doubleValue();
            return Double.isFinite(d) ? n.intValue() : defaultValue;
        }
        try {
            return (int) Math.round(Double.parseDouble(value.toString().trim()));
        } catch (NumberFormatException e) {
            return defaultValue;
        }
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

    private record BottleneckVerdict(
            BottleneckType type,
            BottleneckSeverity severity,
            String slot,
            double percent,
            String headline
    ) {
    }
}
