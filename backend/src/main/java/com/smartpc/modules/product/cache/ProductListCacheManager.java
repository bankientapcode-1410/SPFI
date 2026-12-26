package com.smartpc.modules.product.cache;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.smartpc.common.response.PageResponse;
import com.smartpc.modules.product.dto.request.ProductFilterCriteria;
import com.smartpc.modules.product.dto.response.ProductSummaryDTO;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.stereotype.Component;

import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Duration;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicLong;

@Component
public class ProductListCacheManager {

    private static final Logger log = LoggerFactory.getLogger(ProductListCacheManager.class);
    private static final String NS_KEY = "prodlist:ns";
    private static final Duration CACHE_TTL = Duration.ofSeconds(120);
    private static final long REDIS_RETRY_COOLDOWN_MS = 30_000L;
    /** Câu tìm là chữ tự do nên số khóa không có giới hạn tự nhiên. */
    static final int MAX_IN_MEMORY_ENTRIES = 500;

    @Autowired(required = false)
    private StringRedisTemplate redisTemplate;

    private final ObjectMapper objectMapper = new ObjectMapper();

    // Fallback in-memory storage if Redis is unavailable (e.g. local dev full mode)
    private final AtomicLong inMemoryNamespace = new AtomicLong(1);
    private final Map<String, CacheEntry> inMemoryCache = new ConcurrentHashMap<>();
    private final AtomicLong redisUnavailableUntilMs = new AtomicLong(0L);

    private record CacheEntry(String json, long expireAt) {}

    public ProductListCacheManager() {
    }

    ProductListCacheManager(StringRedisTemplate redisTemplate) {
        this.redisTemplate = redisTemplate;
    }

    private boolean isRedisAvailable() {
        return redisTemplate != null && System.currentTimeMillis() >= redisUnavailableUntilMs.get();
    }

    private void markRedisUnavailable(String operation, Exception e) {
        long now = System.currentTimeMillis();
        long previousUntil = redisUnavailableUntilMs.getAndSet(now + REDIS_RETRY_COOLDOWN_MS);
        if (now >= previousUntil) {
            log.warn("Redis unavailable during {} ({}). Falling back to in-memory product list cache for {}s.",
                    operation, e.getMessage(), REDIS_RETRY_COOLDOWN_MS / 1000);
        }
    }

    public Optional<PageResponse<ProductSummaryDTO>> get(ProductFilterCriteria criteria) {
        if (criteria == null || (criteria.getPage() != null && criteria.getPage() > 0)) {
            return Optional.empty();
        }

        long ns = currentNamespaceVersion();
        String key = buildCacheKey(ns, criteria);

        if (isRedisAvailable()) {
            try {
                String json = redisTemplate.opsForValue().get(key);
                if (json != null) {
                    PageResponse<ProductSummaryDTO> res = objectMapper.readValue(
                            json, new TypeReference<PageResponse<ProductSummaryDTO>>() {});
                    return Optional.ofNullable(res);
                }
                return Optional.empty();
            } catch (Exception e) {
                markRedisUnavailable("cache read", e);
            }
        }

        return getFromInMemory(key);
    }

    private Optional<PageResponse<ProductSummaryDTO>> getFromInMemory(String key) {
        try {
            CacheEntry entry = inMemoryCache.get(key);
            if (entry != null) {
                if (System.currentTimeMillis() <= entry.expireAt()) {
                    PageResponse<ProductSummaryDTO> res = objectMapper.readValue(
                            entry.json(), new TypeReference<PageResponse<ProductSummaryDTO>>() {});
                    return Optional.ofNullable(res);
                } else {
                    inMemoryCache.remove(key);
                }
            }
        } catch (Exception e) {
            log.warn("Error reading from in-memory product list cache: {}", e.getMessage());
        }
        return Optional.empty();
    }

