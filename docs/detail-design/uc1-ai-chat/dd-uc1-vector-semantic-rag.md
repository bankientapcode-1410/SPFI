# TÀI LIỆU THIẾT KẾ CHI TIẾT CHỨC NĂNG (SUB-DD)
## UC1 - Tìm kiếm Ngữ nghĩa Vector (kNN) & RAG cho AI Chat

### Agent Context Card
* **Mã tài liệu:** `DD-UC1-VECTOR-RAG` — **Phiên bản:** `v1.0` — **Trạng thái:** Đã triển khai (2026-12-26)
* **DD Check:** PASS (2026-12-26) — đã đối chiếu: `sdd.md`, `dd-uc1-ai-chat`, `dd-uc1-search-mode`, `dd-uc5-product-catalog`, `dd-uc5-embedding-and-es-sync`, `plan-uc1-uc5-search-vector-infra`, `AGENTS.md`, code Backend/Frontend (kèm Reviewer độc lập; đã sửa đủ `BLOCKER` B1–B3, B7 và các `MINOR` liên quan)
* **Parent DD:** [dd-uc1-ai-chat.md](../dd-uc1-ai-chat.md) (Mục 1.1, 4.1, 4.4, 4.8, 5)
* **WBS:** `7.3.3` (Truy vấn Vector Similarity Search), `7.3.4` (AI suy luận dựa trên RAG retrieval)
* **Owned Files:**
  * Backend mới:
    * `backend/src/main/java/com/smartpc/modules/ai/dto/SemanticSearchRequest.java`
    * `backend/src/main/java/com/smartpc/modules/ai/dto/SemanticSearchItemDTO.java`
    * `backend/src/main/java/com/smartpc/modules/ai/dto/SemanticSearchResponse.java`
    * `backend/src/main/java/com/smartpc/modules/ai/service/ProductSemanticSearchService.java`
  * Backend sửa:
    * `backend/src/main/java/com/smartpc/modules/product/search/ElasticsearchProductClient.java` (thêm `searchKnn`)
    * `backend/src/main/java/com/smartpc/modules/ai/service/BuildFeasibilityCalculator.java` (mở rộng `Feasibility` trả thêm `List<Product> cheapestParts`)
    * `backend/src/main/java/com/smartpc/modules/ai/service/GeminiChatService.java` (tích hợp RAG retrieval Top-K thay vì luôn nhồi toàn bộ kho; bỏ `@Autowired` ở constructor 4 tham số cũ)
    * `backend/src/main/java/com/smartpc/modules/ai/controller/AIChatController.java` (thêm `POST /api/v1/ai/search`)
  * Frontend sửa:
    * `frontend/src/services/productService.ts` (nâng cấp `getOtherRecommendedProducts` gọi `POST /api/v1/ai/search`)
    * `frontend/src/features/ai-chat/aiChat.test.tsx` (cập nhật `TC-CHAT-22`, `TC-CHAT-24` + kiểm thử mới)
  * Test: `ProductSemanticSearchServiceTest.java`, `GeminiChatServiceRagTest.java`
* **Shared / Read-only Dependencies:** `GeminiEmbeddingModel.java` (Sub-DD 1), `ProductRepository.java` (dùng `findAllActiveWithCategory()`, `findAllActiveWithCategoryByIds`), `ProductEmbeddingRepository.java` (dùng `findByEmbeddingModelAndDimensions` do Sub-DD 1 khai báo), `ProductMapper.java`, `ProductKeywordQuery.java`, `BuildAdviceValidator.java`, `SecurityConfig.java` (đã cho phép `/api/v1/ai/**`), `ErrorCode.java`
* **Test Target:** `TC-CHAT-48..55`, cập nhật `TC-CHAT-22`, `TC-CHAT-24`

---

## 1. Mục tiêu & Phạm vi

### 1.1. Hiện trạng
* `GeminiChatService.java` hiện gọi `productRepository.findByIsActiveTrueAndDeletedAtIsNull()` và nhồi toàn bộ danh sách kho hàng (~14.000 token cho 97 sản phẩm) vào `systemInstruction` ở mỗi câu hỏi.
* Chưa có endpoint `POST /api/v1/ai/search` được nêu trong `sdd.md` Mục 4.
* Lưới **"Sản phẩm đề xuất khác"** trên `/ai-search` hiện tải `GET /api/v1/products?category=...&size=48` rồi lọc bằng regex ở Frontend thay vì tìm theo độ tương tự ngữ nghĩa vector.

