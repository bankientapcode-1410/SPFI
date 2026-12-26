package com.smartpc.modules.ai.service;

import com.smartpc.modules.ai.dto.SemanticSearchRequest;
import com.smartpc.modules.ai.dto.SemanticSearchResponse;
import com.smartpc.modules.product.entity.Category;
import com.smartpc.modules.product.entity.Product;
import com.smartpc.modules.product.entity.ProductEmbedding;
import com.smartpc.modules.product.mapper.ProductMapper;
import com.smartpc.modules.product.repository.ProductEmbeddingRepository;
import com.smartpc.modules.product.repository.ProductRepository;
import com.smartpc.modules.product.schema.CategorySpecSchemaRegistry;
import com.smartpc.modules.product.search.ElasticsearchProductClient;
import com.smartpc.modules.product.search.ElasticsearchProductClient.KnnHit;
import jakarta.validation.Validation;
import jakarta.validation.Validator;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.*;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class ProductSemanticSearchServiceTest {

    @Mock
    private GeminiEmbeddingModel embeddingModel;
    @Mock
    private ElasticsearchProductClient esClient;
    @Mock
    private ProductEmbeddingRepository embeddingRepository;
    @Mock
    private ProductRepository productRepository;

    private ProductSemanticSearchService service;
    private Product p1;
    private Product p2;
    private Product pLow;

    @BeforeEach
    void setUp() {
        service = new ProductSemanticSearchService(
                embeddingModel, esClient, embeddingRepository, productRepository,
                new ProductMapper(new CategorySpecSchemaRegistry()));
        p1 = product("p-1", "GPU", "ASUS", "RTX 4060", 7_990_000, 80.0);
        p2 = product("p-2", "GPU", "MSI", "RTX 3060", 7_290_000, 72.0);
        pLow = product("p-3", "GPU", "ASUS", "GT 1030", 2_000_000, 20.0);

        lenient().when(embeddingModel.isConfigured()).thenReturn(true);
        lenient().when(embeddingModel.getModelName()).thenReturn("gemini-embedding-001");
        lenient().when(embeddingModel.getTargetDimensions()).thenReturn(768);
    }

    @Test
    @DisplayName("TC-CHAT-48: Ưu tiên Elasticsearch kNN, hydrate đúng thứ tự và loại exclude_ids")
    void usesElasticsearchKnnAndExcludesIds() {
        float[] qVec = unitVector(768, 0);
        when(embeddingModel.embedQuery("card man hinh")).thenReturn(qVec);
        when(esClient.isAvailable()).thenReturn(true);
        when(esClient.countDocuments()).thenReturn(OptionalLong.of(10L));
        when(esClient.searchKnn(eq(qVec), anyInt(), anyInt(), anyList()))
                .thenReturn(Optional.of(List.of(new KnnHit("p-2", 0.91), new KnnHit("p-1", 0.85))));
        when(productRepository.findAllActiveWithCategoryByIds(List.of("p-2", "p-1")))
                .thenReturn(List.of(p1, p2));

        SemanticSearchResponse res = service.search(SemanticSearchRequest.builder()
                .query("card man hinh")
                .limit(8)
                .excludeIds(List.of("p-1"))
                .build());

        assertThat(res.getEngine()).isEqualTo(ProductSemanticSearchService.ENGINE_ES_KNN);
        assertThat(res.getItems()).hasSize(1);
        assertThat(res.getItems().getFirst().getProduct().getProductId()).isEqualTo("p-2");
        assertThat(res.getItems().getFirst().getScore()).isEqualTo(0.91);
    }

    @Test
    @DisplayName("TC-CHAT-49: ES tắt/rỗng tự fallback sang MYSQL_VECTOR, xếp cosine giảm dần và lọc < 0.30")
    void fallsBackToMysqlVectorCosine() {
        float[] qVec = unitVector(768, 0);
        when(embeddingModel.embedQuery("card gaming")).thenReturn(qVec);
        when(esClient.isAvailable()).thenReturn(false);

        List<Float> vHigh = toList(unitVector(768, 0));
        List<Float> vMid = toList(mixedVector(768, 0.5f, 0.866f));
        List<Float> vLow = toList(unitVector(768, 1)); // cosine = 0.0 < 0.30

        when(embeddingRepository.findByEmbeddingModelAndDimensions("gemini-embedding-001", 768))
                .thenReturn(List.of(
                        embedding("p-3", vLow),
                        embedding("p-2", vMid),
                        embedding("p-1", vHigh)));
        when(productRepository.findAllActiveWithCategory()).thenReturn(List.of(p1, p2, pLow));

        SemanticSearchResponse res = service.search(SemanticSearchRequest.builder()
                .query("card gaming")
                .limit(8)
                .build());

        assertThat(res.getEngine()).isEqualTo(ProductSemanticSearchService.ENGINE_MYSQL_VECTOR);
        assertThat(res.getItems()).extracting(i -> i.getProduct().getProductId())
                .containsExactly("p-1", "p-2");
    }

    @Test
    @DisplayName("TC-CHAT-50: Thiếu GEMINI_API_KEY hoặc chưa có vector thì trả KEYWORD_FALLBACK, không ném 500")
    void fallsBackToKeywordWhenNoKeyOrEmbeddings() {
        when(embeddingModel.isConfigured()).thenReturn(false);
        when(productRepository.findAllActiveWithCategory()).thenReturn(List.of(p1, p2));

        SemanticSearchResponse res = service.search(SemanticSearchRequest.builder()
                .query("card asus")
                .limit(8)
                .build());

        assertThat(res.getEngine()).isEqualTo(ProductSemanticSearchService.ENGINE_KEYWORD_FALLBACK);
        assertThat(res.getItems()).extracting(i -> i.getProduct().getProductId())
                .containsExactly("p-1");
        verify(embeddingModel, never()).embedQuery(anyString());
    }

    @Test
    @DisplayName("TC-CHAT-51: Cache query embedding 5 phút (khác hoa thường và khoảng trắng dùng chung)")
    void cachesQueryEmbedding() {
        float[] qVec = unitVector(768, 0);
        when(embeddingModel.embedQuery(anyString())).thenReturn(qVec);
        when(esClient.isAvailable()).thenReturn(false);
        when(embeddingRepository.findByEmbeddingModelAndDimensions(anyString(), anyInt()))
                .thenReturn(List.of());
        when(productRepository.findAllActiveWithCategory()).thenReturn(List.of(p1));

        service.search(SemanticSearchRequest.builder().query("  Card RTX 4060 ").build());
        service.search(SemanticSearchRequest.builder().query("card rtx 4060").build());

        verify(embeddingModel, times(1)).embedQuery(anyString());
    }

    @Test
    @DisplayName("TC-CHAT-52: Validation cho SemanticSearchRequest (query rỗng, >500 ký tự, limit >24)")
    void validatesSemanticSearchRequest() {
        Validator validator = Validation.buildDefaultValidatorFactory().getValidator();

        assertThat(validator.validate(SemanticSearchRequest.builder().query("   ").build())).isNotEmpty();
        assertThat(validator.validate(SemanticSearchRequest.builder().query("a".repeat(501)).build())).isNotEmpty();
        assertThat(validator.validate(SemanticSearchRequest.builder().query("ok").limit(25).build())).isNotEmpty();
        assertThat(validator.validate(SemanticSearchRequest.builder().query("ok").limit(8).build())).isEmpty();
    }

    private static Product product(String id, String cat, String brand, String name, int price, double score) {
        return Product.builder()
                .productId(id)
                .name(name)
                .brand(brand)
                .category(Category.builder().categoryCode(cat).categoryName(cat).build())
                .price(price)
                .stockQuantity(5)
                .benchmarkScore(score)
                .specs(Map.of())
                .isActive(true)
                .build();
    }

    private static ProductEmbedding embedding(String id, List<Float> vector) {
        return ProductEmbedding.builder()
                .productId(id)
                .embeddingModel("gemini-embedding-001")
                .dimensions(768)
                .embeddingVector(vector)
                .contentHash("hash-" + id)
                .build();
    }

    private static float[] unitVector(int dims, int index) {
        float[] v = new float[dims];
        v[index] = 1.0f;
        return v;
    }

    private static float[] mixedVector(int dims, float a, float b) {
        float[] v = new float[dims];
        v[0] = a;
        v[1] = b;
        return v;
    }

    private static List<Float> toList(float[] arr) {
        List<Float> list = new ArrayList<>(arr.length);
        for (float f : arr) {
            list.add(f);
        }
        return list;
    }
}
