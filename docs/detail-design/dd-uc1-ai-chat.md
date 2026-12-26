# TÀI LIỆU THIẾT KẾ CHI TIẾT (DETAILED DESIGN)
## Phân hệ: Chat Tư Vấn Phần Cứng Với AI (UC1 & WBS 7.3)

* **Mã tài liệu:** `DD-UC1-AI-CHAT`
* **Phiên bản:** `v1.3` (2026-12-26): FPT AI Factory thay DeepSeek làm lớp dự phòng (Mục 4.5). **Trạng thái v1.3:** TẠM HOÃN, chưa code (User chốt 2026-12-26: chỉ dùng Gemini, vì FPT hay treo). Code hiện tại xem ghi chú ở Mục 4.5.
  * `v1.2` (2026-12-26): thẻ sản phẩm và "Sản phẩm đề xuất khác" lấy từ API, server lỗi thì hiện câu lỗi (Mục 4.8). Đã triển khai (2026-12-26), chỉ sửa Frontend.
  * `v1.1` (2026-12-24): sửa câu trả lời bị cắt, giảm thời gian chờ, kiểm tra cấu hình ở server, chat popup hiển thị giống trang tìm kiếm AI, DeepSeek làm lớp dự phòng.
* **Sub-DD:**
  * [Chuyển đổi giữa tìm kiếm AI và tìm kiếm thường](uc1-ai-chat/dd-uc1-search-mode.md): công tắc `AI | Thường`, thuật toán tìm thường, và việc tự chuyển sang tìm thường khi AI lỗi trên `/ai-search`.
  * [Tìm kiếm từ khóa mờ bằng Elasticsearch](uc1-ai-chat/dd-uc1-elasticsearch-fuzzy-search.md): nối Elasticsearch Fuzzy Search vào `GET /api/v1/products?search=...` kèm fallback MySQL.
  * [Tìm kiếm ngữ nghĩa Vector (kNN) & RAG cho AI Chat](uc1-ai-chat/dd-uc1-vector-semantic-rag.md): `POST /api/v1/ai/search` và RAG retrieval 3 tầng cho `GeminiChatService`.
* **Phân hệ (Package):** `com.smartpc.modules.ai` (Backend) & `src/features/ai-chat` (Frontend)
* **Liên kết Use-Case:** `UC1` (Chat với AI & Tư vấn cấu hình phần cứng thông minh).
* **Liên kết WBS:** `7.3 Tìm kiếm Ngữ nghĩa & AI Chat (UC1)` (`7.3.1` $\rightarrow$ `7.3.4`).
* **DD Check:** PASS (2026-12-26, v1.3) — đã đối chiếu: `sdd.md`, `dd-uc2-pc-builder`, `dd-uc3-upgrade-advisor`, code Backend, cấu hình, API của FPT. v1.2: PASS (2026-12-26) — `sdd.md`, `dd-uc5-catalog-api-errors`, `dd-uc5-admin-api-errors`, `dd-frontend-ui-standards`, code Frontend / Backend, API đang chạy

---

## 1. Tổng quan Phân hệ & Mục tiêu Kỹ thuật

Phân hệ **Chat AI Tư vấn Phần cứng** là tính năng tương tác hội thoại trực tiếp giữa người dùng và mô hình ngôn ngữ lớn (Google Gemini), đóng vai trò như một chuyên gia công nghệ của SmartPC để giải đáp thắc mắc, tư vấn build máy, so sánh linh kiện và gợi ý nâng cấp.

Đặc biệt, hệ thống áp dụng cơ chế **Store Catalog Grounding (RAG-lite)**: Toàn bộ danh mục sản phẩm & linh kiện thực tế đang có sẵn trong kho SmartPC được tổng hợp và đưa trực tiếp vào System Prompt / Context khi gọi Gemini API. Nhờ đó, AI tuyệt đối chỉ tư vấn, báo giá và lắp ráp từ các mặt hàng web đang kinh doanh, không đề xuất các linh kiện không có sẵn trong kho.

### 1.1. Mục tiêu Kỹ thuật & Nghiệp vụ
1. **Trả lời nhanh và trọn vẹn:** Mục tiêu trung vị $\le$ 6 giây cho câu hỏi build PC, giới hạn cứng 25 giây ở server. Không trả câu bị cắt như một câu hoàn chỉnh. Chuỗi model và cách xử lý lỗi ở Mục 4.5.
2. **Kho Hàng Ràng Buộc (Inventory-Grounded System Prompt):** Đưa danh sách sản phẩm thực tế (Tên, Hãng, Giá niêm yết, Tồn kho, Thông số chính) vào ngữ cảnh hệ thống. Ép buộc LLM chỉ tư vấn các mã hàng đang mở bán tại SmartPC và khéo léo điều hướng sang sản phẩm tương đương nếu khách hỏi mặt hàng chưa có.
3. **Cơ chế Fallback an toàn (Graceful Degradation):** Nếu hết giới hạn 25 giây, chưa cấu hình `GEMINI_API_KEY` và `FPT_API_KEY`, API gặp lỗi mạng hoặc vượt hạn mức (quota limit), hệ thống tự động phản hồi câu tư vấn gợi ý sẵn có từ kho hàng, không trả lỗi 500 vì AI hỏng. Lỗi khác ở server (VD: mất CSDL) vẫn là lỗi, và giao diện hiện câu lỗi (Mục 4.8).
4. **Giao diện trực quan (Floating Chat Widget):** Người dùng có thể bật/tắt hộp thoại chat ở bất kỳ trang nào (Storefront, Chi tiết SP, PC Builder), hỗ trợ các câu hỏi mẫu gợi ý (Quick Suggestion Chips). Câu trả lời dùng chung bộ hiển thị với trang `/ai-search` (Mục 4.7).

