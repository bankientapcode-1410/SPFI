package com.smartpc.modules.ai.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.smartpc.modules.ai.dto.ChatMessage;
import com.smartpc.modules.ai.dto.ChatRequest;
import com.smartpc.modules.ai.dto.ChatResponse;
import com.smartpc.modules.ai.service.LlmClient.ModelOption;
import com.smartpc.modules.ai.service.LlmClient.Provider;
import com.smartpc.modules.pcbuilder.dto.response.PCBuilderEvaluateResponse;
import com.smartpc.modules.pcbuilder.service.PCBuilderEvaluationService;
import com.smartpc.modules.product.entity.Category;
import com.smartpc.modules.product.entity.Product;
import com.smartpc.modules.product.repository.ProductRepository;
import com.smartpc.modules.ruleengine.dto.CompatibilityResult;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Collections;
import java.util.Deque;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.Executors;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyCollection;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class GeminiChatServiceModelChainTest {

    private static final String FIRST = "gemini-first";
    private static final String SECOND = "gemini-second";
    private static final String DEEPSEEK = "deepseek-flash";

    private static final List<Product> CATALOG = List.of(
            product("cpu-f", "CPU", "Ryzen 5 7500F", 3_990_000, Map.of("integrated_graphics", false)),
            product("cpu-igpu", "CPU", "Ryzen 5 7600", 5_190_000, Map.of("integrated_graphics", true)),
            product("main", "MOTHERBOARD", "ASRock B650M-HDV", 3_190_000, Map.of()),
            product("ram", "RAM", "Kingston 32GB DDR5", 2_890_000, Map.of()),
            product("ssd", "SSD_M2", "Kingston NV2 500GB", 1_090_000, Map.of()),
            product("psu", "PSU", "Corsair CV650", 1_450_000, Map.of()),
            product("case", "CASE", "Montech AIR 100", 1_190_000, Map.of()),
            product("gpu", "GPU", "ASUS Dual RTX 4060", 7_990_000, Map.of()));

    private final ObjectMapper objectMapper = new ObjectMapper();
    private final Map<String, Deque<Reply>> replies = new HashMap<>();
    private final List<String> calledModels = Collections.synchronizedList(new ArrayList<>());
    private final List<JsonNode> requestBodies = Collections.synchronizedList(new ArrayList<>());

    private HttpServer server;
    private GeminiChatService service;

    private record Reply(int status, String body, long delayMs) {}

    @BeforeEach
    void setUp() throws Exception {
        server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.setExecutor(Executors.newVirtualThreadPerTaskExecutor());
        server.createContext("/", exchange -> {
            JsonNode body = objectMapper.readTree(exchange.getRequestBody());
            String path = exchange.getRequestURI().getPath();
            String model = body.has("model")
                    ? body.get("model").asText()
                    : path.substring(path.lastIndexOf('/') + 1, path.indexOf(':'));
            calledModels.add(model);
            requestBodies.add(body);
            Reply reply = replies.getOrDefault(model, new ArrayDeque<>()).pollFirst();
            if (reply == null) {
                reply = new Reply(500, "{}", 0);
            }
            try {
                Thread.sleep(reply.delayMs());
                byte[] bytes = reply.body().getBytes(StandardCharsets.UTF_8);
                exchange.sendResponseHeaders(reply.status(), bytes.length);
                exchange.getResponseBody().write(bytes);
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
            } finally {
                exchange.close();
            }
        });
        server.start();
        service = newService(Duration.ofSeconds(25), Duration.ofSeconds(5));
    }

    @AfterEach
    void tearDown() {
        server.stop(0);
    }

    @Test
    @DisplayName("TC-CHAT-06: Model đầu bị cắt vì hết token thì dùng model kế tiếp")
    void truncatedReplyMovesToNextModel() {
        enqueue(FIRST, gemini("Câu trả lời bị c", "MAX_TOKENS"));
        enqueue(SECOND, gemini("Câu trả lời đầy đủ.", "STOP"));

        ChatResponse response = ask("RAM DDR4 và DDR5 khác nhau thế nào?");

        assertThat(response.getReply()).isEqualTo("Câu trả lời đầy đủ.");
        assertThat(response.isTruncated()).isFalse();
        assertThat(response.isFallback()).isFalse();
    }

    @Test
    @DisplayName("TC-CHAT-07: Mọi model đều bị cắt thì trả bản dài nhất và báo bị ngắt")
    void allTruncatedReturnsLongestPartial() {
        enqueue(FIRST, gemini("Bản dài nhất trong ba bản", "MAX_TOKENS"));
        enqueue(SECOND, gemini("Ngắn", "MAX_TOKENS"));
        enqueue(DEEPSEEK, deepSeek("Cũng ngắn", "length"));

        ChatResponse response = ask("Giải thích TDP");

        assertThat(response.getReply()).isEqualTo("Bản dài nhất trong ba bản");
        assertThat(response.isTruncated()).isTrue();
    }

    @Test
    @DisplayName("TC-CHAT-08: Model vừa lỗi 503/429 không bị gọi lại ở câu hỏi kế tiếp")
    void failingModelsCoolDown() {
        enqueue(FIRST, new Reply(503, "{}", 0));
        enqueue(SECOND, new Reply(429, "{}", 0));
        enqueue(DEEPSEEK, deepSeek("Một", "stop"), deepSeek("Hai", "stop"));

        ask("Câu hỏi một");
        ChatResponse second = ask("Câu hỏi hai");

        assertThat(second.getReply()).isEqualTo("Hai");
        assertThat(calledModels).containsExactly(FIRST, SECOND, DEEPSEEK, DEEPSEEK);
    }

    @Test
    @DisplayName("TC-CHAT-09: Mọi model treo thì vẫn trả lời trong giới hạn tổng")
    void hangingModelsRespectTotalLimit() {
        service = newService(Duration.ofMillis(900), Duration.ofMillis(400));
        for (String model : List.of(FIRST, SECOND, DEEPSEEK)) {
            enqueue(model, new Reply(200, "{}", 5_000));
        }

        long startedAt = System.nanoTime();
        ChatResponse response = ask("Tư vấn màn hình");
        long elapsedMs = (System.nanoTime() - startedAt) / 1_000_000;

        assertThat(response.isFallback()).isTrue();
        assertThat(elapsedMs).isBetween(850L, 2_000L);
    }

    @Test
    @DisplayName("TC-CHAT-10a: Cấu hình vượt ngân sách và được AI sửa đúng ở lần hai")
    void invalidBuildIsCorrectedOnce() {
        enqueue(FIRST,
                gemini(build("cpu-f", "main", "ram", "ssd", "psu", "case", "gpu"), "STOP"),
                gemini(build("cpu-igpu", "main", "ram", "ssd", "psu", "case"), "STOP"));

        ChatResponse response = ask("build pc tầm 15 triệu");

        assertThat(response.getWarnings()).isEmpty();
        assertThat(response.isBuildVerified()).isTrue();
        assertThat(response.getRecommendedProductIds()).startsWith("cpu-igpu").doesNotContain("gpu");
        assertThat(calledModels).hasSize(2);
        assertThat(requestBodies.get(1).toString()).contains("21.790.000đ vượt ngân sách 15.000.000đ");
    }

    @Test
    @DisplayName("TC-CHAT-10b: AI vẫn sai sau khi sửa thì trả kèm cảnh báo, không gọi thêm")
    void stillInvalidBuildReturnsWarnings() {
        String withoutDisplay = build("cpu-f", "main", "ram", "ssd", "psu", "case");
        enqueue(FIRST, gemini(withoutDisplay, "STOP"), gemini(withoutDisplay, "STOP"));

        ChatResponse response = ask("build pc tầm 15 triệu");

        assertThat(response.getWarnings()).singleElement().asString().contains("không có đồ họa tích hợp");
        assertThat(response.isBuildVerified()).isFalse();
        assertThat(calledModels).hasSize(2);
    }

    @Test
    @DisplayName("TC-CHAT-11: Câu hỏi giống nhau dùng cache; câu có lịch sử thì không")
    void repeatedQuestionUsesCache() {
        enqueue(FIRST, gemini("Lần một", "STOP"), gemini("Lần hai", "STOP"));

        ask("TDP là gì?");
        assertThat(ask("  tdp LÀ gì? ").getReply()).isEqualTo("Lần một");
        assertThat(calledModels).hasSize(1);

        ChatResponse withHistory = service.sendMessage(new ChatRequest("TDP là gì?",
                List.of(new ChatMessage("user", "Chào"), new ChatMessage("assistant", "Chào bạn"))));
        assertThat(withHistory.getReply()).isEqualTo("Lần hai");
        assertThat(requestBodies.get(1).path("contents")).hasSize(3);
    }

    @Test
    @DisplayName("TC-CHAT-12: Bỏ phần suy nghĩ và khối JSON khỏi câu trả lời, chỉ giữ mã có trong DB")
    void stripsThoughtsAndJsonBlock() {
        String json = "```json\n{ \"recommended_product_ids\": [\"gpu\", \"khong-ton-tai\"] }\n```";
        enqueue(FIRST, new Reply(200, """
                {"candidates":[{"finishReason":"STOP","content":{"parts":[
                  {"text":"nháp nội bộ","thought":true},{"text":%s}]}}]}
                """.formatted(quote("Chọn card này [ID: gpu].\n\n" + json)), 0));

        ChatResponse response = ask("card dưới 8 triệu");

        assertThat(response.getReply()).isEqualTo("Chọn card này.");
        assertThat(response.getRecommendedProductIds()).containsExactly("gpu");
        assertThat(response.isBuildVerified()).isFalse();
    }

    @Test
    @DisplayName("TC-CHAT-12b: Thiếu khối JSON thì nhận diện sản phẩm theo tên")
    void findsProductsByNameWithoutJson() {
        enqueue(FIRST, gemini("Bạn nên chọn ASUS Dual RTX 4060.", "STOP"));

        assertThat(ask("card nào tốt?").getRecommendedProductIds()).containsExactly("gpu");
    }

    @Test
    @DisplayName("TC-CHAT-17: Gemini nghẽn thì DeepSeek trả lời, có tắt thinking")
    void deepSeekAnswersWhenGeminiIsDown() {
        enqueue(FIRST, new Reply(503, "{}", 0));
        enqueue(SECOND, new Reply(503, "{}", 0));
        enqueue(DEEPSEEK, deepSeek("Trả lời từ DeepSeek", "stop"));

        ChatResponse response = ask("SSD NVMe là gì?");

        assertThat(response.getReply()).isEqualTo("Trả lời từ DeepSeek");
        assertThat(response.isFallback()).isFalse();
        JsonNode request = requestBodies.getLast();
        assertThat(request.path("thinking").path("type").asText()).isEqualTo("disabled");
        assertThat(request.path("messages").path(0).path("role").asText()).isEqualTo("system");
    }

    @Test
    @DisplayName("TC-CHAT-18: DeepSeek hết số dư (402) thì sang model kế tiếp và tạm nghỉ")
    void deepSeekWithoutBalanceIsSkipped() {
        service = new GeminiChatService(client(), validator(), new BuildFeasibilityCalculator(), repository(), List.of(
                new ModelOption(Provider.DEEPSEEK, DEEPSEEK, Duration.ofSeconds(5)),
                new ModelOption(Provider.GEMINI, FIRST, Duration.ofSeconds(5))), Duration.ofSeconds(25));
        enqueue(DEEPSEEK, new Reply(402, "{\"error\":{\"message\":\"Insufficient Balance\"}}", 0));
        enqueue(FIRST, gemini("Một", "STOP"), gemini("Hai", "STOP"));

        assertThat(ask("Câu hỏi một").getReply()).isEqualTo("Một");
        assertThat(ask("Câu hỏi hai").getReply()).isEqualTo("Hai");
        assertThat(calledModels).containsExactly(DEEPSEEK, FIRST, FIRST);
    }

    @Test
    @DisplayName("TC-CHAT-19: Prompt ghi rõ ngân sách không đủ cho card rời")
    void promptStatesBudgetFeasibility() {
        enqueue(FIRST, gemini("Một", "STOP"), gemini("Hai", "STOP"), gemini("Ba", "STOP"));

        ask("build pc tầm 15 triệu");
        ask("build pc 25 triệu");
        ask("build pc 8 triệu");

        // Rẻ nhất có card: 7500F + main + RAM + SSD + nguồn + case + card = 21.790.000đ; dùng iGPU: 7600 = 15.000.000đ.
        assertThat(systemPrompt(0)).contains("card màn hình rời: 21.790.000đ", "đồ họa tích hợp: 15.000.000đ",
                "KHÔNG đủ cho card màn hình rời", "từ khoảng 21.790.000đ");
        assertThat(systemPrompt(1)).contains("Đủ cho cấu hình có card màn hình rời.");
        assertThat(systemPrompt(2)).contains("KHÔNG đủ cho bất kỳ bộ PC đầy đủ nào");
    }

    @Test
    @DisplayName("TC-CHAT-20: Ngân sách thấp hơn mọi bộ PC thì không gọi AI sửa, chỉ cảnh báo")
    void unreachableBudgetIsNotRetried() {
        enqueue(FIRST, gemini(build("cpu-igpu", "main", "ram", "ssd", "psu", "case"), "STOP"));

        ChatResponse response = ask("build pc 8 triệu");

        assertThat(response.getWarnings()).singleElement().asString().contains("vượt ngân sách 8.000.000đ");
        assertThat(calledModels).hasSize(1);
    }

    private String systemPrompt(int request) {
        return requestBodies.get(request).path("systemInstruction").path("parts").path(0).path("text").asText();
    }

    private ChatResponse ask(String message) {
        return service.sendMessage(new ChatRequest(message, List.of()));
    }

    private void enqueue(String model, Reply... modelReplies) {
        replies.computeIfAbsent(model, key -> new ArrayDeque<>()).addAll(List.of(modelReplies));
    }

    private GeminiChatService newService(Duration totalLimit, Duration modelTimeout) {
        return new GeminiChatService(client(), validator(), new BuildFeasibilityCalculator(), repository(), List.of(
                new ModelOption(Provider.GEMINI, FIRST, modelTimeout),
                new ModelOption(Provider.GEMINI, SECOND, modelTimeout),
                new ModelOption(Provider.DEEPSEEK, DEEPSEEK, modelTimeout)), totalLimit);
    }

    private LlmClient client() {
        String baseUrl = "http://127.0.0.1:" + server.getAddress().getPort();
        return new LlmClient(objectMapper, "test-key", baseUrl, "test-key", baseUrl);
    }

    private static BuildAdviceValidator validator() {
        PCBuilderEvaluationService evaluationService = mock(PCBuilderEvaluationService.class);
        when(evaluationService.evaluateFetchedProducts(any(), any(), any())).thenReturn(
                PCBuilderEvaluateResponse.builder().compatibility(new CompatibilityResult()).build());
        return new BuildAdviceValidator(evaluationService);
    }

    private static ProductRepository repository() {
        ProductRepository repository = mock(ProductRepository.class);
        when(repository.findByIsActiveTrueAndDeletedAtIsNull()).thenReturn(CATALOG);
        when(repository.findAllActiveWithCategoryByIds(anyCollection())).thenAnswer(invocation -> {
            Collection<String> ids = invocation.getArgument(0);
            return CATALOG.stream().filter(product -> ids.contains(product.getProductId())).toList();
        });
        return repository;
    }

    private Reply gemini(String text, String finishReason) {
        return new Reply(200, "{\"candidates\":[{\"finishReason\":\"%s\",\"content\":{\"parts\":[{\"text\":%s}]}}]}"
                .formatted(finishReason, quote(text)), 0);
    }

    private Reply deepSeek(String text, String finishReason) {
        return new Reply(200, "\n\n{\"choices\":[{\"finish_reason\":\"%s\",\"message\":{\"content\":%s}}]}"
                .formatted(finishReason, quote(text)), 0);
    }

    private static String build(String... ids) {
        return "Cấu hình đề xuất.\n```json\n{\"recommended_product_ids\": [\""
                + String.join("\", \"", ids) + "\"]}\n```";
    }

    private String quote(String text) {
        return objectMapper.valueToTree(text).toString();
    }

    private static Product product(String id, String categoryCode, String name, int price, Map<String, Object> specs) {
        return Product.builder()
                .productId(id)
                .name(name)
                .brand("TEST")
                .price(price)
                .stockQuantity(10)
                .specs(new HashMap<>(specs))
                .category(Category.builder().categoryCode(categoryCode).categoryName(categoryCode).build())
                .build();
    }
}
