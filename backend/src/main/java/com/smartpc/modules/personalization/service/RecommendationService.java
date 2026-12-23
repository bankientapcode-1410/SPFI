package com.smartpc.modules.personalization.service;

import com.smartpc.modules.order.entity.Order;
import com.smartpc.modules.order.entity.OrderDetail;
import com.smartpc.modules.order.repository.OrderRepository;
import com.smartpc.modules.personalization.dto.response.RecommendationsResponseDTO;
import com.smartpc.modules.personalization.dto.response.RecommendationsResponseDTO.SignalCountsDTO;
import com.smartpc.modules.personalization.dto.response.RecommendedProductDTO;
import com.smartpc.modules.personalization.entity.UserBookmark;
import com.smartpc.modules.personalization.entity.UserWatchHistory;
import com.smartpc.modules.personalization.model.RecommendationReasonSource;
import com.smartpc.modules.personalization.repository.UserBookmarkRepository;
import com.smartpc.modules.personalization.repository.UserWatchHistoryRepository;
import com.smartpc.modules.product.entity.Product;
import com.smartpc.modules.product.mapper.ProductMapper;
import com.smartpc.modules.product.repository.ProductRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.time.temporal.ChronoUnit;
import java.util.*;

@Service
@RequiredArgsConstructor
public class RecommendationService {

    private static final int MAX_SIGNAL_ITEMS = 50;
    private static final int MAX_LIMIT = 20;
    private static final int MAX_PER_CATEGORY = 2;

    private static final double PURCHASE_BASE_WEIGHT = 3.0;
    private static final double BOOKMARK_BASE_WEIGHT = 2.0;
    private static final double WATCH_BASE_WEIGHT = 1.0;

    private static final Set<String> SINGLE_SLOT_PURCHASE_CATEGORIES = Set.of(
            "CPU", "MOTHERBOARD", "GPU", "PSU", "CASE"
    );

    private static final List<String> SPEC_TOKEN_KEYS = List.of(
            "socket_type",
            "supported_sockets",
            "memory_type",
            "supported_memory_types",
            "form_factor",
            "supported_form_factors"
    );

    private static final Map<String, List<String>> COMPLEMENTARY_CATEGORIES = Map.ofEntries(
            Map.entry("CPU", List.of("MOTHERBOARD", "CPU_COOLER", "RAM")),
            Map.entry("GPU", List.of("PSU", "MONITOR", "CASE")),
            Map.entry("MOTHERBOARD", List.of("CPU", "RAM", "SSD_M2")),
            Map.entry("RAM", List.of("MOTHERBOARD", "CPU")),
            Map.entry("CASE", List.of("CPU_COOLER", "PSU", "MOTHERBOARD")),
            Map.entry("PSU", List.of("GPU", "CASE")),
            Map.entry("SSD_M2", List.of("MOTHERBOARD", "RAM")),
            Map.entry("SSD_SATA", List.of("MOTHERBOARD", "RAM")),
            Map.entry("MONITOR", List.of("GPU", "KEYBOARD", "MOUSE")),
            Map.entry("KEYBOARD", List.of("MOUSE", "MONITOR")),
            Map.entry("MOUSE", List.of("KEYBOARD", "MONITOR"))
    );

    private final OrderRepository orderRepository;
    private final UserBookmarkRepository bookmarkRepository;
    private final UserWatchHistoryRepository watchRepository;
    private final ProductRepository productRepository;
    private final ProductMapper productMapper;

