package com.smartpc.modules.product.service;

import com.smartpc.common.exception.BusinessException;
import com.smartpc.common.exception.ErrorCode;
import com.smartpc.modules.product.cache.ProductListCacheManager;
import com.smartpc.modules.product.dto.response.VectorSyncResultDTO;
import com.smartpc.modules.product.entity.Category;
import com.smartpc.modules.product.entity.Product;
import com.smartpc.modules.product.entity.ProductEmbedding;
import com.smartpc.modules.product.entity.ProductSyncStatus;
import com.smartpc.modules.product.repository.ProductEmbeddingRepository;
import com.smartpc.modules.product.repository.ProductRepository;
import com.smartpc.modules.product.schema.CategorySpecSchemaRegistry;
import com.smartpc.modules.product.search.ElasticsearchProductClient;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.ai.embedding.EmbeddingModel;

import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.TimeoutException;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class ProductVectorSyncServiceTest {

    @Mock
    private ProductRepository productRepository;
    @Mock
    private ProductEmbeddingRepository embeddingRepository;
    @Mock
    private EmbeddingModel embeddingModel;
    @Mock
    private ElasticsearchProductClient esClient;
    @Mock
    private ProductListCacheManager listCache;

    private CategorySpecSchemaRegistry schemaRegistry;
    private ProductVectorSyncService syncService;
    private Product cpu;

    @BeforeEach
    void setUp() {
        schemaRegistry = new CategorySpecSchemaRegistry();
        syncService = new ProductVectorSyncService(
                productRepository, embeddingRepository, schemaRegistry,
                embeddingModel, esClient, listCache, "gemini-embedding-001", 768);
        cpu = Product.builder()
                .productId("p-cpu-1")
                .name("Intel Core i5-12400F")
                .brand("INTEL")
                .category(Category.builder().categoryCode("CPU").categoryName("Bộ vi xử lý (CPU)").build())
                .specs(Map.of("socket_type", "LGA1700", "tdp_w", 65, "core_count", 6))
                .price(3190000)
                .stockQuantity(10)
                .isActive(true)
                .syncStatus(ProductSyncStatus.PENDING)
                .build();
    }

    @Test
    @DisplayName("TC-PROD-48: Lưu embedding gemini-embedding-001, đặt SYNCED và upsert lên Elasticsearch")
    void syncsEmbeddingAndPushesToElasticsearch() {
        float[] vec = new float[768];
        vec[0] = 0.5f;
        when(productRepository.findByIdWithCategory("p-cpu-1")).thenReturn(Optional.of(cpu));
        when(embeddingRepository.findById("p-cpu-1")).thenReturn(Optional.empty());
        when(embeddingModel.embed(anyString())).thenReturn(vec);
        when(esClient.upsertProduct(eq(cpu), anyList())).thenReturn(true);

        VectorSyncResultDTO result = syncService.syncProductVector("p-cpu-1");

        assertThat(result.getSyncStatus()).isEqualTo(ProductSyncStatus.SYNCED);
        assertThat(result.getEmbeddingModel()).isEqualTo("gemini-embedding-001");
        assertThat(result.getVectorDimensions()).isEqualTo(768);

        ArgumentCaptor<ProductEmbedding> captor = ArgumentCaptor.forClass(ProductEmbedding.class);
        verify(embeddingRepository).saveAndFlush(captor.capture());
        assertThat(captor.getValue().getEmbeddingModel()).isEqualTo("gemini-embedding-001");
        assertThat(captor.getValue().getEmbeddingVector()).hasSize(768);
        verify(productRepository).updateSyncStatus(eq("p-cpu-1"), eq(ProductSyncStatus.SYNCED), any());
        verify(esClient).upsertProduct(eq(cpu), anyList());
    }

    @Test
    @DisplayName("TC-PROD-49: Elasticsearch lỗi vẫn lưu MySQL SYNCED thành công (best-effort)")
    void elasticsearchFailureDoesNotRollbackMysql() {
        float[] vec = new float[768];
        when(productRepository.findByIdWithCategory("p-cpu-1")).thenReturn(Optional.of(cpu));
        when(embeddingRepository.findById("p-cpu-1")).thenReturn(Optional.empty());
        when(embeddingModel.embed(anyString())).thenReturn(vec);
        when(esClient.upsertProduct(any(), anyList())).thenThrow(new RuntimeException("ES offline"));

        VectorSyncResultDTO result = syncService.syncProductVector("p-cpu-1");

        assertThat(result.getSyncStatus()).isEqualTo(ProductSyncStatus.SYNCED);
        verify(embeddingRepository).saveAndFlush(any(ProductEmbedding.class));
        verify(productRepository).updateSyncStatus(eq("p-cpu-1"), eq(ProductSyncStatus.SYNCED), any());
    }

    @Test
    @DisplayName("TC-PROD-50: Thiếu EmbeddingModel, timeout hoặc sai kích thước đều đặt FAILED (không sinh mock vector)")
    void failsWithoutMockVectorWhenEmbeddingUnavailableOrInvalid() {
        ProductVectorSyncService noModel = new ProductVectorSyncService(
                productRepository, embeddingRepository, schemaRegistry);
        when(productRepository.findByIdWithCategory("p-cpu-1")).thenReturn(Optional.of(cpu));
        when(embeddingRepository.findById("p-cpu-1")).thenReturn(Optional.empty());

        assertThatThrownBy(() -> noModel.syncProductVector("p-cpu-1"))
                .isInstanceOf(BusinessException.class)
                .hasFieldOrPropertyWithValue("errorCode", ErrorCode.PROD_AI_GATEWAY_ERROR.getCode());
        verify(embeddingRepository, never()).saveAndFlush(any());
        verify(productRepository).updateSyncStatus(eq("p-cpu-1"), eq(ProductSyncStatus.FAILED), any());

        when(embeddingModel.embed(anyString())).thenThrow(new RuntimeException("timeout", new TimeoutException()));
        assertThatThrownBy(() -> syncService.syncProductVector("p-cpu-1"))
                .isInstanceOf(BusinessException.class)
                .hasFieldOrPropertyWithValue("errorCode", ErrorCode.PROD_AI_GATEWAY_TIMEOUT.getCode());

        reset(embeddingModel);
        when(embeddingModel.embed(anyString())).thenReturn(new float[128]);
        assertThatThrownBy(() -> syncService.syncProductVector("p-cpu-1"))
                .isInstanceOf(BusinessException.class)
                .hasFieldOrPropertyWithValue("errorCode", ErrorCode.PROD_AI_GATEWAY_ERROR.getCode());
    }
}
