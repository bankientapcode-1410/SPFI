package com.smartpc.modules.ai.service;

import com.github.benmanes.caffeine.cache.Cache;
import com.github.benmanes.caffeine.cache.Caffeine;
import com.smartpc.modules.ai.dto.SemanticSearchItemDTO;
import com.smartpc.modules.ai.dto.SemanticSearchRequest;
import com.smartpc.modules.ai.dto.SemanticSearchResponse;
import com.smartpc.modules.product.entity.Product;
import com.smartpc.modules.product.entity.ProductEmbedding;
import com.smartpc.modules.product.mapper.ProductMapper;
import com.smartpc.modules.product.repository.ProductEmbeddingRepository;
import com.smartpc.modules.product.repository.ProductKeywordQuery;
import com.smartpc.modules.product.repository.ProductRepository;
import com.smartpc.modules.product.search.ElasticsearchProductClient;
import com.smartpc.modules.product.search.ElasticsearchProductClient.KnnHit;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import java.time.Duration;
import java.util.*;

/**
 * Tìm kiếm ngữ nghĩa vector 3 tầng: Elasticsearch kNN -> MySQL product_embeddings cosine -> Keyword fallback.
 * Đồng thời cung cấp ngữ cảnh RAG cho {@link GeminiChatService} (DD-UC1-VECTOR-RAG).
 */
@Service
public class ProductSemanticSearchService {

    private static final Logger log = LoggerFactory.getLogger(ProductSemanticSearchService.class);
    static final String ENGINE_ES_KNN = "ELASTICSEARCH_KNN";
    static final String ENGINE_MYSQL_VECTOR = "MYSQL_VECTOR";
    static final String ENGINE_KEYWORD_FALLBACK = "KEYWORD_FALLBACK";
    static final double MIN_COSINE_SCORE = 0.30;

    private static final List<List<String>> BUILD_CATEGORY_GROUPS = List.of(
            List.of("CPU"),
            List.of("MOTHERBOARD"),
            List.of("RAM"),
            List.of("GPU"),
            List.of("SSD_M2", "SSD_SATA"),
            List.of("PSU"),
            List.of("CASE"),
            List.of("CPU_COOLER")
    );

    private record ScoredProduct(Product product, double score) {}

    private final GeminiEmbeddingModel embeddingModel;
    private final ElasticsearchProductClient esClient;
    private final ProductEmbeddingRepository embeddingRepository;
    private final ProductRepository productRepository;
    private final ProductMapper productMapper;

    private final Cache<String, float[]> queryVectorCache = Caffeine.newBuilder()
            .expireAfterWrite(Duration.ofMinutes(5))
            .maximumSize(200)
            .build();

    @Autowired
    public ProductSemanticSearchService(
            @Autowired(required = false) GeminiEmbeddingModel embeddingModel,
            @Autowired(required = false) ElasticsearchProductClient esClient,
            ProductEmbeddingRepository embeddingRepository,
            ProductRepository productRepository,
            ProductMapper productMapper
    ) {
        this.embeddingModel = embeddingModel;
        this.esClient = esClient;
        this.embeddingRepository = embeddingRepository;
        this.productRepository = productRepository;
        this.productMapper = productMapper;
    }

