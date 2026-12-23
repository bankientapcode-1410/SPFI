package com.smartpc.modules.ai.service;

import com.smartpc.modules.pcbuilder.service.PCBuilderEvaluationService;
import com.smartpc.modules.product.entity.Product;
import com.smartpc.modules.ruleengine.dto.CompatibilityResult;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.OptionalLong;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

/**
 * Kiểm tra cấu hình PC do AI đề xuất bằng dữ liệu DB: ngân sách, khả năng xuất hình, tương thích (DD-UC1 §4.6).
 */
@Component
@RequiredArgsConstructor
public class BuildAdviceValidator {

    private static final int MIN_CATEGORIES_FOR_BUILD = 5;
    static final double BUDGET_TOLERANCE = 1.05;

    static final String STORAGE = "STORAGE";
    private static final Set<String> CORE_CATEGORIES =
            Set.of("CPU", "MOTHERBOARD", "RAM", "GPU", STORAGE, "PSU", "CASE");

    private static final int REGEX_FLAGS = Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE;
    private static final String AMOUNT = "(\\d+(?:[.,]\\d+)?)";
    private static final String UNIT = "\\s*(?:triệu|trieu|tr|củ)";
    private static final Pattern MILLION_RANGE = Pattern.compile(
            AMOUNT + "(?:" + UNIT + ")?\\s*(?:-|–|đến|den|tới|toi)\\s*" + AMOUNT + UNIT + "(?!\\p{L})", REGEX_FLAGS);
    private static final Pattern MILLION_AMOUNT = Pattern.compile(
            "(trên|tren|hơn|hon|tối thiểu|toi thieu|từ|>=?)?\\s*" + AMOUNT + UNIT + "(\\d)?(?!\\p{L})", REGEX_FLAGS);
    private static final Pattern FULL_AMOUNT = Pattern.compile("(?<![\\d.,])(\\d{1,3}(?:[.,]\\d{3}){2}|\\d{7,9})(?![\\d.,]*\\d)");

    /**
     * @param build    danh sách có đủ danh mục để xem là một cấu hình PC
     * @param verified cấu hình đã qua đủ các bước kiểm tra và không có lỗi
     * @param issues   các lỗi tìm thấy, viết cho người dùng đọc
     */
    public record Result(boolean build, boolean verified, List<String> issues) {}

    private final PCBuilderEvaluationService evaluationService;

    public Result validate(String userMessage, List<Product> products) {
        Map<String, List<Product>> byCategory = products.stream()
                .collect(Collectors.groupingBy(BuildAdviceValidator::categoryOf));
        long coreCount = byCategory.keySet().stream().filter(CORE_CATEGORIES::contains).count();
        if (coreCount < MIN_CATEGORIES_FOR_BUILD) {
            return new Result(false, false, List.of());
        }

        List<String> issues = new ArrayList<>();
        checkBudget(userMessage, byCategory, issues);
        checkDisplayOutput(byCategory, issues);

        // Nhiều món cùng danh mục là các lựa chọn thay thế, không phải một cấu hình để đối soát.
        boolean singleBuild = byCategory.values().stream().allMatch(items -> items.size() == 1);
        if (singleBuild) {
            checkCompatibility(products, issues);
        }
        return new Result(true, singleBuild && issues.isEmpty(), issues);
    }

    private static void checkBudget(String userMessage, Map<String, List<Product>> byCategory, List<String> issues) {
        OptionalLong budget = parseBudget(userMessage);
        if (budget.isEmpty()) {
            return;
        }
        long total = byCategory.values().stream()
                .mapToLong(items -> items.stream().mapToLong(Product::getPrice).min().orElse(0L))
                .sum();
        if (total > budget.getAsLong() * BUDGET_TOLERANCE) {
            issues.add(String.format("Tổng giá %s vượt ngân sách %s.", money(total), money(budget.getAsLong())));
        }
    }

    private static void checkDisplayOutput(Map<String, List<Product>> byCategory, List<String> issues) {
        if (byCategory.containsKey("GPU")) {
            return;
        }
        for (Product cpu : byCategory.getOrDefault("CPU", List.of())) {
            if (lacksIntegratedGraphics(cpu)) {
                issues.add(cpu.getName() + " không có đồ họa tích hợp, cần thêm card màn hình để máy xuất hình.");
            }
        }
    }

    private void checkCompatibility(List<Product> products, List<String> issues) {
        Map<String, Integer> quantities = products.stream()
                .collect(Collectors.toMap(Product::getProductId, product -> 1));
        CompatibilityResult compatibility = evaluationService
                .evaluateFetchedProducts(products, quantities, List.of())
                .getCompatibility();
        if (compatibility == null || compatibility.getErrors() == null) {
            return;
        }
        compatibility.getErrors().forEach(error -> issues.add("Không tương thích: " + error.getMessage()));
    }

    /** Ngân sách tối đa khách nêu, tính bằng đồng. Rỗng nếu không nêu hoặc chỉ nêu mức tối thiểu. */
    static OptionalLong parseBudget(String message) {
        Matcher range = MILLION_RANGE.matcher(message);
        if (range.find()) {
            return OptionalLong.of(millions(range.group(2), null));
        }
        long best = 0;
        Matcher amount = MILLION_AMOUNT.matcher(message);
        while (amount.find()) {
            if (amount.group(1) == null) {
                best = Math.max(best, millions(amount.group(2), amount.group(3)));
            }
        }
        Matcher full = FULL_AMOUNT.matcher(message);
        while (full.find()) {
            best = Math.max(best, Long.parseLong(full.group(1).replaceAll("[.,]", "")));
        }
        return best > 0 ? OptionalLong.of(best) : OptionalLong.empty();
    }

    /** "15" -> 15.000.000; "15tr5" (phần lẻ "5") -> 15.500.000. */
    private static long millions(String amount, String tenth) {
        long value = Math.round(Double.parseDouble(amount.replace(',', '.')) * 1_000_000);
        return tenth == null ? value : value + Long.parseLong(tenth) * 100_000;
    }

    static boolean lacksIntegratedGraphics(Product cpu) {
        return "false".equalsIgnoreCase(String.valueOf(cpu.getSpecs().get("integrated_graphics")));
    }

    static String categoryOf(Product product) {
        String code = product.getCategory() != null ? product.getCategory().getCategoryCode() : "";
        return "SSD_M2".equals(code) || "SSD_SATA".equals(code) ? STORAGE : String.valueOf(code);
    }

    static String money(long amount) {
        return String.format(Locale.US, "%,d", amount).replace(',', '.') + "đ";
    }
}
