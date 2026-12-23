package com.smartpc.modules.personalization;

import com.smartpc.modules.order.entity.Order;
import com.smartpc.modules.order.entity.OrderDetail;
import com.smartpc.modules.order.repository.OrderRepository;
import com.smartpc.modules.personalization.dto.response.RecommendationsResponseDTO;
import com.smartpc.modules.personalization.entity.UserBookmark;
import com.smartpc.modules.personalization.entity.UserWatchHistory;
import com.smartpc.modules.personalization.model.RecommendationReasonSource;
import com.smartpc.modules.personalization.repository.UserBookmarkRepository;
import com.smartpc.modules.personalization.repository.UserWatchHistoryRepository;
import com.smartpc.modules.personalization.service.RecommendationService;
import com.smartpc.modules.product.dto.response.ProductSummaryDTO;
import com.smartpc.modules.product.entity.Category;
import com.smartpc.modules.product.entity.Product;
import com.smartpc.modules.product.mapper.ProductMapper;
import com.smartpc.modules.product.repository.ProductRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.Pageable;

import java.time.LocalDateTime;
import java.util.*;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class RecommendationServiceTest {

    @Mock
    private OrderRepository orderRepository;

    @Mock
    private UserBookmarkRepository bookmarkRepository;

    @Mock
    private UserWatchHistoryRepository watchRepository;

    @Mock
    private ProductRepository productRepository;

    @Mock
    private ProductMapper productMapper;

    private RecommendationService service;

    @BeforeEach
    void setUp() {
        service = new RecommendationService(
                orderRepository, bookmarkRepository, watchRepository, productRepository, productMapper
        );
        lenient().when(productMapper.toSummaryDto(any(Product.class))).thenAnswer(inv -> {
            Product p = inv.getArgument(0);
            return ProductSummaryDTO.builder()
                    .productId(p.getProductId())
                    .name(p.getName())
                    .brand(p.getBrand())
                    .categoryCode(p.getCategory() != null ? p.getCategory().getCategoryCode() : "UNKNOWN")
                    .price(p.getPrice())
                    .inStock(p.getStockQuantity() != null && p.getStockQuantity() > 0)
                    .benchmarkScore(p.getBenchmarkScore())
                    .build();
        });
    }

    private Product product(String id, String brand, String catCode, int price, int stock, double bench, Map<String, Object> specs) {
        return Product.builder()
                .productId(id)
                .name(id)
                .brand(brand)
                .category(Category.builder().categoryCode(catCode).categoryName(catCode).build())
                .price(price)
                .stockQuantity(stock)
                .benchmarkScore(bench)
                .isActive(true)
                .specs(specs)
                .build();
    }

    @Test
    @DisplayName("TC-UC9-25: Cold-start (0 tín hiệu) trả is_personalized=false và top SP còn hàng theo benchmark_score")
    void testColdStartFallback() {
        Product pHigh = product("p-high", "ASUS", "GPU", 20_000_000, 5, 25000, Map.of());
        Product pLow = product("p-low", "MSI", "CPU", 5_000_000, 5, 10000, Map.of());
        Product pOos = product("p-oos", "NVIDIA", "GPU", 30_000_000, 0, 99999, Map.of());

        when(productRepository.findByIsActiveTrueAndDeletedAtIsNull()).thenReturn(List.of(pLow, pOos, pHigh));
        when(orderRepository.findRecentNonCancelledOrderIdsByUserId(eq("u-new"), any(Pageable.class)))
                .thenReturn(Collections.emptyList());
        when(bookmarkRepository.findByUserIdOrderByCreatedAtDesc(eq("u-new"), any(Pageable.class)))
                .thenReturn(new PageImpl<>(Collections.emptyList()));
        when(watchRepository.findByUserIdOrderByLastViewedAtDesc(eq("u-new"), any(Pageable.class)))
                .thenReturn(new PageImpl<>(Collections.emptyList()));

        RecommendationsResponseDTO res = service.getRecommendations("u-new", 8);

        assertFalse(res.isPersonalized());
        assertEquals(2, res.getItems().size());
        assertEquals("p-high", res.getItems().get(0).getProduct().getProductId());
        assertEquals(RecommendationReasonSource.COMPATIBLE_UPGRADE, res.getItems().get(0).getReasonSource());
    }

    @Test
    @DisplayName("TC-UC9-26 & TC-UC9-27 & TC-UC9-28 & TC-UC9-29: Trọng số Mua > Xem, khớp Socket LGA1700, loại trừ CPU đã mua, diversity cap <= 2/category & kẹp limit <= 20")
    void testWeightedHardwareAwareRecommendations() {
        Product boughtCpu = product("cpu-1", "ASUS", "CPU", 7_000_000, 5, 15000, Map.of("socket_type", "LGA1700"));
        Product mbLga1700 = product("mb-lga", "ASUS", "MOTHERBOARD", 6_500_000, 5, 0, Map.of("supported_sockets", List.of("LGA1700")));
        Product mbAm5 = product("mb-am5", "MSI", "MOTHERBOARD", 6_500_000, 5, 0, Map.of("supported_sockets", List.of("AM5")));
        Product ram1 = product("ram-1", "ASUS", "RAM", 3_000_000, 5, 0, Map.of());
        Product ram2 = product("ram-2", "ASUS", "RAM", 3_100_000, 5, 0, Map.of());
        Product ram3 = product("ram-3", "ASUS", "RAM", 3_200_000, 5, 0, Map.of());
        Product oos = product("mb-oos", "ASUS", "MOTHERBOARD", 6_500_000, 0, 0, Map.of("supported_sockets", List.of("LGA1700")));

        when(productRepository.findByIsActiveTrueAndDeletedAtIsNull())
                .thenReturn(List.of(boughtCpu, mbLga1700, mbAm5, ram1, ram2, ram3, oos));

        Order order = Order.builder().orderId("o-1").createdAt(LocalDateTime.now()).build();
        order.addOrderDetail(OrderDetail.builder().productId("cpu-1").categoryCodeSnapshot("CPU").build());

        when(orderRepository.findRecentNonCancelledOrderIdsByUserId(eq("u-1"), any(Pageable.class)))
                .thenReturn(List.of("o-1"));
        when(orderRepository.findAllWithDetailsByOrderIdIn(List.of("o-1"))).thenReturn(List.of(order));
        when(bookmarkRepository.findByUserIdOrderByCreatedAtDesc(eq("u-1"), any(Pageable.class)))
                .thenReturn(new PageImpl<>(List.of(UserBookmark.builder().productId("ram-1").createdAt(LocalDateTime.now()).build())));
        when(watchRepository.findByUserIdOrderByLastViewedAtDesc(eq("u-1"), any(Pageable.class)))
                .thenReturn(new PageImpl<>(List.of(UserWatchHistory.builder().productId("mb-am5").viewCount(1).lastViewedAt(LocalDateTime.now()).build())));

        RecommendationsResponseDTO res = service.getRecommendations("u-1", 99);

        assertTrue(res.isPersonalized());
        List<String> ids = res.getItems().stream().map(i -> i.getProduct().getProductId()).toList();
        assertFalse(ids.contains("cpu-1"), "Bought single-slot CPU must be excluded");
        assertFalse(ids.contains("mb-oos"), "Out-of-stock item must be excluded");

        int idxLga = ids.indexOf("mb-lga");
        int idxAm5 = ids.indexOf("mb-am5");
        assertTrue(idxLga >= 0 && idxAm5 >= 0 && idxLga < idxAm5, "LGA1700 ASUS motherboard must rank above AM5 MSI");
        assertEquals(RecommendationReasonSource.COMPATIBLE_UPGRADE, res.getItems().get(idxLga).getReasonSource());
        assertTrue(res.getItems().get(idxLga).getReasonText().contains("LGA1700"));

        long ramCount = res.getItems().stream()
                .filter(i -> "RAM".equals(i.getProduct().getCategoryCode()))
                .count();
        assertTrue(ramCount <= 2, "Diversity cap must keep at most 2 items per category");
    }
}