    public SemanticSearchResponse search(SemanticSearchRequest request) {
        String query = request.getQuery().trim();
        int limit = request.getLimit() != null ? request.getLimit() : 8;
        Set<String> excludeIds = request.getExcludeIds() == null
                ? Set.of()
                : new HashSet<>(request.getExcludeIds());

        ProductKeywordQuery parsed = ProductKeywordQuery.parse(query, null);
        float[] queryVector = embedQueryCached(query);
        if (queryVector != null) {
            List<ScoredProduct> esHits = searchViaElasticsearch(
                    queryVector, parsed, limit, excludeIds, true);
            if (!esHits.isEmpty()) {
                return toResponse(ENGINE_ES_KNN, esHits);
            }
            // Nếu pre-filter quá chặt trả < min(3, limit), thử lại không ràng buộc danh mục/hãng
            if (hasPreFilter(parsed)) {
                List<ScoredProduct> esBroad = searchViaElasticsearch(
                        queryVector, null, limit, excludeIds, false);
                if (!esBroad.isEmpty()) {
                    return toResponse(ENGINE_ES_KNN, esBroad);
                }
            }

            List<ScoredProduct> mysqlHits = searchViaMysqlVectors(
                    queryVector, parsed, limit, excludeIds, true);
            if (mysqlHits.size() < Math.min(3, limit) && hasPreFilter(parsed)) {
                List<ScoredProduct> mysqlBroad = searchViaMysqlVectors(
                        queryVector, null, limit, excludeIds, false);
                if (mysqlBroad.size() > mysqlHits.size()) {
                    mysqlHits = mysqlBroad;
                }
            }
            if (!mysqlHits.isEmpty()) {
                return toResponse(ENGINE_MYSQL_VECTOR, mysqlHits);
            }
        }

        List<ScoredProduct> fallbackHits = keywordFallback(parsed, limit, excludeIds);
        return toResponse(ENGINE_KEYWORD_FALLBACK, fallbackHits);
    }

    /** Truy xuất Top-K sản phẩm liên quan nhất cho câu hỏi linh kiện lẻ trong {@link GeminiChatService}. */
    public List<Product> retrieveForQuery(String query, int limit) {
        float[] queryVector = embedQueryCached(query);
        if (queryVector == null) {
            return List.of();
        }
        ProductKeywordQuery parsed = ProductKeywordQuery.parse(query, null);
        List<ScoredProduct> hits = searchViaElasticsearch(queryVector, parsed, limit, Set.of(), true);
        if (hits.size() < Math.min(3, limit) && hasPreFilter(parsed)) {
            List<ScoredProduct> broad = searchViaElasticsearch(queryVector, null, limit, Set.of(), false);
            if (broad.size() > hits.size()) {
                hits = broad;
            }
        }
        if (hits.isEmpty()) {
            hits = searchViaMysqlVectors(queryVector, parsed, limit, Set.of(), true);
            if (hits.size() < Math.min(3, limit) && hasPreFilter(parsed)) {
                List<ScoredProduct> broad = searchViaMysqlVectors(queryVector, null, limit, Set.of(), false);
                if (broad.size() > hits.size()) {
                    hits = broad;
                }
            }
        }
        return hits.stream().map(ScoredProduct::product).toList();
    }

    /** Truy xuất Top-K sản phẩm cho từng nhóm danh mục cốt lõi khi khách hỏi build PC. */
    public List<Product> retrieveForBuild(String query, int perCategoryLimit) {
        float[] queryVector = embedQueryCached(query);
        if (queryVector == null) {
            return List.of();
        }

        Map<String, Product> merged = new LinkedHashMap<>();
        boolean esReady = esClient != null && esClient.isAvailable()
                && esClient.countDocuments().orElse(0L) > 0L;

        if (esReady) {
            for (List<String> group : BUILD_CATEGORY_GROUPS) {
                List<Map<String, Object>> filters = List.of(
                        Map.of("term", Map.of("is_active", true)),
                        Map.of("terms", Map.of("category_code", group))
                );
                int k = Math.max(perCategoryLimit, 1);
                Optional<List<KnnHit>> hitsOpt = esClient.searchKnn(
                        queryVector, k, Math.max(50, k * 4), filters);
                if (hitsOpt.isEmpty()) {
                    esReady = false;
                    break;
                }
                List<String> ids = hitsOpt.get().stream().map(KnnHit::productId).toList();
                if (!ids.isEmpty()) {
                    Map<String, Product> byId = new HashMap<>();
                    for (Product p : productRepository.findAllActiveWithCategoryByIds(ids)) {
                        byId.put(p.getProductId(), p);
                    }
                    for (String id : ids) {
                        Product p = byId.get(id);
                        if (p != null) {
                            merged.putIfAbsent(p.getProductId(), p);
                        }
                    }
                }
            }
        }

        if (!esReady || merged.isEmpty()) {
            merged.clear();
            List<ScoredProduct> allScored = scoreAllMysqlEmbeddings(queryVector);
            for (List<String> group : BUILD_CATEGORY_GROUPS) {
                Set<String> catSet = new HashSet<>(group);
                allScored.stream()
                        .filter(sp -> sp.product().getCategory() != null
                                && catSet.contains(sp.product().getCategory().getCategoryCode()))
                        .limit(perCategoryLimit)
                        .forEach(sp -> merged.putIfAbsent(sp.product().getProductId(), sp.product()));
            }
        }
        return new ArrayList<>(merged.values());
    }

