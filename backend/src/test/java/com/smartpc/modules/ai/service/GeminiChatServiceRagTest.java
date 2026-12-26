package com.smartpc.modules.ai.service;

import com.smartpc.modules.ai.dto.ChatRequest;
import com.smartpc.modules.ai.dto.ChatResponse;
import com.smartpc.modules.ai.service.LlmClient.ModelOption;
import com.smartpc.modules.ai.service.LlmClient.ModelReply;
import com.smartpc.modules.ai.service.LlmClient.Provider;
import com.smartpc.modules.product.entity.Category;
import com.smartpc.modules.product.entity.Product;
import com.smartpc.modules.product.repository.ProductRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

import java.time.Duration;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

class GeminiChatServiceRagTest {

    private LlmClient llmClient;
    private BuildAdviceValidator adviceValidator;
    private BuildFeasibilityCalculator feasibilityCalculator;
    private ProductRepository productRepository;
    private ProductSemanticSearchService semanticSearchService;
    private GeminiChatService chatService;

    private Product gpuRag;
    private Product noiseProduct;
    private Product cheapCpu;

    @BeforeEach
    void setUp() throws Exception {
        llmClient = mock(LlmClient.class);
        adviceValidator = mock(BuildAdviceValidator.class);
        feasibilityCalculator = mock(BuildFeasibilityCalculator.class);
        productRepository = mock(ProductRepository.class);
        semanticSearchService = mock(ProductSemanticSearchService.class);

        gpuRag = product("gpu-1", "GPU", "ASUS Dual RTX 4060", 7_990_000);
        noiseProduct = product("noise-1", "MOUSE", "Logitech G Pro Noise", 3_000_000);
        cheapCpu = product("cpu-cheap", "CPU", "Intel Core i3-12100F", 2_190_000);

        when(llmClient.isConfigured(Provider.GEMINI)).thenReturn(true);
        when(llmClient.call(any(), anyString(), anyList(), any()))
                .thenReturn(new ModelReply("Tư vấn xong.", true));
        when(adviceValidator.validate(anyString(), anyList()))
                .thenReturn(new BuildAdviceValidator.Result(false, false, List.of()));
        when(productRepository.findByIsActiveTrueAndDeletedAtIsNull())
                .thenReturn(List.of(gpuRag, noiseProduct, cheapCpu));
        when(feasibilityCalculator.assess(anyString(), anyList()))
                .thenReturn(new BuildFeasibilityCalculator.Feasibility("", true, List.of(cheapCpu)));

        chatService = new GeminiChatService(
                llmClient, adviceValidator, feasibilityCalculator, productRepository,
                semanticSearchService,
                List.of(new ModelOption(Provider.GEMINI, "gemini-test", Duration.ofSeconds(5))),
                Duration.ofSeconds(10));
    }

    @Test
    @DisplayName("TC-CHAT-53: Câu hỏi linh kiện lẻ dùng RAG Top-24, không nhồi sản phẩm ngoài tập RAG")
    void singleComponentQueryUsesRagTopK() throws Exception {
        when(semanticSearchService.retrieveForQuery("card màn hình dưới 8 triệu", 24))
                .thenReturn(List.of(gpuRag));

        ChatResponse res = chatService.sendMessage(
                ChatRequest.builder().message("card màn hình dưới 8 triệu").build());

        assertThat(res.isFallback()).isFalse();
        ArgumentCaptor<String> systemCaptor = ArgumentCaptor.forClass(String.class);
        verify(llmClient).call(any(), systemCaptor.capture(), anyList(), any());
        assertThat(systemCaptor.getValue()).contains("ASUS Dual RTX 4060");
        assertThat(systemCaptor.getValue()).doesNotContain("Logitech G Pro Noise");
        verify(semanticSearchService, never()).retrieveForBuild(anyString(), anyInt());
    }

    @Test
    @DisplayName("TC-CHAT-54: Câu hỏi build PC gọi retrieveForBuild và hợp nhất cheapestParts")
    void buildQueryUsesRetrieveForBuildAndMergesCheapestParts() throws Exception {
        when(semanticSearchService.retrieveForBuild("build pc gaming 15 triệu", 6))
                .thenReturn(List.of(gpuRag));

        chatService.sendMessage(
                ChatRequest.builder().message("build pc gaming 15 triệu").build());

        ArgumentCaptor<String> systemCaptor = ArgumentCaptor.forClass(String.class);
        verify(llmClient).call(any(), systemCaptor.capture(), anyList(), any());
        assertThat(systemCaptor.getValue()).contains("ASUS Dual RTX 4060");
        assertThat(systemCaptor.getValue()).contains("Intel Core i3-12100F");
        assertThat(systemCaptor.getValue()).doesNotContain("Logitech G Pro Noise");
    }

    @Test
    @DisplayName("TC-CHAT-55: Khi RAG trả rỗng thì fallback về toàn kho")
    void emptyRagFallsBackToFullCatalog() throws Exception {
        when(semanticSearchService.retrieveForQuery(anyString(), anyInt()))
                .thenReturn(List.of());

        chatService.sendMessage(
                ChatRequest.builder().message("so sánh chuột và bàn phím").build());

        ArgumentCaptor<String> systemCaptor = ArgumentCaptor.forClass(String.class);
        verify(llmClient).call(any(), systemCaptor.capture(), anyList(), any());
        assertThat(systemCaptor.getValue()).contains("ASUS Dual RTX 4060");
        assertThat(systemCaptor.getValue()).contains("Logitech G Pro Noise");
        assertThat(systemCaptor.getValue()).contains("Intel Core i3-12100F");
    }

    private static Product product(String id, String cat, String name, int price) {
        return Product.builder()
                .productId(id)
                .name(name)
                .brand("TEST")
                .category(Category.builder().categoryCode(cat).categoryName(cat).build())
                .price(price)
                .stockQuantity(5)
                .specs(Map.of())
                .isActive(true)
                .build();
    }
}