### 1.2. Cấu trúc Package & Thư mục

```text
backend/src/main/java/com/smartpc/modules/ai/
├── controller/
│   └── AIChatController.java              # REST API: POST /api/v1/ai/chat
├── service/
│   ├── GeminiChatService.java             # Điều phối: chuỗi model, cooldown, cache, sửa cấu hình, fallback
│   ├── LlmClient.java                     # Gọi HTTP tới Gemini / FPT AI Factory, timeout tổng, đọc kết quả
│   ├── BuildFeasibilityCalculator.java    # Tính bộ PC rẻ nhất từ kho để đưa vào prompt (Mục 4.6)
│   └── BuildAdviceValidator.java          # Kiểm tra ngân sách, card màn hình, tương thích (Mục 4.6)
└── dto/
    ├── ChatRequest.java                   # DTO nhận câu hỏi & lịch sử chat
    ├── ChatResponse.java                  # DTO trả về câu trả lời Markdown, mã sản phẩm, cảnh báo
    └── ChatMessage.java                   # Model tin nhắn (role: user/assistant, content)

frontend/src/
├── features/ai-chat/
│   ├── components/
│   │   ├── AIChatWidget.tsx               # Floating Chat Launcher & Chat Box Popup
│   │   ├── ChatAdviceRenderer.tsx         # Hiển thị câu tư vấn + thẻ sản phẩm (dùng chung, variant page/compact)
│   │   ├── ChatProductCard.tsx            # Thẻ sản phẩm trong câu tư vấn
│   │   └── RetryNotice.tsx                # Dòng thông báo kèm nút "Thử lại" (dùng chung cho các lỗi ở Mục 4.8)
│   ├── pages/
│   │   └── AISearchPage.tsx               # Trang /ai-search
│   ├── utils/
│   │   └── resolveChatAdvice.ts           # ChatResponse -> nội dung + sản phẩm lấy từ API (dùng chung)
│   └── types/
│       └── chat.types.ts                  # TypeScript interfaces cho hội thoại
└── services/
    ├── aiChatService.ts                   # Gọi /api/v1/ai/chat; câu tư vấn mẫu khi backend không chạy
    └── productService.ts                  # getRecommendedProducts, getOtherRecommendedProducts (Mục 4.8)
```

---

## 2. Thiết kế Sơ đồ Lớp (Class Diagram)

```mermaid
classDiagram
    class AIChatController {
        -GeminiChatService chatService
        +chat(ChatRequest request) ApiResponse~ChatResponse~
    }

    class GeminiChatService {
        -LlmClient llmClient
        -List~ModelOption~ modelChain
        -Map~String, Instant~ cooldownUntil
        +sendMessage(ChatRequest request) ChatResponse
        -askModels(String system, List~Turn~ turns, Instant deadline) ModelReply
        -generateFallbackResponse(String userMessage) ChatResponse
    }

    class LlmClient {
        +isConfigured(Provider provider) boolean
        +fptModel() String
        +call(ModelOption option, String system, List~Turn~ turns, Duration timeout) ModelReply
    }

    class BuildAdviceValidator {
        +validate(String userMessage, List~Product~ products) Result
    }

    class ChatRequest {
        +String message
        +List~ChatMessage~ history
    }

    class ChatResponse {
        +String reply
        +List~String~ suggestions
        +List~String~ recommendedProductIds
        +List~String~ warnings
        +boolean isTruncated
        +boolean isBuildVerified
        +boolean isFallback
    }

    class ChatMessage {
        +String role
        +String content
        +LocalDateTime timestamp
    }

    AIChatController --> GeminiChatService : delegates
    GeminiChatService --> LlmClient : gọi model
    GeminiChatService --> BuildAdviceValidator : kiểm tra cấu hình
    BuildAdviceValidator --> PCBuilderEvaluationService : evaluateBuild
    AIChatController ..> ChatRequest : consumes
    AIChatController ..> ChatResponse : produces
    GeminiChatService ..> ChatMessage : processes
```

---

## 3. Thiết kế Sơ đồ Tuần tự (Sequence Diagram)

```mermaid
sequenceDiagram
    actor User as Khách hàng
    participant Widget as AIChatWidget (React)
    participant Ctrl as AIChatController (Spring Boot)
    participant Svc as GeminiChatService
    participant Gemini as Gemini / FPT API
    participant Prod as ProductController

    User->>Widget: Nhập câu hỏi (hoặc bấm Quick Chip)
    Widget->>Ctrl: POST /api/v1/ai/chat { message, history }
    Ctrl->>Svc: sendMessage(request)

    alt Có ít nhất một API key
        loop Từng model không cooldown, còn thời gian trong 25s
            Svc->>Gemini: Gọi model (8192 token đầu ra, FPT 900)
            alt Trả lời hoàn tất
                Gemini-->>Svc: Câu trả lời đầy đủ
            else Bị cắt / lỗi HTTP / timeout
                Svc->>Svc: Đặt cooldown nếu lỗi, sang model kế tiếp
            end
        end
        Svc->>Svc: BuildAdviceValidator.validate()
        opt Cấu hình sai và mới dùng <= 8s
            Svc->>Gemini: Gọi lại Gemini 1 lần kèm lỗi cần sửa
        end
        Svc-->>Ctrl: ChatResponse { reply, recommended_product_ids, warnings }
        Ctrl-->>Widget: 200 OK
        Widget->>Prod: GET /api/v1/products/{id} cho từng mã
        Prod-->>Widget: Giá, tồn kho hiện tại (404 thì bỏ thẻ)
        Widget-->>User: Câu tư vấn + thẻ sản phẩm
    else Chưa cấu hình API key nào (Chế độ Local Dev)
        Svc->>Svc: generateFallbackResponse(userMessage)
        Svc-->>Ctrl: ChatResponse { reply: localMockText, isFallback: true }
        Ctrl-->>Widget: 200 OK
        Widget-->>User: Hiển thị câu trả lời mẫu thông minh
    else Server trả lỗi hoặc quá 30 giây
        Ctrl-->>Widget: 4xx / 5xx có JSON
        Widget-->>User: Câu lỗi + nút "Thử lại"
    end
```

