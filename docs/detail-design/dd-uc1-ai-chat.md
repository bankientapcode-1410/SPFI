# TÀI LIỆU THIẾT KẾ CHI TIẾT (DETAILED DESIGN)
## Phân hệ: Chat Tư Vấn Phần Cứng Với AI (UC1 & WBS 7.3)

* **Mã tài liệu:** `DD-UC1-AI-CHAT`
* **Phiên bản:** `v1.1` (2026-12-24): sửa câu trả lời bị cắt, giảm thời gian chờ, kiểm tra cấu hình ở server, chat popup hiển thị giống trang tìm kiếm AI, DeepSeek làm lớp dự phòng.
* **Phân hệ (Package):** `com.smartpc.modules.ai` (Backend) & `src/features/ai-chat` (Frontend)
* **Liên kết Use-Case:** `UC1` (Chat với AI & Tư vấn cấu hình phần cứng thông minh).
* **Liên kết WBS:** `7.3 Tìm kiếm Ngữ nghĩa & AI Chat (UC1)` (`7.3.1` $\rightarrow$ `7.3.4`).

---

## 1. Tổng quan Phân hệ & Mục tiêu Kỹ thuật

Phân hệ **Chat AI Tư vấn Phần cứng** là tính năng tương tác hội thoại trực tiếp giữa người dùng và mô hình ngôn ngữ lớn (Google Gemini), đóng vai trò như một chuyên gia công nghệ của SmartPC để giải đáp thắc mắc, tư vấn build máy, so sánh linh kiện và gợi ý nâng cấp.

Đặc biệt, hệ thống áp dụng cơ chế **Store Catalog Grounding (RAG-lite)**: Toàn bộ danh mục sản phẩm & linh kiện thực tế đang có sẵn trong kho SmartPC được tổng hợp và đưa trực tiếp vào System Prompt / Context khi gọi Gemini API. Nhờ đó, AI tuyệt đối chỉ tư vấn, báo giá và lắp ráp từ các mặt hàng web đang kinh doanh, không đề xuất các linh kiện không có sẵn trong kho.

### 1.1. Mục tiêu Kỹ thuật & Nghiệp vụ
1. **Trả lời nhanh và trọn vẹn:** Mục tiêu trung vị $\le$ 6 giây cho câu hỏi build PC, giới hạn cứng 25 giây ở server. Không trả câu bị cắt như một câu hoàn chỉnh. Chuỗi model và cách xử lý lỗi ở Mục 4.5.
2. **Kho Hàng Ràng Buộc (Inventory-Grounded System Prompt):** Đưa danh sách sản phẩm thực tế (Tên, Hãng, Giá niêm yết, Tồn kho, Thông số chính) vào ngữ cảnh hệ thống. Ép buộc LLM chỉ tư vấn các mã hàng đang mở bán tại SmartPC và khéo léo điều hướng sang sản phẩm tương đương nếu khách hỏi mặt hàng chưa có.
3. **Cơ chế Fallback an toàn (Graceful Degradation):** Nếu hết giới hạn 25 giây, chưa cấu hình `GEMINI_API_KEY`, API gặp lỗi mạng hoặc vượt hạn mức (quota limit), hệ thống tự động phản hồi câu tư vấn gợi ý sẵn có từ kho hàng, tuyệt đối không làm crash ứng dụng hay trả về mã lỗi 500 cho người dùng.
4. **Giao diện trực quan (Floating Chat Widget):** Người dùng có thể bật/tắt hộp thoại chat ở bất kỳ trang nào (Storefront, Chi tiết SP, PC Builder), hỗ trợ các câu hỏi mẫu gợi ý (Quick Suggestion Chips). Câu trả lời dùng chung bộ hiển thị với trang `/ai-search` (Mục 4.7).

### 1.2. Cấu trúc Package & Thư mục

