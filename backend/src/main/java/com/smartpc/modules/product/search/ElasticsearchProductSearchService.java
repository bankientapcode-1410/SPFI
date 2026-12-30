package com.smartpc.modules.product.search;

import com.smartpc.modules.product.dto.request.ProductFilterCriteria;
import com.smartpc.modules.product.entity.Product;
import com.smartpc.modules.product.repository.ProductKeywordQuery;
import com.smartpc.modules.product.repository.ProductRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;

import java.util.*;
import java.util.regex.Pattern;

/**
 * Tìm kiếm từ khóa mờ (Fuzzy Search) trên Elasticsearch kết hợp bóc tách có cấu trúc của {@link ProductKeywordQuery}.
 * Tự trả {@link Optional#empty()} khi ES tắt, lỗi hoặc index rỗng để fallback về MySQL (DD-UC1-ES-FUZZY-SEARCH).
 */
@Service
@RequiredArgsConstructor
public class ElasticsearchProductSearchService {

    private static final Pattern CAPACITY_TERM = Pattern.compile("\\d+gb");
    private static final Pattern DIGITS_ONLY = Pattern.compile("\\d+");

    private final ElasticsearchProductClient esClient;
    private final ProductRepository productRepository;

    public Optional<Page<Product>> search(
            ProductFilterCriteria criteria,
            ProductKeywordQuery keywords,
            PageRequest pageRequest
    ) {
        if (esClient == null || !esClient.isAvailable()) {
            return Optional.empty();
        }

        // Giao điều kiện xung đột (VD lọc CPU + gõ "chuột") -> trả rỗng ngay không cần gọi ES
        List<String> categories = intersectUpper(criteria.getCategory(), keywords.categories());
        if (categories != null && categories.isEmpty()) {
            return Optional.of(Page.empty(pageRequest));
        }
        List<String> brands = intersectBrands(criteria.getBrand(), keywords.brands());
        if (brands != null && brands.isEmpty()) {
            return Optional.of(Page.empty(pageRequest));
        }
        Integer minPrice = maxNullable(criteria.getMinPrice(), keywords.minPrice());
        Integer maxPrice = minNullable(criteria.getMaxPrice(), keywords.maxPrice());
        if (minPrice != null && maxPrice != null && minPrice > maxPrice) {
            return Optional.of(Page.empty(pageRequest));
        }
        List<String> connectionTypes = intersectConnectionTypes(criteria.getSpecs(), keywords.connectionTypes());
        if (connectionTypes != null && connectionTypes.isEmpty()) {
            return Optional.of(Page.empty(pageRequest));
        }

        OptionalLong docCount = esClient.countDocuments();
        if (docCount.isEmpty() || docCount.getAsLong() == 0L) {
            return Optional.empty();
        }

        Map<String, Object> strictBody = buildQueryBody(
                criteria, keywords, categories, brands, minPrice, maxPrice, connectionTypes, pageRequest, false);
        Optional<SearchHitPage> strictRes = esClient.searchFuzzy(strictBody);
        if (strictRes.isEmpty()) {
            return Optional.empty();
        }

        SearchHitPage hitPage = strictRes.get();
        if (hitPage.totalElements() == 0 && keywords.canRelax()) {
            Map<String, Object> relaxedBody = buildQueryBody(
                    criteria, keywords, categories, brands, minPrice, maxPrice, connectionTypes, pageRequest, true);
            Optional<SearchHitPage> relaxedRes = esClient.searchFuzzy(relaxedBody);
            if (relaxedRes.isEmpty()) {
                return Optional.empty();
            }
            hitPage = relaxedRes.get();
        }

        if (hitPage.productIds().isEmpty()) {
            return Optional.of(new PageImpl<>(List.of(), pageRequest, hitPage.totalElements()));
        }

        // Hydrate từ MySQL để giá, in_stock và trạng thái active luôn mới nhất
        List<Product> fetched = productRepository.findAllActiveWithCategoryByIds(hitPage.productIds());
        Map<String, Product> byId = new HashMap<>();
        for (Product p : fetched) {
            byId.put(p.getProductId(), p);
        }
        List<Product> ordered = new ArrayList<>();
        for (String id : hitPage.productIds()) {
            Product p = byId.get(id);
            if (p != null) {
                ordered.add(p);
            }
        }
        int skippedCount = hitPage.productIds().size() - ordered.size();
        long adjustedTotal = Math.max(ordered.size(), hitPage.totalElements() - skippedCount);
        return Optional.of(new PageImpl<>(ordered, pageRequest, adjustedTotal));
    }

