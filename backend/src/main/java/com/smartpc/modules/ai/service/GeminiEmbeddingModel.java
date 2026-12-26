package com.smartpc.modules.ai.service;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.annotation.PostConstruct;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.ai.document.Document;
import org.springframework.ai.embedding.Embedding;
import org.springframework.ai.embedding.EmbeddingModel;
import org.springframework.ai.embedding.EmbeddingRequest;
import org.springframework.ai.embedding.EmbeddingResponse;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Primary;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;

/**
 * Bean {@link EmbeddingModel} gọi Google Gemini REST API ({@code gemini-embedding-001}, 768 chiều, L2-normalize).
 * Tuân thủ DD-UC5-EMBEDDING-ES-SYNC §3.1.
 */
@Component
@Primary
public class GeminiEmbeddingModel implements EmbeddingModel {

    private static final Logger log = LoggerFactory.getLogger(GeminiEmbeddingModel.class);
    private static final String TASK_DOCUMENT = "RETRIEVAL_DOCUMENT";
    private static final String TASK_QUERY = "RETRIEVAL_QUERY";
    private static final int MAX_ERROR_LENGTH = 500;

    private final ObjectMapper objectMapper;
    private final String baseUrl;
    private final String modelName;
    private final int targetDimensions;
    private final Duration timeout;
    private String geminiApiKey;

    private final HttpClient httpClient = HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(5))
            .build();

    public GeminiEmbeddingModel(
            ObjectMapper objectMapper,
            @Value("${smartpc.ai.gemini.api-key:}") String geminiApiKey,
            @Value("${smartpc.ai.gemini.base-url:https://generativelanguage.googleapis.com}") String baseUrl,
            @Value("${smartpc.ai.embedding.model:gemini-embedding-001}") String modelName,
            @Value("${smartpc.ai.embedding.dimensions:768}") int targetDimensions,
            @Value("${smartpc.ai.embedding.timeout-ms:10000}") long timeoutMs
    ) {
        this.objectMapper = objectMapper;
        this.geminiApiKey = geminiApiKey;
        this.baseUrl = baseUrl;
        this.modelName = modelName;
        this.targetDimensions = targetDimensions;
        this.timeout = Duration.ofMillis(Math.max(500, timeoutMs));
    }

    @PostConstruct
    void loadMissingKeyFromDotEnv() {
        if (isMissing(geminiApiKey)) {
            geminiApiKey = readFromDotEnv("GEMINI_API_KEY");
        }
    }

    public boolean isConfigured() {
        return !isMissing(geminiApiKey);
    }

    public String getModelName() {
        return modelName;
    }

    public int getTargetDimensions() {
        return targetDimensions;
    }

    @Override
    public int dimensions() {
        return targetDimensions;
    }

    @Override
    public EmbeddingResponse call(EmbeddingRequest request) {
        List<String> instructions = request.getInstructions();
        List<Embedding> embeddings = new ArrayList<>(instructions.size());
        for (int i = 0; i < instructions.size(); i++) {
            float[] vector = embedDocument(instructions.get(i));
            embeddings.add(new Embedding(vector, i));
        }
        return new EmbeddingResponse(embeddings);
    }

    @Override
    public float[] embed(Document document) {
        return embedDocument(document.getContent());
    }

    public float[] embedDocument(String text) {
        return requestEmbedding(text, TASK_DOCUMENT);
    }

    public float[] embedQuery(String text) {
        return requestEmbedding(text, TASK_QUERY);
    }

    private float[] requestEmbedding(String text, String taskType) {
        if (!isConfigured()) {
            throw new IllegalStateException("Chưa cấu hình GEMINI_API_KEY cho dịch vụ Embedding");
        }
        if (text == null || text.isBlank()) {
            throw new IllegalArgumentException("Nội dung cần tạo vector không được rỗng");
        }

        String url = baseUrl + "/v1beta/models/" + modelName + ":embedContent";
        Map<String, Object> payload = Map.of(
                "model", "models/" + modelName,
                "content", Map.of("parts", List.of(Map.of("text", text))),
                "taskType", taskType,
                "outputDimensionality", targetDimensions
        );

        String body;
        try {
            body = objectMapper.writeValueAsString(payload);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("Không tạo được JSON request cho Gemini Embedding", e);
        }

        HttpRequest request = HttpRequest.newBuilder(URI.create(url))
                .header("Content-Type", "application/json")
                .header("x-goog-api-key", geminiApiKey)
                .POST(HttpRequest.BodyPublishers.ofString(body, StandardCharsets.UTF_8))
                .build();

        CompletableFuture<HttpResponse<String>> pending = httpClient.sendAsync(
                request, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
        HttpResponse<String> response;
        try {
            response = pending.get(timeout.toMillis(), TimeUnit.MILLISECONDS);
        } catch (TimeoutException e) {
            pending.cancel(true);
            throw new RuntimeException("Gemini Embedding request timeout sau " + timeout.toMillis() + "ms", e);
        } catch (InterruptedException e) {
            pending.cancel(true);
            Thread.currentThread().interrupt();
            throw new IllegalStateException("Bị ngắt khi chờ Gemini Embedding", e);
        } catch (ExecutionException e) {
            throw new IllegalStateException("Lỗi mạng khi gọi Gemini Embedding: " + e.getCause(), e.getCause());
        }

        if (response.statusCode() != 200) {
            String errBody = response.body() == null ? "" : response.body().replaceAll("\\s+", " ").trim();
            if (errBody.length() > MAX_ERROR_LENGTH) {
                errBody = errBody.substring(0, MAX_ERROR_LENGTH);
            }
            throw new IllegalStateException("Gemini Embedding HTTP " + response.statusCode() + ": " + errBody);
        }

        try {
            JsonNode values = objectMapper.readTree(response.body()).path("embedding").path("values");
            if (!values.isArray() || values.size() != targetDimensions) {
                throw new IllegalStateException("Kích thước vector không hợp lệ: yêu cầu "
                        + targetDimensions + ", nhận " + (values.isArray() ? values.size() : 0));
            }
            float[] raw = new float[targetDimensions];
            for (int i = 0; i < targetDimensions; i++) {
                raw[i] = (float) values.get(i).asDouble();
            }
            return normalizeL2(raw);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("Phản hồi Gemini Embedding không phải JSON hợp lệ", e);
        }
    }

    static float[] normalizeL2(float[] raw) {
        double sumSq = 0.0;
        for (float v : raw) {
            sumSq += (double) v * (double) v;
        }
        double norm = Math.sqrt(sumSq);
        if (norm == 0.0 || !Double.isFinite(norm)) {
            return raw;
        }
        float[] normalized = new float[raw.length];
        for (int i = 0; i < raw.length; i++) {
            normalized[i] = (float) (raw[i] / norm);
        }
        return normalized;
    }

    private static boolean isMissing(String key) {
        return key == null || key.isBlank() || key.contains("dummy_key");
    }

    private static String readFromDotEnv(String name) {
        for (Path path : List.of(Path.of(".env"), Path.of("../.env"))) {
            if (!Files.exists(path)) {
                continue;
            }
            try {
                for (String line : Files.readAllLines(path)) {
                    String trimmed = line.trim();
                    if (trimmed.startsWith(name + "=")) {
                        String value = trimmed.substring(name.length() + 1).trim();
                        if (!value.isBlank()) {
                            log.info("Tự động nạp {} từ file: {}", name, path.toAbsolutePath());
                            return value;
                        }
                    }
                }
            } catch (IOException e) {
                log.warn("Không đọc được {}: {}", path.toAbsolutePath(), e.getMessage());
            }
        }
        return null;
    }
}