```text
backend/src/main/java/com/smartpc/modules/ai/
├── controller/
│   └── AIChatController.java              # REST API: POST /api/v1/ai/chat
├── service/
│   ├── GeminiChatService.java             # Điều phối: chuỗi model, cooldown, cache, sửa cấu hình, fallback
│   ├── LlmClient.java                     # Gọi HTTP tới Gemini / DeepSeek, timeout tổng, đọc kết quả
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
│   │   └── ChatProductCard.tsx            # Thẻ sản phẩm trong câu tư vấn
│   ├── pages/
│   │   └── AISearchPage.tsx               # Trang /ai-search
│   ├── utils/
│   │   └── resolveChatAdvice.ts           # ChatResponse -> nội dung sạch + sản phẩm (dùng chung)
│   └── types/
│       └── chat.types.ts                  # TypeScript interfaces cho hội thoại
└── services/
    └── aiChatService.ts                   # Axios client gọi /api/v1/ai/chat kèm Mock Fallback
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
    participant Gemini as Gemini / DeepSeek API

    User->>Widget: Nhập câu hỏi (hoặc bấm Quick Chip)
    Widget->>Ctrl: POST /api/v1/ai/chat { message, history }
    Ctrl->>Svc: sendMessage(request)

    alt Có ít nhất một API key
        loop Từng model không cooldown, còn thời gian trong 25s
            Svc->>Gemini: Gọi model (8192 token đầu ra)
            alt Trả lời hoàn tất
                Gemini-->>Svc: Câu trả lời đầy đủ
            else Bị cắt / lỗi HTTP / timeout
                Svc->>Svc: Đặt cooldown nếu lỗi, sang model kế tiếp
            end
        end
        Svc->>Svc: BuildAdviceValidator.validate()
        opt Cấu hình sai và mới dùng <= 8s
            Svc->>Gemini: Gọi lại 1 lần kèm lỗi cần sửa
        end
        Svc-->>Ctrl: ChatResponse { reply, recommended_product_ids, warnings }
        Ctrl-->>Widget: 200 OK
        Widget-->>User: Câu tư vấn + thẻ sản phẩm
    else Chưa cấu hình API key nào (Chế độ Local Dev)
        Svc->>Svc: generateFallbackResponse(userMessage)
        Svc-->>Ctrl: ChatResponse { reply: localMockText, isFallback: true }
        Ctrl-->>Widget: 200 OK
        Widget-->>User: Hiển thị câu trả lời mẫu thông minh
    end
```

---

## 4. Thiết kế Chi tiết Logic & Prompt Engineering (Store Catalog Grounding)

### 4.1. Cơ chế Đưa Kho hàng vào Ngữ cảnh (Inventory Grounding)
Nhằm đảm bảo AI **chỉ tập trung tư vấn những mặt hàng website đang kinh doanh và có sẵn trong kho**, hệ thống trích xuất thông tin các sản phẩm active (`ProductRepository.findByIsActiveTrueAndDeletedAtIsNull()` hoặc `MOCK_PRODUCTS`) và tạo khối dữ liệu `[DANH SÁCH MẶT HÀNG ĐANG CÓ SẴN TRONG KHO SMARTPC]`.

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

* Endpoint: `https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key={API_KEY}`
* Request Body gửi sang Gemini:
```json
{
  "systemInstruction": {
    "parts": [{ "text": "Hệ thống prompt chuyên gia SmartPC kèm danh mục kho hàng..." }]
  },
  "contents": [
    {
      "role": "user",
      "parts": [{ "text": "Tin nhắn của khách hàng" }]
    }
  ],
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
1. **Phân tích Intent Danh mục:** Quét từ khóa tự nhiên để nhận diện danh mục phần cứng chính (`GPU`, `CPU`, `RAM`, `MOTHERBOARD`, `SSD_M2`, `PSU`, `CASE`, `CPU_COOLER`).
2. **Khớp nối sản phẩm AI đề xuất:** Quét các tên mã linh kiện được AI đề xuất trong câu trả lời (`aiData.reply`), trích xuất sản phẩm thực tế trong kho hàng và đẩy lên đầu danh sách hiển thị.
3. **Fallback hiển thị:** Nếu không tìm thấy tên chính xác bằng chuỗi thô, tự động nạp các sản phẩm thuộc danh mục nhận diện được hoặc theo mức ngân sách, đảm bảo lưới sản phẩm không bao giờ bị rỗng 0 kết quả khi người dùng tìm kiếm theo ngữ cảnh.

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

**Chuỗi model** (hằng số `MODEL_CHAIN`):

| Thứ tự | Nhà cung cấp | Model | Thinking | Timeout |
| :--- | :--- | :--- | :--- | :--- |
| 1 | Gemini | `gemini-3.5-flash-lite` | `low` | 8s |
| 2 | Gemini | `gemini-3.1-flash-lite` | `low` | 7s |
| 3 | DeepSeek (dự phòng) | `deepseek-flash` | tắt (`thinking.type = disabled`) | 12s |
| 4 | Gemini | `gemini-3-flash-preview` | `low` | 15s |

DeepSeek đứng trước model Gemini cuối: khi Gemini nghẽn, các model của Gemini thường nghẽn cùng lúc, và timeout của hai model đầu (tối đa 15s) vẫn chừa ít nhất 10s cho DeepSeek. Nhà cung cấp chưa có key thì bị bỏ qua.

* **DeepSeek:** `POST https://api.deepseek.com/chat/completions`, header `Authorization: Bearer`, `max_tokens = 8192`. Key nằm ở biến `DEEPSEEK_API_KEY` trong `.env` (không đưa vào git), chỉ backend đọc; không tạo biến `VITE_*` cho key này.
* Ngày 2026-12-24, key DeepSeek hợp lệ nhưng tài khoản hết số dư (HTTP 402), nên chưa có số đo tốc độ thật của DeepSeek.