    @Transactional(readOnly = true)
    public RecommendationsResponseDTO getRecommendations(String userId, int requestedLimit) {
        int limit = Math.min(MAX_LIMIT, Math.max(1, requestedLimit));
        LocalDateTime now = LocalDateTime.now();

        List<Product> catalog = Optional.ofNullable(productRepository.findByIsActiveTrueAndDeletedAtIsNull())
                .orElse(Collections.emptyList());
        Map<String, Product> catalogById = new LinkedHashMap<>();
        List<Product> inStockCatalog = new ArrayList<>();
        double maxBenchmark = 1.0;

        for (Product p : catalog) {
            if (p == null || p.getProductId() == null) {
                continue;
            }
            if (!Boolean.TRUE.equals(p.getIsActive()) || p.getDeletedAt() != null) {
                continue;
            }
            catalogById.put(p.getProductId(), p);
            double bench = p.getBenchmarkScore() != null ? Math.max(0.0, p.getBenchmarkScore()) : 0.0;
            if (bench > maxBenchmark) {
                maxBenchmark = bench;
            }
            if (p.getStockQuantity() != null && p.getStockQuantity() > 0) {
                inStockCatalog.add(p);
            }
        }

        UserSignalProfile profile = collectSignals(userId, catalogById, now);
        SignalCountsDTO counts = SignalCountsDTO.builder()
                .purchased(profile.purchasedCount)
                .bookmarked(profile.bookmarkedCount)
                .watched(profile.watchedCount)
                .build();

        if (profile.purchasedCount == 0 && profile.bookmarkedCount == 0 && profile.watchedCount == 0) {
            List<RecommendedProductDTO> coldStart = buildColdStart(inStockCatalog, limit, maxBenchmark);
            return RecommendationsResponseDTO.builder()
                    .personalized(false)
                    .signalCounts(counts)
                    .items(coldStart)
                    .build();
        }

        List<ScoredCandidate> scored = new ArrayList<>();
        for (Product candidate : inStockCatalog) {
            if (profile.excludedProductIds.contains(candidate.getProductId())) {
                continue;
            }
            scored.add(scoreCandidate(candidate, profile, maxBenchmark));
        }

        scored.sort(Comparator.comparingDouble(ScoredCandidate::score).reversed()
                .thenComparingDouble(sc -> -(sc.product().getBenchmarkScore() != null ? sc.product().getBenchmarkScore() : 0.0))
                .thenComparing(sc -> sc.product().getProductId()));

        List<RecommendedProductDTO> capped = applyDiversityCap(scored, limit);

        return RecommendationsResponseDTO.builder()
                .personalized(true)
                .signalCounts(counts)
                .items(capped)
                .build();
    }

    private UserSignalProfile collectSignals(String userId, Map<String, Product> catalogById, LocalDateTime now) {
        UserSignalProfile profile = new UserSignalProfile();

        // 1. Purchased orders (non-cancelled, bounded to 50 items)
        List<String> recentOrderIds = Optional.ofNullable(
                orderRepository.findRecentNonCancelledOrderIdsByUserId(userId, PageRequest.of(0, MAX_SIGNAL_ITEMS))
        ).orElse(Collections.emptyList());

        if (!recentOrderIds.isEmpty()) {
            List<Order> orders = Optional.ofNullable(orderRepository.findAllWithDetailsByOrderIdIn(recentOrderIds))
                    .orElse(Collections.emptyList());
            for (Order order : orders) {
                if (order == null || order.getOrderDetails() == null) {
                    continue;
                }
                long days = daysSince(order.getCreatedAt(), now);
                double weight = PURCHASE_BASE_WEIGHT * Math.exp(-0.015 * days);
                for (OrderDetail detail : order.getOrderDetails()) {
                    if (profile.purchasedCount >= MAX_SIGNAL_ITEMS) {
                        break;
                    }
                    if (detail == null || detail.getProductId() == null) {
                        continue;
                    }
                    Product product = catalogById.get(detail.getProductId());
                    profile.purchasedCount++;
                    String categoryCode = product != null
                            ? resolveCategoryCode(product)
                            : normalizeUpper(detail.getCategoryCodeSnapshot());
                    if (SINGLE_SLOT_PURCHASE_CATEGORIES.contains(categoryCode)) {
                        profile.excludedProductIds.add(detail.getProductId());
                    }
                    if (product != null) {
                        profile.recordInteraction(product, weight, RecommendationReasonSource.PURCHASED);
                    }
                }
                if (profile.purchasedCount >= MAX_SIGNAL_ITEMS) {
                    break;
                }
            }
        }

        // 2. Bookmarks (top 50)
        Page<UserBookmark> bmPage = bookmarkRepository.findByUserIdOrderByCreatedAtDesc(
                userId, PageRequest.of(0, MAX_SIGNAL_ITEMS)
        );
        if (bmPage != null) {
            for (UserBookmark bm : bmPage.getContent()) {
                if (bm == null || bm.getProductId() == null) {
                    continue;
                }
                profile.bookmarkedCount++;
                Product product = catalogById.get(bm.getProductId());
                if (product != null) {
                    long days = daysSince(bm.getCreatedAt(), now);
                    double weight = BOOKMARK_BASE_WEIGHT * Math.exp(-0.03 * days);
                    profile.recordInteraction(product, weight, RecommendationReasonSource.BOOKMARKED);
                }
            }
        }

        // 3. Watch History (top 50)
        Page<UserWatchHistory> watchPage = watchRepository.findByUserIdOrderByLastViewedAtDesc(
                userId, PageRequest.of(0, MAX_SIGNAL_ITEMS)
        );
        if (watchPage != null) {
            for (UserWatchHistory watch : watchPage.getContent()) {
                if (watch == null || watch.getProductId() == null) {
                    continue;
                }
                profile.watchedCount++;
                Product product = catalogById.get(watch.getProductId());
                if (product != null) {
                    long days = daysSince(watch.getLastViewedAt(), now);
                    int vc = watch.getViewCount() != null ? watch.getViewCount() : 1;
                    double repeatBoost = 1.0 + 0.25 * Math.min(Math.max(0, vc - 1), 4);
                    double weight = WATCH_BASE_WEIGHT * repeatBoost * Math.exp(-0.05 * days);
                    profile.recordInteraction(product, weight, RecommendationReasonSource.WATCHED);
                }
            }
        }

        profile.finalizeNormalization();
        return profile;
    }