---

## 4. Thiết kế Chi tiết Logic & Prompt Engineering (Store Catalog Grounding)

### 4.1. Cơ chế Đưa Kho hàng vào Ngữ cảnh (Inventory Grounding)
Nhằm đảm bảo AI **chỉ tập trung tư vấn những mặt hàng website đang kinh doanh và có sẵn trong kho**, hệ thống trích xuất thông tin các sản phẩm active (`ProductRepository.findByIsActiveTrueAndDeletedAtIsNull()`; `MOCK_PRODUCTS` khi Frontend chạy dev không có backend) và tạo khối dữ liệu `[DANH SÁCH MẶT HÀNG ĐANG CÓ SẴN TRONG KHO SMARTPC]`.

Khối dữ liệu này được chèn trực tiếp vào phần `systemInstruction` cùng bộ quy tắc nghiêm ngặt:
1. **Chỉ được tư vấn sản phẩm trong kho**: Tuyệt đối không đề xuất, bịa đặt hoặc khuyên người dùng mua các linh kiện không nằm trong danh mục đang bán.
2. **Xử lý khi khách hỏi linh kiện ngoài kho**: Nếu khách hàng hỏi một sản phẩm không có (hoặc ngân sách không khớp hoàn toàn), AI phải giải thích lịch sự rằng kho hàng hiện chưa có mã đó, đồng thời chủ động đề xuất linh kiện tương đương đang có trong kho của SmartPC để thay thế.
3. **Báo giá & Thông số chuẩn xác**: Nêu đúng tên thương hiệu, tên mã sản phẩm, giá bán niêm yết (VNĐ) và đặc tính kỹ thuật đã có trong danh mục.

### 4.2. Mẫu System Prompt Hoàn chỉnh

```text
Bạn là "Chuyên gia Tư vấn Phần cứng SmartPC" — trợ lý AI thông minh của nền tảng thương mại điện tử linh kiện máy tính SmartPC.

=== DANH SÁCH MẶT HÀNG ĐANG CÓ SẴN TRONG KHO SMARTPC ===
{CATALOG_INVENTORY_BLOCK}
=========================================================

QUY TẮC BẮT BUỘC VỀ KHO HÀNG & TƯ VẤN:
1. Bạn CHỈ ĐƯỢC đề xuất, tư vấn hoặc lên cấu hình từ NHỮNG SẢN PHẨM CÓ TRONG KHO Ở TRÊN.
2. TUYỆT ĐỐI KHÔNG ĐƯỢC tự bịa đặt hoặc đề xuất các linh kiện không có trong kho hàng này.
3. Nếu khách hàng hỏi về một sản phẩm hoặc mức giá mà kho hàng chưa có sản phẩm khớp 100%, hãy giải thích rõ: "Hiện tại SmartPC chưa có sẵn mã này, nhưng cửa hàng đang có các lựa chọn tương đương rất tốt sau..." và đề xuất sản phẩm đang có sẵn trong kho.
4. Khi tư vấn, nêu rõ: Tên sản phẩm, Hãng, Giá niêm yết và lý do phù hợp.
5. Luôn lưu ý tính tương thích: Socket CPU khớp Mainboard, TDP hệ thống không vượt công suất nguồn, chuẩn RAM (DDR4/DDR5) và kích thước VGA vừa vỏ case.
6. Nếu câu hỏi không liên quan đến máy tính/công nghệ, hãy lịch sự từ chối.
```

### 4.3. Xử lý Định dạng Payload Gọi Gemini API

* Endpoint: `https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent`
* Request Body gửi sang Gemini:
```json
{
  "systemInstruction": {
    "parts": [{ "text": "Hệ thống prompt chuyên gia SmartPC kèm danh mục kho hàng..." }]
  },
  "contents": [{ "role": "user", "parts": [{ "text": "Tin nhắn của khách hàng" }] }],
  "generationConfig": {
    "temperature": 0.7,
    "topK": 40,
    "topP": 0.95,
    "maxOutputTokens": 8192,
    "thinkingConfig": { "thinkingLevel": "low" }
  }
}
```

* API key gửi qua header `x-goog-api-key`, không đặt trong URL, để key không lọt vào log lỗi.
* Bỏ qua các `part` có `thought = true` khi ghép câu trả lời.

### 4.4. Cơ chế Semantic Intent Mapping cho Lưới Sản Phẩm (Screen 2a)
Khi người dùng tìm kiếm bằng câu tự nhiên trên màn hình `/ai-search` (ví dụ: *"Card chiến LOL ngon"*, *"CPU render video đồ họa"*):
1. **Nhận diện danh mục:** `detectExplicitCategories(query)` tìm danh mục được nhắc tới trong câu hỏi. Không có thì dùng danh mục của các sản phẩm AI vừa đề xuất; vẫn không có thì lấy 48 sản phẩm mới nhất, theo hãng nếu câu hỏi có nêu hãng.
2. **Lấy sản phẩm từ API** theo các danh mục đó (Mục 4.8), rồi lọc theo giá, hãng, dòng, thông số trong câu hỏi (`applySemanticIntentFilter`). Lọc ở Frontend; tham số `search` của `GET /api/v1/products` chỉ dùng cho tìm kiếm thường ([Sub-DD](uc1-ai-chat/dd-uc1-search-mode.md)).
3. **Bổ sung cho đủ 8:** thêm sản phẩm cùng danh mục, điểm benchmark cao trước; không thêm danh mục khác. Bỏ các sản phẩm đã có trong câu tư vấn.