### 1.2. Mục tiêu thiết kế
1. **Vector Similarity Search 3 tầng (`ProductSemanticSearchService`):** ưu tiên **Elasticsearch kNN** (`dense_vector` 768 chiều, cosine) → fallback **MySQL `product_embeddings` cosine trên RAM** → fallback **`ProductKeywordQuery`** (cho API `/api/v1/ai/search`) hoặc **toàn kho** (cho `GeminiChatService`) khi chưa có API key hoặc chưa có vector.
2. **RAG Context cho `GeminiChatService`:** chỉ đưa Top-K sản phẩm liên quan nhất vào prompt (giảm token, tăng tốc độ và giảm nhiễu), nhưng riêng câu hỏi Build PC vẫn lấy Top-K cho **từng nhóm danh mục cốt lõi** hợp nhất với bộ rẻ nhất từ `BuildFeasibilityCalculator` để AI không bao giờ thiếu linh kiện.
3. **Mở endpoint `POST /api/v1/ai/search`** và nối lưới "Sản phẩm đề xuất khác" trên `/ai-search` sang endpoint này.
4. **Giữ nguyên tạm hoãn FPT AI Factory v1.3** và giữ nguyên 100% tương thích ngược cho `GeminiChatServiceTest`, `GeminiChatServiceModelChainTest`.

---

## 2. Sơ đồ Lớp & Sơ đồ Tuần tự

### 2.1. Class Diagram

```mermaid
classDiagram
    class AIChatController {
        -GeminiChatService chatService
        -ProductSemanticSearchService semanticSearchService
        +chat(ChatRequest) ResponseEntity~ApiResponse~ChatResponse~~
        +search(SemanticSearchRequest) ResponseEntity~ApiResponse~SemanticSearchResponse~~
    }

    class ProductSemanticSearchService {
        -GeminiEmbeddingModel embeddingModel
        -ElasticsearchProductClient esClient
        -ProductEmbeddingRepository embeddingRepository
        -ProductRepository productRepository
        -ProductMapper productMapper
        -Cache~String, float[]~ queryVectorCache
        +search(SemanticSearchRequest) SemanticSearchResponse
        +retrieveForQuery(String query, int limit) List~Product~
        +retrieveForBuild(String query, int perCategoryLimit) List~Product~
        -cosineSimilarity(float[] a, List~Float~ b) double
    }

    class GeminiChatService {
        -ProductSemanticSearchService semanticSearchService
        -BuildFeasibilityCalculator feasibilityCalculator
        -BuildAdviceValidator buildAdviceValidator
        +sendMessage(ChatRequest) ChatResponse
        -resolveCatalogContext(String userMessage, Feasibility feasibility) String
    }

    class ElasticsearchProductClient {
        +searchKnn(float[] queryVector, int k, int numCandidates, List~Map~ filters) Optional~List~KnnHit~~
    }

    class KnnHit {
        <<record>>
        +String productId
        +double score
    }

    class SemanticSearchRequest {
        +String query
        +Integer limit
        +List~String~ excludeIds "@JsonProperty(exclude_ids)"
    }

    class SemanticSearchResponse {
        +String engine
        +List~SemanticSearchItemDTO~ items
    }

    class SemanticSearchItemDTO {
        +ProductSummaryDTO product
        +double score
    }

    AIChatController --> GeminiChatService
    AIChatController --> ProductSemanticSearchService
    GeminiChatService --> ProductSemanticSearchService
    ProductSemanticSearchService --> ElasticsearchProductClient
    ProductSemanticSearchService ..> SemanticSearchRequest
    ProductSemanticSearchService ..> SemanticSearchResponse
    SemanticSearchResponse *-- SemanticSearchItemDTO
```

### 2.2. Sequence Diagram — `POST /api/v1/ai/search` & RAG trong `GeminiChatService`

