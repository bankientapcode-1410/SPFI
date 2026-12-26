package com.smartpc.modules.ai.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.ai.document.Document;
import org.springframework.ai.embedding.EmbeddingRequest;
import org.springframework.ai.embedding.EmbeddingResponse;

import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class GeminiEmbeddingModelTest {

    private final ObjectMapper objectMapper = new ObjectMapper();
    private HttpServer server;
    private String baseUrl;
    private AtomicReference<String> lastApiKey;
    private AtomicReference<JsonNode> lastBody;
    private AtomicInteger statusToReturn;
    private AtomicReference<String> responseBody;
    private AtomicReference<Long> delayMs;

    @BeforeEach
    void setUp() throws Exception {
        lastApiKey = new AtomicReference<>();
        lastBody = new AtomicReference<>();
        statusToReturn = new AtomicInteger(200);
        responseBody = new AtomicReference<>(vectorJson(768));
        delayMs = new AtomicReference<>(0L);

        server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/", exchange -> {
            lastApiKey.set(exchange.getRequestHeaders().getFirst("x-goog-api-key"));
            lastBody.set(objectMapper.readTree(exchange.getRequestBody()));
            long sleep = delayMs.get();
            if (sleep > 0) {
                try {
                    Thread.sleep(sleep);
                } catch (InterruptedException e) {
                    Thread.currentThread().interrupt();
                }
            }
            byte[] bytes = responseBody.get().getBytes(StandardCharsets.UTF_8);
            exchange.sendResponseHeaders(statusToReturn.get(), bytes.length);
            exchange.getResponseBody().write(bytes);
            exchange.close();
        });
        server.start();
        baseUrl = "http://127.0.0.1:" + server.getAddress().getPort();
    }

    @AfterEach
    void tearDown() {
        server.stop(0);
    }

    @Test
    @DisplayName("TC-PROD-46: Gọi Gemini embedContent đúng header, taskType, outputDimensionality=768 và chuẩn hóa L2")
    void embedsDocumentAndQueryNormalized() {
        GeminiEmbeddingModel model = new GeminiEmbeddingModel(
                objectMapper, "test-api-key", baseUrl, "gemini-embedding-001", 768, 5000);

        float[] docVec = model.embedDocument("Intel Core i5-12400F");
        assertThat(docVec).hasSize(768);
        assertThat(l2Norm(docVec)).isCloseTo(1.0, org.assertj.core.data.Offset.offset(1e-4));
        assertThat(lastApiKey.get()).isEqualTo("test-api-key");
        assertThat(lastBody.get().path("taskType").asText()).isEqualTo("RETRIEVAL_DOCUMENT");
        assertThat(lastBody.get().path("outputDimensionality").asInt()).isEqualTo(768);
        assertThat(lastBody.get().path("model").asText()).isEqualTo("models/gemini-embedding-001");

        float[] queryVec = model.embedQuery("cpu gaming 5 trieu");
        assertThat(queryVec).hasSize(768);
        assertThat(lastBody.get().path("taskType").asText()).isEqualTo("RETRIEVAL_QUERY");

        EmbeddingResponse callRes = model.call(new EmbeddingRequest(List.of("SP 1", "SP 2"), null));
        assertThat(callRes.getResults()).hasSize(2);
        assertThat(model.embed(new Document("SP 3"))).hasSize(768);
    }

    @Test
    @DisplayName("TC-PROD-47: Thiếu key, HTTP 429, HTTP 500, timeout và sai kích thước ném đúng lỗi")
    void errorCasesThrowWithoutMockVector() {
        GeminiEmbeddingModel noKey = new GeminiEmbeddingModel(
                objectMapper, "", baseUrl, "gemini-embedding-001", 768, 5000);
        assertThatThrownBy(() -> noKey.embedDocument("abc"))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("GEMINI_API_KEY");

        GeminiEmbeddingModel model = new GeminiEmbeddingModel(
                objectMapper, "test-key", baseUrl, "gemini-embedding-001", 768, 500);

        statusToReturn.set(429);
        responseBody.set("{\"error\":\"quota exceeded\"}");
        assertThatThrownBy(() -> model.embedDocument("abc"))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("429");

        statusToReturn.set(500);
        responseBody.set("{\"error\":\"internal\"}");
        assertThatThrownBy(() -> model.embedDocument("abc"))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("500");

        statusToReturn.set(200);
        responseBody.set(vectorJson(128));
        assertThatThrownBy(() -> model.embedDocument("abc"))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("768");

        responseBody.set(vectorJson(768));
        delayMs.set(1500L);
        assertThatThrownBy(() -> model.embedDocument("abc"))
                .isInstanceOf(RuntimeException.class)
                .hasMessageContaining("timeout");
    }

    private static String vectorJson(int dims) {
        StringBuilder sb = new StringBuilder("{\"embedding\":{\"values\":[");
        for (int i = 0; i < dims; i++) {
            if (i > 0) sb.append(',');
            sb.append(i == 0 ? "3.0" : "0.1");
        }
        sb.append("]}}");
        return sb.toString();
    }

    private static double l2Norm(float[] vec) {
        double sum = 0;
        for (float v : vec) {
            sum += (double) v * v;
        }
        return Math.sqrt(sum);
    }
}
