package com.smartpc.common.config;

import com.smartpc.modules.product.dto.response.CategoryTreeDTO;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.cache.Cache;
import org.springframework.cache.interceptor.CacheErrorHandler;
import org.springframework.data.redis.RedisConnectionFailureException;
import org.springframework.data.redis.serializer.GenericJackson2JsonRedisSerializer;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class CacheConfigTest {

    @Test
    @DisplayName("DEV-TC-14a: ResilientCacheErrorHandler nuốt lỗi Redis trên get/put/evict/clear để fallback DB không trả 500")
    void testResilientCacheErrorHandlerSwallowsRedisErrors() {
        CacheConfig config = new CacheConfig();
        CacheErrorHandler handler = config.errorHandler();
        assertNotNull(handler);

        Cache cache = mock(Cache.class);
        when(cache.getName()).thenReturn("category");
        RuntimeException redisDown = new RedisConnectionFailureException("Unable to connect to Redis");

        assertDoesNotThrow(() -> handler.handleCacheGetError(redisDown, cache, "tree"));
        assertDoesNotThrow(() -> handler.handleCachePutError(redisDown, cache, "tree", List.of()));
        assertDoesNotThrow(() -> handler.handleCacheEvictError(redisDown, cache, "tree"));
        assertDoesNotThrow(() -> handler.handleCacheClearError(redisDown, cache));
    }

    @Test
    @DisplayName("DEV-TC-14b: JSON Redis serializer hỗ trợ tuần tự hóa & giải tuần tự hóa List<CategoryTreeDTO> có LocalDateTime")
    @SuppressWarnings("unchecked")
    void testJsonRedisSerializerRoundTripCategoryTree() {
        GenericJackson2JsonRedisSerializer serializer = CacheConfig.createJsonRedisSerializer();

        CategoryTreeDTO child = CategoryTreeDTO.builder()
                .categoryId("c-cpu")
                .categoryCode("CPU")
                .categoryName("Bộ vi xử lý (CPU)")
                .parentCategoryId("g-core")
                .hasSchema(true)
                .createdAt(LocalDateTime.of(2026, 11, 23, 0, 15, 0))
                .updatedAt(LocalDateTime.of(2026, 11, 23, 0, 15, 0))
                .build();

        CategoryTreeDTO root = CategoryTreeDTO.builder()
                .categoryId("g-core")
                .categoryCode("PC_CORE")
                .categoryName("Linh kiện cốt lõi")
                .hasSchema(false)
                .children(new ArrayList<>(List.of(child)))
                .createdAt(LocalDateTime.of(2026, 11, 23, 0, 15, 0))
                .updatedAt(LocalDateTime.of(2026, 11, 23, 0, 15, 0))
                .build();

        List<CategoryTreeDTO> input = new ArrayList<>(List.of(root));

        byte[] serialized = serializer.serialize(input);
        assertNotNull(serialized);
        assertTrue(serialized.length > 0);

        Object deserialized = serializer.deserialize(serialized);
        assertInstanceOf(List.class, deserialized);

        List<CategoryTreeDTO> result = (List<CategoryTreeDTO>) deserialized;
        assertEquals(1, result.size());
        assertEquals("PC_CORE", result.get(0).getCategoryCode());
        assertEquals(1, result.get(0).getChildren().size());
        assertEquals("CPU", result.get(0).getChildren().get(0).getCategoryCode());
        assertEquals(LocalDateTime.of(2026, 11, 23, 0, 15, 0), result.get(0).getCreatedAt());
    }
}