    private ScoredCandidate scoreCandidate(Product candidate, UserSignalProfile profile, double maxBenchmark) {
        String cat = resolveCategoryCode(candidate);
        String brand = normalizeUpper(candidate.getBrand());
        double price = candidate.getPrice() != null ? Math.max(0.0, candidate.getPrice()) : 0.0;
        double bench = candidate.getBenchmarkScore() != null ? Math.max(0.0, candidate.getBenchmarkScore()) : 0.0;

        double sCategory = profile.maxCategoryAffinity > 0
                ? profile.categoryAffinity.getOrDefault(cat, 0.0) / profile.maxCategoryAffinity
                : 0.0;

        double sComplementary = profile.maxComplementaryAffinity > 0
                ? profile.complementaryAffinity.getOrDefault(cat, 0.0) / profile.maxComplementaryAffinity
                : 0.0;

        Set<String> candidateTokens = extractSpecTokens(candidate.getSpecs());
        String matchedToken = null;
        RecommendationReasonSource matchedTokenSource = null;
        for (String token : candidateTokens) {
            if (profile.specTokens.contains(token)) {
                matchedToken = token;
                matchedTokenSource = profile.specTokenSources.get(token);
                break;
            }
        }
        if (matchedToken != null) {
            sComplementary = Math.min(1.0, sComplementary + 0.35);
        }

        double sBrand = profile.maxBrandAffinity > 0
                ? profile.brandAffinity.getOrDefault(brand, 0.0) / profile.maxBrandAffinity
                : 0.0;

        double avgPrice = profile.averagePrice > 0 ? profile.averagePrice : 1_000_000.0;
        double sPriceFit = 1.0 - Math.min(1.0, Math.abs(price - avgPrice) / Math.max(avgPrice, 1_000_000.0));
        double sBenchmark = maxBenchmark > 0 ? Math.min(1.0, bench / maxBenchmark) : 0.0;

        double total = 0.35 * sCategory
                + 0.25 * sComplementary
                + 0.20 * sBrand
                + 0.12 * sPriceFit
                + 0.08 * sBenchmark;
        double rounded = Math.round(Math.min(1.0, Math.max(0.0, total)) * 100.0) / 100.0;

        // Build reason text
        RecommendationReasonSource reasonSource;
        String reasonText;
        if (matchedToken != null && (matchedTokenSource == RecommendationReasonSource.PURCHASED
                || matchedTokenSource == RecommendationReasonSource.BOOKMARKED)) {
            reasonSource = RecommendationReasonSource.COMPATIBLE_UPGRADE;
            String sourcePhrase = matchedTokenSource == RecommendationReasonSource.PURCHASED
                    ? "linh kiện bạn đã mua"
                    : "sản phẩm bạn đã lưu";
            reasonText = "Tương thích " + matchedToken + " với " + sourcePhrase;
        } else {
            RecommendationReasonSource dominant = resolveDominantSource(cat, brand, profile);
            reasonSource = dominant;
            reasonText = switch (dominant) {
                case PURCHASED -> "Phù hợp với sản phẩm bạn đã mua";
                case BOOKMARKED -> "Tương tự sản phẩm bạn đã lưu";
                case WATCHED -> "Dựa trên sản phẩm bạn đã xem gần đây";
                case COMPATIBLE_UPGRADE -> "Nâng cấp tương thích với cấu hình của bạn";
            };
        }

        return new ScoredCandidate(candidate, cat, rounded, reasonSource, reasonText);
    }

