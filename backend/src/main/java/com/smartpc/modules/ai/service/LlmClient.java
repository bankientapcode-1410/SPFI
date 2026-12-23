package com.smartpc.modules.ai.service;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.annotation.PostConstruct;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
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
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;

/**
 * Gọi HTTP tới các nhà cung cấp LLM (Gemini, DeepSeek) và đưa kết quả về một dạng chung (DD-UC1 §4.5).
 */
@Component
public class LlmClient {

    private static final Logger log = LoggerFactory.getLogger(LlmClient.class);

    private static final double TEMPERATURE = 0.7;
    private static final double TOP_P = 0.95;
    private static final int MAX_OUTPUT_TOKENS = 8192;
    private static final int MAX_ERROR_LENGTH = 1000;

    public enum Provider { GEMINI, DEEPSEEK }

    public record ModelOption(Provider provider, String model, Duration timeout) {}

    /** Một lượt hội thoại, {@code role} là "user" hoặc "assistant". */
    public record Turn(String role, String text) {}

    /** {@code complete = false} khi model dừng giữa chừng, ví dụ hết token đầu ra. */
    public record ModelReply(String text, boolean complete) {}

    public static class LlmCallException extends Exception {
        private final int status;

        /** @param status mã HTTP, hoặc 0 khi timeout / lỗi mạng */
        public LlmCallException(int status, String message) {
            super(message);
            this.status = status;
        }

        public int getStatus() {
            return status;
        }
    }

    private final ObjectMapper objectMapper;
    private final String geminiBaseUrl;
    private final String deepSeekBaseUrl;
    private String geminiApiKey;
    private String deepSeekApiKey;

    private final HttpClient httpClient = HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(5))
            .build();

    public LlmClient(
            ObjectMapper objectMapper,
            @Value("${smartpc.ai.gemini.api-key:}") String geminiApiKey,
            @Value("${smartpc.ai.gemini.base-url:https://generativelanguage.googleapis.com}") String geminiBaseUrl,
            @Value("${smartpc.ai.deepseek.api-key:}") String deepSeekApiKey,
            @Value("${smartpc.ai.deepseek.base-url:https://api.deepseek.com}") String deepSeekBaseUrl
    ) {
        this.objectMapper = objectMapper;
        this.geminiApiKey = geminiApiKey;
        this.geminiBaseUrl = geminiBaseUrl;
        this.deepSeekApiKey = deepSeekApiKey;
        this.deepSeekBaseUrl = deepSeekBaseUrl;
    }

    @PostConstruct
    void loadMissingKeysFromDotEnv() {
        if (isMissing(geminiApiKey)) {
            geminiApiKey = readFromDotEnv("GEMINI_API_KEY");
        }
        if (isMissing(deepSeekApiKey)) {
            deepSeekApiKey = readFromDotEnv("DEEPSEEK_API_KEY");
        }
    }

    public boolean isConfigured(Provider provider) {
        return !isMissing(provider == Provider.GEMINI ? geminiApiKey : deepSeekApiKey);
    }

    /**
     * Gọi một model. {@code timeout} tính cho cả lần gọi, kể cả khi server vẫn gửi dữ liệu giữ kết nối.
     */
    public ModelReply call(ModelOption option, String system, List<Turn> turns, Duration timeout)
            throws LlmCallException {
        HttpRequest request = option.provider() == Provider.GEMINI
                ? geminiRequest(option.model(), system, turns)
                : deepSeekRequest(option.model(), system, turns);

        CompletableFuture<HttpResponse<String>> pending = httpClient.sendAsync(
                request, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
        HttpResponse<String> response;
        try {
            response = pending.get(timeout.toMillis(), TimeUnit.MILLISECONDS);
        } catch (TimeoutException e) {
            pending.cancel(true);
            throw new LlmCallException(0, "không trả lời sau " + timeout.toMillis() + "ms");
        } catch (InterruptedException e) {
            pending.cancel(true);
            Thread.currentThread().interrupt();
            throw new LlmCallException(0, "bị ngắt khi đang chờ");
        } catch (ExecutionException e) {
            throw new LlmCallException(0, "lỗi mạng: " + e.getCause());
        }

        if (response.statusCode() != 200) {
            String body = response.body().replaceAll("\\s+", " ").trim();
            throw new LlmCallException(response.statusCode(),
                    body.length() > MAX_ERROR_LENGTH ? body.substring(0, MAX_ERROR_LENGTH) : body);
        }

        try {
            JsonNode root = objectMapper.readTree(response.body());
            return option.provider() == Provider.GEMINI ? parseGemini(root) : parseDeepSeek(root);
        } catch (JsonProcessingException e) {
            throw new LlmCallException(0, "phản hồi không phải JSON hợp lệ");
        }
    }

    private HttpRequest geminiRequest(String model, String system, List<Turn> turns) throws LlmCallException {
        List<Map<String, Object>> contents = new ArrayList<>();
        for (Turn turn : turns) {
            contents.add(Map.of(
                    "role", "assistant".equals(turn.role()) ? "model" : "user",
                    "parts", List.of(Map.of("text", turn.text()))));
        }
        Map<String, Object> payload = Map.of(
                "systemInstruction", Map.of("parts", List.of(Map.of("text", system))),
                "contents", contents,
                "generationConfig", Map.of(
                        "temperature", TEMPERATURE,
                        "topK", 40,
                        "topP", TOP_P,
                        "maxOutputTokens", MAX_OUTPUT_TOKENS,
                        "thinkingConfig", Map.of("thinkingLevel", "low")));
        return jsonPost(geminiBaseUrl + "/v1beta/models/" + model + ":generateContent", payload)
                .header("x-goog-api-key", geminiApiKey)
                .build();
    }

    private HttpRequest deepSeekRequest(String model, String system, List<Turn> turns) throws LlmCallException {
        List<Map<String, String>> messages = new ArrayList<>();
        messages.add(Map.of("role", "system", "content", system));
        for (Turn turn : turns) {
            messages.add(Map.of("role", turn.role(), "content", turn.text()));
        }
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("model", model);
        payload.put("messages", messages);
        payload.put("temperature", TEMPERATURE);
        payload.put("top_p", TOP_P);
        payload.put("max_tokens", MAX_OUTPUT_TOKENS);
        payload.put("thinking", Map.of("type", "disabled"));
        return jsonPost(deepSeekBaseUrl + "/chat/completions", payload)
                .header("Authorization", "Bearer " + deepSeekApiKey)
                .build();
    }

    private HttpRequest.Builder jsonPost(String url, Map<String, Object> payload) throws LlmCallException {
        try {
            return HttpRequest.newBuilder(URI.create(url))
                    .header("Content-Type", "application/json")
                    .POST(HttpRequest.BodyPublishers.ofString(objectMapper.writeValueAsString(payload)));
        } catch (JsonProcessingException e) {
            throw new LlmCallException(0, "không tạo được nội dung yêu cầu");
        }
    }

    private static ModelReply parseGemini(JsonNode root) {
        JsonNode candidate = root.path("candidates").path(0);
        StringBuilder text = new StringBuilder();
        for (JsonNode part : candidate.path("content").path("parts")) {
            if (!part.path("thought").asBoolean(false)) {
                text.append(part.path("text").asText(""));
            }
        }
        return new ModelReply(text.toString().trim(), "STOP".equals(candidate.path("finishReason").asText()));
    }

    private static ModelReply parseDeepSeek(JsonNode root) {
        JsonNode choice = root.path("choices").path(0);
        return new ModelReply(
                choice.path("message").path("content").asText("").trim(),
                "stop".equals(choice.path("finish_reason").asText()));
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
