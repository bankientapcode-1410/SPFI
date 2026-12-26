package com.smartpc.modules.product.search;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.smartpc.modules.product.entity.Product;
import com.smartpc.modules.product.schema.CategorySpecSchemaRegistry;
import com.smartpc.modules.product.schema.FieldDefinition;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.*;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicLong;

/**
 * REST client nhẹ gọi Elasticsearch 8 (dùng {@link HttpClient} + Jackson) với circuit breaker 30 giây.
 * Tuân thủ DD-UC5-EMBEDDING-ES-SYNC §3.3 & §5.2.
 */
@Component
public class ElasticsearchProductClient {

    private static final Logger log = LoggerFactory.getLogger(ElasticsearchProductClient.class);
    private static final DateTimeFormatter ISO_UTC = DateTimeFormatter.ofPattern("yyyy-MM-dd'T'HH:mm:ss'Z'");

    private static final String INDEX_MAPPING_TEMPLATE = """
            {
              "settings": {
                "number_of_shards": 1,
                "number_of_replicas": 0,
                "analysis": {
                  "char_filter": {
                    "vn_d_mapping": { "type": "mapping", "mappings": ["đ => d", "Đ => D"] },
                    "compact_strip": { "type": "pattern_replace", "pattern": "[\\\\s.\\\\-]+", "replacement": "" }
                  },
                  "analyzer": {
                    "vn_analyzer": {
                      "type": "custom",
                      "char_filter": ["vn_d_mapping"],
                      "tokenizer": "standard",
                      "filter": ["lowercase", "asciifolding"]
                    },
                    "vn_compact_analyzer": {
                      "type": "custom",
                      "char_filter": ["vn_d_mapping", "compact_strip"],
                      "tokenizer": "keyword",
                      "filter": ["lowercase", "asciifolding"]
                    }
                  }
                }
              },
              "mappings": {
                "properties": {
                  "product_id": { "type": "keyword" },
                  "name": {
                    "type": "text",
                    "analyzer": "vn_analyzer",
                    "fields": {
                      "raw": { "type": "keyword" },
                      "compact": { "type": "text", "analyzer": "vn_compact_analyzer" }
                    }
                  },
                  "brand": { "type": "keyword", "fields": { "text": { "type": "text", "analyzer": "vn_analyzer" } } },
                  "category_code": { "type": "keyword" },
                  "category_name": { "type": "text", "analyzer": "vn_analyzer" },
                  "description": { "type": "text", "analyzer": "vn_analyzer" },
                  "specs_text": { "type": "text", "analyzer": "vn_analyzer" },
                  "specs": { "type": "flattened" },
                  "price": { "type": "integer" },
                  "benchmark_score": { "type": "double" },
                  "is_active": { "type": "boolean" },
                  "in_stock": { "type": "boolean" },
                  "created_at": { "type": "date" },
                  "embedding_vector": { "type": "dense_vector", "dims": %d, "index": true, "similarity": "cosine" }
                }
              }
            }
            """;

    private final ObjectMapper objectMapper;
    private final CategorySpecSchemaRegistry schemaRegistry;
    private final boolean enabled;
    private final String baseUrl;
    private final String indexName;
    private final Duration timeout;
    private final long circuitBreakerMs;
    private final int vectorDimensions;