    private RecommendationReasonSource resolveDominantSource(String cat, String brand, UserSignalProfile profile) {
        double p = profile.sourceWeightByKey.getOrDefault(key(RecommendationReasonSource.PURCHASED, cat), 0.0)
                + profile.sourceWeightByKey.getOrDefault(key(RecommendationReasonSource.PURCHASED, brand), 0.0);
        double b = profile.sourceWeightByKey.getOrDefault(key(RecommendationReasonSource.BOOKMARKED, cat), 0.0)
                + profile.sourceWeightByKey.getOrDefault(key(RecommendationReasonSource.BOOKMARKED, brand), 0.0);
        double w = profile.sourceWeightByKey.getOrDefault(key(RecommendationReasonSource.WATCHED, cat), 0.0)
                + profile.sourceWeightByKey.getOrDefault(key(RecommendationReasonSource.WATCHED, brand), 0.0);

        if (p >= b && p >= w && p > 0) {
            return RecommendationReasonSource.PURCHASED;
        }
        if (b >= w && b > 0) {
            return RecommendationReasonSource.BOOKMARKED;
        }
        return RecommendationReasonSource.WATCHED;
    }

    private List<RecommendedProductDTO> applyDiversityCap(List<ScoredCandidate> ranked, int limit) {
        List<RecommendedProductDTO> result = new ArrayList<>(limit);
        Map<String, Integer> categoryCounts = new HashMap<>();

        for (ScoredCandidate sc : ranked) {
            if (result.size() >= limit) {
                break;
            }
            int used = categoryCounts.getOrDefault(sc.categoryCode(), 0);
            if (used >= MAX_PER_CATEGORY) {
                continue;
            }
            categoryCounts.put(sc.categoryCode(), used + 1);
            result.add(RecommendedProductDTO.builder()
                    .product(productMapper.toSummaryDto(sc.product()))
                    .score(sc.score())
                    .reasonSource(sc.reasonSource())
                    .reasonText(sc.reasonText())
                    .build());
        }
        return result;
    }

    private List<RecommendedProductDTO> buildColdStart(List<Product> inStockCatalog, int limit, double maxBenchmark) {
        List<Product> sorted = new ArrayList<>(inStockCatalog);
        sorted.sort(Comparator.comparingDouble(
                (Product p) -> p.getBenchmarkScore() != null ? p.getBenchmarkScore() : 0.0
        ).reversed().thenComparing(Product::getProductId));

        List<RecommendedProductDTO> result = new ArrayList<>(limit);
        Map<String, Integer> categoryCounts = new HashMap<>();
        for (Product p : sorted) {
            if (result.size() >= limit) {
                break;
            }
            String cat = resolveCategoryCode(p);
            int used = categoryCounts.getOrDefault(cat, 0);
            if (used >= MAX_PER_CATEGORY) {
                continue;
            }
            categoryCounts.put(cat, used + 1);
            double bench = p.getBenchmarkScore() != null ? Math.max(0.0, p.getBenchmarkScore()) : 0.0;
            double score = Math.round((maxBenchmark > 0 ? bench / maxBenchmark : 0.5) * 100.0) / 100.0;
            result.add(RecommendedProductDTO.builder()
                    .product(productMapper.toSummaryDto(p))
                    .score(score)
                    .reasonSource(RecommendationReasonSource.COMPATIBLE_UPGRADE)
                    .reasonText("Linh kiện hiệu năng cao được ưa chuộng")
                    .build());
        }
        return result;
    }

