package com.smartpc.modules.pcbuilder.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.github.benmanes.caffeine.cache.Cache;
import com.github.benmanes.caffeine.cache.Caffeine;
import com.smartpc.modules.ai.service.LlmClient;
import com.smartpc.modules.ai.service.LlmClient.LlmCallException;
import com.smartpc.modules.ai.service.LlmClient.ModelOption;
import com.smartpc.modules.ai.service.LlmClient.ModelReply;
import com.smartpc.modules.ai.service.LlmClient.Provider;
import com.smartpc.modules.ai.service.LlmClient.Turn;
import com.smartpc.modules.pcbuilder.dto.request.BuildItemInput;
import com.smartpc.modules.pcbuilder.dto.request.UpgradeSuggestionRequest;
import com.smartpc.modules.pcbuilder.dto.response.BottleneckAnalysisDTO;
import com.smartpc.modules.pcbuilder.dto.response.UpgradeActionItemDTO;
import com.smartpc.modules.pcbuilder.dto.response.UpgradeOptionDTO;
import com.smartpc.modules.pcbuilder.model.UpgradeGoal;
import com.smartpc.modules.pcbuilder.model.UpgradeOutcomeStatus;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;

import java.time.Duration;
import java.time.Instant;
import java.util.*;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

/**
 * Sinh lời giải thích tiếng Việt chuyên sâu từ AI cho kết quả phân tích điểm nghẽn
 * và các phương án nâng cấp ĐÃ được Rule Engine xác thực (UC3 / WBS 7.5.8).
 * Chỉ phụ thuộc LlmClient để tránh vòng phụ thuộc với GeminiChatService / BuildAdviceValidator.
 */
@Slf4j
@Component
public class UpgradeAdviceAiNarrator {

    private static final List<ModelOption> MODEL_CHAIN = List.of(
            new ModelOption(Provider.GEMINI, "gemini-3.5-flash-lite", Duration.ofSeconds(5)),
            new ModelOption(Provider.GEMINI, "gemini-3.1-flash-lite", Duration.ofSeconds(5)),
            new ModelOption(Provider.DEEPSEEK, "deepseek-flash", Duration.ofSeconds(6))
    );

    private static final Duration TOTAL_TIME_LIMIT = Duration.ofSeconds(12);
    private static final Pattern JSON_FENCE = Pattern.compile("```(?:json)?\\s*(\\{[\\s\\S]*?})\\s*```", Pattern.CASE_INSENSITIVE);

    private static final String SYSTEM_PROMPT = """
            Bạn là chuyên gia tư vấn nâng cấp phần cứng của SmartPC.
            Mọi phương án nâng cấp đưa vào đã được Rule Engine kiểm chứng tương thích và tồn kho.
            NHIỆM VỤ: Chỉ giải thích bằng tiếng Việt ngắn gọn, dễ hiểu, DỰA TRÊN ĐÚNG DỮ LIỆU ĐÃ CUNG CẤP.
            TUYỆT ĐỐI không tự bịa mã sản phẩm, không thay đổi giá tiền, không đề xuất linh kiện ngoài danh sách.
            BẮT BUỘC trả về DUY NHẤT 1 đối tượng JSON hợp lệ theo mẫu:
            {
              "summary": "2-3 câu tóm tắt chẩn đoán điểm nghẽn và hướng tối ưu theo mục tiêu",
              "option_explanations": {
                "OPT-1": "1-2 câu giải thích lý do nên chọn phương án OPT-1"
              },
              "guidance": "1-2 câu lời khuyên thực tế (đặc biệt khi ngân sách thấp, cấu hình cân bằng hoặc nền tảng cũ)"
            }
            """;

    public record NarrationResult(
            String summary,
            Map<String, String> optionExplanations,
            String guidance,
            boolean aiFallback
    ) {
    }

    private final LlmClient llmClient;
    private final ObjectMapper objectMapper;
    private final Cache<String, NarrationResult> narrationCache = Caffeine.newBuilder()
            .expireAfterWrite(Duration.ofMinutes(5))
            .maximumSize(200)
            .build();

    public UpgradeAdviceAiNarrator(LlmClient llmClient, ObjectMapper objectMapper) {
        this.llmClient = llmClient;
        this.objectMapper = objectMapper;
    }