### 4.5. Tốc độ & Câu trả lời Trọn vẹn (v1.1)

**Số đo ngày 2026-12-24** (câu "build pc tầm 15 triệu", 97 sản phẩm, prompt khoảng 14.000 token):

| Cấu hình gọi | Thời gian | Kết quả |
| :--- | :--- | :--- |
| Backend v1.0 | 30,0s | 401 ký tự, đứt giữa câu, không có JSON sản phẩm |
| `gemini-3-flash-preview`, thinking mặc định, 4096 token | 16,1s | `MAX_TOKENS`: thinking dùng 3.132 token, câu trả lời chỉ còn 960 |
| `gemini-3.5-flash-lite`, `low`, 8192 token | 3,8–4,7s | `STOP`, đủ nội dung và JSON |
| `gemini-3.1-flash-lite`, `low`, 8192 token | 6,2s | `STOP`, đủ; 1 trong 2 lần gọi bị 503 |
| `gemini-3-flash-preview`, `low`, 8192 token | 11,4s | `STOP`, đủ nội dung và JSON |
| `gemini-3.5-flash`, `gemini-3.6-flash` | — | 503 ở mọi lần thử; log cũ có nhiều lần treo đủ 30s |

> **v1.3 đang tạm hoãn.** Mọi nội dung về FPT trong tài liệu này (gồm `TC-CHAT-17`, `18`, `26`–`28`) là thiết kế chưa code. Code hiện tại dùng hằng số `MODEL_CHAIN`: `gemini-3.5-flash-lite` (8s) → `gemini-3.1-flash-lite` (7s) → `deepseek-flash` (12s, bị bỏ qua khi `DEEPSEEK_API_KEY` trống) → `gemini-3-flash-preview` (15s).

**Chuỗi model** (`GeminiChatService.defaultChain(llmClient.fptModel())`):

| Thứ tự | Nhà cung cấp | Model | Thinking | Timeout |
| :--- | :--- | :--- | :--- | :--- |
| 1 | Gemini | `gemini-3.5-flash-lite` | `low` | 8s |
| 2 | Gemini | `gemini-3.1-flash-lite` | `low` | 7s |
| 3 | Gemini | `gemini-3-flash-preview` | `low` | 15s |
| 4 | FPT AI Factory (dự phòng) | `Qwen4-35B-A3B` (đổi bằng `FPT_MODEL`) | tắt (`thinking.type = disabled`) | 20s |

FPT đứng cuối (DeepSeek trước đây đứng thứ 3) vì chậm và có lúc treo, không được lấy mất thời gian của Gemini. Gemini lỗi ngay (hết hạn mức, 503) thì FPT còn hơn 20 giây; Gemini treo thì FPT gần như hết giờ và khách nhận câu dự phòng của server. Nhà cung cấp chưa có key thì bị bỏ qua.

* **FPT AI Factory** thay DeepSeek (tài khoản hết số dư, HTTP 402): `POST {FPT_BASE_URL}/chat/completions` theo chuẩn OpenAI, header `Authorization: Bearer`, `max_tokens = 900`. Ba biến trong `.env` (không đưa vào git), chỉ backend đọc, không tạo biến `VITE_*`: `FPT_API_KEY` (trống thì bỏ qua FPT), `FPT_BASE_URL` (mặc định `https://token-api.fpt.ai/v1`), `FPT_MODEL` (mặc định `Qwen4-35B-A3B`); hai biến sau để trống cũng dùng mặc định. Xóa `DEEPSEEK_API_KEY`.
* **Chỉ dùng model key cho phép** (User chốt 2026-12-26, không nạp tiền): trong 30 model chat đã thử, 28 model trả 403, `Qwen4-35B-A3B` trả lời được, `GLM-5.4` chưa lần nào trả lời được (báo quá tải 529 hoặc quá giờ).
* **Số đo `Qwen4-35B-A3B` ngày 2026-12-26:** lúc FPT rảnh, câu một dòng mất 0,6–2,6 giây, câu trả lời đầy đủ mất 15–37 giây (669–2.011 token). Sau đó FPT treo: từ 13:35 đến 13:42 cả 12 lần gọi, kể cả câu một dòng, không trả lời xong trong 25–30 giây; lúc 13:43 câu một dòng mất 38,9 giây, trong khi Gemini mất 4,6 giây. FPT vì vậy chỉ giúp được khi Gemini lỗi đúng lúc FPT rảnh. **Chưa đo được** prompt rút gọn cho câu build PC và prompt của UC3 trên FPT; phải đo lại ở Cổng 3.