    Map<String, Object> buildQueryBody(
            ProductFilterCriteria criteria,
            ProductKeywordQuery keywords,
            PageRequest pageRequest,
            boolean relaxed
    ) {
        List<String> categories = intersectUpper(criteria.getCategory(), keywords.categories());
        List<String> brands = intersectBrands(criteria.getBrand(), keywords.brands());
        Integer minPrice = maxNullable(criteria.getMinPrice(), keywords.minPrice());
        Integer maxPrice = minNullable(criteria.getMaxPrice(), keywords.maxPrice());
        List<String> connectionTypes = intersectConnectionTypes(criteria.getSpecs(), keywords.connectionTypes());
        return buildQueryBody(criteria, keywords, categories, brands, minPrice, maxPrice, connectionTypes, pageRequest, relaxed);
    }

    private Map<String, Object> buildQueryBody(
            ProductFilterCriteria criteria,
            ProductKeywordQuery keywords,
            List<String> categories,
            List<String> brands,
            Integer minPrice,
            Integer maxPrice,
            List<String> connectionTypes,
            PageRequest pageRequest,
            boolean relaxed
    ) {
        List<Map<String, Object>> filters = new ArrayList<>();
        filters.add(Map.of("term", Map.of("is_active", true)));
        if (categories != null && !categories.isEmpty()) {
            filters.add(Map.of("terms", Map.of("category_code", categories)));
        }
        if (brands != null && !brands.isEmpty()) {
            filters.add(Map.of("terms", Map.of("brand", brands)));
        }
        if (minPrice != null || maxPrice != null) {
            Map<String, Object> range = new LinkedHashMap<>();
            if (minPrice != null) range.put("gte", minPrice);
            if (maxPrice != null) range.put("lte", maxPrice);
            filters.add(Map.of("range", Map.of("price", range)));
        }
        if (criteria.getSpecs() != null && !criteria.getSpecs().isEmpty()) {
            criteria.getSpecs().forEach((key, rawVal) -> {
                if ("connection_type".equalsIgnoreCase(key) || rawVal == null || rawVal.isBlank()) {
                    return;
                }
                List<String> values = Arrays.stream(rawVal.split(","))
                        .map(String::trim)
                        .filter(s -> !s.isBlank())
                        .flatMap(v -> expandNumericVariants(v).stream())
                        .distinct()
                        .toList();
                if (!values.isEmpty()) {
                    filters.add(Map.of("terms", Map.of("specs." + key, values)));
                }
            });
        }
        if (connectionTypes != null && !connectionTypes.isEmpty()) {
            filters.add(Map.of("terms", Map.of("specs.connection_type", connectionTypes)));
        }

        List<Map<String, Object>> must = new ArrayList<>();
        List<Map<String, Object>> should = new ArrayList<>();

        for (String term : keywords.requiredTerms()) {
            must.add(buildRequiredTermClause(term));
        }

        if (!relaxed) {
            for (String term : keywords.optionalTerms()) {
                must.add(buildOptionalTermClause(term));
            }
        } else if (!keywords.hasCondition()) {
            for (String term : keywords.optionalTerms()) {
                should.add(buildOptionalTermClause(term));
            }
        }

        Map<String, Object> bool = new LinkedHashMap<>();
        bool.put("filter", filters);
        if (!must.isEmpty()) {
            bool.put("must", must);
        }
        if (!should.isEmpty()) {
            bool.put("should", should);
            bool.put("minimum_should_match", 1);
        }

        Map<String, Object> body = new LinkedHashMap<>();
        body.put("from", pageRequest.getPageNumber() * pageRequest.getPageSize());
        body.put("size", pageRequest.getPageSize());
        body.put("_source", false);
        body.put("track_total_hits", true);
        body.put("query", Map.of("bool", bool));
        body.put("sort", buildSort(criteria.getSort()));
        return body;
    }

    private static Map<String, Object> buildRequiredTermClause(String term) {
        String lower = term.toLowerCase(Locale.ROOT);
        boolean exactOnly = lower.length() <= 3 || lower.chars().anyMatch(Character::isDigit);
        if (!exactOnly) {
            return Map.of("multi_match", Map.of(
                    "query", lower,
                    "fields", List.of("name^4", "specs_text^2", "brand.text^2"),
                    "fuzziness", "AUTO"
            ));
        }

        // Chống nhầm dung lượng (4gb vs 24gb, 16gb vs 2x16gb) và mã số (5090 vs 4090)
        if (CAPACITY_TERM.matcher(lower).matches()) {
            String prefix = lower.substring(0, lower.length() - 1);
            String regex = ".*([^0-9x]|^)" + prefix + "b?([^a-z]|$).*";
            return Map.of("regexp", Map.of("name.compact", regex));
        }
        if (DIGITS_ONLY.matcher(lower).matches()) {
            return Map.of("multi_match", Map.of(
                    "query", lower,
                    "fields", List.of("name^4", "specs_text^2", "brand.text^2"),
                    "fuzziness", "0",
                    "operator", "and"
            ));
        }
        return Map.of("bool", Map.of(
                "should", List.of(
                        Map.of("multi_match", Map.of(
                                "query", lower,
                                "fields", List.of("name^4", "specs_text^2", "brand.text^2"),
                                "fuzziness", "0",
                                "operator", "and"
                        )),
                        Map.of("wildcard", Map.of("name.compact", "*" + lower + "*"))
                ),
                "minimum_should_match", 1
        ));
    }