1. **Giới hạn tổng 25 giây:** timeout mỗi lần gọi = `min(timeout của model, thời gian còn lại)`, tính cho cả lần gọi chứ không phải mỗi lần đọc (DeepSeek gửi dòng trống giữ kết nối khi quá tải). Hết giờ thì trả fallback.
2. **Cooldown trong bộ nhớ server:** 429 nghỉ 30 phút nếu hết hạn mức ngày, còn lại nghỉ 60 giây; 400–404 (gồm 402 hết số dư) nghỉ 10 phút; 5xx nghỉ 45 giây; timeout hoặc lỗi mạng nghỉ 15 giây (một lần treo chưa đủ để kết luận model hỏng). Model đang nghỉ bị bỏ qua ngay.
3. **Câu trả lời chưa hoàn tất** (Gemini `finishReason` khác `STOP`, DeepSeek `finish_reason` khác `stop`): thử model kế tiếp. Nếu không model nào trả đủ, dùng bản dài nhất đã nhận và đặt `is_truncated = true`; giao diện ghi rõ câu trả lời bị ngắt và có nút thử lại.
4. **Cache 5 phút (Caffeine, tối đa 200 mục):** chỉ áp dụng khi `history` rỗng và câu trả lời đầy đủ, không phải fallback, không có cảnh báo. Khóa là câu hỏi đã trim và viết thường.
5. **Frontend không gọi trùng:** các lần gọi cùng câu hỏi, không có `history`, đang chạy thì dùng chung một Promise (React StrictMode hiện gửi 2 request mỗi lần tìm). `AISearchPage` bỏ kết quả của truy vấn cũ khi người dùng đã tìm câu mới.
6. **Frontend tin kết quả backend:** `aiChatService` gọi backend với timeout 30 giây; backend trả `ChatResponse` hợp lệ, kể cả fallback, thì dùng luôn. Chỉ gọi thẳng Gemini (3 model Gemini ở bảng trên, không có DeepSeek) khi đồng thời: đang chạy dev (`import.meta.env.DEV`) và backend không phản hồi (lỗi mạng, hoặc lỗi 5xx không có body `ApiResponse`). Bản build production không được chứa `VITE_GEMINI_API_KEY`.

### 4.6. Kiểm tra Cấu hình ở Server (`BuildAdviceValidator`, v1.1)

Prompt bổ sung luật: tổng giá 90–103% ngân sách, CPU không có đồ họa tích hợp phải kèm card màn hình, mỗi giải thích tối đa 25 từ. Khi đo thử, model vẫn có lần vi phạm (tổng 21,8 triệu cho ngân sách 15 triệu; Ryzen 5 7500F không kèm card), nên server phải tự kiểm tra bằng dữ liệu DB.

* **Tính trước cho AI (`BuildFeasibilityCalculator`):** từ sản phẩm còn hàng trong DB, server tính bộ PC đủ món rẻ nhất khi có card rời và khi dùng đồ họa tích hợp (khớp socket, loại RAM, cỡ mainboard với case), rồi thêm hai mức giá và tên linh kiện vào cuối prompt. Nếu câu hỏi có ngân sách, thêm kết luận rõ ràng: đủ cho card rời, chỉ đủ cho đồ họa tích hợp, hoặc không đủ. Lý do: khi đo thử, AI tự cộng sai (ghi 14,5 triệu cho bộ 20,5 triệu).
* **Phạm vi kiểm tra:** chỉ chạy khi danh sách đề xuất có từ 5 danh mục trở lên trong `CPU`, `MOTHERBOARD`, `RAM`, `GPU`, `SSD_M2`/`SSD_SATA`, `PSU`, `CASE`. Câu hỏi về linh kiện lẻ hoặc lý thuyết không bị ảnh hưởng.

| Kiểm tra | Điều kiện vi phạm |
| :--- | :--- |
| Ngân sách | Tổng giá DB > 105% ngân sách, mỗi danh mục lấy món rẻ nhất. Khoảng "15-20 triệu" lấy cận trên; "trên X triệu" không kiểm tra |
| Xuất hình | CPU có `integrated_graphics = false` và không có `GPU` |
| Tương thích | `PCBuilderEvaluationService` trả vi phạm mức `ERROR`. Bỏ qua khi AI đưa nhiều lựa chọn cho cùng một danh mục |

