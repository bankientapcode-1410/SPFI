package com.smartpc.modules.product.cache;

import com.smartpc.common.response.PageResponse;
import com.smartpc.modules.product.dto.request.ProductFilterCriteria;
import com.smartpc.modules.product.dto.response.ProductSummaryDTO;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.data.redis.RedisConnectionFailureException;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.ValueOperations;

import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.*;

class ProductListCacheManagerTest {

    @Test
    @DisplayName("DEV-TC-14c: ProductListCacheManager fallback sang in-memory cache và không lặp lại lỗi Redis trong thời gian cooldown")
    void testFallbackToInMemoryWhenRedisOffline() {
        StringRedisTemplate redisTemplate = mock(StringRedisTemplate.class);
        @SuppressWarnings("unchecked")
        ValueOperations<String, String> valueOps = mock(ValueOperations.class);
        when(redisTemplate.opsForValue()).thenReturn(valueOps);
        when(valueOps.get(anyString())).thenThrow(new RedisConnectionFailureException("Connection refused"));

        ProductListCacheManager cacheManager = new ProductListCacheManager(redisTemplate);

        ProductFilterCriteria criteria = ProductFilterCriteria.builder()
                .category("CPU")
                .page(0)
                .size(12)
                .build();

        PageResponse<ProductSummaryDTO> page = PageResponse.<ProductSummaryDTO>builder()
                .content(List.of(ProductSummaryDTO.builder()
                        .productId("p-1")
                        .name("Intel Core i5-13600K")
                        .brand("INTEL")
                        .categoryCode("CPU")
                        .price(7490000)
                        .inStock(true)
                        .build()))
                .page(0)
                .size(12)
                .totalElements(1)
                .totalPages(1)
                .first(true)
                .last(true)
                .build();

        // Lần gọi đầu chạm Redis lỗi -> kích hoạt cooldown & miss
        assertTrue(cacheManager.get(criteria).isEmpty());

        // Put & Get tiếp theo dùng inMemoryCache trực tiếp mà không gọi lại Redis
        cacheManager.put(criteria, page);
        Optional<PageResponse<ProductSummaryDTO>> cached = cacheManager.get(criteria);
        assertTrue(cached.isPresent());
        assertEquals(1, cached.get().getContent().size());
        assertEquals("p-1", cached.get().getContent().get(0).getProductId());

        // Evict phải xóa được cache in-memory ngay cả khi Redis offline
        cacheManager.evictAll();
        assertTrue(cacheManager.get(criteria).isEmpty());

        // Trong thời gian cooldown, chỉ có đúng 1 lần gọi Redis (lần phát hiện lỗi đầu tiên)
        verify(valueOps, times(1)).get(anyString());
    }
}