1. **Giới hạn tổng 25 giây:** timeout mỗi lần gọi = `min(timeout của model, thời gian còn lại)`, tính cho cả lần gọi chứ không phải mỗi lần đọc (server có thể gửi dòng trống để giữ kết nối khi quá tải). Hết giờ thì trả fallback.
2. **Cooldown trong bộ nhớ server:** 429 nghỉ 30 phút nếu hết hạn mức ngày, còn lại nghỉ 60 giây; 400–404 (gồm 402 hết số dư, 403 model không được phép) nghỉ 10 phút; 5xx nghỉ 45 giây; timeout hoặc lỗi mạng nghỉ 15 giây (một lần treo chưa đủ để kết luận model hỏng). Riêng FPT chờ từ 10 giây mà không có câu trả lời thì nghỉ 2 phút, kể cả khi bị cắt vì hết giới hạn tổng, vì các đợt treo của FPT kéo dài nhiều phút. Model đang nghỉ bị bỏ qua ngay.
3. **Câu trả lời chưa hoàn tất** (Gemini `finishReason` khác `STOP`, FPT `finish_reason` khác `stop`): thử model kế tiếp. Nếu không model nào trả đủ, dùng bản dài nhất đã nhận và đặt `is_truncated = true`; giao diện ghi rõ câu trả lời bị ngắt và có nút thử lại.
4. **Cache 5 phút (Caffeine, tối đa 200 mục):** chỉ áp dụng khi `history` rỗng và câu trả lời đầy đủ, không phải fallback, không có cảnh báo. Khóa là câu hỏi đã trim và viết thường.
5. **Frontend không gọi trùng:** các lần gọi cùng câu hỏi, không có `history`, đang chạy thì dùng chung một Promise (React StrictMode hiện gửi 2 request mỗi lần tìm). `AISearchPage` bỏ kết quả của truy vấn cũ khi người dùng đã tìm câu mới.
6. **Frontend tin kết quả backend:** `aiChatService` gọi backend với timeout 30 giây; backend trả `ChatResponse` hợp lệ, kể cả fallback, thì dùng luôn. Chỉ gọi thẳng Gemini (3 model Gemini ở bảng trên, không có FPT) khi đồng thời: đang chạy dev (`import.meta.env.DEV`) và backend không chạy (Mục 4.8). Bản build production không được chứa `VITE_GEMINI_API_KEY`.
7. **FPT trả lời ngắn:** model viết khoảng 50 token/giây, nên riêng FPT nhận prompt rút gọn: bỏ `[ID: ...]` trong danh mục và bỏ quy tắc 11 (tách thành hằng `PRODUCT_IDS_RULE`, chỉ ghép cho Gemini), thêm `CONCISE_RULES` ở cuối: tối đa 150 từ, mỗi sản phẩm một dòng gồm tên chép nguyên văn, giá và lý do tối đa 8 từ, cấu hình thì thêm dòng tổng giá, không kèm khối JSON. Server lấy mã sản phẩm bằng bước dò theo tên đã có trong `findRecommendedProducts`, nên thẻ sản phẩm và kiểm tra ở Mục 4.6 vẫn chạy; tên chép sai thì chỉ mất thẻ của món đó.
8. **File được sửa ở v1.3:** `LlmClient`, `GeminiChatService`, `UpgradeAdviceAiNarrator` ([dd-uc3-upgrade-advisor.md](uc2-pc-builder/dd-uc3-upgrade-advisor.md) Mục 3.4), `application.yml` (`smartpc.ai.fpt.api-key`, `base-url`, `model`), `docker-compose.yml`, `.env.example` và 3 class test `GeminiChatServiceTest`, `GeminiChatServiceModelChainTest`, `UpgradeAdviceAiNarratorTest`. `Provider.DEEPSEEK` đổi thành `Provider.FPT`.

### 4.6. Kiểm tra Cấu hình ở Server (`BuildAdviceValidator`, v1.1)

Prompt bổ sung luật: tổng giá 90–103% ngân sách, CPU không có đồ họa tích hợp phải kèm card màn hình, mỗi giải thích tối đa 25 từ. Khi đo thử, model vẫn có lần vi phạm (tổng 21,8 triệu cho ngân sách 15 triệu; Ryzen 5 7500F không kèm card), nên server phải tự kiểm tra bằng dữ liệu DB.

* **Tính trước cho AI (`BuildFeasibilityCalculator`):** từ sản phẩm còn hàng trong DB, server tính bộ PC đủ món rẻ nhất khi có card rời và khi dùng đồ họa tích hợp (khớp socket, loại RAM, cỡ mainboard với case), rồi thêm hai mức giá và tên linh kiện vào cuối prompt. Nếu câu hỏi có ngân sách, thêm kết luận rõ ràng: đủ cho card rời, chỉ đủ cho đồ họa tích hợp, hoặc không đủ. Lý do: khi đo thử, AI tự cộng sai (ghi 14,5 triệu cho bộ 20,5 triệu).
* **Phạm vi kiểm tra:** chỉ chạy khi danh sách đề xuất có từ 5 danh mục trở lên trong `CPU`, `MOTHERBOARD`, `RAM`, `GPU`, `SSD_M2`/`SSD_SATA`, `PSU`, `CASE`. Câu hỏi về linh kiện lẻ hoặc lý thuyết không bị ảnh hưởng.

| Kiểm tra | Điều kiện vi phạm |
| :--- | :--- |
| Ngân sách | Tổng giá DB > 105% ngân sách, mỗi danh mục lấy món rẻ nhất. Khoảng "15-20 triệu" lấy cận trên; "trên X triệu" không kiểm tra |
| Xuất hình | CPU có `integrated_graphics = false` và không có `GPU` |
| Tương thích | `PCBuilderEvaluationService` trả vi phạm mức `ERROR`. Bỏ qua khi AI đưa nhiều lựa chọn cho cùng một danh mục |

* **Xử lý:** vi phạm thì gọi lại AI đúng 1 lần kèm danh sách lỗi, chỉ khi câu đầu mất không quá 8 giây, và lần sửa cũng tối đa 8 giây. Lần sửa chỉ dùng model Gemini: prompt của FPT không có mã sản phẩm, FPT có thể bịa mã và làm mất phần kiểm tra. Không gọi lại khi ngân sách thấp hơn cả bộ PC rẻ nhất, vì sửa cũng không đạt. Vẫn sai hoặc hết giờ thì trả câu trả lời kèm `warnings` để giao diện hiển thị.
* **Trung thực về ngân sách:** nếu kho không đủ linh kiện cho cấu hình có card rời trong ngân sách, AI phải nói rõ và đề xuất cấu hình dùng đồ họa tích hợp.
* Nhãn "Đã đối soát tương thích" trên `/ai-search` chỉ hiện khi `is_build_verified = true`: câu trả lời là một cấu hình đã qua đủ kiểm tra và không có `warnings`.