* **Xử lý:** vi phạm thì gọi lại AI đúng 1 lần kèm danh sách lỗi, chỉ khi câu đầu mất không quá 8 giây, và lần sửa cũng tối đa 8 giây. Không gọi lại khi ngân sách thấp hơn cả bộ PC rẻ nhất, vì sửa cũng không đạt. Vẫn sai hoặc hết giờ thì trả câu trả lời kèm `warnings` để giao diện hiển thị.
* **Trung thực về ngân sách:** nếu kho không đủ linh kiện cho cấu hình có card rời trong ngân sách, AI phải nói rõ và đề xuất cấu hình dùng đồ họa tích hợp.
* Nhãn "Đã đối soát tương thích" trên `/ai-search` chỉ hiện khi `is_build_verified = true`: câu trả lời là một cấu hình đã qua đủ kiểm tra và không có `warnings`.

### 4.7. Hiển thị Dùng chung cho `/ai-search` và Chat Popup (v1.1)

1. `resolveChatAdvice(response)` trả `{ cleanReply, products }`; cả hai nơi đều gọi hàm này, bỏ đoạn xử lý riêng trong `AISearchPage` và `AIChatWidget`.
2. `ChatAdviceRenderer` có thêm `variant`: `page` (mặc định) và `compact`. Popup dùng `compact`: thẻ sản phẩm nằm ngay dưới linh kiện tương ứng, ảnh 64px, hai nút xếp dưới giá để vừa khung 420px. Bộ hiển thị hỗ trợ tiêu đề `#`–`####`, danh sách đánh số, gạch đầu dòng con và đường kẻ `---`.
3. `AIChatWidget` lưu `products`, `warnings`, `is_truncated` theo từng tin nhắn, bỏ `renderFormattedContent`. Bong bóng của AI rộng hết khung; bong bóng người dùng giữ nguyên. Khi có câu trả lời mới, khung chat cuộn tới đầu câu đó.
4. Nút "Thêm giỏ" và "Builder" trên `ChatProductCard` hiện chỉ báo thành công mà không làm gì. Sửa để gọi `useCartStore.addItemAndSync` và `usePCBuilderStore.selectProduct`, cùng cách xử lý lỗi như `ProductCard`.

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
    {
      "role": "user",
      "content": "Chào SmartPC"
    },
    {
      "role": "assistant",
      "content": "Chào bạn! Mình có thể hỗ trợ bạn tư vấn linh kiện hoặc xây dựng dàn PC nào hôm nay?"
    }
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

`reply` không còn chứa khối JSON `recommended_product_ids`; backend đã tách ra trường riêng và chỉ giữ mã có trong DB.

---

## 6. Thiết kế Cơ sở Dữ liệu

Phân hệ Chat AI hoạt động theo cơ chế **Stateless / In-Memory Session**: Lịch sử hội thoại được lưu tại State của Frontend (React Session/State) và gửi kèm trong mảng `history` khi cần duy trì ngữ cảnh. Không yêu cầu thay đổi lược đồ database quan hệ.

---

## 7. Kịch bản Kiểm thử (Test Cases)

| Mã Test | Kịch bản kiểm thử | Dữ liệu đầu vào | Kết quả kỳ vọng |
| :--- | :--- | :--- | :--- |
| **`TC-CHAT-01`** | Gửi tin nhắn hợp lệ khi có API Key | `message = "Tư vấn máy 15tr"` | Trả về 200 OK, `reply` không rỗng, `is_fallback = false`. |
| **`TC-CHAT-02`** | Gửi tin nhắn khi chưa cấu hình Key | Không truyền `GEMINI_API_KEY` | Trả về 200 OK với câu trả lời fallback, `is_fallback = true`. |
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
| **`TC-CHAT-15`** | Backend trả fallback | Unit test `aiChatService` | Không gọi thẳng Gemini. |
| **`TC-CHAT-16`** | Build production | Tìm key trong `frontend/dist` | Không có API key. |
| **`TC-CHAT-17`** | Các model Gemini đứng trước lỗi 503 | Gemini và DeepSeek giả lập | Trả câu của DeepSeek, `is_fallback = false`; request tắt thinking. |
| **`TC-CHAT-18`** | DeepSeek hết số dư | DeepSeek giả lập trả 402 | Sang model kế tiếp; câu hỏi sau không gọi lại DeepSeek trong thời gian nghỉ. |
| **`TC-CHAT-19`** | Ngân sách không đủ cho card rời | Kho giả lập, 15 triệu | Prompt ghi rõ không đủ cho card rời và mức tối thiểu để có card rời. |
| **`TC-CHAT-20`** | Ngân sách thấp hơn mọi bộ PC | Kho giả lập, 8 triệu | Chỉ gọi AI 1 lần, có cảnh báo vượt ngân sách. |