    private float[] embedQueryCached(String query) {
        if (embeddingModel == null || !embeddingModel.isConfigured() || query == null || query.isBlank()) {
            return null;
        }
        String cacheKey = query.trim().toLowerCase(Locale.ROOT);
        float[] cached = queryVectorCache.getIfPresent(cacheKey);
        if (cached != null) {
            return cached;
        }
        try {
            float[] vec = embeddingModel.embedQuery(query.trim());
            if (vec != null && vec.length == embeddingModel.getTargetDimensions()) {
                queryVectorCache.put(cacheKey, vec);
                return vec;
            }
        } catch (Exception e) {
            log.warn("Không tạo được query embedding ({}), sẽ fallback.", e.getMessage());
        }
        return null;
    }

    private List<ScoredProduct> searchViaElasticsearch(
            float[] queryVector,
            ProductKeywordQuery parsed,
            int limit,
            Set<String> excludeIds,
            boolean applyPreFilter
    ) {
        if (esClient == null || !esClient.isAvailable()
                || esClient.countDocuments().orElse(0L) == 0L) {
            return List.of();
        }

        List<Map<String, Object>> filters = new ArrayList<>();
        filters.add(Map.of("term", Map.of("is_active", true)));
        if (applyPreFilter && parsed != null) {
            if (!parsed.categories().isEmpty()) {
                filters.add(Map.of("terms", Map.of("category_code",
                        parsed.categories().stream().map(s -> s.toUpperCase(Locale.ROOT)).toList())));
            }
            if (!parsed.brands().isEmpty()) {
                filters.add(Map.of("terms", Map.of("brand",
                        parsed.brands().stream().map(s -> s.toUpperCase(Locale.ROOT)).toList())));
            }
            if (parsed.minPrice() != null || parsed.maxPrice() != null) {
                Map<String, Object> range = new LinkedHashMap<>();
                if (parsed.minPrice() != null) range.put("gte", parsed.minPrice());
                if (parsed.maxPrice() != null) range.put("lte", parsed.maxPrice());
                filters.add(Map.of("range", Map.of("price", range)));
            }
        }
        if (!excludeIds.isEmpty()) {
            filters.add(Map.of("bool", Map.of("must_not", List.of(Map.of("ids", Map.of("values", new ArrayList<>(excludeIds)))))));
        }

        int k = Math.min(limit + 10, 100);
        int numCandidates = Math.max(50, k * 4);
        Optional<List<KnnHit>> hitsOpt = esClient.searchKnn(queryVector, k, numCandidates, filters);
        if (hitsOpt.isEmpty() || hitsOpt.get().isEmpty()) {
            return List.of();
        }

        List<KnnHit> hits = hitsOpt.get();
        List<String> ids = hits.stream().map(KnnHit::productId).toList();
        Map<String, Product> byId = new HashMap<>();
        for (Product p : productRepository.findAllActiveWithCategoryByIds(ids)) {
            byId.put(p.getProductId(), p);
        }

        List<ScoredProduct> result = new ArrayList<>();
        for (KnnHit hit : hits) {
            if (excludeIds.contains(hit.productId()) || hit.score() < MIN_COSINE_SCORE) {
                continue;
            }
            Product p = byId.get(hit.productId());
            if (p != null) {
                result.add(new ScoredProduct(p, hit.score()));
                if (result.size() >= limit) {
                    break;
                }
            }
        }
        return result;
    }

    private List<ScoredProduct> searchViaMysqlVectors(
            float[] queryVector,
            ProductKeywordQuery parsed,
            int limit,
            Set<String> excludeIds,
            boolean applyPreFilter
    ) {
        return scoreAllMysqlEmbeddings(queryVector).stream()
                .filter(sp -> sp.score() >= MIN_COSINE_SCORE)
                .filter(sp -> !excludeIds.contains(sp.product().getProductId()))
                .filter(sp -> !applyPreFilter || matchesPreFilter(sp.product(), parsed))
                .limit(limit)
                .toList();
    }

