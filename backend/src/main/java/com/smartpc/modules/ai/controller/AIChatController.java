package com.smartpc.modules.ai.controller;

import com.smartpc.common.response.ApiResponse;
import com.smartpc.modules.ai.dto.ChatRequest;
import com.smartpc.modules.ai.dto.ChatResponse;
import com.smartpc.modules.ai.dto.SemanticSearchRequest;
import com.smartpc.modules.ai.dto.SemanticSearchResponse;
import com.smartpc.modules.ai.service.GeminiChatService;
import com.smartpc.modules.ai.service.ProductSemanticSearchService;
import jakarta.validation.Valid;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/ai")
public class AIChatController {

    private final GeminiChatService chatService;
    private final ProductSemanticSearchService semanticSearchService;

    public AIChatController(
            GeminiChatService chatService,
            ProductSemanticSearchService semanticSearchService
    ) {
        this.chatService = chatService;
        this.semanticSearchService = semanticSearchService;
    }

    @PostMapping("/chat")
    public ResponseEntity<ApiResponse<ChatResponse>> chat(@Valid @RequestBody ChatRequest request) {
        ChatResponse response = chatService.sendMessage(request);
        return ResponseEntity.ok(ApiResponse.success(response, "Tư vấn AI thành công"));
    }

    @PostMapping("/search")
    public ResponseEntity<ApiResponse<SemanticSearchResponse>> search(
            @Valid @RequestBody SemanticSearchRequest request
    ) {
        SemanticSearchResponse response = semanticSearchService.search(request);
        return ResponseEntity.ok(ApiResponse.success(response, "Tìm kiếm ngữ nghĩa thành công"));
    }
}