```mermaid
sequenceDiagram
    actor User as "Khách hàng"
    participant FE as "AISearchPage / productService"
    participant Ctrl as "AIChatController"
    participant Sem as "ProductSemanticSearchService"
    participant Emb as "GeminiEmbeddingModel"
    participant ES as "Elasticsearch 8 (kNN)"
    participant DB as "MySQL (product_embeddings)"

    User->>FE: "Tìm 'Card chiến game AAA dưới 8 triệu'"
    FE->>Ctrl: "POST /api/v1/ai/search { query, limit: 8, exclude_ids }"
    Ctrl->>Sem: "search(request)"
    Sem->>Emb: "embedQuery(query) (cache Caffeine 5 phút)"
    alt "Có queryVector"
        Sem->>ES: "searchKnn(queryVector, k, numCandidates, filter)"
        alt "ES khả dụng và có kết quả"
            ES-->>Sem: "Top-K (productId, score)"
            Sem->>DB: "Hydrate Product active"
            Sem-->>Ctrl: "engine = ELASTICSEARCH_KNN"
        else "ES tắt / lỗi / rỗng"
            Sem->>DB: "Đọc product_embeddings (cùng model, 768 chiều)"
            Sem->>Sem: "Tính cosine similarity, lọc >= 0.30"
            Sem-->>Ctrl: "engine = MYSQL_VECTOR"
        end
    else "Thiếu key / chưa có embedding nào"
        Sem->>DB: "Fallback ProductKeywordQuery"
        Sem-->>Ctrl: "engine = KEYWORD_FALLBACK"
    end
    Ctrl-->>FE: "200 OK ApiResponse<SemanticSearchResponse>"
```

---

## 3. Thiết kế Logic & Thuật toán

### 3.1. Cache Query Vector & Chuỗi Retrieval 3 tầng
* **Cache query embedding:** Caffeine `expireAfterWrite(5 phút)`, `maximumSize(200)`. Khóa là `query.trim().toLowerCase(Locale.ROOT)`.
* **Pre-filter từ câu hỏi (`ProductKeywordQuery.parse(query, null)`):** lấy `categories`, `brands`, `minPrice`, `maxPrice` để áp làm `filter` trong ES kNN (hoặc điều kiện lọc trên RAM đối với MySQL cosine). Nếu kết quả sau pre-filter `< min(3, limit)` và không phải câu hỏi hỏi đích danh 1 hãng/giá chặt → nới bỏ pre-filter `categories`/`brands` (chỉ giữ `is_active = true` và `exclude_ids`) để không bỏ sót sản phẩm liên quan.
* **Tầng 1 — `ELASTICSEARCH_KNN`:**
  * Yêu cầu `esClient.isAvailable()` và `esClient.countDocuments() > 0`.
  * `k = Math.min(limit + 10, 100)`, `num_candidates = Math.max(50, k * 4)`. Đẩy `excludeIds` vào `knn.filter` bằng `{ "bool": { "must_not": [{ "ids": { "values": excludeIds } }] } }` để không bị cạn `k`.
  * `searchKnn` định nghĩa `record KnnHit(String productId, double score)`, đọc `hits.hits[]._id` và `hits.hits[]._score`. Vì ES 8 trả cosine `_score = (1 + cos) / 2` trong `[0, 1]`, quy đổi về cosine gốc `cos = 2.0 * _score - 1.0` để đồng nhất thang điểm với `MYSQL_VECTOR`.
  * Query `POST /{index}/_search` với `"_source": false` và block `"knn"`; hydrate `Product` từ MySQL (`findAllActiveWithCategoryByIds`), giữ thứ tự score giảm dần, loại `excludeIds`, cắt `limit`.
* **Tầng 2 — `MYSQL_VECTOR`:**
  * Tải toàn bộ `product_embeddings` có `embedding_model = currentModel` và `dimensions = 768` (`findByEmbeddingModelAndDimensions`), đối chiếu với map sản phẩm active chưa xóa từ `productRepository.findAllActiveWithCategory()` (tránh `LazyInitializationException` khi map sang `ProductSummaryDTO`).
  * Tính Cosine Similarity: $\text{score} = \frac{a \cdot b}{\|a\|\|b\|}$ (trả `0` nếu norm bằng `0` hoặc lệch chiều).
  * Lọc `score >= 0.30` (ngưỡng nhiễu tối thiểu cho `gemini-embedding-001` đã L2-normalize), loại `excludeIds`, sắp giảm dần theo `score`, lấy `limit`.
* **Tầng 3 — Fallback:**
  * Với `POST /api/v1/ai/search`: `KEYWORD_FALLBACK` — dùng `ProductKeywordQuery` trên `productRepository` (nếu rỗng hoặc lỗi thì lấy sản phẩm active có `benchmark_score` cao nhất hoặc mới nhất phù hợp danh mục/hãng); **không trả 500** khi chưa có key embedding hoặc chưa sync vector.
  * Với `GeminiChatService`: trả danh sách rỗng để caller tự rơi về `getStoreCatalogContext()` toàn kho hiện tại.