    public NarrationResult narrate(
            BottleneckAnalysisDTO analysis,
            List<UpgradeOptionDTO> options,
            UpgradeSuggestionRequest request,
            UpgradeOutcomeStatus outcomeStatus,
            Long minimumRecommendedBudgetVnd
    ) {
        NarrationResult fallback = buildDeterministicFallback(analysis, options, request, outcomeStatus, minimumRecommendedBudgetVnd);

        boolean anyConfigured = MODEL_CHAIN.stream().anyMatch(m -> llmClient.isConfigured(m.provider()));
        if (!anyConfigured) {
            return fallback;
        }

        String cacheKey = buildCacheKey(request, options, outcomeStatus);
        NarrationResult cached = narrationCache.getIfPresent(cacheKey);
        if (cached != null) {
            return cached;
        }

        String userPrompt = buildPrompt(analysis, options, request, outcomeStatus, minimumRecommendedBudgetVnd);
        Instant deadline = Instant.now().plus(TOTAL_TIME_LIMIT);

        for (ModelOption option : MODEL_CHAIN) {
            if (!llmClient.isConfigured(option.provider())) {
                continue;
            }
            Duration remaining = Duration.between(Instant.now(), deadline);
            if (remaining.toMillis() < 500) {
                break;
            }
            Duration callTimeout = option.timeout().compareTo(remaining) < 0 ? option.timeout() : remaining;
            try {
                ModelReply reply = llmClient.call(
                        option,
                        SYSTEM_PROMPT,
                        List.of(new Turn("user", userPrompt)),
                        callTimeout
                );
                if (reply == null || reply.text() == null || reply.text().isBlank()) {
                    continue;
                }
                NarrationResult parsed = parseAiResponse(reply.text(), fallback);
                if (parsed != null) {
                    narrationCache.put(cacheKey, parsed);
                    return parsed;
                }
            } catch (LlmCallException e) {
                log.warn("[UC3] Lỗi gọi model {} ({}): HTTP {} - {}",
                        option.provider(), option.model(), e.getStatus(), e.getMessage());
            } catch (Exception e) {
                log.warn("[UC3] Lỗi không mong đợi khi sinh giải thích AI từ {}: {}", option.model(), e.getMessage());
            }
        }

        return fallback;
    }

    private NarrationResult parseAiResponse(String rawText, NarrationResult fallback) {
        try {
            String jsonText = extractJsonObject(rawText);
            if (jsonText == null) {
                return null;
            }
            JsonNode root = objectMapper.readTree(jsonText);
            String summary = root.path("summary").asText("").trim();
            if (summary.isEmpty()) {
                return null;
            }

            Map<String, String> explanations = new LinkedHashMap<>(fallback.optionExplanations());
            JsonNode expNode = root.path("option_explanations");
            if (expNode.isObject()) {
                expNode.fields().forEachRemaining(entry -> {
                    String value = entry.getValue().asText("").trim();
                    if (!value.isEmpty()) {
                        explanations.put(entry.getKey(), value);
                    }
                });
            }

            String guidance = root.path("guidance").asText("").trim();
            return new NarrationResult(
                    summary,
                    explanations,
                    guidance.isEmpty() ? fallback.guidance() : guidance,
                    false
            );
        } catch (Exception e) {
            log.warn("[UC3] Không parse được JSON giải thích từ AI: {}", e.getMessage());
            return null;
        }
    }

    private String extractJsonObject(String raw) {
        Matcher fenced = JSON_FENCE.matcher(raw);
        if (fenced.find()) {
            return fenced.group(1).trim();
        }
        int start = raw.indexOf('{');
        int end = raw.lastIndexOf('}');
        if (start >= 0 && end > start) {
            return raw.substring(start, end + 1).trim();
        }
        return null;
    }

