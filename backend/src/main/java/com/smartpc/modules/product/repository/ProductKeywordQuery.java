package com.smartpc.modules.product.repository;

import com.smartpc.modules.product.entity.Product;
import jakarta.persistence.criteria.CriteriaBuilder;
import jakarta.persistence.criteria.Expression;
import jakarta.persistence.criteria.Predicate;
import jakarta.persistence.criteria.Root;
import org.springframework.data.jpa.domain.Specification;

import java.text.Normalizer;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

/**
 * Câu tìm kiếm thường của khách, đã tách thành danh mục, hãng, giá và các từ cần khớp (DD-UC1-SEARCH-MODE Mục 4).
 *
 * @param categories    mã danh mục nhận ra trong câu
 * @param brands        hãng nhận ra trong câu, viết như trong cột {@code brand}
 * @param requiredTerms từ luôn phải khớp: mã, dung lượng, dòng sản phẩm
 * @param optionalTerms từ được bỏ khi không có sản phẩm nào khớp đủ
 * @param hasCondition  câu có điều kiện nào ngoài {@code optionalTerms} không
 */
public record ProductKeywordQuery(
        List<String> categories,
        List<String> brands,
        Integer minPrice,
        Integer maxPrice,
        List<String> connectionTypes,
        List<String> requiredTerms,
        List<String> optionalTerms,
        boolean hasCondition
) {

    /** Ranh giới từ. {@code \b} của Java không coi chữ có dấu tiếng Việt là chữ. */
    private static final String START = "(?<![\\p{L}\\p{N}])";
    private static final String END = "(?![\\p{L}\\p{N}])";

    private static final String NUMBER = "(\\d{1,3}(?:[.,]\\d{3})+|\\d+(?:[.,]\\d+)?)";
    private static final String AMOUNT = NUMBER + "\\s*(trieu|tr|cu|m|k|nghin|ngan|dong|vnd|d)?" + END;
    /** Số đứng sau chữ, số, "-" hoặc "." là một phần của mã sản phẩm (i5-12400F), không phải giá. */
    private static final String PRICE_START = "(?<![\\p{L}\\p{N}.,-])";

    private static final Pattern PRICE_RANGE = Pattern.compile(
            "(" + START + "tu\\s+)?" + PRICE_START + NUMBER + "\\s*(trieu|tr|cu|m|k|nghin|ngan)?\\s*(-|den|toi)\\s*" + AMOUNT);
    private static final Pattern PRICE_MAX_BEFORE = Pattern.compile(
            "(?:" + START + "(?:duoi|nho hon|thap hon|it hon|re hon|toi da|khong qua)|<=?)\\s*" + AMOUNT);
    private static final Pattern PRICE_MAX_AFTER = Pattern.compile(
            PRICE_START + AMOUNT + "\\s*(?:do lai|quay dau|tro xuong|tro lai)" + END);
    private static final Pattern PRICE_MIN_BEFORE = Pattern.compile(
            "(?:" + START + "(?:tren|lon hon|cao hon|hon|toi thieu|it nhat)|>=?)\\s*" + AMOUNT);
    private static final Pattern PRICE_MIN_AFTER = Pattern.compile(
            "(?:" + START + "tu\\s+)?" + PRICE_START + AMOUNT + "\\s*tro len" + END);
    private static final Pattern PRICE_MIN_FROM = Pattern.compile(START + "tu\\s+" + AMOUNT);
    private static final Pattern PRICE_ABOUT = Pattern.compile(
            START + "(?:tam|khoang|ngan sach|muc)(?:\\s+(?:gia|tam|khoang))*\\s+" + AMOUNT);
    private static final Pattern PRICE_BARE = Pattern.compile(
            PRICE_START + NUMBER + "\\s*(trieu|tr|cu|dong|vnd|d)" + END);
    /** Chỉ nhận số tròn, VD "500k", "299k", "1500k", để không nhầm mã CPU như "9900K", "13600K", "265K". */
    private static final Pattern PRICE_BARE_THOUSANDS = Pattern.compile(
            PRICE_START + "(\\d{1,2}[09]|[1-5][.,]?\\d00)\\s*(k|nghin|ngan)" + END);
    private static final Pattern PRICE_BARE_DIGITS = Pattern.compile(
            PRICE_START + "(\\d{1,3}(?:[.,]\\d{3})+|\\d{6,8})()" + END);

    /** Biên độ của mức giá ước lượng, cùng mức với bộ lọc ở Frontend. */
    private static final double ABOUT_TOLERANCE = 0.45;

    private static final Pattern WHOLE_BUILD = Pattern.compile(
            START + "(?:build|cau hinh|nguyen bo|tron bo|nguyen dan|dan pc|dan may|bo pc)" + END);
    private static final Pattern GAMING_NEED = Pattern.compile(START + "(?:chien lol|fps|esports)" + END);

    /**
     * Từ gọi tên danh mục, so trên bản bỏ dấu và bị lấy khỏi câu. Thứ tự quan trọng: "tản nhiệt CPU" không phải là
     * CPU, "card màn hình" không phải là màn hình.
     */
    private static final Map<String, Pattern> CATEGORY_NAMES = new LinkedHashMap<>();
    static {
        CATEGORY_NAMES.put("CPU_COOLER", phrases(
                "tan nhiet(?: (?:nuoc|khi))?(?: cho)? cpu", "tan nhiet", "tan cpu", "tan(?= (?:nuoc|khi))",
                "cooler(?! ?master)", "cooling"));
        CATEGORY_NAMES.put("GPU", phrases("card man hinh", "card do hoa", "card roi", "card", "vga", "gpu"));
        CATEGORY_NAMES.put("CPU", phrases("cpu", "chip", "bo vi xu ly", "vi xu ly", "bo xu ly", "processor"));
        CATEGORY_NAMES.put("MOTHERBOARD", phrases("mainboard", "main", "bo mach chu", "bo mach", "motherboard"));
        CATEGORY_NAMES.put("RAM", phrases("thanh ram", "bo nho trong", "bo nho ram", "ram"));
        CATEGORY_NAMES.put("PSU", phrases("bo nguon", "nguon may tinh", "nguon", "psu"));
        CATEGORY_NAMES.put("CASE", phrases(
                "vo case", "vo may tinh", "vo may", "vo pc", "thung may", "thung case", "be ca", "case"));
        CATEGORY_NAMES.put("MONITOR", phrases("man hinh may tinh", "man hinh", "monitor", "display"));
        CATEGORY_NAMES.put("KEYBOARD", phrases("ban phim", "phim co", "keyboard"));
        CATEGORY_NAMES.put("MOUSE", phrases("chuot may tinh", "chuot", "mouse"));
    }

    /** Từ một âm tiết dễ nhầm khi bỏ dấu, nên phải gõ có dấu. */
    private static final Map<String, Pattern> ACCENTED_CATEGORY_NAMES = Map.of(
            "CPU_COOLER", phrases("tản"),
            "CASE", phrases("vỏ"),
            "MONITOR", phrases("màn"),
            "KEYBOARD", phrases("phím")
    );

    private static final Pattern NVME = phrases("nvme", "m\\.?2");
    private static final Pattern SATA = phrases("sata(?: iii)?", "2\\.5(?:\\s*inch|\")?");
    private static final Pattern STORAGE = phrases("o cung", "o ssd", "ssd", "luu tru");

    /**
     * Dòng hoặc mã sản phẩm cho biết danh mục. Câu chưa nêu danh mục thì suy ra từ đây và giữ lại để so khớp; câu đã
     * nêu danh mục khác thì đây là linh kiện đi kèm nên bỏ qua, VD "nguồn cho rtx 4060".
     */
    private static final Map<String, Pattern> CATEGORY_HINTS = new LinkedHashMap<>();
    static {
        CATEGORY_HINTS.put("GPU", phrases(
                "(?:rtx|gtx|rx)[ -]?\\d*\\p{L}*", "geforce", "nvidia", "radeon", "[345]0[5-9]0(?:ti)?"));
        CATEGORY_HINTS.put("CPU", phrases(
                "ryzen ?\\d?(?:[ -]\\d{4}\\p{L}*\\d?\\p{L}?)?", "intel core", "(?:core )?i[3579](?:[ -]?\\d{4,5}\\p{L}*)?"));
        CATEGORY_HINTS.put("MOTHERBOARD", phrases("(?:h610|b760|b650|z790|x670)\\p{L}*"));
        CATEGORY_HINTS.put("PSU", phrases("80 plus"));
        CATEGORY_HINTS.put("CPU_COOLER", phrases("aio", "kraken", "assassin"));
    }
    private static final Pattern MEMORY_HINT = phrases("ddr[45]");
    /** Linh kiện đi kèm: "nguồn cho card", "case lắp tản nước 360", "main hỗ trợ ram", "tản nhiệt cho 7800x3d". */
    private static final Pattern COMPANION = Pattern.compile(
            START + "(?:cho|lap|ho tro|kem)\\s+(?:(?:" + CATEGORY_NAMES.values().stream()
                    .map(Pattern::pattern)
                    .collect(Collectors.joining("|")) + ")(?: (?:nuoc|khi))?(?: (?:120|240|280|360|420))?" + END
                    + "|(?!1080p|1440p|2160p)\\d{4,5}\\p{L}*(?:\\dd?)?" + END + ")");
    private static final Pattern WIRELESS = phrases("khong day", "ko day", "wireless");
    private static final Pattern WIRED = phrases("co day", "wired");
    private static final List<String> WIRELESS_CONNECTION_TYPES = List.of(
            "Wireless", "Bluetooth / Wireless", "Bluetooth / Wireless / Type-C");
    private static final List<String> WIRED_CONNECTION_TYPES = List.of("Wired");

    /** Socket và loại RAM thường chỉ có trong thông số, không có trong tên. */
    private static final Pattern SPEC_TERM = Pattern.compile("am[45]|lga\\d{3,4}|ddr[345]");

    /** Hãng đang bán, viết như trong cột {@code brand}. Dữ liệu có cả "LIAN LI" và "LIANLI". */
    private static final Map<Pattern, List<String>> BRANDS = new LinkedHashMap<>();
    static {
        for (String brand : List.of(
                "ASUS", "MSI", "GIGABYTE", "ASROCK", "CORSAIR", "KINGSTON", "ADATA", "SAMSUNG", "CRUCIAL", "NZXT",
                "DEEPCOOL", "THERMALRIGHT", "MONTECH", "XIGMATEK", "LOGITECH", "RAZER", "STEELSERIES", "KEYCHRON",
                "AKKO", "DAREU", "LEOPOLD", "PULSAR", "DELL", "LG", "AOC", "WD")) {
            BRANDS.put(phrases(brand.toLowerCase()), List.of(brand));
        }
        BRANDS.put(phrases("g[. -]?skill"), List.of("GSKILL"));
        BRANDS.put(phrases("e-?dra"), List.of("E-DRA"));
        BRANDS.put(phrases("lian ?li"), List.of("LIAN LI", "LIANLI"));
        BRANDS.put(phrases("cooler ?master"), List.of("COOLER MASTER", "COOLERMASTER"));
    }
    private static final Map<String, Pattern> CPU_BRANDS = Map.of("AMD", phrases("amd"), "INTEL", phrases("intel"));

    private static final Set<String> PRODUCT_LINES = Set.of("rtx", "gtx", "rx", "geforce", "radeon", "ryzen");

    /** Có chữ số nhưng chỉ nhu cầu sử dụng, không phải mã sản phẩm. */
    private static final Set<String> NEEDS = Set.of(
            "2k", "4k", "8k", "1080p", "1440p", "2160p", "2d", "3d", "cs2", "fo4", "gta5", "gta6", "dota2");
    /** Số lượng ít khi ghi trong tên sản phẩm, VD "100fps", "3quat", "87phim". */
    private static final Pattern QUANTITY = Pattern.compile("\\d+(?:fps|ms|cm|quat|fan|cong|khe|thanh|phim)");

    private static final Set<String> STOP_WORDS = Set.of(
            "máy", "tính", "cho", "của", "các", "những", "cần", "mua", "tìm", "kiếm", "loại", "nào", "được", "với",
            "trong", "hàng", "chính", "hãng", "bộ", "dàn", "chiếc", "cái", "con", "em", "mình", "tôi", "bạn", "giúp",
            "pc", "gì", "và", "có", "cơ", "là", "để", "đến", "tới", "từ", "dưới", "trên", "hơn", "tầm", "khoảng", "mức",
            "giá", "ngân", "sách", "inch", "build", "cấu", "hình", "nguyên", "trọn");
    /** Khi gõ không dấu thì "den" có thể là "đen", là từ có nghĩa, nên không bỏ. */
    private static final Set<String> UNACCENTED_STOP_WORDS = STOP_WORDS.stream()
            .map(ProductKeywordQuery::withoutAccents)
            .filter(word -> !word.equals("den"))
            .collect(Collectors.toUnmodifiableSet());

    /** @param categoryFilter danh mục khách đã chọn ở bộ lọc, hoặc {@code null} */
    public static ProductKeywordQuery parse(String search, String categoryFilter) {
        boolean hasCategoryFilter = categoryFilter != null && !categoryFilter.isBlank();
        Text text = new Text(shorten(clean(search)));

        boolean isWholeBuild = text.contains(WHOLE_BUILD);
        PriceRange price = takePrice(text);

        eraseCompanions(text);
        Set<String> found = takeNamedCategories(text);
        // "build pc rtx 4060 25 triệu": giá là của cả bộ, không phải của linh kiện được nhắc tới
        boolean isPriceOfWholeBuild = isWholeBuild && found.isEmpty() && !hasCategoryFilter;
        if (!found.isEmpty()) {
            CATEGORY_HINTS.forEach((category, hints) -> {
                if (!found.contains(category)) {
                    text.eraseAll(hints);
                }
            });
        } else if (!hasCategoryFilter) {
            found.addAll(inferCategories(text, isWholeBuild));
        }
        boolean hasCategory = hasCategoryFilter || !found.isEmpty();

        Integer minPrice = null;
        Integer maxPrice = null;
        if (!isPriceOfWholeBuild) {
            minPrice = price.min();
            maxPrice = price.max();
            if (minPrice == null && maxPrice == null && price.about() != null && hasCategory) {
                minPrice = toPrice(price.about() * (1 - ABOUT_TOLERANCE));
                maxPrice = toPrice(price.about() * (1 + ABOUT_TOLERANCE));
            }
        }

        Set<String> required = new LinkedHashSet<>();
        List<String> brands = takeBrands(
                text, found.isEmpty() && hasCategoryFilter ? Set.of(categoryFilter.trim().toUpperCase()) : found, required);

        List<String> connectionTypes = takeConnectionTypes(text);
        Set<String> optional = new LinkedHashSet<>();
        for (String word : text.words()) {
            String plain = withoutAccents(word);
            if (plain.length() < 2 || STOP_WORDS.contains(word)
                    || (word.equals(plain) && UNACCENTED_STOP_WORDS.contains(plain))) {
                continue;
            }
            if (plain.equals("nvidia")) {
                required.add("geforce");
            } else if (PRODUCT_LINES.contains(plain) || (hasDigit(plain) && !NEEDS.contains(plain)
                    && !QUANTITY.matcher(plain).matches())) {
                required.add(plain);
            } else {
                optional.add(word);
            }
        }

        boolean hasCondition = !found.isEmpty() || !brands.isEmpty() || !connectionTypes.isEmpty()
                || !required.isEmpty() || minPrice != null || maxPrice != null;
        return new ProductKeywordQuery(
                List.copyOf(found), brands, minPrice, maxPrice, connectionTypes,
                List.copyOf(required), List.copyOf(optional), hasCondition);
    }

    /** Có tìm được mức nới hơn {@link #matchingAll()} không. */
    public boolean canRelax() {
        return !optionalTerms.isEmpty() && (hasCondition || optionalTerms.size() > 1);
    }

    /** Sản phẩm khớp mọi điều kiện và mọi từ. Câu không có điều kiện hay từ nào thì không khớp sản phẩm nào. */
    public Specification<Product> matchingAll() {
        return (root, query, cb) -> {
            if (!hasCondition && optionalTerms.isEmpty()) {
                return cb.disjunction();
            }
            List<Predicate> predicates = conditions(root, cb);
            optionalTerms.forEach(term -> predicates.add(containsWord(root, cb, term)));
            return cb.and(predicates.toArray(new Predicate[0]));
        };
    }

    /** Bỏ các từ tùy chọn; câu chỉ có từ tùy chọn thì cần khớp ít nhất một từ. */
    public Specification<Product> matchingRelaxed() {
        return (root, query, cb) -> hasCondition
                ? cb.and(conditions(root, cb).toArray(new Predicate[0]))
                : cb.or(optionalTerms.stream().map(term -> containsWord(root, cb, term)).toArray(Predicate[]::new));
    }

    private List<Predicate> conditions(Root<Product> root, CriteriaBuilder cb) {
        List<Predicate> predicates = new ArrayList<>();
        if (!categories.isEmpty()) {
            predicates.add(root.get("category").get("categoryCode").in(categories));
        }
        if (!brands.isEmpty()) {
            predicates.add(cb.upper(root.get("brand")).in(brands));
        }
        if (minPrice != null) {
            predicates.add(cb.greaterThanOrEqualTo(root.get("price"), minPrice));
        }
        if (maxPrice != null) {
            predicates.add(cb.lessThanOrEqualTo(root.get("price"), maxPrice));
        }
        if (!connectionTypes.isEmpty()) {
            Expression<String> connectionExpr = cb.function(
                    "JSON_UNQUOTE",
                    String.class,
                    cb.function("JSON_EXTRACT", String.class, root.get("specs"), cb.literal("$.connection_type"))
            );
            predicates.add(connectionExpr.in(connectionTypes));
        }
        requiredTerms.forEach(term -> predicates.add(hasTerm(root, cb, term)));
        return predicates;
    }

    private static Predicate hasTerm(Root<Product> root, CriteriaBuilder cb, String term) {
        Predicate inName = nameMatches(root, cb, term);
        if (!SPEC_TERM.matcher(term).matches()) {
            return inName;
        }
        // Thông số lưu ở nhiều khóa (socket_type, supported_sockets, memory_type...) nên tìm theo giá trị
        Expression<String> inSpecs = cb.function(
                "json_search", String.class, root.get("specs"), cb.literal("one"), cb.literal(term.toUpperCase()));
        return cb.or(inName, cb.isNotNull(inSpecs));
    }

    private static Predicate nameMatches(Root<Product> root, CriteriaBuilder cb, String term) {
        return cb.isTrue(cb.function(
                "regexp_like", Boolean.class, root.get("name"), cb.literal(termPattern(term)), cb.literal("i")));
    }

    private static Predicate containsWord(Root<Product> root, CriteriaBuilder cb, String word) {
        Predicate inName = nameMatches(root, cb, withoutAccents(word));
        // LIKE theo collation của bảng nên không phân biệt dấu, trừ "đ" và "d" vẫn là hai chữ khác nhau
        String unaccentedD = word.replace('đ', 'd');
        Expression<String> name = cb.function(
                "replace", String.class, cb.lower(root.get("name")), cb.literal("đ"), cb.literal("d"));
        if (word.length() <= 2) {
            // Từ ngắn phải đứng riêng, nếu không "do" khớp cả "Windows"
            return cb.or(inName, cb.like(cb.concat(cb.concat(" ", name), " "), "% " + unaccentedD + " %"));
        }
        String pattern = "%" + unaccentedD + "%";
        return cb.or(inName, cb.like(name, pattern), cb.like(root.get("brand"), pattern));
    }

    /**
     * Biểu thức so một từ (chỉ gồm chữ và số) với tên sản phẩm, bỏ qua dấu cách, "-" và "." giữa các ký tự.
     * VD: "i512400f" khớp "i5-12400F", "4gb" không khớp "24GB", "16gb" không khớp "32GB (2x16GB)".
     */
    static String termPattern(String term) {
        boolean isShortWord = term.length() <= 2 && !hasDigit(term);
        boolean isCapacity = term.matches("\\d+gb");
        StringBuilder pattern = new StringBuilder();
        if (Character.isDigit(term.charAt(0))) {
            pattern.append(isCapacity ? "(^|[^0-9x])" : "(^|[^0-9])");
        } else if (hasDigit(term) || isShortWord) {
            pattern.append("(^|[^a-z])");
        }
        String body = isCapacity ? term.substring(0, term.length() - 1) : term;
        for (int i = 0; i < body.length(); i++) {
            if (i > 0) {
                pattern.append("[ .-]*");
            }
            pattern.append(body.charAt(i));
        }
        if (isCapacity) {
            pattern.append("(b|[^a-z]|$)");
        } else if (isShortWord) {
            pattern.append("([^a-z]|$)");
        }
        return pattern.toString();
    }

    /** Đưa chữ kiểu về chữ thường gặp, bỏ ký tự ngoài BMP vì không ghép được vào biểu thức ở {@link #termPattern}. */
    private static String clean(String search) {
        return Normalizer.normalize(search, Normalizer.Form.NFKC)
                .replaceAll("[^\\x{0}-\\x{FFFF}]", " ")
                .toLowerCase();
    }

    /** Đưa các cách viết khác nhau của cùng một mã, thông số hoặc mức giá về một dạng. */
    private static String shorten(String search) {
        return search
                .replaceAll(START + "(?:r|ryzen\\s*)([3579])" + END, "ryzen$1")
                .replaceAll("(\\d)\\s*(?:inch(?:es)?" + END + "|\")", "$1inch")
                .replaceAll("(\\d)\\s*(?:nhân|nhan|cores?)" + END, "$1cores")
                .replaceAll("(\\d)\\s*(?:luồng|luong|threads?)" + END, "$1threads")
                .replaceAll("(\\d)\\s*mm" + END, "$1")
                .replaceAll("\\d+\\s*%", " ")
                .replaceAll("(\\d)\\s+(gb|tb|mhz|hz|w|fps|ms|cm|quạt|quat|fan|cổng|cong|khe|thanh|phím|phim)" + END, "$1$2")
                .replaceAll(PRICE_START + "(\\d{1,3})g(?!\\.?[\\p{L}\\p{N}])", "$1gb")
                .replaceAll(START + "(?:lga|socket)\\s*(\\d{3,4})" + END, "lga$1")
                .replaceAll(START + "(am|ddr)\\s+([345])" + END, "$1$2")
                // "cũ" và "củ" giống nhau khi bỏ dấu, "đ" và "d" cũng vậy
                .replaceAll(START + "cũ" + END, " ")
                .replaceAll("(\\d)\\s*(?:đ|đồng|vnđ)" + END, "$1 vnd")
                // "7tr5", "7tr500", "7 triệu 5", "7 triệu rưỡi" đều là 7,5 triệu
                .replaceAll("(\\d)\\s*(?:triệu|trieu|tr|củ)(\\d{1,2})0?" + END, "$1.$2 trieu")
                .replaceAll("(\\d)\\s*(?:triệu|trieu|tr|củ)\\s+(\\d)\\s*$", "$1.$2 trieu")
                .replaceAll("(\\d)\\s*(?:triệu|trieu|tr|củ)\\s+(?:rưỡi|ruoi)" + END, "$1.5 trieu");
    }

    private record PriceRange(Integer min, Integer max, Double about) {
    }

    private static PriceRange takePrice(Text text) {
        Matcher range = text.matcher(PRICE_RANGE);
        while (range.find()) {
            if (text.accented(range.start(4), range.end(4)).equals("đen")) {
                continue;
            }
            String lastUnit = range.group(6);
            boolean hasUnit = range.group(3) != null || lastUnit != null;
            if ("-".equals(range.group(4)) && !hasUnit) {
                continue;
            }
            Double last = toAmount(range.group(5), lastUnit);
            Double first = toAmount(range.group(2), range.group(3) != null ? range.group(3) : lastUnit);
            if (range.group(3) == null && last != null && (first == null || first > last)) {
                // "500 đến 1 triệu" là 500 nghìn; số lớn hơn là mã sản phẩm, VD "rtx 4060 - 8 triệu"
                first = range.group(2).matches("\\d{2,3}") ? toAmount(range.group(2), "k") : null;
            }
            if (first != null && last != null) {
                text.erase(range);
                return new PriceRange(toPrice(Math.min(first, last)), toPrice(Math.max(first, last)), null);
            }
        }
        // Xét cận trên trước, vì "nhỏ hơn" cũng chứa "hơn"
        Double max = takeAmount(text, PRICE_MAX_BEFORE, PRICE_MAX_AFTER);
        Double min = takeAmount(text, PRICE_MIN_BEFORE, PRICE_MIN_AFTER, PRICE_MIN_FROM);
        Double about = takeAmount(text, PRICE_ABOUT, PRICE_BARE, PRICE_BARE_THOUSANDS, PRICE_BARE_DIGITS);
        return new PriceRange(min == null ? null : toPrice(min), max == null ? null : toPrice(max), about);
    }

    private static Double takeAmount(Text text, Pattern... patterns) {
        for (Pattern pattern : patterns) {
            Matcher matcher = text.matcher(pattern);
            while (matcher.find()) {
                Double amount = toAmount(matcher.group(1), matcher.group(2));
                if (amount != null) {
                    text.erase(matcher);
                    return amount;
                }
            }
        }
        return null;
    }

    /** Đổi ra đồng. Trả {@code null} khi con số không phải là giá, VD "hơn 4060", "4000D", "4k". */
    private static Double toAmount(String number, String unit) {
        boolean isGrouped = number.matches("\\d{1,3}(?:[.,]\\d{3})+");
        double value = Double.parseDouble(isGrouped ? number.replaceAll("[.,]", "") : number.replace(',', '.'));
        return switch (unit == null ? "" : unit) {
            case "trieu", "tr", "m" -> value <= 1_000 ? Double.valueOf(value * 1_000_000) : null;
            case "cu" -> value <= 200 ? Double.valueOf(value * 1_000_000) : null;
            case "k", "nghin", "ngan" -> value >= 10 && value < 10_000 ? Double.valueOf(value * 1_000) : null;
            case "dong", "vnd" -> value >= 1_000 ? value : null;
            case "d" -> value >= 100_000 ? value : null;
            default -> value <= 200 ? Double.valueOf(value * 1_000_000) : value >= 100_000 ? value : null;
        };
    }

    private static Integer toPrice(double amount) {
        return (int) Math.min(Math.round(amount), Integer.MAX_VALUE);
    }

    private static void eraseCompanions(Text text) {
        Matcher companion = text.matcher(COMPANION);
        while (companion.find()) {
            if (!takeNamedCategories(text.before(companion.start())).isEmpty()) {
                text.erase(companion);
            }
        }
    }

    /** Suy ra danh mục từ dòng, mã sản phẩm hoặc nhu cầu, khi câu không gọi tên danh mục nào. */
    private static Set<String> inferCategories(Text text, boolean isWholeBuild) {
        Set<String> found = new LinkedHashSet<>();
        CATEGORY_HINTS.forEach((category, hints) -> {
            if (text.contains(hints)) {
                found.add(category);
            }
        });
        if (found.isEmpty() && text.contains(MEMORY_HINT)) {
            found.add("RAM");
        }
        if (found.isEmpty() && !isWholeBuild && text.contains(GAMING_NEED)) {
            found.add("GPU");
        }
        return found;
    }

    private static Set<String> takeNamedCategories(Text text) {
        Set<String> found = new LinkedHashSet<>();
        CATEGORY_NAMES.forEach((category, names) -> {
            if (text.eraseAll(names)) {
                found.add(category);
            }
        });
        ACCENTED_CATEGORY_NAMES.forEach((category, names) -> {
            if (text.eraseAllAccented(names)) {
                found.add(category);
            }
        });

        boolean hasNvme = text.eraseAll(NVME);
        boolean hasSata = text.eraseAll(SATA);
        boolean hasStorage = text.eraseAll(STORAGE);
        if (hasNvme || hasSata || hasStorage) {
            if (hasNvme || !hasSata) {
                found.add("SSD_M2");
            }
            if (hasSata || !hasNvme) {
                found.add("SSD_SATA");
            }
        }
        return found;
    }

    private static List<String> takeBrands(Text text, Set<String> categories, Set<String> required) {
        List<String> brands = new ArrayList<>();
        BRANDS.forEach((pattern, names) -> {
            if (text.eraseAll(pattern)) {
                brands.addAll(names);
            }
        });
        // Card và mainboard mang hãng của nhà lắp ráp: "card AMD" là card Radeon, "main Intel" không phải hãng Intel
        if (categories.isEmpty() || categories.contains("CPU")) {
            CPU_BRANDS.forEach((brand, pattern) -> {
                if (text.eraseAll(pattern)) {
                    brands.add(brand);
                }
            });
        } else if (categories.contains("GPU") && text.eraseAll(CPU_BRANDS.get("AMD"))) {
            required.add("radeon");
        }
        return List.copyOf(brands);
    }

    private static List<String> takeConnectionTypes(Text text) {
        Set<String> types = new LinkedHashSet<>();
        // Xóa "không dây" trước "có dây" để không ảnh hưởng nhận diện cụm có chứa "dây"
        if (text.eraseAll(WIRELESS)) {
            types.addAll(WIRELESS_CONNECTION_TYPES);
        }
        if (text.eraseAll(WIRED)) {
            types.addAll(WIRED_CONNECTION_TYPES);
        }
        return List.copyOf(types);
    }

    private static Pattern phrases(String... alternatives) {
        return Pattern.compile(START + "(?:" + String.join("|", alternatives) + ")" + END);
    }

    private static boolean hasDigit(String term) {
        return term.chars().anyMatch(Character::isDigit);
    }

    /** Bỏ dấu tiếng Việt, giữ nguyên số ký tự. */
    private static String withoutAccents(String text) {
        StringBuilder plain = new StringBuilder(text.length());
        for (int i = 0; i < text.length(); i++) {
            char c = text.charAt(i);
            plain.append(c == 'đ' ? 'd' : Normalizer.normalize(String.valueOf(c), Normalizer.Form.NFD).charAt(0));
        }
        return plain.toString();
    }

    /** Phần câu chưa hiểu, giữ song song bản có dấu và bản bỏ dấu cùng độ dài. */
    private static final class Text {
        private final StringBuilder accented;
        private final StringBuilder plain;

        Text(String value) {
            accented = new StringBuilder(value);
            plain = new StringBuilder(withoutAccents(value));
        }

        String accented(int start, int end) {
            return accented.substring(start, end);
        }

        /** Bản sao của phần đứng trước vị trí {@code end}. */
        Text before(int end) {
            return new Text(accented.substring(0, end));
        }

        /** So trên bản bỏ dấu tại thời điểm gọi, nên {@link #erase} không làm lệch lần tìm đang chạy. */
        Matcher matcher(Pattern pattern) {
            return pattern.matcher(plain.toString());
        }

        boolean contains(Pattern pattern) {
            return matcher(pattern).find();
        }

        boolean eraseAll(Pattern pattern) {
            return eraseAll(matcher(pattern));
        }

        boolean eraseAllAccented(Pattern pattern) {
            return eraseAll(pattern.matcher(accented.toString()));
        }

        private boolean eraseAll(Matcher matcher) {
            boolean found = false;
            while (matcher.find()) {
                erase(matcher);
                found = true;
            }
            return found;
        }

        void erase(Matcher matcher) {
            for (int i = matcher.start(); i < matcher.end(); i++) {
                accented.setCharAt(i, ' ');
                plain.setCharAt(i, ' ');
            }
        }

        /** Các từ còn lại, chỉ gồm chữ và số. */
        List<String> words() {
            List<String> words = new ArrayList<>();
            for (String part : accented.toString().split("[^\\p{L}\\p{N}.-]+")) {
                String word = part.replaceAll("[^\\p{L}\\p{N}]", "");
                if (!word.isEmpty()) {
                    words.add(word);
                }
            }
            return words;
        }
    }
}