    private List<ScoredProduct> scoreAllMysqlEmbeddings(float[] queryVector) {
        String model = embeddingModel != null ? embeddingModel.getModelName() : "gemini-embedding-001";
        int dims = embeddingModel != null ? embeddingModel.getTargetDimensions() : 768;
        List<ProductEmbedding> embeddings = embeddingRepository.findByEmbeddingModelAndDimensions(model, dims);
        if (embeddings.isEmpty()) {
            return List.of();
        }
        Map<String, Product> activeById = new HashMap<>();
        for (Product p : productRepository.findAllActiveWithCategory()) {
            activeById.put(p.getProductId(), p);
        }
        List<ScoredProduct> scored = new ArrayList<>();
        for (ProductEmbedding emb : embeddings) {
            Product product = activeById.get(emb.getProductId());
            if (product == null) {
                continue;
            }
            double sim = cosineSimilarity(queryVector, emb.getEmbeddingVector());
            scored.add(new ScoredProduct(product, sim));
        }
        scored.sort(Comparator.comparingDouble(ScoredProduct::score).reversed());
        return scored;
    }

    private List<ScoredProduct> keywordFallback(ProductKeywordQuery parsed, int limit, Set<String> excludeIds) {
        List<Product> active = productRepository.findAllActiveWithCategory();
        List<ScoredProduct> filtered = active.stream()
                .filter(p -> !excludeIds.contains(p.getProductId()))
                .filter(p -> matchesPreFilter(p, parsed))
                .sorted(Comparator.comparingDouble(
                        (Product p) -> p.getBenchmarkScore() != null ? p.getBenchmarkScore() : 0.0).reversed())
                .limit(limit)
                .map(p -> new ScoredProduct(p, 0.0))
                .toList();
        return filtered;
    }

    private static boolean hasPreFilter(ProductKeywordQuery parsed) {
        return parsed != null && (!parsed.categories().isEmpty() || !parsed.brands().isEmpty()
                || parsed.minPrice() != null || parsed.maxPrice() != null);
    }

    private static boolean matchesPreFilter(Product p, ProductKeywordQuery parsed) {
        if (parsed == null) return true;
        if (!parsed.categories().isEmpty()) {
            String code = p.getCategory() != null ? p.getCategory().getCategoryCode() : "";
            if (parsed.categories().stream().noneMatch(c -> c.equalsIgnoreCase(code))) {
                return false;
            }
        }
        if (!parsed.brands().isEmpty()) {
            String brand = p.getBrand() != null ? p.getBrand() : "";
            if (parsed.brands().stream().noneMatch(b -> b.equalsIgnoreCase(brand))) {
                return false;
            }
        }
        if (parsed.minPrice() != null && (p.getPrice() == null || p.getPrice() < parsed.minPrice())) {
            return false;
        }
        if (parsed.maxPrice() != null && (p.getPrice() == null || p.getPrice() > parsed.maxPrice())) {
            return false;
        }
        return true;
    }

    static double cosineSimilarity(float[] a, List<Float> b) {
        if (a == null || b == null || a.length == 0 || a.length != b.size()) {
            return 0.0;
        }
        double dot = 0.0;
        double normA = 0.0;
        double normB = 0.0;
        for (int i = 0; i < a.length; i++) {
            double av = a[i];
            double bv = b.get(i);
            dot += av * bv;
            normA += av * av;
            normB += bv * bv;
        }
        double denom = Math.sqrt(normA) * Math.sqrt(normB);
        return denom == 0.0 ? 0.0 : dot / denom;
    }

    private SemanticSearchResponse toResponse(String engine, List<ScoredProduct> scored) {
        List<SemanticSearchItemDTO> items = scored.stream()
                .map(sp -> SemanticSearchItemDTO.builder()
                        .product(productMapper.toSummaryDto(sp.product()))
                        .score(Math.round(sp.score() * 10000.0) / 10000.0)
                        .build())
                .toList();
        return SemanticSearchResponse.builder()
                .engine(engine)
                .items(items)
                .build();
    }
}