### 3.2. RAG Context Builder trong `GeminiChatService`
* **Phân loại câu hỏi (`isBuildQuery(userMessage)`):**
  * Trả `true` nếu câu hỏi khớp từ khóa build (`build`, `cấu hình`, `dàn`, `lắp máy`, `ráp máy`, `trọn bộ`, `nguyên bộ`), HOẶC có ngân sách ≥ `8.000.000` mà `ProductKeywordQuery` không nhận ra danh mục linh kiện lẻ cụ thể.
* **Nếu `isBuildQuery == true`:** gọi `semanticSearchService.retrieveForBuild(userMessage, 6)`:
  * Lấy tối đa `6` sản phẩm gần nhất theo vector cho từng nhóm trong 8 nhóm (`CPU`, `MOTHERBOARD`, `RAM`, `GPU`, `SSD` gộp `SSD_M2`/`SSD_SATA`, `PSU`, `CASE`, `CPU_COOLER`).
  * Mở rộng `BuildFeasibilityCalculator.Feasibility` thêm trường `List<Product> cheapestParts` (tập hợp dedup các linh kiện từ bộ rẻ nhất có card rời và bộ dùng đồ họa tích hợp) để hợp nhất với kết quả RAG theo `product_id`.
  * Bảo đảm model luôn có đủ các nhóm linh kiện tương thích (7 nhóm cốt lõi + tản nhiệt tùy chọn) để lên cấu hình, không vượt ngân sách giả tạo.
* **Nếu `isBuildQuery == false`:** gọi `semanticSearchService.retrieveForQuery(userMessage, 24)` lấy Top-24 sản phẩm liên quan nhất theo vector similarity.
* **Fallback an toàn:** nếu `semanticSearchService == null` hoặc danh sách RAG rỗng → dùng `getStoreCatalogContext()` toàn kho như cũ.
* **Không thay đổi độ chính xác kiểm tra:** `BuildFeasibilityCalculator.assess(...)` và `BuildAdviceValidator.validate(...)` **vẫn đọc toàn bộ kho** từ `ProductRepository`.
* **Tương thích ngược constructor:** giữ nguyên cả hai constructor hiện tại của `GeminiChatService` (để `GeminiChatServiceTest` và `GeminiChatServiceModelChainTest` không vỡ); **bỏ `@Autowired` khỏi constructor 4 tham số cũ** và gắn `@Autowired` duy nhất lên constructor 5 tham số mới có `ProductSemanticSearchService` (cho phép `null`).

### 3.3. Frontend `productService.getOtherRecommendedProducts`
* Gọi `POST /api/v1/ai/search` với `{ query, limit: 8, exclude_ids: recommended.map(p => p.product_id) }` và `timeout: 10_000`.
* Server trả `2xx` có `data.items` → trả `data.items.map(i => i.product)`.
* Server trả `2xx` có `data.items` → trả `data.items.map(i => i.product)` (nếu `data?.items` thiếu hoặc rỗng → trả `[]` để hiển thị `"Chưa có sản phẩm khác phù hợp."`).
* Lỗi backend offline (`!isRequestTimeout(err) && isBackendOfflineError(err)`) → fallback sang lọc trên `MOCK_PRODUCTS` như hiện tại (`TC-CHAT-25`).
* Lỗi server (`4xx`/`5xx`) hoặc timeout → ném nguyên lỗi để `AISearchPage` hiện `RetryNotice` `"Không tải được sản phẩm đề xuất khác."` + `"Thử lại"` (`TC-CHAT-24`).
* Lưu ý kiểm thử Frontend: trong `aiChat.test.tsx`, các mock `apiClient.post` cần phân nhánh theo URL (`/api/v1/ai/chat` vs `/api/v1/ai/search`).

---

## 4. Đặc tả REST API

### `POST /api/v1/ai/search`
* **Xác thực:** Công khai (`PermitAll`, khớp `/api/v1/ai/**` trong `SecurityConfig.java`).
* **Request Body (`SemanticSearchRequest`):**
```json
{
  "query": "Card màn hình dưới 8 triệu chơi mượt game AAA",
  "limit": 8,
  "exclude_ids": ["e0000001-0000-0000-0000-000000000016"]
}
```
  * `query`: `@NotBlank`, `@Size(max = 500)`
  * `limit`: tùy chọn, mặc định `8`, `@Min(1) @Max(24)`
  * `exclude_ids`: tùy chọn (`@JsonProperty("exclude_ids")`), mặc định `[]`, `@Size(max = 50)`