    private static Map<String, Object> buildOptionalTermClause(String term) {
        return Map.of("multi_match", Map.of(
                "query", term,
                "fields", List.of("name^3", "brand.text^2", "specs_text", "description"),
                "fuzziness", "AUTO"
        ));
    }

    private static List<Map<String, Object>> buildSort(String sortParam) {
        String key = sortParam == null ? "newest" : sortParam.trim().toLowerCase(Locale.ROOT);
        return switch (key) {
            case "oldest" -> List.of(Map.of("created_at", "asc"), Map.of("product_id", "asc"));
            case "price_asc" -> List.of(Map.of("price", "asc"), Map.of("product_id", "asc"));
            case "price_desc" -> List.of(Map.of("price", "desc"), Map.of("product_id", "asc"));
            default -> List.of(Map.of("created_at", "desc"), Map.of("product_id", "asc"));
        };
    }

    private static List<String> expandNumericVariants(String value) {
        if (value.matches("\\d+")) {
            return List.of(value, value + ".0");
        }
        if (value.matches("\\d+\\.0")) {
            return List.of(value, value.substring(0, value.length() - 2));
        }
        return List.of(value);
    }

    private static List<String> intersectUpper(String singleFilter, List<String> parsed) {
        boolean hasFilter = singleFilter != null && !singleFilter.isBlank();
        boolean hasParsed = parsed != null && !parsed.isEmpty();
        if (!hasFilter && !hasParsed) return null;
        if (hasFilter && !hasParsed) return List.of(singleFilter.trim().toUpperCase(Locale.ROOT));
        if (!hasFilter) return parsed.stream().map(s -> s.toUpperCase(Locale.ROOT)).toList();

        String normalized = singleFilter.trim().toUpperCase(Locale.ROOT);
        return parsed.stream().map(s -> s.toUpperCase(Locale.ROOT)).anyMatch(normalized::equals)
                ? List.of(normalized) : List.of();
    }

    private static List<String> intersectBrands(List<String> filterBrands, List<String> parsedBrands) {
        List<String> normFilter = filterBrands == null ? List.of() : filterBrands.stream()
                .filter(b -> b != null && !b.isBlank())
                .map(b -> b.trim().toUpperCase(Locale.ROOT)).toList();
        List<String> normParsed = parsedBrands == null ? List.of() : parsedBrands.stream()
                .filter(b -> b != null && !b.isBlank())
                .map(b -> b.trim().toUpperCase(Locale.ROOT)).toList();
        if (normFilter.isEmpty() && normParsed.isEmpty()) return null;
        if (normParsed.isEmpty()) return normFilter;
        if (normFilter.isEmpty()) return normParsed;
        Set<String> set = new HashSet<>(normParsed);
        return normFilter.stream().filter(set::contains).toList();
    }

    private static List<String> intersectConnectionTypes(Map<String, String> specs, List<String> parsedConnectionTypes) {
        List<String> filterValues = new ArrayList<>();
        if (specs != null) {
            specs.forEach((key, rawVal) -> {
                if ("connection_type".equalsIgnoreCase(key) && rawVal != null && !rawVal.isBlank()) {
                    Arrays.stream(rawVal.split(","))
                            .map(String::trim)
                            .filter(s -> !s.isBlank())
                            .forEach(filterValues::add);
                }
            });
        }
        boolean hasFilter = !filterValues.isEmpty();
        boolean hasParsed = parsedConnectionTypes != null && !parsedConnectionTypes.isEmpty();
        if (!hasFilter && !hasParsed) return null;
        if (!hasFilter) return parsedConnectionTypes;
        if (!hasParsed) return filterValues.stream().distinct().toList();

        Map<String, String> canonicalByLower = new LinkedHashMap<>();
        for (String val : parsedConnectionTypes) {
            canonicalByLower.put(val.toLowerCase(Locale.ROOT), val);
        }
        return filterValues.stream()
                .map(v -> canonicalByLower.get(v.toLowerCase(Locale.ROOT)))
                .filter(Objects::nonNull)
                .distinct()
                .toList();
    }

    private static Integer maxNullable(Integer a, Integer b) {
        if (a == null) return b;
        if (b == null) return a;
        return Math.max(a, b);
    }

    private static Integer minNullable(Integer a, Integer b) {
        if (a == null) return b;
        if (b == null) return a;
        return Math.min(a, b);
    }
}