    private String buildPrompt(
            BottleneckAnalysisDTO analysis,
            List<UpgradeOptionDTO> options,
            UpgradeSuggestionRequest request,
            UpgradeOutcomeStatus outcomeStatus,
            Long minimumRecommendedBudgetVnd
    ) {
        UpgradeGoal goal = UpgradeGoal.fromNullable(request.getGoal());
        String note = sanitizeNote(request.getGoalNote());
        StringBuilder sb = new StringBuilder();
        sb.append("Mục tiêu: ").append(goal.displayLabel()).append('\n');
        sb.append("Ngân sách nâng cấp: ").append(formatVnd(request.getBudgetVnd())).append('\n');
        if (!note.isEmpty()) {
            sb.append("Ghi chú nhu cầu: ").append(note).append('\n');
        }
        sb.append("Trạng thái kết quả: ").append(outcomeStatus.name()).append('\n');
        sb.append("Chẩn đoán kỹ thuật: ").append(analysis.getHeadline())
                .append(" | Loại nghẽn: ").append(analysis.getBottleneckType())
                .append(" | Mức nghẽn ước tính: ").append(analysis.getBottleneckPercent()).append("%")
                .append(" | Điểm cân bằng: ").append(analysis.getBalanceIndex()).append("/100")
                .append(" | Tiềm năng nâng cấp: ").append(analysis.getUpgradePotentialScore()).append("/100\n");

        if (minimumRecommendedBudgetVnd != null && minimumRecommendedBudgetVnd > 0) {
            sb.append("Ngân sách tối thiểu khuyến nghị: ").append(formatVnd(minimumRecommendedBudgetVnd)).append('\n');
        }

        if (options != null && !options.isEmpty()) {
            sb.append("Các phương án ĐÃ được Rule Engine xác thực:\n");
            for (UpgradeOptionDTO opt : options) {
                String parts = opt.getActions().stream()
                        .map(a -> a.getActionType() + " " + a.getSlotCode() + ": "
                                + (a.getRecommendedProduct() != null ? a.getRecommendedProduct().getName() : ""))
                        .collect(Collectors.joining(" + "));
                sb.append("- ").append(opt.getOptionId())
                        .append(" | ").append(opt.getTitle())
                        .append(" | Tổng phí: ").append(formatVnd(opt.getTotalUpgradeCostVnd()))
                        .append(" | Cân bằng: ").append(opt.getBeforeMetrics() != null ? opt.getBeforeMetrics().getBalanceIndex() : null)
                        .append(" -> ").append(opt.getAfterMetrics() != null ? opt.getAfterMetrics().getBalanceIndex() : null)
                        .append(" | Linh kiện: ").append(parts)
                        .append('\n');
            }
        }
        return sb.toString();
    }

    NarrationResult buildDeterministicFallback(
            BottleneckAnalysisDTO analysis,
            List<UpgradeOptionDTO> options,
            UpgradeSuggestionRequest request,
            UpgradeOutcomeStatus outcomeStatus,
            Long minimumRecommendedBudgetVnd
    ) {
        UpgradeGoal goal = UpgradeGoal.fromNullable(request.getGoal());
        String summary = switch (outcomeStatus) {
            case UPGRADE_AVAILABLE -> String.format(
                    "%s (mức ước tính %.0f%%). Với ngân sách %s cho nhu cầu %s, hệ thống đã kiểm chứng %d phương án tương thích qua Rule Engine.",
                    analysis.getHeadline(),
                    analysis.getBottleneckPercent() != null ? analysis.getBottleneckPercent() : 0.0,
                    formatVnd(request.getBudgetVnd()),
                    goal.displayLabel(),
                    options != null ? options.size() : 0
            );
            case BUDGET_TOO_LOW -> String.format(
                    "%s. Tuy nhiên ngân sách hiện tại (%s) chưa đủ để tạo bước nâng cấp rõ rệt và an toàn về tương thích phần cứng.",
                    analysis.getHeadline(),
                    formatVnd(request.getBudgetVnd())
            );
            case PLATFORM_END_OF_LIFE -> String.format(
                    "%s. Nền tảng hiện tại không còn linh kiện nâng cấp lẻ tương thích trong kho (hoặc combo đổi nền tảng vượt ngân sách %s).",
                    analysis.getHeadline(),
                    formatVnd(request.getBudgetVnd())
            );
            case ALREADY_BALANCED -> String.format(
                    "Cấu hình hiện tại đang cân bằng tốt cho mục tiêu %s (chỉ số cân bằng %s/100, tiềm năng nâng cấp %d/100).",
                    goal.displayLabel(),
                    analysis.getBalanceIndex() != null ? analysis.getBalanceIndex() : "—",
                    analysis.getUpgradePotentialScore() != null ? analysis.getUpgradePotentialScore() : 0
            );
        };

        Map<String, String> explanations = new LinkedHashMap<>();
        if (options != null) {
            for (UpgradeOptionDTO opt : options) {
                explanations.put(opt.getOptionId(), buildOptionFallbackExplanation(opt));
            }
        }

        String guidance = switch (outcomeStatus) {
            case BUDGET_TOO_LOW -> minimumRecommendedBudgetVnd != null && minimumRecommendedBudgetVnd > 0
                    ? "Bạn nên tích lũy thêm để đạt mức tối thiểu khoảng " + formatVnd(minimumRecommendedBudgetVnd)
                    + " nhằm có phương án nâng cấp tương thích và đáng tiền nhất."
                    : "Hãy tăng thêm ngân sách hoặc ưu tiên nâng cấp từng hạng mục như RAM / SSD trước.";
            case PLATFORM_END_OF_LIFE -> minimumRecommendedBudgetVnd != null && minimumRecommendedBudgetVnd > 0
                    ? "Combo đổi nền tảng (CPU + Mainboard + phụ kiện cần thiết) hiện cần tối thiểu khoảng "
                    + formatVnd(minimumRecommendedBudgetVnd) + ". Bạn có thể cân nhắc xây dựng dàn PC mới hoàn toàn."
                    : "Nền tảng đã chạm giới hạn nâng cấp lẻ — khuyến nghị bắt đầu cấu hình mới trên socket DDR5 đời mới.";
            case ALREADY_BALANCED -> "Chưa cần nâng cấp gấp. Bạn có thể cân nhắc mở rộng dung lượng lưu trữ hoặc phụ kiện ngoại vi nếu cần thêm tiện ích.";
            case UPGRADE_AVAILABLE -> "Ưu tiên phương án #1 để tháo gỡ điểm nghẽn chính; toàn bộ combo đã được kiểm tra công suất nguồn và kích thước lắp đặt.";
        };

        return new NarrationResult(summary, explanations, guidance, true);
    }