* **Response (`200 OK`):**
```json
{
  "success": true,
  "status_code": 200,
  "message": "Tìm kiếm ngữ nghĩa thành công",
  "data": {
    "engine": "ELASTICSEARCH_KNN",
    "items": [
      {
        "product": {
          "product_id": "e0000001-0000-0000-0000-000000000017",
          "name": "Card màn hình ASUS Dual GeForce RTX 3060 White OC 12GB GDDR6",
          "brand": "ASUS",
          "category_code": "GPU",
          "category_name": "Card màn hình (VGA)",
          "image_url": "/images/products/e0000001-0000-0000-0000-000000000017.jpg",
          "price": 7290000,
          "in_stock": true,
          "benchmark_score": 72.0,
          "key_specs": { "vram_gb": 12, "tdp_w": 170, "length_mm": 200 }
        },
        "score": 0.8421
      }
    ]
  },
  "timestamp": "2026-12-26T18:50:00"
}
```
* **Lỗi Validation (`400 Bad Request`):** `error_code = "VALIDATION_ERROR"` khi `query` rỗng, > 500 ký tự, hoặc `limit` ngoài `[1, 24]`.

---

## 5. Thiết kế Dữ liệu / Giao tiếp ES

Tái sử dụng bảng MySQL `product_embeddings` và index Elasticsearch `smartpc_products` (`embedding_vector: dense_vector(768, cosine)`). Không thêm migration DB mới.

Mẫu body `POST /{index}/_search` (Elasticsearch kNN):
```json
{
  "size": 18,
  "_source": false,
  "knn": {
    "field": "embedding_vector",
    "query_vector": [0.012, -0.045],
    "k": 18,
    "num_candidates": 72,
    "filter": [
      { "term": { "is_active": true } },
      { "terms": { "category_code": ["GPU"] } },
      { "range": { "price": { "lte": 8000000 } } }
    ]
  }
}
```

---

## 6. Kịch bản Kiểm thử (Test Cases)

| Mã Test | File test | Kịch bản | Kỳ vọng |
| :--- | :--- | :--- | :--- |
| **`TC-CHAT-48`** | `ProductSemanticSearchServiceTest` | ES online có vector | Trả `engine = ELASTICSEARCH_KNN`, hydrate từ MySQL đúng thứ tự score, loại `exclude_ids` |
| **`TC-CHAT-49`** | `ProductSemanticSearchServiceTest` | ES tắt/lỗi, MySQL có embedding | Tự fallback `MYSQL_VECTOR`, xếp đúng cosine giảm dần, loại score `< 0.30` hoặc sai model |
| **`TC-CHAT-50`** | `ProductSemanticSearchServiceTest` | Thiếu key embedding hoặc DB chưa có vector | Trả `engine = KEYWORD_FALLBACK`, không trả 500 |
| **`TC-CHAT-51`** | `ProductSemanticSearchServiceTest` | Gọi 2 lần cùng query (khác hoa thường/khoảng trắng) | `GeminiEmbeddingModel.embedQuery` chỉ được gọi 1 lần (Caffeine cache) |
| **`TC-CHAT-52`** | `ProductSemanticSearchServiceTest` / Controller test | `POST /api/v1/ai/search` với `query` rỗng / > 500 ký tự / `limit = 25` | Trả `400 VALIDATION_ERROR` |
| **`TC-CHAT-53`** | `GeminiChatServiceRagTest` | Câu hỏi linh kiện lẻ (`"card dưới 8 triệu"`) | Prompt gửi Gemini chỉ chứa tập RAG Top-24, không nhồi toàn bộ kho |
| **`TC-CHAT-54`** | `GeminiChatServiceRagTest` | Câu hỏi build PC (`"build pc gaming 15 triệu"`) | Gọi `retrieveForBuild`, prompt có đủ nhóm linh kiện cốt lõi + kết quả `BuildFeasibilityCalculator` |
| **`TC-CHAT-55`** | `GeminiChatServiceRagTest`, `aiChat.test.tsx` | RAG rỗng → fallback toàn kho; FE `getOtherRecommendedProducts` gọi `POST /api/v1/ai/search` | Giữ nguyên câu trả lời hợp lệ; FE gửi `{ query, limit: 8, exclude_ids }`, xử lý `500`/timeout/offline đúng (`TC-CHAT-22`, `TC-CHAT-24`) |