    private Set<String> extractSpecTokens(Map<String, Object> specs) {
        if (specs == null || specs.isEmpty()) {
            return Collections.emptySet();
        }
        Set<String> tokens = new LinkedHashSet<>();
        for (String key : SPEC_TOKEN_KEYS) {
            Object val = specs.get(key);
            if (val == null) {
                continue;
            }
            if (val instanceof Collection<?> col) {
                for (Object item : col) {
                    String normalized = normalizeUpper(item != null ? item.toString() : null);
                    if (!normalized.isEmpty()) {
                        tokens.add(normalized);
                    }
                }
            } else {
                String normalized = normalizeUpper(val.toString());
                if (!normalized.isEmpty()) {
                    tokens.add(normalized);
                }
            }
        }
        return tokens;
    }

    private long daysSince(LocalDateTime timestamp, LocalDateTime now) {
        if (timestamp == null) {
            return 0L;
        }
        return Math.max(0L, ChronoUnit.DAYS.between(timestamp, now));
    }

    private String resolveCategoryCode(Product product) {
        if (product != null && product.getCategory() != null && product.getCategory().getCategoryCode() != null) {
            return normalizeUpper(product.getCategory().getCategoryCode());
        }
        return "UNKNOWN";
    }

    private String normalizeUpper(String raw) {
        return raw == null ? "" : raw.trim().toUpperCase(Locale.ROOT);
    }

    private static String key(RecommendationReasonSource source, String value) {
        return source.name() + ":" + value;
    }

    private class UserSignalProfile {
        final Map<String, Double> categoryAffinity = new HashMap<>();
        final Map<String, Double> complementaryAffinity = new HashMap<>();
        final Map<String, Double> brandAffinity = new HashMap<>();
        final Map<String, Double> sourceWeightByKey = new HashMap<>();
        final Set<String> specTokens = new LinkedHashSet<>();
        final Map<String, RecommendationReasonSource> specTokenSources = new HashMap<>();
        final Set<String> excludedProductIds = new HashSet<>();

        double weightedPriceSum = 0.0;
        double totalWeight = 0.0;
        double averagePrice = 0.0;
        double maxCategoryAffinity = 0.0;
        double maxComplementaryAffinity = 0.0;
        double maxBrandAffinity = 0.0;

        int purchasedCount = 0;
        int bookmarkedCount = 0;
        int watchedCount = 0;

        void recordInteraction(Product product, double weight, RecommendationReasonSource source) {
            String cat = resolveCategoryCode(product);
            String brand = normalizeUpper(product.getBrand());
            double price = product.getPrice() != null ? Math.max(0.0, product.getPrice()) : 0.0;

            categoryAffinity.merge(cat, weight, Double::sum);
            sourceWeightByKey.merge(key(source, cat), weight, Double::sum);

            if (!brand.isEmpty()) {
                brandAffinity.merge(brand, weight, Double::sum);
                sourceWeightByKey.merge(key(source, brand), weight, Double::sum);
            }

            List<String> comps = COMPLEMENTARY_CATEGORIES.getOrDefault(cat, Collections.emptyList());
            for (String compCat : comps) {
                complementaryAffinity.merge(compCat, weight, Double::sum);
                sourceWeightByKey.merge(key(source, compCat), weight * 0.8, Double::sum);
            }

            for (String token : extractSpecTokens(product.getSpecs())) {
                specTokens.add(token);
                RecommendationReasonSource existing = specTokenSources.get(token);
                if (existing == null || sourcePriority(source) > sourcePriority(existing)) {
                    specTokenSources.put(token, source);
                }
            }

            if (price > 0) {
                weightedPriceSum += price * weight;
                totalWeight += weight;
            }
        }

        void finalizeNormalization() {
            averagePrice = totalWeight > 0 ? weightedPriceSum / totalWeight : 0.0;
            maxCategoryAffinity = categoryAffinity.values().stream().mapToDouble(Double::doubleValue).max().orElse(0.0);
            maxComplementaryAffinity = complementaryAffinity.values().stream().mapToDouble(Double::doubleValue).max().orElse(0.0);
            maxBrandAffinity = brandAffinity.values().stream().mapToDouble(Double::doubleValue).max().orElse(0.0);
        }

        private int sourcePriority(RecommendationReasonSource source) {
            return switch (source) {
                case PURCHASED -> 3;
                case BOOKMARKED -> 2;
                case WATCHED -> 1;
                case COMPATIBLE_UPGRADE -> 0;
            };
        }
    }

    private record ScoredCandidate(
            Product product,
            String categoryCode,
            double score,
            RecommendationReasonSource reasonSource,
            String reasonText
    ) {
    }
}
