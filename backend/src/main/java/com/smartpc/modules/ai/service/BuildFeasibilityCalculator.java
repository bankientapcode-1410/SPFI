package com.smartpc.modules.ai.service;

import com.smartpc.modules.product.entity.Product;
import org.springframework.stereotype.Component;

import java.util.Collection;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.OptionalLong;
import java.util.stream.Collectors;
import java.util.stream.Stream;

/**
 * Tính bộ PC đủ món rẻ nhất từ kho, để AI không phải tự cộng giá khi xét ngân sách (DD-UC1 §4.6).
 */
@Component
public class BuildFeasibilityCalculator {

    /**
     * @param promptText      đoạn văn thêm vào cuối prompt; rỗng nếu kho không đủ linh kiện để ráp máy nào
     * @param budgetReachable false khi ngân sách khách nêu thấp hơn cả bộ PC rẻ nhất
     * @param cheapestParts   danh sách linh kiện (dedup) thuộc bộ rẻ nhất có card rời và dùng iGPU
     */
    public record Feasibility(String promptText, boolean budgetReachable, List<Product> cheapestParts) {}

    private record CheapestBuild(long price, List<Product> parts) {
        String describe() {
            return BuildAdviceValidator.money(price) + " ("
                    + parts.stream().map(Product::getName).collect(Collectors.joining("; ")) + ")";
        }
    }

    public Feasibility assess(String userMessage, List<Product> catalog) {
        Map<String, List<Product>> inStock = catalog.stream()
                .filter(product -> product.getStockQuantity() != null && product.getStockQuantity() > 0)
                .collect(Collectors.groupingBy(BuildAdviceValidator::categoryOf));
        Optional<CheapestBuild> withGpu = cheapestBuild(inStock, true);
        Optional<CheapestBuild> withoutGpu = cheapestBuild(inStock, false);
        if (withGpu.isEmpty() && withoutGpu.isEmpty()) {
            return new Feasibility("", true, List.of());
        }

        StringBuilder text = new StringBuilder("\n=== SỐ LIỆU NGÂN SÁCH DO HỆ THỐNG TÍNH SẴN (chỉ dùng khi khách hỏi build PC) ===\n");
        withGpu.ifPresent(build ->
                text.append("- Bộ PC rẻ nhất CÓ card màn hình rời: ").append(build.describe()).append('\n'));
        withoutGpu.ifPresent(build ->
                text.append("- Bộ PC rẻ nhất dùng đồ họa tích hợp: ").append(build.describe()).append('\n'));

        OptionalLong budget = BuildAdviceValidator.parseBudget(userMessage);
        boolean budgetReachable = true;
        if (budget.isPresent()) {
            budgetReachable = fitsBudget(withGpu, budget.getAsLong()) || fitsBudget(withoutGpu, budget.getAsLong());
            text.append("- Ngân sách của khách: ").append(BuildAdviceValidator.money(budget.getAsLong())).append(". ")
                    .append(conclude(budget.getAsLong(), withGpu, withoutGpu)).append('\n');
        }
        java.util.Map<String, Product> mergedParts = new java.util.LinkedHashMap<>();
        withGpu.ifPresent(b -> b.parts().forEach(p -> mergedParts.putIfAbsent(p.getProductId(), p)));
        withoutGpu.ifPresent(b -> b.parts().forEach(p -> mergedParts.putIfAbsent(p.getProductId(), p)));
        return new Feasibility(text.toString(), budgetReachable, List.copyOf(mergedParts.values()));
    }

    private static String conclude(long budget, Optional<CheapestBuild> withGpu, Optional<CheapestBuild> withoutGpu) {
        if (fitsBudget(withGpu, budget)) {
            return "Đủ cho cấu hình có card màn hình rời.";
        }
        String neededForGpu = withGpu
                .map(build -> " Nói rõ với khách cần từ khoảng " + BuildAdviceValidator.money(build.price())
                        + " để có card màn hình rời.")
                .orElse("");
        if (fitsBudget(withoutGpu, budget)) {
            return "KHÔNG đủ cho card màn hình rời: BẮT BUỘC dùng CPU có đồ họa tích hợp và KHÔNG đề xuất card màn hình."
                    + neededForGpu;
        }
        return "KHÔNG đủ cho bất kỳ bộ PC đầy đủ nào: nói rõ điều này và chỉ giới thiệu bộ rẻ nhất dùng đồ họa tích hợp ở trên để khách tham khảo."
                + neededForGpu;
    }

    private static boolean fitsBudget(Optional<CheapestBuild> build, long budget) {
        return build.isPresent() && build.get().price() <= budget * BuildAdviceValidator.BUDGET_TOLERANCE;
    }

    private static Optional<CheapestBuild> cheapestBuild(Map<String, List<Product>> inStock, boolean withGpu) {
        Optional<Product> storage = cheapest(inStock, BuildAdviceValidator.STORAGE);
        Optional<Product> psu = cheapest(inStock, "PSU");
        Optional<Product> gpu = withGpu ? cheapest(inStock, "GPU") : Optional.empty();
        if (storage.isEmpty() || psu.isEmpty() || (withGpu && gpu.isEmpty())) {
            return Optional.empty();
        }

        CheapestBuild best = null;
        for (Product cpu : inStock.getOrDefault("CPU", List.of())) {
            if (!withGpu && BuildAdviceValidator.lacksIntegratedGraphics(cpu)) {
                continue;
            }
            for (Product board : inStock.getOrDefault("MOTHERBOARD", List.of())) {
                if (!fits(board, "supported_sockets", cpu, "socket_type")) {
                    continue;
                }
                Optional<Product> ram = inStock.getOrDefault("RAM", List.of()).stream()
                        .filter(item -> fits(board, "supported_memory_types", item, "memory_type"))
                        .min(Comparator.comparing(Product::getPrice));
                Optional<Product> pcCase = inStock.getOrDefault("CASE", List.of()).stream()
                        .filter(item -> fits(item, "supported_form_factors", board, "form_factor"))
                        .min(Comparator.comparing(Product::getPrice));
                if (ram.isEmpty() || pcCase.isEmpty()) {
                    continue;
                }
                List<Product> parts = Stream.concat(
                        Stream.of(cpu, board, ram.get(), storage.get(), psu.get(), pcCase.get()), gpu.stream()).toList();
                long price = parts.stream().mapToLong(Product::getPrice).sum();
                if (best == null || price < best.price()) {
                    best = new CheapestBuild(price, parts);
                }
            }
        }
        return Optional.ofNullable(best);
    }

    private static Optional<Product> cheapest(Map<String, List<Product>> inStock, String category) {
        return inStock.getOrDefault(category, List.of()).stream().min(Comparator.comparing(Product::getPrice));
    }

    /** Thiếu thông số thì xem là khớp. */
    private static boolean fits(Product host, String supportedKey, Product part, String valueKey) {
        Object supported = host.getSpecs().get(supportedKey);
        Object value = part.getSpecs().get(valueKey);
        if (supported == null || value == null) {
            return true;
        }
        return supported instanceof Collection<?> values
                ? values.stream().anyMatch(item -> String.valueOf(item).equalsIgnoreCase(String.valueOf(value)))
                : String.valueOf(supported).equalsIgnoreCase(String.valueOf(value));
    }
}