### 4.7. Hiển thị Dùng chung cho `/ai-search` và Chat Popup (v1.1)

1. `resolveChatAdvice(response)` trả `Promise<ChatAdvice>`, lấy sản phẩm theo Mục 4.8; cả hai nơi đều gọi hàm này.
2. `ChatAdviceRenderer` có thêm `variant`: `page` (mặc định) và `compact`. Popup dùng `compact`: thẻ sản phẩm nằm ngay dưới linh kiện tương ứng, ảnh 64px, hai nút xếp dưới giá để vừa khung 420px. Bộ hiển thị hỗ trợ tiêu đề `#`–`####`, danh sách đánh số, gạch đầu dòng con và đường kẻ `---`.
3. `AIChatWidget` lưu `products`, `warnings`, `is_truncated` theo từng tin nhắn, bỏ `renderFormattedContent`. Bong bóng của AI rộng hết khung; bong bóng người dùng giữ nguyên. Khi có câu trả lời mới, khung chat cuộn tới đầu câu đó.
4. Nút "Thêm giỏ" và "Builder" trên `ChatProductCard` hiện chỉ báo thành công mà không làm gì. Sửa để gọi `useCartStore.addItemAndSync` và `usePCBuilderStore.selectProduct`, cùng cách xử lý lỗi như `ProductCard`.

### 4.8. Nguồn Sản phẩm & Xử lý Lỗi (v1.2)

Trước v1.2, thẻ sản phẩm luôn tra trong `MOCK_PRODUCTS`, nên hiện giá cũ và thiếu sản phẩm admin mới thêm; server lỗi `500` thì hiện câu tư vấn mẫu như câu trả lời thật.

| Hàm | Server trả `2xx` | Server trả lỗi | Backend không chạy |
| :--- | :--- | :--- | :--- |
| `aiChatService.sendMessage` | Dùng câu trả lời | Ném `Error` kèm câu lỗi hiển thị được | Gọi thẳng Gemini (dev), không được thì `generateLocalFallback` |
| `productService.getRecommendedProducts(ids)` (mới): `GET /products/{id}` song song | Trả `{ products, hasProductError }`, giữ thứ tự của AI | `404`: bỏ sản phẩm đó. Lỗi khác: giữ các sản phẩm tải được, `hasProductError = true` | Tra `MOCK_PRODUCTS` |
| `productService.getOtherRecommendedProducts(query, recommended)`: `GET /products?category=…&size=48` cho từng danh mục, song song | Trả tối đa 8 `ProductSummaryDTO`, lọc theo Mục 4.4 | Ném nguyên lỗi | Lọc trên `MOCK_PRODUCTS` |

1. **"Backend không chạy"** là `isBackendOfflineError(error)`. Riêng quá giờ (`isRequestTimeout`: chat 30 giây, sản phẩm 10 giây) là lỗi: hàm đó coi mọi lỗi không có `response` là mất kết nối, trong khi backend có thể vẫn đang xử lý.
2. **Câu lỗi của chat:** `errors[0].message`, rồi `message` của server; quá giờ: "Hệ thống phản hồi quá lâu. Vui lòng thử lại."; còn lại, kể cả `2xx` không có `data`: "Không nhận được câu trả lời. Vui lòng thử lại."
3. **Chỉ dùng `recommended_product_ids`:** bỏ bước dò tên sản phẩm trong câu trả lời, vì server đã dò sẵn trong CSDL. `extractProductsFromAiReply` chỉ còn dùng nội bộ `aiChatService` khi backend không chạy. `ChatAdvice.products` đổi sang `ProductSummaryDTO[]` (`key_specs` lấy từ `specs` của API chi tiết), thêm `hasProductError`.
4. **Câu dự phòng của server** không có mã sản phẩm nên không kèm thẻ. Giá và số lượng trong các câu này viết cứng ở `GeminiChatService.generateFallbackResponse`, VD "5.390.000đ (Còn 26 chiếc)". User chốt (2026-12-26): đợt này chỉ sửa Frontend; dựng câu này từ CSDL và trả kèm mã sản phẩm là việc riêng ở Backend.
5. **Xóa `searchSemantic`** và tham số `aiRecommendedText` của `applySemanticIntentFilter`: không nơi nào gọi, và chỉ đọc `MOCK_PRODUCTS`.
6. **Giới hạn:** API trả tối đa 48 sản phẩm mỗi trang, nên mỗi danh mục chỉ xét 48 sản phẩm mới nhất (hiện danh mục lớn nhất có 14). Câu trả lời được server cache 5 phút, nên giá trong chữ có thể cũ hơn giá trên thẻ tối đa 5 phút.

| Tình huống | `/ai-search` | Chat popup |
| :--- | :--- | :--- |
| Chat lỗi, hoặc câu dự phòng của server | Tự chuyển sang tìm thường ở `/products?search=...`, kèm thông báo và "Thử lại với AI" (`sdd.md` UC1, nhánh "Lỗi/Timeout"; [Sub-DD](uc1-ai-chat/dd-uc1-search-mode.md) Mục 5.3) | Chat lỗi: bong bóng lỗi kèm "Thử lại"; câu lỗi và câu hỏi bị lỗi không đưa vào `history`. Câu dự phòng: hiện như câu trả lời, không có thẻ |
| `hasProductError` | Giữ câu tư vấn, thêm dòng "Không tải được một số sản phẩm đề xuất." kèm "Thử lại" | Như bên trái |
| "Sản phẩm đề xuất khác" lỗi | "Không tải được sản phẩm đề xuất khác." kèm "Thử lại" | — |
| Không có sản phẩm khác | "Chưa có sản phẩm khác phù hợp." | — |

