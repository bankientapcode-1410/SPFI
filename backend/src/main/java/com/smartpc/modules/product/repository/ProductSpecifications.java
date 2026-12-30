package com.smartpc.modules.product.repository;

import com.smartpc.modules.product.dto.request.ProductFilterCriteria;
import com.smartpc.modules.product.entity.Product;
import jakarta.persistence.criteria.Path;
import jakarta.persistence.criteria.Predicate;
import org.springframework.data.jpa.domain.Specification;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Map;

public class ProductSpecifications {

    private ProductSpecifications() {}

    public static Specification<Product> of(ProductFilterCriteria criteria) {
        return (root, query, cb) -> {
            List<Predicate> predicates = new ArrayList<>();

            if (criteria == null) {
                predicates.add(cb.isTrue(root.get("isActive")));
                predicates.add(cb.isNull(root.get("deletedAt")));
            return cb.and(predicates.toArray(new Predicate[0]));
            }

            if (criteria.getProductId() != null && !criteria.getProductId().isBlank()) {
                predicates.add(cb.equal(root.get("productId"), criteria.getProductId().trim()));
            }

            // 1. Soft delete filter
            if (criteria.getIncludeDeleted() == null || !criteria.getIncludeDeleted()) {
                predicates.add(cb.isNull(root.get("deletedAt")));
            }

            // 2. Active status filter (Chỉ lọc khi có chỉ định rõ ràng; Storefront luôn truyền isActive=true)
            if (criteria.getIsActive() != null) {
                predicates.add(cb.equal(root.get("isActive"), criteria.getIsActive()));
            }

            // 3. Category code filter
            if (criteria.getCategory() != null && !criteria.getCategory().isBlank()) {
                predicates.add(cb.equal(
                        cb.upper(root.get("category").get("categoryCode")),
                        criteria.getCategory().trim().toUpperCase()
                ));
            }

            // 4. Brand filter (OR within brands)
            if (criteria.getBrand() != null && !criteria.getBrand().isEmpty()) {
                List<String> upperBrands = criteria.getBrand().stream()
                        .filter(b -> b != null && !b.isBlank())
                        .map(b -> b.trim().toUpperCase())
                        .toList();
                if (!upperBrands.isEmpty()) {
                    predicates.add(cb.upper(root.get("brand")).in(upperBrands));
                }
            }

            // 5. Price range
            if (criteria.getMinPrice() != null) {
                predicates.add(cb.greaterThanOrEqualTo(root.get("price"), criteria.getMinPrice()));
            }
            if (criteria.getMaxPrice() != null) {
                predicates.add(cb.lessThanOrEqualTo(root.get("price"), criteria.getMaxPrice()));
            }

            // 6. Admin sync status filter
            if (criteria.getSyncStatus() != null) {
                predicates.add(cb.equal(root.get("syncStatus"), criteria.getSyncStatus()));
            }

            // 7. Dynamic specs filters
            if (criteria.getSpecs() != null && !criteria.getSpecs().isEmpty()) {
                for (Map.Entry<String, String> entry : criteria.getSpecs().entrySet()) {
                    String key = entry.getKey();
                    String rawValue = entry.getValue();
                    if (rawValue == null || rawValue.isBlank()) {
                        continue;
                    }

                    List<String> values = Arrays.stream(rawValue.split(","))
                            .map(String::trim)
                            .filter(s -> !s.isBlank())
                            .toList();

                    if (values.isEmpty()) {
                        continue;
                    }

                    // Virtual columns mapping for high performance indexing
                    switch (key) {
                        case "socket_type" -> {
                            predicates.add(buildInOrEqualPredicate(root.get("vSocketType"), values, cb));
                        }
                        case "form_factor" -> {
                            predicates.add(buildInOrEqualPredicate(root.get("vFormFactor"), values, cb));
                        }
                        case "memory_type" -> {
                            predicates.add(buildInOrEqualPredicate(root.get("vMemoryType"), values, cb));
                        }
                        case "vram_gb" -> {
                            List<Integer> intValues = values.stream().map(Integer::parseInt).toList();
                            predicates.add(root.get("vVramGb").in(intValues));
                        }
                        case "supported_sockets" -> {
                            // Multi-valued array: JSON_CONTAINS(specs->'$.supported_sockets', '"LGA1700"')
                            List<Predicate> socketPredicates = new ArrayList<>();
                            for (String v : values) {
                                socketPredicates.add(cb.isTrue(cb.function(
                                        "JSON_CONTAINS",
                                        Boolean.class,
                                        cb.function("JSON_EXTRACT", String.class, root.get("specs"), cb.literal("$.supported_sockets")),
                                        cb.literal("\"" + v + "\"")
                                )));
                            }
                            predicates.add(cb.or(socketPredicates.toArray(new Predicate[0])));
                        }
                        default -> {
                            // General filterable spec key via JSON_UNQUOTE(JSON_EXTRACT(specs, '$.key'))
                            List<Predicate> orPredicates = new ArrayList<>();
                            for (String v : values) {
                                var jsonExpr = cb.function(
                                        "JSON_UNQUOTE",
                                        String.class,
                                        cb.function("JSON_EXTRACT", String.class, root.get("specs"), cb.literal("$." + key))
                                );
                                orPredicates.add(cb.equal(jsonExpr, v));
                                if (v.matches("^\\d+$")) {
                                    orPredicates.add(cb.equal(jsonExpr, v + ".0"));
                                } else if (v.matches("^\\d+\\.\\d+$")) {
                                    orPredicates.add(cb.equal(jsonExpr, v.replaceAll("\\.0+$", "")));
                                }
                            }
                            predicates.add(cb.or(orPredicates.toArray(new Predicate[0])));
                        }
                    }
                }
            }

            // 8. Search keyword filter & category intent recognition
            if (criteria.getSearch() != null && !criteria.getSearch().isBlank()) {
                String rawSearch = criteria.getSearch().trim().toLowerCase();

                // Tu dong nhan dien danh muc neu chua chon category cu the
                if (criteria.getCategory() == null || criteria.getCategory().isBlank()) {
                    List<String> detectedCats = detectCategoryIntent(rawSearch);
                    if (detectedCats.size() == 1) {
                        predicates.add(cb.equal(
                                cb.upper(root.get("category").get("categoryCode")),
                                detectedCats.get(0)
                        ));
                    } else if (detectedCats.size() > 1) {
                        predicates.add(cb.upper(root.get("category").get("categoryCode")).in(detectedCats));
                    }
                }

                // Brand Isolation: Cô lập thương hiệu tuyệt đối (VD: Hỏi ASUS chỉ ra ASUS, không lẫn MSI/Gigabyte)
                List<String> knownBrands = List.of(
                        "ASUS", "MSI", "GIGABYTE", "ASROCK", "CORSAIR", "KINGSTON", "GSKILL", "ADATA",
                        "SAMSUNG", "CRUCIAL", "INTEL", "AMD", "NZXT", "DEEPCOOL", "THERMALRIGHT",
                        "MONTECH", "LIAN LI", "XIGMATEK", "LOGITECH", "RAZER", "STEELSERIES",
                        "KEYCHRON", "AKKO", "DAREU", "E-DRA", "LEOPOLD", "PULSAR", "DELL", "LG", "AOC"
                );
                for (String kb : knownBrands) {
                    String bRegex = ".*\\b" + kb.toLowerCase().replace(" ", "\\s*") + "\\b.*";
                    if (rawSearch.matches(bRegex)) {
                        if ("LIAN LI".equals(kb)) {
                            predicates.add(cb.or(
                                    cb.equal(cb.upper(root.get("brand")), "LIAN LI"),
                                    cb.equal(cb.upper(root.get("brand")), "LIANLI")
                            ));
                        } else {
                            predicates.add(cb.equal(cb.upper(root.get("brand")), kb));
                        }
                        break;
                    }
                }

                // Tier Isolation: ngan chan chen lan giua cac dong linh kien (VD: i5 khong duoc lan i7)
                if (rawSearch.matches(".*\\b(i5|core\\s*i5)\\b.*")) {
                    predicates.add(cb.like(cb.lower(root.get("name")), "%i5%"));
                    predicates.add(cb.notLike(cb.lower(root.get("name")), "%i7%"));
                    predicates.add(cb.notLike(cb.lower(root.get("name")), "%i9%"));
                    predicates.add(cb.notLike(cb.lower(root.get("name")), "%ryzen%"));
                } else if (rawSearch.matches(".*\\b(i7|core\\s*i7)\\b.*")) {
                    predicates.add(cb.like(cb.lower(root.get("name")), "%i7%"));
                    predicates.add(cb.notLike(cb.lower(root.get("name")), "%i5%"));
                    predicates.add(cb.notLike(cb.lower(root.get("name")), "%i3%"));
                    predicates.add(cb.notLike(cb.lower(root.get("name")), "%ryzen%"));
                } else if (rawSearch.matches(".*\\b(i3|core\\s*i3)\\b.*")) {
                    predicates.add(cb.like(cb.lower(root.get("name")), "%i3%"));
                    predicates.add(cb.notLike(cb.lower(root.get("name")), "%i5%"));
                    predicates.add(cb.notLike(cb.lower(root.get("name")), "%i7%"));
                    predicates.add(cb.notLike(cb.lower(root.get("name")), "%ryzen%"));
                } else if (rawSearch.matches(".*\\b(i9|core\\s*i9)\\b.*")) {
                    predicates.add(cb.like(cb.lower(root.get("name")), "%i9%"));
                    predicates.add(cb.notLike(cb.lower(root.get("name")), "%i5%"));
                    predicates.add(cb.notLike(cb.lower(root.get("name")), "%i7%"));
                    predicates.add(cb.notLike(cb.lower(root.get("name")), "%ryzen%"));
                } else if (rawSearch.matches(".*\\b(ryzen\\s*5|r5)\\b.*")) {
                    predicates.add(cb.like(cb.lower(root.get("name")), "%ryzen 5%"));
                    predicates.add(cb.notLike(cb.lower(root.get("name")), "%intel%"));
                } else if (rawSearch.matches(".*\\b(ryzen\\s*7|r7)\\b.*")) {
                    predicates.add(cb.like(cb.lower(root.get("name")), "%ryzen 7%"));
                    predicates.add(cb.notLike(cb.lower(root.get("name")), "%intel%"));
                } else if (rawSearch.matches(".*\\b(4060|rtx\\s*4060)\\b.*")) {
                    predicates.add(cb.like(cb.lower(root.get("name")), "%4060%"));
                    predicates.add(cb.notLike(cb.lower(root.get("name")), "%4070%"));
                    predicates.add(cb.notLike(cb.lower(root.get("name")), "%4080%"));
                } else if (rawSearch.matches(".*\\b(4070|rtx\\s*4070)\\b.*")) {
                    predicates.add(cb.like(cb.lower(root.get("name")), "%4070%"));
                    predicates.add(cb.notLike(cb.lower(root.get("name")), "%4060%"));
                    predicates.add(cb.notLike(cb.lower(root.get("name")), "%4080%"));
                }

                // GPU Series Isolation (RTX/GTX vs RX/Radeon)
                if (rawSearch.matches(".*\\b(rtx|gtx|geforce|nvidia)\\b.*") && !rawSearch.matches(".*\\b(rx|radeon)\\b.*")) {
                    predicates.add(cb.notLike(cb.lower(root.get("name")), "%rx%"));
                    predicates.add(cb.notLike(cb.lower(root.get("name")), "%radeon%"));
                } else if (rawSearch.matches(".*\\b(rx|radeon)\\b.*") && !rawSearch.matches(".*\\b(rtx|gtx|geforce|nvidia)\\b.*")) {
                    predicates.add(cb.notLike(cb.lower(root.get("name")), "%rtx%"));
                    predicates.add(cb.notLike(cb.lower(root.get("name")), "%geforce%"));
                }

                // RAM Generation & Capacity Isolation
                if (rawSearch.matches(".*\\bddr\\s*5\\b.*") && !rawSearch.matches(".*\\bddr\\s*4\\b.*")) {
                    predicates.add(cb.like(cb.lower(root.get("name")), "%ddr5%"));
                    predicates.add(cb.notLike(cb.lower(root.get("name")), "%ddr4%"));
                } else if (rawSearch.matches(".*\\bddr\\s*4\\b.*") && !rawSearch.matches(".*\\bddr\\s*5\\b.*")) {
                    predicates.add(cb.like(cb.lower(root.get("name")), "%ddr4%"));
                    predicates.add(cb.notLike(cb.lower(root.get("name")), "%ddr5%"));
                }

                if (rawSearch.matches(".*\\b16\\s*(gb|g)\\b.*")) {
                    predicates.add(cb.like(cb.lower(root.get("name")), "%16gb%"));
                    predicates.add(cb.notLike(cb.lower(root.get("name")), "%32gb%"));
                    predicates.add(cb.notLike(cb.lower(root.get("name")), "%64gb%"));
                } else if (rawSearch.matches(".*\\b32\\s*(gb|g)\\b.*")) {
                    predicates.add(cb.like(cb.lower(root.get("name")), "%32gb%"));
                    predicates.add(cb.notLike(cb.lower(root.get("name")), "%64gb%"));
                }

                // Price Range & Threshold Isolation (VD: "card trên 30 triệu", "dưới 8 triệu", "từ 15 đến 25 triệu")
                java.util.regex.Pattern rangePattern = java.util.regex.Pattern.compile(
                        "(?:từ|tu\\s*)?(\\d+(?:[.,]\\d+)?)\\s*(?:triệu|trieu|tr|củ|cu|k)?\\s*(?:đến|den|tới|toi|-)\\s*(\\d+(?:[.,]\\d+)?)\\s*(triệu|trieu|tr|củ|cu|k|nghìn|nghin|ngàn|ngan|m)?",
                        java.util.regex.Pattern.CASE_INSENSITIVE
                );
                java.util.regex.Matcher rangeMatcher = rangePattern.matcher(rawSearch);
                if (rangeMatcher.find()) {
                    String unit = rangeMatcher.group(3) != null ? rangeMatcher.group(3) : "triệu";
                    Long min = normalizePriceJava(rangeMatcher.group(1), unit);
                    Long max = normalizePriceJava(rangeMatcher.group(2), unit);
                    if (min != null && max != null) {
                        predicates.add(cb.greaterThanOrEqualTo(root.get("price"), Math.min(min, max)));
                        predicates.add(cb.lessThanOrEqualTo(root.get("price"), Math.max(min, max)));
                    }
                } else {
                    java.util.regex.Pattern minPattern = java.util.regex.Pattern.compile(
                            "(?:trên|tren|hơn|hon|lớn hơn|lon hon|cao hơn|cao hon|tối thiểu|toi thieu|ít nhất|it nhat|>|>=)\\s*(\\d+(?:[.,]\\d+)?)\\s*(triệu|trieu|tr|củ|cu|k|nghìn|nghin|ngàn|ngan|m)?",
                            java.util.regex.Pattern.CASE_INSENSITIVE
                    );
                    java.util.regex.Matcher minMatcher = minPattern.matcher(rawSearch);
                    if (minMatcher.find()) {
                        String unit = minMatcher.group(2) != null ? minMatcher.group(2) : "triệu";
                        Long min = normalizePriceJava(minMatcher.group(1), unit);
                        if (min != null) {
                            predicates.add(cb.greaterThanOrEqualTo(root.get("price"), min));
                        }
                    }

                    java.util.regex.Pattern maxPattern = java.util.regex.Pattern.compile(
                            "(?:dưới|duoi|nhỏ hơn|nho hon|thấp hơn|thap hon|ít hơn|it hon|tối đa|toi da|không quá|khong qua|<|<=)\\s*(\\d+(?:[.,]\\d+)?)\\s*(triệu|trieu|tr|củ|cu|k|nghìn|nghin|ngàn|ngan|m)?",
                            java.util.regex.Pattern.CASE_INSENSITIVE
                    );
                    java.util.regex.Matcher maxMatcher = maxPattern.matcher(rawSearch);
                    if (maxMatcher.find()) {
                        String unit = maxMatcher.group(2) != null ? maxMatcher.group(2) : "triệu";
                        Long max = normalizePriceJava(maxMatcher.group(1), unit);
                        if (max != null) {
                            predicates.add(cb.lessThanOrEqualTo(root.get("price"), max));
                        }
                    }
                }

                List<String> stopWords = List.of(
                        "máy", "tính", "cho", "của", "các", "những", "cần", "mua", "tìm", "kiếm",
                        "loại", "nào", "được", "với", "trong", "chip", "card", "văn", "phòng"
                );
                List<String> keywords = Arrays.stream(rawSearch.split("\\s+"))
                        .map(s -> s.replaceAll("[^a-zA-Z0-9àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]", ""))
                        .filter(s -> s.length() > 1 && !stopWords.contains(s))
                        .toList();

                if (!keywords.isEmpty()) {
                    List<Predicate> kwPredicates = new ArrayList<>();
                    for (String kw : keywords) {
                        String pattern = "%" + kw + "%";
                        kwPredicates.add(cb.like(cb.lower(root.get("name")), pattern));
                        kwPredicates.add(cb.like(cb.lower(root.get("brand")), pattern));
                    }
                    predicates.add(cb.or(kwPredicates.toArray(new Predicate[0])));
                }
            }

            return cb.and(predicates.toArray(new Predicate[0]));
        };
    }

