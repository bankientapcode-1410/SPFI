package com.smartpc.modules.ai.dto;

import com.fasterxml.jackson.annotation.JsonProperty;

import java.util.ArrayList;
import java.util.List;

public class ChatResponse {

    private String reply;

    private List<String> suggestions = new ArrayList<>();

    /** Mã sản phẩm AI đề xuất, chỉ gồm mã có trong DB. */
    @JsonProperty("recommended_product_ids")
    private List<String> recommendedProductIds = new ArrayList<>();

    /** Lỗi của cấu hình được đề xuất mà AI chưa sửa được. */
    private List<String> warnings = new ArrayList<>();

    @JsonProperty("is_truncated")
    private boolean truncated;

    /** Câu trả lời là một cấu hình đã qua kiểm tra ngân sách và tương thích. */
    @JsonProperty("is_build_verified")
    private boolean buildVerified;

    @JsonProperty("is_fallback")
    private boolean fallback;

    public ChatResponse() {
    }

    public static ChatResponseBuilder builder() {
        return new ChatResponseBuilder();
    }

    public String getReply() {
        return reply;
    }

    public void setReply(String reply) {
        this.reply = reply;
    }

    public List<String> getSuggestions() {
        return suggestions;
    }

    public void setSuggestions(List<String> suggestions) {
        this.suggestions = (suggestions != null) ? suggestions : new ArrayList<>();
    }

    public List<String> getRecommendedProductIds() {
        return recommendedProductIds;
    }

    public void setRecommendedProductIds(List<String> recommendedProductIds) {
        this.recommendedProductIds = (recommendedProductIds != null) ? recommendedProductIds : new ArrayList<>();
    }

    public List<String> getWarnings() {
        return warnings;
    }

    public void setWarnings(List<String> warnings) {
        this.warnings = (warnings != null) ? warnings : new ArrayList<>();
    }

    public boolean isTruncated() {
        return truncated;
    }

    public void setTruncated(boolean truncated) {
        this.truncated = truncated;
    }

    public boolean isBuildVerified() {
        return buildVerified;
    }

    public void setBuildVerified(boolean buildVerified) {
        this.buildVerified = buildVerified;
    }

    public boolean isFallback() {
        return fallback;
    }

    public void setFallback(boolean fallback) {
        this.fallback = fallback;
    }

    public static class ChatResponseBuilder {
        private final ChatResponse response = new ChatResponse();

        public ChatResponseBuilder reply(String reply) {
            response.setReply(reply);
            return this;
        }

        public ChatResponseBuilder suggestions(List<String> suggestions) {
            response.setSuggestions(suggestions);
            return this;
        }

        public ChatResponseBuilder recommendedProductIds(List<String> recommendedProductIds) {
            response.setRecommendedProductIds(recommendedProductIds);
            return this;
        }

        public ChatResponseBuilder warnings(List<String> warnings) {
            response.setWarnings(warnings);
            return this;
        }

        public ChatResponseBuilder truncated(boolean truncated) {
            response.setTruncated(truncated);
            return this;
        }

        public ChatResponseBuilder buildVerified(boolean buildVerified) {
            response.setBuildVerified(buildVerified);
            return this;
        }

        public ChatResponseBuilder fallback(boolean fallback) {
            response.setFallback(fallback);
            return this;
        }

        public ChatResponse build() {
            return response;
        }
    }
}