    private String buildOptionFallbackExplanation(UpgradeOptionDTO opt) {
        String actionSummary = opt.getActions().stream()
                .map(UpgradeActionItemDTO::getReasonTag)
                .filter(Objects::nonNull)
                .distinct()
                .collect(Collectors.joining(", "));
        String balanceDelta = "";
        if (opt.getBeforeMetrics() != null && opt.getAfterMetrics() != null
                && opt.getBeforeMetrics().getBalanceIndex() != null
                && opt.getAfterMetrics().getBalanceIndex() != null) {
            balanceDelta = " Chỉ số cân bằng chuyển từ "
                    + opt.getBeforeMetrics().getBalanceIndex()
                    + " lên " + opt.getAfterMetrics().getBalanceIndex() + "/100.";
        }
        String comboNote = opt.isCombo() ? " Đã tự động đồng bộ linh kiện phụ trợ để tương thích hoàn toàn." : "";
        return (actionSummary.isEmpty() ? "Nâng cấp hiệu năng tối ưu trong tầm ngân sách." : actionSummary + ".")
                + balanceDelta + comboNote;
    }

    private String buildCacheKey(
            UpgradeSuggestionRequest request,
            List<UpgradeOptionDTO> options,
            UpgradeOutcomeStatus outcomeStatus
    ) {
        String itemsSig = (request.getCurrentItems() == null ? List.<BuildItemInput>of() : request.getCurrentItems()).stream()
                .filter(i -> i != null && i.getProductId() != null)
                .map(i -> i.getProductId().trim() + ":" + (i.getQuantity() != null ? i.getQuantity() : 1))
                .sorted()
                .collect(Collectors.joining(","));
        String optsSig = (options == null ? List.<UpgradeOptionDTO>of() : options).stream()
                .map(o -> o.getActions().stream()
                        .map(a -> a.getRecommendedProduct() != null ? a.getRecommendedProduct().getProductId() : "")
                        .collect(Collectors.joining("+")))
                .collect(Collectors.joining("|"));
        return itemsSig + "|" + request.getBudgetVnd() + "|"
                + UpgradeGoal.fromNullable(request.getGoal()) + "|"
                + sanitizeNote(request.getGoalNote()) + "|"
                + outcomeStatus + "|" + optsSig;
    }

    private String sanitizeNote(String raw) {
        if (raw == null || raw.isBlank()) {
            return "";
        }
        String cleaned = raw.replaceAll("[\\p{Cntrl}&&[^\r\n\t]]", " ")
                .replaceAll("\\s+", " ")
                .trim();
        return cleaned.length() > 200 ? cleaned.substring(0, 200) : cleaned;
    }

    private String formatVnd(Long amount) {
        if (amount == null) {
            return "0đ";
        }
        return String.format(Locale.US, "%,d", amount).replace(',', '.') + "đ";
    }
}