Thông báo lỗi có `role="alert"`. "Thử lại" ở lỗi sản phẩm chỉ tải lại sản phẩm, không hỏi lại AI; lỗi tiếp thì giữ những gì đã tải được. **File được sửa** (`frontend/src/`): các file ở Mục 1.2 trừ `ChatProductCard.tsx`, thêm `isRequestTimeout` trong `services/apiClient.ts`; test ở `features/ai-chat/`. Trong `productService.ts` chỉ sửa các hàm nêu trên, vì `getProducts`, `getProductById`, `getFacets` thuộc [dd-uc5-catalog-api-errors.md](uc5-product-catalog/dd-uc5-catalog-api-errors.md). Hai hàm ở bảng trên gọi thẳng `apiClient` nên không phụ thuộc thứ tự triển khai của DD đó.

---

## 5. Đặc tả REST API

### `POST /api/v1/ai/chat`
* **Mô tả:** Tiếp nhận câu hỏi tư vấn từ khách hàng và trả về nội dung tư vấn của AI.
* **Xác thực:** Công khai (Public Endpoint, không yêu cầu Bearer token).
* **Mã phản hồi:** `200 OK`.

#### Request Body:
```json
{
  "message": "Tư vấn cho mình cấu hình tầm 18 triệu để dựng video Premiere và chơi mượt FIFA",
  "history": [
    { "role": "user", "content": "Chào SmartPC" },
    { "role": "assistant", "content": "Chào bạn! Mình có thể hỗ trợ bạn tư vấn linh kiện hoặc xây dựng dàn PC nào hôm nay?" }
  ]
}
```

#### Response Body:
```json
{
  "success": true,
  "message": "Thành công",
  "data": {
    "reply": "Chào bạn! Với ngân sách **18 triệu đồng** tối ưu cho dựng video Premiere và chơi mượt FIFA, mình gợi ý cấu hình sau:\n\n* **CPU:** Intel Core i5-13400F (10 nhân 16 luồng, render video cực tốt)\n* **Mainboard:** ASUS PRIME B760M-A WIFI D4\n* **RAM:** 32GB (2x16GB) DDR4 3200MHz (Đủ dung lượng cho Premiere preview mượt mà)\n* **VGA:** NVIDIA GeForce RTX 3060 12GB (Hỗ trợ CUDA tăng tốc encode video)\n* **SSD:** 500GB M.2 NVMe PCIe 4.0\n* **Nguồn:** 650W chuẩn 80 Plus Bronze\n* **Vỏ Case:** Vỏ case thoáng khí kèm 3 quạt RGB.\n\nCấu hình này đảm bảo tương thích 100% và chạy tốt các tác vụ bạn yêu cầu!",
    "suggestions": [
      "Có thể đổi sang dùng CPU AMD Ryzen được không?",
      "Cấu hình này có nâng cấp thêm được không?",
      "Thêm toàn bộ linh kiện này vào giỏ hàng"
    ],
    "recommended_product_ids": ["e0000001-0000-0000-0000-000000000031"],
    "warnings": [],
    "is_truncated": false,
    "is_build_verified": true,
    "is_fallback": false
  }
}
```

`reply` không còn chứa khối JSON `recommended_product_ids`; backend đã tách ra trường riêng và chỉ giữ mã có trong DB. Thẻ sản phẩm dùng thêm hai API công khai của UC5, không đổi: `GET /api/v1/products/{id}` và `GET /api/v1/products?category=&size=`.

---

## 6. Thiết kế Cơ sở Dữ liệu

Phân hệ Chat AI hoạt động theo cơ chế **Stateless / In-Memory Session**: Lịch sử hội thoại được lưu tại State của Frontend (React Session/State) và gửi kèm trong mảng `history` khi cần duy trì ngữ cảnh. Không yêu cầu thay đổi lược đồ database quan hệ.

---

## 7. Kịch bản Kiểm thử (Test Cases)

