package com.smartpc.common.config;

import com.fasterxml.jackson.annotation.JsonTypeInfo;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.SerializationFeature;
import com.fasterxml.jackson.databind.jsontype.impl.LaissezFaireSubTypeValidator;
import com.fasterxml.jackson.datatype.jsr310.JavaTimeModule;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.autoconfigure.condition.ConditionalOnBean;
import org.springframework.cache.Cache;
import org.springframework.cache.CacheManager;
import org.springframework.cache.annotation.CachingConfigurer;
import org.springframework.cache.interceptor.CacheErrorHandler;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.data.redis.cache.RedisCacheConfiguration;
import org.springframework.data.redis.cache.RedisCacheManager;
import org.springframework.data.redis.connection.RedisConnectionFactory;
import org.springframework.data.redis.serializer.GenericJackson2JsonRedisSerializer;
import org.springframework.data.redis.serializer.RedisSerializationContext;
import org.springframework.data.redis.serializer.StringRedisSerializer;

import java.time.Duration;
import java.util.Map;
import java.util.concurrent.atomic.AtomicLong;

/**
 * Cấu hình Spring Cache dùng chung (DD-UC5 §4.1.D & DD-LOCAL-DEV-AUTOMATION v1.5):
 * - Sử dụng RedisCacheManager với JSON serializer (hỗ trợ LocalDateTime) và transactionAware().
 * - TTL 24 giờ cho cache "category" (cây danh mục) và 10 phút mặc định cho các cache khác.
 * - Cung cấp CacheErrorHandler bền vững: khi Redis offline/lỗi (VD: chế độ dev full cục bộ),
 *   chỉ log WARN có giới hạn tần suất và fallback truy vấn trực tiếp DB thay vì trả HTTP 500.
 */
@Configuration
public class CacheConfig implements CachingConfigurer {

    private static final Logger log = LoggerFactory.getLogger(CacheConfig.class);
    private static final long ERROR_LOG_COOLDOWN_MS = 30_000L;

    public static GenericJackson2JsonRedisSerializer createJsonRedisSerializer() {
        ObjectMapper redisMapper = new ObjectMapper();
        redisMapper.registerModule(new JavaTimeModule());
        redisMapper.disable(SerializationFeature.WRITE_DATES_AS_TIMESTAMPS);
        GenericJackson2JsonRedisSerializer.registerNullValueSerializer(redisMapper, null);
        redisMapper.activateDefaultTyping(
                LaissezFaireSubTypeValidator.instance,
                ObjectMapper.DefaultTyping.NON_FINAL,
                JsonTypeInfo.As.PROPERTY
        );
        return new GenericJackson2JsonRedisSerializer(redisMapper);
    }

    @Bean
    @ConditionalOnBean(RedisConnectionFactory.class)
    public CacheManager cacheManager(RedisConnectionFactory connectionFactory) {
        GenericJackson2JsonRedisSerializer jsonSerializer = createJsonRedisSerializer();

        RedisCacheConfiguration defaultConfig = RedisCacheConfiguration.defaultCacheConfig()
                .entryTtl(Duration.ofMinutes(10))
                .disableCachingNullValues()
                .serializeKeysWith(RedisSerializationContext.SerializationPair.fromSerializer(new StringRedisSerializer()))
                .serializeValuesWith(RedisSerializationContext.SerializationPair.fromSerializer(jsonSerializer));

        RedisCacheConfiguration categoryConfig = defaultConfig.entryTtl(Duration.ofHours(24));

        return RedisCacheManager.builder(connectionFactory)
                .cacheDefaults(defaultConfig)
                .withInitialCacheConfigurations(Map.of("category", categoryConfig))
                .transactionAware()
                .build();
    }

    @Override
    public CacheErrorHandler errorHandler() {
        return new ResilientCacheErrorHandler();
    }

    /**
     * CacheErrorHandler nuốt lỗi kết nối/tuần tự hóa Redis một cách an toàn và fallback sang DB.
     */
    public static class ResilientCacheErrorHandler implements CacheErrorHandler {

        private final AtomicLong lastWarnLoggedAtMs = new AtomicLong(0L);

        @Override
        public void handleCacheGetError(RuntimeException exception, Cache cache, Object key) {
            logThrottledWarning("GET", cache, key, exception);
        }

        @Override
        public void handleCachePutError(RuntimeException exception, Cache cache, Object key, Object value) {
            logThrottledWarning("PUT", cache, key, exception);
        }

        @Override
        public void handleCacheEvictError(RuntimeException exception, Cache cache, Object key) {
            logThrottledWarning("EVICT", cache, key, exception);
        }

        @Override
        public void handleCacheClearError(RuntimeException exception, Cache cache) {
            logThrottledWarning("CLEAR", cache, "*", exception);
        }

        private void logThrottledWarning(String operation, Cache cache, Object key, RuntimeException exception) {
            long now = System.currentTimeMillis();
            long last = lastWarnLoggedAtMs.get();
            if (now - last >= ERROR_LOG_COOLDOWN_MS && lastWarnLoggedAtMs.compareAndSet(last, now)) {
                String cacheName = (cache != null) ? cache.getName() : "unknown";
                log.warn("Cache {} failed for [{}::{}] ({}). Falling back directly to database.",
                        operation, cacheName, key, exception.getMessage());
            }
        }
    }
}