    /**
     * Nhận diện danh mục linh kiện từ chuỗi tìm kiếm thô nhằm định hướng đúng ngữ cảnh lọc.
     */
    public static List<String> detectCategoryIntent(String rawSearch) {
        if (rawSearch == null || rawSearch.isBlank()) {
            return List.of();
        }
        String normalized = rawSearch.trim().toLowerCase();

        if (normalized.matches(".*\\b(cpu|chip|vi xử lý|bộ vi xử lý|intel core|ryzen|core\\s*i[3579]|i[3579]|r[3579]|ryzen\\s*[3579]|i[3579]-?\\d{3,5}[a-z]*)\\b.*")) {
            return List.of("CPU");
        }
        if (normalized.matches(".*\\b(vga|gpu|card màn hình|card đồ họa|card|rtx|rx|gtx|radeon|geforce|4060|4070|4080|4090|3060)\\b.*") || normalized.contains("chiến lol")) {
            return List.of("GPU");
        }
        if (normalized.matches(".*\\b(ram|bộ nhớ trong|thanh ram|ddr4|ddr5)\\b.*")) {
            return List.of("RAM");
        }
        if (normalized.matches(".*\\b(main|mainboard|bo mạch chủ|bo mạch|h610|b760|b650|z790|x670)\\b.*")) {
            return List.of("MOTHERBOARD");
        }

        boolean hasNvmeKw = normalized.matches(".*(?:^|[\\s,])(nvme|m2|m\\.2)(?:$|[\\s,]).*");
        boolean hasSataKw = normalized.matches(".*(?:^|[\\s,])(sata|sata\\s+iii|2\\.5(?:\"|\\s*inch)?)(?:$|[\\s,]).*");
        boolean hasGenericStorageKw = normalized.matches(".*(?:^|[\\s,])(ssd|ổ\\s+cứng|ổ\\s+ssd|lưu\\s+trữ)(?:$|[\\s,]).*");

        if (hasNvmeKw && !hasSataKw) {
            return List.of("SSD_M2");
        }
        if (hasSataKw && !hasNvmeKw) {
            return List.of("SSD_SATA");
        }
        if (hasNvmeKw || hasSataKw || hasGenericStorageKw) {
            return List.of("SSD_M2", "SSD_SATA");
        }

        if (normalized.matches(".*\\b(nguồn|psu|bộ nguồn|80 plus)\\b.*")) {
            return List.of("PSU");
        }
        if (normalized.matches(".*\\b(case|vỏ case|vỏ máy tính|thùng máy|bể cá)\\b.*")) {
            return List.of("CASE");
        }
        if (normalized.matches(".*\\b(tản|tản nhiệt|cooler|aio|kraken|assassin)\\b.*")) {
            return List.of("CPU_COOLER");
        }
        if (normalized.matches(".*(?:^|[\\s,])(màn|màn\\s+hình|monitor)(?:$|[\\s,]).*") && !normalized.matches(".*\\b(card|vga|gpu|đồ họa)\\b.*")) {
            return List.of("MONITOR");
        }
        if (normalized.matches(".*\\b(chuột|mouse)\\b.*")) {
            return List.of("MOUSE");
        }
        if (normalized.matches(".*\\b(phím|bàn phím|keyboard)\\b.*")) {
            return List.of("KEYBOARD");
        }

        return List.of();
    }

    private static Predicate buildInOrEqualPredicate(Path<String> path, List<String> values, jakarta.persistence.criteria.CriteriaBuilder cb) {
        if (values.size() == 1) {
            return cb.equal(path, values.get(0));
        } else {
            return path.in(values);
        }
    }

    private static Long normalizePriceJava(String numStr, String unitStr) {
        try {
            double val = Double.parseDouble(numStr.replace(",", "."));
            String u = unitStr != null ? unitStr.toLowerCase().trim() : "";
            if (u.contains("k") || u.contains("nghìn") || u.contains("ngàn") || u.contains("nghin") || u.contains("ngan")) {
                return (long) (val * 1000);
            }
            if (u.contains("triệu") || u.contains("trieu") || u.contains("tr") || u.contains("củ") || u.contains("cu") || u.contains("m")) {
                return (long) (val * 1000000);
            }
            if (val >= 100000) {
                return (long) val;
            }
            if (val <= 200) {
                return (long) (val * 1000000);
            }
            return (long) val;
        } catch (Exception e) {
            return null;
        }
    }
}