| Mã Test | Kịch bản kiểm thử | Dữ liệu đầu vào | Kết quả kỳ vọng |
| :--- | :--- | :--- | :--- |
| **`TC-CHAT-01`** | Gửi tin nhắn hợp lệ khi có API Key | `message = "Tư vấn máy 15tr"` | Trả về 200 OK, `reply` không rỗng, `is_fallback = false`. |
| **`TC-CHAT-02`** | Gửi tin nhắn khi chưa cấu hình Key | Không truyền `GEMINI_API_KEY` và `FPT_API_KEY` | Trả về 200 OK với câu trả lời fallback, `is_fallback = true`. |
| **`TC-CHAT-03`** | Tin nhắn rỗng hoặc khoảng trắng | `message = "   "` | Ném `BusinessException` mã `PARAM_INVALID` hoặc 400 Bad Request. |
| **`TC-CHAT-04`** | Câu hỏi ngoài lề (Thời tiết/Xã hội) | `message = "Thời tiết Hà Nội hôm nay thế nào?"` | AI lịch sự từ chối và nhắc nhở nhiệm vụ tư vấn phần cứng máy tính. |
| **`TC-CHAT-05`** | Bấm Quick Suggestion Chip | Người dùng bấm chip gợi ý trên UI | Khung chat tự động gửi nội dung của chip và hiển thị phản hồi. |
| **`TC-CHAT-06`** | Model đầu trả `MAX_TOKENS` | Gemini giả lập | Dùng model kế tiếp; câu trả lời đầy đủ, `is_truncated = false`. |
| **`TC-CHAT-07`** | Mọi model trả `MAX_TOKENS` | Gemini giả lập | Trả bản dài nhất, `is_truncated = true`. |
| **`TC-CHAT-08`** | Model trả 503 hoặc 429 | Gửi 2 câu hỏi liên tiếp | Câu thứ hai không gọi lại model đang cooldown. |
| **`TC-CHAT-09`** | Model treo | Gemini giả lập không phản hồi | Trả kết quả trong giới hạn tổng (test dùng giới hạn rút ngắn). |
| **`TC-CHAT-10`** | Cấu hình vượt ngân sách hoặc thiếu card | Ngân sách 15 triệu, tổng 21,8 triệu; 7500F không GPU | Gọi lại 1 lần; vẫn sai thì có `warnings`. |
| **`TC-CHAT-11`** | Câu hỏi giống nhau, không có `history` | Gửi 2 lần | Chỉ gọi Gemini 1 lần; câu có `history` không dùng cache. |
| **`TC-CHAT-12`** | Part `thought = true` và khối JSON | Gemini giả lập | `reply` không chứa cả hai; `recommended_product_ids` đúng. |
| **`TC-CHAT-13`** | Popup và `/ai-search` cùng một phản hồi | Component test | Cùng nội dung và cùng danh sách thẻ sản phẩm. |
| **`TC-CHAT-14`** | Bấm "Thêm giỏ" / "Builder" trên thẻ | Component test | Store giỏ hàng / PC Builder được cập nhật thật. |
| **`TC-CHAT-15`** | Backend trả fallback, không có mã sản phẩm | Unit test `aiChatService`, component test | Không gọi thẳng Gemini; popup hiện câu dự phòng, không có thẻ; `/ai-search` xem `TC-CHAT-37`. |
| **`TC-CHAT-16`** | Build production | Tìm key trong `frontend/dist` | Không có API key. |
| **`TC-CHAT-17`** | Các model Gemini lỗi 503 | Gemini và FPT giả lập; FPT trả tên sản phẩm, không có khối JSON | Trả câu của FPT, `is_fallback = false`, có `recommended_product_ids`; request tắt thinking, `max_tokens = 900`, prompt không có `[ID:` và quy tắc 11. |
| **`TC-CHAT-18`** | Key không được dùng model của FPT | FPT giả lập trả 403 | Sang model kế tiếp; câu hỏi sau không gọi lại FPT trong thời gian nghỉ. |
| **`TC-CHAT-19`** | Ngân sách không đủ cho card rời | Kho giả lập, 15 triệu | Prompt ghi rõ không đủ cho card rời và mức tối thiểu để có card rời. |
| **`TC-CHAT-20`** | Ngân sách thấp hơn mọi bộ PC | Kho giả lập, 8 triệu | Chỉ gọi AI 1 lần, có cảnh báo vượt ngân sách. |
| **`TC-CHAT-21`** | Thẻ sản phẩm khi server chạy tốt | Giá khác dữ liệu giả lập; một mã chỉ có trên server; một mã trả `404` | Popup và `/ai-search` hiện giá và sản phẩm của server; mã `404` không có thẻ, không báo lỗi. |
| **`TC-CHAT-22`** | "Sản phẩm đề xuất khác" khi server chạy tốt | Câu hỏi có / không nêu danh mục | Gọi API theo đúng danh mục, hiện giá của server, không trùng sản phẩm đã đề xuất. |
| **`TC-CHAT-23`** | Chat lỗi | `500` JSON, `400` JSON, quá 30 giây | Popup hiện đúng câu lỗi, không có câu tư vấn mẫu; "Thử lại" gửi lại câu hỏi; lỗi không nằm trong `history`; `/ai-search` xem `TC-CHAT-37`. |
| **`TC-CHAT-24`** | Chat tốt, API sản phẩm lỗi `500` | Một mã lỗi, một mã tải được; danh sách khác lỗi rồi thử lại | Giữ câu tư vấn và thẻ tải được, báo lỗi đúng chỗ, không có sản phẩm giả lập; thử lại không gọi lại chat. |
| **`TC-CHAT-25`** | Backend không chạy | 3 dạng trong `OFFLINE_ERRORS` (`test/apiErrors.ts`) | Popup: câu tư vấn mẫu không lộ khối JSON, thẻ lấy từ dữ liệu giả lập; `/ai-search` chuyển sang tìm thường. |
| **`TC-CHAT-26`** | FPT treo | FPT giả lập không trả lời; chờ đủ và chưa đủ 10 giây | Thời gian nghỉ 2 phút nếu đã chờ từ 10 giây; model Gemini vẫn nghỉ 15 giây. |
| **`TC-CHAT-27`** | Cấu hình `FPT_MODEL` | Để trống; đặt model khác | Để trống dùng `Qwen4-35B-A3B`; đặt model khác thì request gửi đúng model đó. |
| **`TC-CHAT-28`** | Câu của Gemini sai cấu hình, lần sửa Gemini lỗi 503 | Gemini và FPT giả lập | Không gọi FPT để sửa; trả câu đầu kèm `warnings`. |

`TC-CHAT-21` đến `25` giả lập ở tầng `apiClient` và chặn `fetch` (máy dev có thể có `VITE_GEMINI_API_KEY`). **Cổng kiểm chứng:** `npx vitest run` (trong `frontend/`), `npm --prefix frontend run build`; v1.3: `mvn -f backend/pom.xml test "-Dtest=GeminiChatService*Test,UpgradeAdviceAiNarratorTest"`, rồi toàn bộ `mvn test`.