    public void put(ProductFilterCriteria criteria, PageResponse<ProductSummaryDTO> response) {
        if (criteria == null || response == null || (criteria.getPage() != null && criteria.getPage() > 0)) {
            return;
        }

        try {
            long ns = currentNamespaceVersion();
            String key = buildCacheKey(ns, criteria);
            String json = objectMapper.writeValueAsString(response);

            if (isRedisAvailable()) {
                try {
                    redisTemplate.opsForValue().set(key, json, CACHE_TTL);
                    return;
                } catch (Exception e) {
                    markRedisUnavailable("cache write", e);
                }
            }

            if (inMemoryCache.size() >= MAX_IN_MEMORY_ENTRIES) {
                long now = System.currentTimeMillis();
                inMemoryCache.values().removeIf(entry -> entry.expireAt() <= now);
                if (inMemoryCache.size() >= MAX_IN_MEMORY_ENTRIES) {
                    return;
                }
            }
            inMemoryCache.put(key, new CacheEntry(json, System.currentTimeMillis() + CACHE_TTL.toMillis()));
        } catch (Exception e) {
            log.warn("Error serializing product list cache entry: {}", e.getMessage());
        }
    }

    public void evictAll() {
        inMemoryNamespace.incrementAndGet();
        inMemoryCache.clear();

        if (isRedisAvailable()) {
            try {
                redisTemplate.opsForValue().increment(NS_KEY);
                log.info("Product list cache evicted successfully (Redis & in-memory namespace incremented).");
                return;
            } catch (Exception e) {
                markRedisUnavailable("cache evict", e);
            }
        }
        log.info("Product list cache evicted successfully (in-memory namespace incremented).");
    }

    public long currentNamespaceVersion() {
        if (isRedisAvailable()) {
            try {
                String val = redisTemplate.opsForValue().get(NS_KEY);
                if (val == null) {
                    redisTemplate.opsForValue().set(NS_KEY, "1");
                    return 1L;
                }
                return Long.parseLong(val);
            } catch (Exception e) {
                markRedisUnavailable("namespace lookup", e);
            }
        }
        return inMemoryNamespace.get();
    }

    private String buildCacheKey(long ns, ProductFilterCriteria criteria) {
        StringBuilder sb = new StringBuilder();
        sb.append("cat=").append(criteria.getCategory() != null ? encode(criteria.getCategory().trim().toUpperCase()) : "").append("&");

        if (criteria.getBrand() != null && !criteria.getBrand().isEmpty()) {
            List<String> sortedBrands = new ArrayList<>(criteria.getBrand().stream()
                    .filter(Objects::nonNull)
                    .map(b -> encode(b.trim().toUpperCase()))
                    .toList());
            Collections.sort(sortedBrands);
            sb.append("brands=").append(String.join(",", sortedBrands)).append("&");
        }

        sb.append("minPrice=").append(criteria.getMinPrice()).append("&");
        sb.append("maxPrice=").append(criteria.getMaxPrice()).append("&");

        if (criteria.getSpecs() != null && !criteria.getSpecs().isEmpty()) {
            Map<String, String> sortedSpecs = new TreeMap<>(criteria.getSpecs());
            sortedSpecs.forEach((k, v) -> sb.append(encode(k)).append("=").append(encode(v)).append("&"));
        }

        if (criteria.getSearch() != null && !criteria.getSearch().isBlank()) {
            sb.append("search=").append(encode(criteria.getSearch().trim().toLowerCase())).append("&");
        }

        sb.append("sort=").append(criteria.getSort() != null ? criteria.getSort().trim().toLowerCase() : "newest").append("&");
        sb.append("size=").append(criteria.getSize() != null ? criteria.getSize() : 12);

        String canonical = sb.toString();
        String hash = sha1(canonical);
        return "prodlist:v" + ns + ":" + hash;
    }

    /** Giá trị do khách gửi có thể chứa "&" và "=", không mã hóa thì hai yêu cầu khác nhau trùng khóa. */
    private static String encode(String value) {
        return value == null ? "" : URLEncoder.encode(value, StandardCharsets.UTF_8);
    }

    private String sha1(String input) {
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-1");
            byte[] digest = md.digest(input.getBytes(StandardCharsets.UTF_8));
            StringBuilder sb = new StringBuilder();
            for (byte b : digest) {
                sb.append(String.format("%02x", b));
            }
            return sb.toString();
        } catch (NoSuchAlgorithmException e) {
            return Integer.toHexString(input.hashCode());
        }
    }
}