    private final HttpClient httpClient = HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(2))
            .build();
    private final AtomicLong unavailableUntilMs = new AtomicLong(0L);
    private final AtomicBoolean indexEnsured = new AtomicBoolean(false);

    public ElasticsearchProductClient(
            ObjectMapper objectMapper,
            CategorySpecSchemaRegistry schemaRegistry,
            @Value("${smartpc.elasticsearch.enabled:true}") boolean enabled,
            @Value("${smartpc.elasticsearch.url:http://localhost:9200}") String baseUrl,
            @Value("${smartpc.elasticsearch.index:smartpc_products}") String indexName,
            @Value("${smartpc.elasticsearch.timeout-ms:3000}") long timeoutMs,
            @Value("${smartpc.elasticsearch.circuit-breaker-seconds:30}") long circuitBreakerSeconds,
            @Value("${smartpc.ai.embedding.dimensions:768}") int vectorDimensions
    ) {
        this.objectMapper = objectMapper;
        this.schemaRegistry = schemaRegistry;
        this.enabled = enabled;
        this.baseUrl = baseUrl.endsWith("/") ? baseUrl.substring(0, baseUrl.length() - 1) : baseUrl;
        this.indexName = indexName;
        this.timeout = Duration.ofMillis(Math.max(300, timeoutMs));
        this.circuitBreakerMs = Math.max(1000L, circuitBreakerSeconds * 1000L);
        this.vectorDimensions = vectorDimensions;
    }

    public boolean isAvailable() {
        return enabled && System.currentTimeMillis() >= unavailableUntilMs.get();
    }

    public boolean ensureIndexExists() {
        if (!isAvailable()) {
            return false;
        }
        if (indexEnsured.get()) {
            return true;
        }
        try {
            HttpResponse<String> headRes = send(HttpRequest.newBuilder(URI.create(indexUrl()))
                    .method("HEAD", HttpRequest.BodyPublishers.noBody())
                    .build());
            if (headRes.statusCode() == 200) {
                indexEnsured.set(true);
                return true;
            }
            if (headRes.statusCode() == 404) {
                String mapping = INDEX_MAPPING_TEMPLATE.formatted(vectorDimensions);
                HttpResponse<String> putRes = send(HttpRequest.newBuilder(URI.create(indexUrl()))
                        .header("Content-Type", "application/json")
                        .PUT(HttpRequest.BodyPublishers.ofString(mapping, StandardCharsets.UTF_8))
                        .build());
                if (putRes.statusCode() == 200 || putRes.statusCode() == 201
                        || (putRes.statusCode() == 400 && putRes.body().contains("resource_already_exists_exception"))) {
                    indexEnsured.set(true);
                    log.info("Đã khởi tạo Elasticsearch index '{}'", indexName);
                    return true;
                }
                handleUnexpectedStatus("ensureIndexExists", putRes);
                return false;
            }
            handleUnexpectedStatus("ensureIndexExists HEAD", headRes);
            return false;
        } catch (Exception e) {
            markUnavailable("ensureIndexExists", e);
            return false;
        }
    }

    public boolean upsertProduct(Product product, List<Float> vector) {
        if (product == null || product.getProductId() == null || !isAvailable() || !ensureIndexExists()) {
            return false;
        }
        try {
            ElasticsearchProductDocument doc = toDocument(product, vector);
            String json = objectMapper.writeValueAsString(doc);
            String docUrl = indexUrl() + "/_doc/" + encodePathSegment(product.getProductId());
            HttpResponse<String> res = send(HttpRequest.newBuilder(URI.create(docUrl))
                    .header("Content-Type", "application/json")
                    .PUT(HttpRequest.BodyPublishers.ofString(json, StandardCharsets.UTF_8))
                    .build());
            if (res.statusCode() == 200 || res.statusCode() == 201) {
                return true;
            }
            handleUnexpectedStatus("upsertProduct", res);
            return false;
        } catch (Exception e) {
            markUnavailable("upsertProduct", e);
            return false;
        }
    }

    public boolean deleteProduct(String productId) {
        if (productId == null || productId.isBlank() || !isAvailable()) {
            return false;
        }
        try {
            String docUrl = indexUrl() + "/_doc/" + encodePathSegment(productId);
            HttpResponse<String> res = send(HttpRequest.newBuilder(URI.create(docUrl))
                    .DELETE()
                    .build());
            if (res.statusCode() == 200 || res.statusCode() == 404) {
                return true;
            }
            handleUnexpectedStatus("deleteProduct", res);
            return false;
        } catch (Exception e) {
            markUnavailable("deleteProduct", e);
            return false;
        }
    }

    /** Kết quả kNN đã quy đổi điểm cosine về thang {@code [-1, 1]}. */
    public record KnnHit(String productId, double score) {}

    public Optional<List<KnnHit>> searchKnn(
            float[] queryVector,
            int k,
            int numCandidates,
            List<Map<String, Object>> filters
    ) {
        if (queryVector == null || queryVector.length != vectorDimensions
                || !isAvailable() || !ensureIndexExists()) {
            return Optional.empty();
        }
        try {
            Map<String, Object> knn = new LinkedHashMap<>();
            knn.put("field", "embedding_vector");
            knn.put("query_vector", queryVector);
            knn.put("k", Math.max(1, k));
            knn.put("num_candidates", Math.max(k, numCandidates));
            if (filters != null && !filters.isEmpty()) {
                knn.put("filter", filters);
            }
            Map<String, Object> body = Map.of(
                    "size", Math.max(1, k),
                    "_source", false,
                    "knn", knn
            );
            String json = objectMapper.writeValueAsString(body);
            HttpResponse<String> res = send(HttpRequest.newBuilder(URI.create(indexUrl() + "/_search"))
                    .header("Content-Type", "application/json")
                    .POST(HttpRequest.BodyPublishers.ofString(json, StandardCharsets.UTF_8))
                    .build());
            if (res.statusCode() != 200) {
                handleUnexpectedStatus("searchKnn", res);
                return Optional.empty();
            }
            JsonNode root = objectMapper.readTree(res.body());
            List<KnnHit> hits = new ArrayList<>();
            for (JsonNode hit : root.path("hits").path("hits")) {
                String id = hit.path("_id").asText("");
                if (!id.isBlank()) {
                    double esScore = hit.path("_score").asDouble(0.0);
                    // ES 8 cosine _score = (1 + cos) / 2 -> quy đổi về raw cosine [-1, 1]
                    double rawCosine = (2.0 * esScore) - 1.0;
                    hits.add(new KnnHit(id, rawCosine));
                }
            }
            return Optional.of(hits);
        } catch (Exception e) {
            markUnavailable("searchKnn", e);
            return Optional.empty();
        }
    }

    public Optional<SearchHitPage> searchFuzzy(Map<String, Object> queryBody) {
        if (queryBody == null || !isAvailable() || !ensureIndexExists()) {
            return Optional.empty();
        }
        try {
            String json = objectMapper.writeValueAsString(queryBody);
            HttpResponse<String> res = send(HttpRequest.newBuilder(URI.create(indexUrl() + "/_search"))
                    .header("Content-Type", "application/json")
                    .POST(HttpRequest.BodyPublishers.ofString(json, StandardCharsets.UTF_8))
                    .build());
            if (res.statusCode() != 200) {
                handleUnexpectedStatus("searchFuzzy", res);
                return Optional.empty();
            }
            JsonNode root = objectMapper.readTree(res.body());
            JsonNode hitsNode = root.path("hits");
            long total = hitsNode.path("total").isObject()
                    ? hitsNode.path("total").path("value").asLong(0L)
                    : hitsNode.path("total").asLong(0L);
            List<String> ids = new ArrayList<>();
            for (JsonNode hit : hitsNode.path("hits")) {
                String id = hit.path("_id").asText("");
                if (!id.isBlank()) {
                    ids.add(id);
                }
            }
            return Optional.of(new SearchHitPage(ids, total));
        } catch (Exception e) {
            markUnavailable("searchFuzzy", e);
            return Optional.empty();
        }
    }

    public OptionalLong countDocuments() {
        if (!isAvailable() || !ensureIndexExists()) {
            return OptionalLong.empty();
        }
        try {
            HttpResponse<String> res = send(HttpRequest.newBuilder(URI.create(indexUrl() + "/_count"))
                    .GET()
                    .build());
            if (res.statusCode() == 200) {
                JsonNode root = objectMapper.readTree(res.body());
                return OptionalLong.of(root.path("count").asLong(0L));
            }
            handleUnexpectedStatus("countDocuments", res);
            return OptionalLong.empty();
        } catch (Exception e) {
            markUnavailable("countDocuments", e);
            return OptionalLong.empty();
        }
    }

    protected ElasticsearchProductDocument toDocument(Product product, List<Float> vector) {
        String categoryCode = product.getCategory() != null ? product.getCategory().getCategoryCode() : null;
        String categoryName = product.getCategory() != null ? product.getCategory().getCategoryName() : null;
        List<Float> validVector = (vector != null && vector.size() == vectorDimensions) ? vector : null;
        String createdAt = product.getCreatedAt() != null
                ? product.getCreatedAt().atOffset(ZoneOffset.UTC).format(ISO_UTC)
                : LocalDateTime.now(ZoneOffset.UTC).format(ISO_UTC);

        return new ElasticsearchProductDocument(
                product.getProductId(),
                product.getName(),
                product.getBrand(),
                categoryCode,
                categoryName,
                product.getDescription(),
                buildSpecsText(categoryCode, product.getSpecs()),
                product.getSpecs(),
                product.getPrice(),
                product.getBenchmarkScore() != null ? product.getBenchmarkScore() : 0.0,
                Boolean.TRUE.equals(product.getIsActive()) && product.getDeletedAt() == null,
                product.getStockQuantity() != null && product.getStockQuantity() > 0,
                createdAt,
                validVector
        );
    }

    private String buildSpecsText(String categoryCode, Map<String, Object> specs) {
        if (specs == null || specs.isEmpty()) {
            return "";
        }
        Map<String, FieldDefinition> defs = schemaRegistry != null && categoryCode != null
                ? schemaRegistry.getSchemaAsMap(categoryCode)
                : Collections.emptyMap();
        StringBuilder sb = new StringBuilder();
        new TreeMap<>(specs).forEach((key, val) -> {
            if (val == null) {
                return;
            }
            FieldDefinition def = defs.get(key);
            String label = def != null ? def.getLabel() : key;
            String unit = (def != null && def.getUnit() != null) ? " " + def.getUnit() : "";
            String value = (val instanceof Collection<?> c)
                    ? String.join(" ", c.stream().map(String::valueOf).toList())
                    : String.valueOf(val);
            if (!sb.isEmpty()) {
                sb.append(' ');
            }
            sb.append(label).append(' ').append(value).append(unit);
        });
        return sb.toString();
    }

    protected HttpResponse<String> send(HttpRequest request) throws Exception {
        CompletableFuture<HttpResponse<String>> pending = httpClient.sendAsync(
                request, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
        try {
            return pending.get(timeout.toMillis(), TimeUnit.MILLISECONDS);
        } catch (TimeoutException e) {
            pending.cancel(true);
            throw e;
        } catch (InterruptedException e) {
            pending.cancel(true);
            Thread.currentThread().interrupt();
            throw e;
        } catch (ExecutionException e) {
            Throwable cause = e.getCause();
            if (cause instanceof Exception ex) {
                throw ex;
            }
            throw e;
        }
    }

    protected String indexUrl() {
        return baseUrl + "/" + encodePathSegment(indexName);
    }

    protected void handleUnexpectedStatus(String operation, HttpResponse<String> res) {
        if (res.statusCode() >= 500) {
            markUnavailable(operation, new IllegalStateException("HTTP " + res.statusCode()));
        } else {
            log.warn("Elasticsearch {} trả HTTP {}: {}", operation, res.statusCode(), res.body());
        }
    }

    protected void markUnavailable(String operation, Exception e) {
        long now = System.currentTimeMillis();
        long previousUntil = unavailableUntilMs.getAndSet(now + circuitBreakerMs);
        indexEnsured.set(false);
        if (now >= previousUntil) {
            String reason = (e.getMessage() == null || e.getMessage().isBlank())
                    ? e.getClass().getSimpleName()
                    : e.getMessage();
            log.warn("Elasticsearch unavailable during {} ({}). Circuit breaker open for {}s.",
                    operation, reason, circuitBreakerMs / 1000);
        }
    }

    private static String encodePathSegment(String value) {
        return URLEncoder.encode(value, StandardCharsets.UTF_8);
    }
}
