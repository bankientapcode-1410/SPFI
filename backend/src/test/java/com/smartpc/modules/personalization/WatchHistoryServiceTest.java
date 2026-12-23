package com.smartpc.modules.personalization;

import com.smartpc.modules.personalization.entity.UserWatchHistory;
import com.smartpc.modules.personalization.repository.UserWatchHistoryRepository;
import com.smartpc.modules.personalization.service.WatchHistoryService;
import com.smartpc.modules.product.entity.Product;
import com.smartpc.modules.product.mapper.ProductMapper;
import com.smartpc.modules.product.repository.ProductRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.List;
import java.util.Optional;
import java.util.stream.IntStream;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class WatchHistoryServiceTest {

    @Mock
    private UserWatchHistoryRepository watchRepository;

    @Mock
    private ProductRepository productRepository;

    @Mock
    private ProductMapper productMapper;

    private WatchHistoryService watchHistoryService;

    @BeforeEach
    void setUp() {
        watchHistoryService = new WatchHistoryService(watchRepository, productRepository, productMapper);
    }

    @Test
    @DisplayName("TC-UC9-20 & TC-UC9-21 & TC-UC9-22: Upsert view_count, cắt tỉa quá 100 bản ghi & xóa")
    void testRecordViewUpsertPruneAndDelete() {
        Product p = Product.builder().productId("p-1").name("CPU").isActive(true).build();
        UserWatchHistory existing = UserWatchHistory.builder()
                .watchId("w-1")
                .userId("u-1")
                .productId("p-1")
                .viewCount(2)
                .build();

        when(productRepository.findById("p-1")).thenReturn(Optional.of(p));
        when(watchRepository.findByUserIdAndProductId("u-1", "p-1")).thenReturn(Optional.of(existing));

        List<String> ids105 = IntStream.range(0, 105).mapToObj(i -> "w-" + i).toList();
        when(watchRepository.findWatchIdsOrderByLastViewedAtDesc("u-1")).thenReturn(ids105);

        watchHistoryService.recordView("u-1", "p-1");

        assertEquals(3, existing.getViewCount());
        assertNotNull(existing.getLastViewedAt());
        verify(watchRepository).save(existing);

        @SuppressWarnings("unchecked")
        ArgumentCaptor<List<String>> captor = ArgumentCaptor.forClass(List.class);
        verify(watchRepository).deleteByWatchIdIn(captor.capture());
        assertEquals(5, captor.getValue().size());
        assertEquals(List.of("w-100", "w-101", "w-102", "w-103", "w-104"), captor.getValue());

        // Remove 1 & clearAll
        watchHistoryService.removeItem("u-1", "p-1");
        verify(watchRepository).deleteByUserIdAndProductId("u-1", "p-1");
        watchHistoryService.clearAll("u-1");
        verify(watchRepository).deleteByUserId("u-1");
    }
}
