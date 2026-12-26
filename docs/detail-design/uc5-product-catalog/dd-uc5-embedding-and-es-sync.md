# TÀI LIỆU THIẾT KẾ CHI TIẾT CHỨC NĂNG (SUB-DD)
## UC5 - Cấu hình Gemini EmbeddingModel & Đồng bộ Elasticsearch

### Agent Context Card
* **Mã tài liệu:** `DD-UC5-EMBEDDING-ES-SYNC` — **Phiên bản:** `v1.0` — **Trạng thái:** Đã triển khai (2026-12-26)
* **DD Check:** PASS (2026-12-26) — đã đối chiếu: `sdd.md`, `dd-uc1-ai-chat`, `dd-uc1-search-mode`, `dd-uc5-product-catalog`, `plan-uc1-uc5-search-vector-infra`, `AGENTS.md`, code Backend/Frontend (kèm Reviewer độc lập; đã sửa đủ `BLOCKER` B1–B7 và các `MINOR` liên quan)
* **Parent DD:** [dd-uc5-product-catalog.md](../dd-uc5-product-catalog.md) (Mục 4.4, 4.6, 5, 6, 7)
* **WBS:** `7.2.4` (Tự động đồng bộ Embedding Vector), `7.2.6` (Đồng bộ lại Vector thủ công & toàn bộ)
* **Owned Files:**
  * Hạ tầng & Config: `docker-compose.yml`, `backend/src/main/resources/application.yml`, `.env.example`, `scripts/dev.ps1` (chỉ thêm hiển thị trạng thái cổng `9200` trong `-Mode check`)
  * Migration: `backend/src/main/resources/db/migration/V19__reset_mock_embeddings_pending.sql`
  * Backend mới:
    * `backend/src/main/java/com/smartpc/modules/ai/service/GeminiEmbeddingModel.java`
    * `backend/src/main/java/com/smartpc/modules/product/search/ElasticsearchProductClient.java`
    * `backend/src/main/java/com/smartpc/modules/product/search/ElasticsearchProductDocument.java`
    * `backend/src/main/java/com/smartpc/modules/product/dto/response/SearchReindexAcceptedDTO.java`
  * Backend sửa:
    * `backend/src/main/java/com/smartpc/modules/product/service/ProductVectorSyncService.java`
    * `backend/src/main/java/com/smartpc/modules/product/service/ProductAdminService.java`
    * `backend/src/main/java/com/smartpc/modules/product/controller/ProductAdminController.java`
    * `backend/src/main/java/com/smartpc/modules/product/repository/ProductRepository.java` (thêm `findAllActiveWithCategory()`, `findByIdWithCategory(String id)`)
    * `backend/src/main/java/com/smartpc/modules/product/repository/ProductEmbeddingRepository.java` (thêm `findByEmbeddingModelAndDimensions(String embeddingModel, Integer dimensions)`)
    * `backend/src/main/java/com/smartpc/modules/product/entity/ProductEmbedding.java` (đổi default `embeddingModel` → `"gemini-embedding-001"`)
  * Frontend sửa:
    * `frontend/src/features/product-catalog/types/product.types.ts`
    * `frontend/src/services/productAdminService.ts`
    * `frontend/src/features/admin/products/pages/AdminProductListPage.tsx`
  * Test: `GeminiEmbeddingModelTest.java`, `ProductVectorSyncServiceTest.java`, `ElasticsearchProductClientTest.java`, `ProductAdminServiceTest.java`, `AdminProductListPage.test.tsx`, `productAdminService.test.ts`
* **Shared / Read-only Dependencies:** `ErrorCode.java` (tái sử dụng `PROD_NOT_FOUND`, `PROD_SYNC_IN_PROGRESS`, `PROD_BATCH_TOO_LARGE`, `PROD_AI_GATEWAY_ERROR`, `PROD_AI_GATEWAY_TIMEOUT`), `SecurityConfig.java` (đã khóa `/api/v1/admin/**` cho `ROLE_ADMIN`), `AsyncConfig.java` (`vectorSyncExecutor`), `ProductEventListener.java`, `ProductSyncRecoveryJob.java`, `ProductListCacheManager.java`, `CategorySpecSchemaRegistry.java`
* **Test Target:** `TC-PROD-46..53`

---

## 1. Mục tiêu & Phạm vi

### 1.1. Hiện trạng cần hoàn thiện
* Chưa có bean `org.springframework.ai.embedding.EmbeddingModel` nào trong ứng dụng nên `ProductVectorSyncService.java` đang rơi vào nhánh `generateMockVector`, sinh vector ngẫu nhiên thay vì vector ngữ nghĩa thật.
* Hằng `EMBEDDING_MODEL_NAME = "text-embedding-004"` không còn khả dụng trên Gemini API; kiểm tra thực tế với `GEMINI_API_KEY` trong `.env` (2026-12-26) cho thấy model khả dụng là **`gemini-embedding-001`**, hỗ trợ `outputDimensionality = 768`.
* Chưa có service **Elasticsearch 8** trong `docker-compose.yml` và chưa có client đồng bộ tài liệu sản phẩm (kèm vector `dense_vector` 768 chiều) lên Elasticsearch.
* Admin mới có nút đồng bộ lẻ và batch theo trang (`<= 100` ID), chưa có API/nút đồng bộ lại toàn bộ catalog đang bán.

### 1.2. Mục tiêu thiết kế
1. **Embedding thật, bỏ hoàn toàn mock:** Tạo `GeminiEmbeddingModel` (`@Component @Primary implements EmbeddingModel`) gọi trực tiếp Google Gemini REST API `:embedContent` bằng `GEMINI_API_KEY` (header `x-goog-api-key`), chuẩn hóa L2 cho vector 768 chiều. Xóa `generateMockVector` khỏi `ProductVectorSyncService`.
2. **Đồng bộ kép MySQL + Elasticsearch (best-effort ES):** MySQL (`product_embeddings`) là nguồn lưu trữ bền vững chính; mọi thao tác sync/cập nhật/đổi trạng thái/xóa mềm đều đồng bộ sang Elasticsearch `smartpc_products`. Nếu ES tắt hoặc lỗi thì chỉ log `WARN` (circuit breaker 30 giây), **không** rollback transaction MySQL và **không** đánh `FAILED` cho `sync_status`.
3. **Bảo toàn khả năng chạy local không Docker:** `dev.cmd full` và `mvn test` vẫn chạy bình thường khi Elasticsearch không bật.
4. **Không đổi giao diện công khai / không dùng thuật ngữ kỹ thuật trên UI:** Nút mới trên `/admin/products` dùng nhãn `"Đồng bộ tất cả"` (tuân thủ `AGENTS.md` Mục 8).
5. **Tạm hoãn giữ nguyên:** Không động tới FPT AI Factory (`dd-uc1-ai-chat.md` v1.3); chỉ dùng Gemini.

---

## 2. Sơ đồ Lớp & Sơ đồ Tuần tự

### 2.1. Class Diagram

```mermaid
classDiagram
    class EmbeddingModel {
        <<interface>>
        +call(EmbeddingRequest) EmbeddingResponse
        +embed(Document) float[]
        +embed(String) float[]
        +dimensions() int
    }

    class GeminiEmbeddingModel {
        -String geminiApiKey
        -String baseUrl
        -String modelName
        -int targetDimensions
        -Duration timeout
        +call(EmbeddingRequest) EmbeddingResponse
        +embed(Document) float[]
        +embedDocument(String text) float[]
        +embedQuery(String text) float[]
        +isConfigured() boolean
        +getModelName() String
        +getTargetDimensions() int
        -normalizeL2(float[] raw) float[]
    }

    class ProductVectorSyncService {
        -EmbeddingModel embeddingModel
        -ElasticsearchProductClient elasticsearchClient
        -String embeddingModelName
        -int targetDimensions
        +syncProductVector(String productId) VectorSyncResultDTO
        +syncProductVectorAsync(String productId) void
        +processBatchSyncAsync(String jobId, List~String~ productIds) void
        +processReindexAllAsync(String jobId) void
    }

    class ElasticsearchProductClient {
        -boolean enabled
        -String baseUrl
        -String indexName
        -Duration timeout
        -long circuitBreakerMs
        -AtomicLong unavailableUntilMs
        -AtomicBoolean indexEnsured
        +isAvailable() boolean
        +ensureIndexExists() boolean
        +upsertProduct(Product p, List~Float~ vector) boolean
        +deleteProduct(String productId) boolean
        +countDocuments() OptionalLong
    }

    class ElasticsearchProductDocument {
        <<record>>
        +String productId "@JsonProperty(product_id)"
        +String name
        +String brand
        +String categoryCode "@JsonProperty(category_code)"
        +String categoryName "@JsonProperty(category_name)"
        +String description
        +String specsText "@JsonProperty(specs_text)"
        +Map~String, Object~ specs
        +Integer price
        +Double benchmarkScore "@JsonProperty(benchmark_score)"
        +Boolean isActive "@JsonProperty(is_active)"
        +Boolean inStock "@JsonProperty(in_stock)"
        +String createdAt "@JsonProperty(created_at)"
        +List~Float~ embeddingVector "@JsonProperty(embedding_vector)"
    }

    class ProductAdminController {
        +reindexSearch() ResponseEntity~ApiResponse~SearchReindexAcceptedDTO~~
    }

    class ProductAdminService {
        +updateProduct(String id, UpdateProductRequest req) AdminProductDTO
        +updateStatus(String id, boolean isActive) void
        +softDeleteProduct(String id) void
        +triggerReindexSearch() SearchReindexAcceptedDTO
    }

    class SearchReindexAcceptedDTO {
        +String jobId "@JsonProperty(job_id)"
        +int totalProducts "@JsonProperty(total_products)"
        +boolean elasticsearchAvailable "@JsonProperty(elasticsearch_available)"
    }

    EmbeddingModel <|.. GeminiEmbeddingModel
    ProductAdminController --> ProductAdminService
    ProductAdminService --> ProductVectorSyncService
    ProductAdminService --> ElasticsearchProductClient
    ProductAdminService ..> SearchReindexAcceptedDTO
    ProductVectorSyncService --> EmbeddingModel
    ProductVectorSyncService --> ElasticsearchProductClient
    ElasticsearchProductClient ..> ElasticsearchProductDocument
```

### 2.2. Sequence Diagram — Đồng bộ Vector & Elasticsearch khi Lưu / Reindex

```mermaid
sequenceDiagram
    actor Admin as "Admin"
    participant Ctrl as "ProductAdminController"
    participant Adm as "ProductAdminService"
    participant Sync as "ProductVectorSyncService"
    participant Emb as "GeminiEmbeddingModel"
    participant DB as "MySQL (products & product_embeddings)"
    participant ES as "Elasticsearch 8 (smartpc_products)"

    Admin->>Ctrl: "POST /api/v1/admin/products/{id}/sync-vector"
    Ctrl->>Adm: "triggerManualSync(id)"
    Adm->>DB: "UPDATE products SET sync_status='PENDING'"
    Adm->>Sync: "syncProductVector(id)"
    Sync->>DB: "Đọc Product + ProductEmbedding hiện có"
    alt "Hash khớp & cùng model gemini-embedding-001"
        Sync->>DB: "UPDATE products SET sync_status='SYNCED'"
        Sync->>ES: "upsertProduct(product, existingVector) (best-effort)"
        Sync-->>Ctrl: "200 OK (SYNCED)"
    else "Cần sinh vector mới"
        Sync->>Emb: "embedDocument(content)"
        alt "Gemini trả 768 chiều hợp lệ"
            Emb-->>Sync: "float[768] (đã L2-normalize)"
            Sync->>DB: "UPSERT product_embeddings + sync_status='SYNCED'"
            Sync->>ES: "upsertProduct(product, vector) (best-effort)"
            Note over Sync,ES: "Nếu ES tắt/lỗi: chỉ log WARN, giữ SYNCED"
            Sync-->>Ctrl: "200 OK (SYNCED)"
        else "Thiếu key / HTTP 429 / 5xx / timeout"
            Emb-->>Sync: "Exception"
            Sync->>DB: "UPDATE products SET sync_status='FAILED'"
            Sync-->>Ctrl: "502 PROD_AI_GATEWAY_ERROR hoặc 504 PROD_AI_GATEWAY_TIMEOUT"
        end
    end
```

---

## 3. Thiết kế Logic Nội bộ

### 3.1. `GeminiEmbeddingModel`
* Implements `org.springframework.ai.embedding.EmbeddingModel` (đã đối chiếu chữ ký Spring AI `1.0.0-M3`):
  * `public EmbeddingResponse call(EmbeddingRequest request)`: lặp qua `request.getInstructions()`, gọi `embedDocument(text)` cho từng phần tử (`taskType = RETRIEVAL_DOCUMENT`), bọc kết quả bằng `new Embedding(vector, index)` và trả `new EmbeddingResponse(embeddings)`. (Lưu ý: `embed(String)` mặc định của Spring AI gọi qua `call(EmbeddingRequest)`.)
  * `public float[] embed(Document document)` (gọi `embedDocument(document.getContent())`)
  * `public int dimensions()` (trả `targetDimensions`, mặc định `768`)
* Helper public:
  * `public float[] embedDocument(String text)` → `taskType = "RETRIEVAL_DOCUMENT"` (dùng khi index sản phẩm).
  * `public float[] embedQuery(String text)` → `taskType = "RETRIEVAL_QUERY"` (dùng khi tìm kiếm ở UC1).
  * `public boolean isConfigured()`, `public String getModelName()`, `public int getTargetDimensions()`.
* **Nạp API key:** nhận từ `@Value("${smartpc.ai.gemini.api-key:}")`; trong `@PostConstruct`, nếu rỗng hoặc chứa `"dummy_key"` thì tự đọc `GEMINI_API_KEY` từ `.env` hoặc `../.env` (cùng cơ chế với `LlmClient.java`).
* **Endpoint & Header:** `POST {baseUrl}/v1beta/models/{modelName}:embedContent`, header `Content-Type: application/json` và `x-goog-api-key: <key>` (không đặt key trên URL để tránh rò rỉ trong log).
* **Request Body:**
```json
{
  "model": "models/gemini-embedding-001",
  "content": { "parts": [{ "text": "Linh kiện máy tính: ..." }] },
  "taskType": "RETRIEVAL_DOCUMENT",
  "outputDimensionality": 768
}
```
* **Response Parsing:** đọc `embedding.values[]` thành `float[]`. Nếu rỗng hoặc sai kích thước (`!= targetDimensions`) → ném `IllegalStateException("Kích thước vector không hợp lệ: ...")`.
* **Chuẩn hóa L2:** với `outputDimensionality = 768` (rút gọn Matryoshka từ 3072 chiều), tính `norm = sqrt(sum(v[i]^2))`; nếu `norm > 0`, chia từng phần tử cho `norm` để tối ưu độ tương tự cosine trên cả ES và MySQL.
* **Xử lý lỗi:**
  * Chưa có key: ném `IllegalStateException("Chưa cấu hình GEMINI_API_KEY cho dịch vụ Embedding")`.
  * Quá timeout `smartpc.ai.embedding.timeout-ms` (`10000` ms): hủy `CompletableFuture`, ném `RuntimeException("Embedding request timeout", timeoutException)` (chứa từ `"timeout"` để `ProductVectorSyncService` ánh xạ đúng `504 PROD_AI_GATEWAY_TIMEOUT`).
  * HTTP `429`: ném `IllegalStateException("Gemini Embedding HTTP 429: " + bodyShort)` (chứa `"429"` để `processBatchSyncAsync` và `processReindexAllAsync` dừng sớm tránh đốt quota).
  * HTTP khác `200` / lỗi mạng / JSON lỗi: ném `IllegalStateException("Gemini Embedding HTTP " + status + ": " + bodyShort)`.
* **Lưu ý Spring Boot Starter:** `pom.xml` hiện có `spring-ai-vertex-ai-gemini-spring-boot-starter`, nhưng bản `1.0.0-M3` chưa cung cấp bean `EmbeddingModel` cho Google AI Studio key. Đánh dấu `@Primary` trên `GeminiEmbeddingModel` để đảm bảo Spring luôn tiêm đúng bean này khi `@Autowired` `EmbeddingModel`.

### 3.2. `ProductVectorSyncService`
* **Xóa hẳn `generateMockVector`.** Không sinh vector ngẫu nhiên trong bất kỳ nhánh nào.
* **Inject linh hoạt & tránh `LazyInitializationException`:**
  * Constructor giữ tương thích với bean Spring (ưu tiên `GeminiEmbeddingModel` / `EmbeddingModel`, `ElasticsearchProductClient`, `ProductListCacheManager`, và giá trị `@Value("${smartpc.ai.embedding.model:gemini-embedding-001}")`, `@Value("${smartpc.ai.embedding.dimensions:768}")`).
  * Nếu `embeddingModel == null` → cập nhật `sync_status = FAILED`, ném `BusinessException(ErrorCode.PROD_AI_GATEWAY_ERROR, "Dịch vụ AI Embedding chưa được cấu hình")`.
  * Vì `Product.category` là `FetchType.LAZY`, `syncProductVector(String productId)` và lần đọc lại để kiểm tra hash bắt buộc dùng `productRepository.findByIdWithCategory(productId)` (`JOIN FETCH p.category`).
  * **Bắt buộc `@JsonProperty` snake_case:** dự án không bật global `SNAKE_CASE`, nên cả `ElasticsearchProductDocument` và `SearchReindexAcceptedDTO` đều phải khai báo tường minh `@JsonProperty("...")` khớp mapping ES §5.2 và JSON §4.
  * Cập nhật mặc định `ProductEmbedding.embeddingModel` và mock trong `productAdminService.ts` từ `"text-embedding-004"` sang `"gemini-embedding-001"`.
* **Content Hash:** `SHA-256(embeddingModelName + "|" + content)`. Khi `existingOpt.isPresent()` và `hash.equals(existingOpt.get().getContentHash())` và `embeddingModelName.equals(existingOpt.get().getEmbeddingModel())`: cập nhật `sync_status = SYNCED` và vẫn gọi best-effort `elasticsearchClient.upsertProduct(product, existingOpt.get().getEmbeddingVector())` (giúp bù dữ liệu ES nếu vừa mới khởi động container ES).
* **Lưu vector & chống ghi đè cũ:** giữ nguyên logic đọc lại sản phẩm, kiểm tra hash hiện tại vẫn trùng hash đã embed trước khi `embeddingRepository.save(embedding)` + `updateSyncStatus(..., SYNCED)` + best-effort `elasticsearchClient.upsertProduct(currentProduct, vector)`.
* **Dùng `embedDocument` khi có `GeminiEmbeddingModel`:** nếu `embeddingModel instanceof GeminiEmbeddingModel gemini`, gọi `gemini.embedDocument(content)` (gửi đúng `RETRIEVAL_DOCUMENT`); ngược lại gọi `embeddingModel.embed(content)`.
* **Đồng bộ lại toàn bộ (`processReindexAllAsync(String jobId)`):**
  * Chạy trên `@Async("vectorSyncExecutor")`.
  * Lấy `List<Product> active = productRepository.findAllActiveWithCategory()` (`JOIN FETCH p.category`, tránh `LazyInitializationException` trong luồng async).
  * Nạp map `embeddingById` hiện có qua `embeddingRepository.findAllById(ids)` (1 query có sẵn của `JpaRepository`).
  * Nhóm sản phẩm đã có embedding đúng `embeddingModelName`, đủ `targetDimensions` và trùng `contentHash` → gọi thẳng `elasticsearchClient.upsertProduct(product, vec)` (không tốn quota Gemini) và đảm bảo `sync_status = SYNCED`.
  * Nhóm còn lại cần embed lại → chia lô 10 SP, gọi `syncProductVector(pid)` (mỗi lần tự dùng `findByIdWithCategory` nên không phụ thuộc Hibernate session bên ngoài), nghỉ 1 giây giữa các lô; nếu gặp lỗi `429` thì dừng sớm và đánh các SP còn lại về `FAILED`.
  * Cuối cùng gọi `listCache.evictAll()` (nếu có).
* **Phương thức dùng chung ở `ProductEmbeddingRepository`:** khai báo `List<ProductEmbedding> findByEmbeddingModelAndDimensions(String embeddingModel, Integer dimensions);` phục vụ tầng `MYSQL_VECTOR` ở UC1.

### 3.3. `ElasticsearchProductClient`
* Dùng `java.net.http.HttpClient` (`connectTimeout = 2s`) + Jackson `ObjectMapper` (không thêm Spring Data Elasticsearch vào `pom.xml`).
* **Circuit-Breaker 30 giây:** dùng `AtomicLong unavailableUntilMs`. Khi gặp lỗi kết nối/timeout hoặc HTTP `5xx`, đặt `unavailableUntilMs = now + circuitBreakerMs`, reset `indexEnsured = false`, và log `WARN` đúng **1 lần** mỗi cửa sổ (cùng kiểu `ProductListCacheManager`).
* **Tạo index idempotent (`ensureIndexExists()`):** nếu đang có `indexEnsured == true` thì bỏ qua; gọi `HEAD /{index}`: `200` → đặt `indexEnsured = true`; `404` → `PUT /{index}` kèm settings & mappings ở Mục 5.2 (nếu `400` chứa `resource_already_exists_exception` cũng coi là thành công).
* **Đồng bộ tài liệu:**
  * `upsertProduct(Product product, List<Float> vector)`: chỉ chạy khi `isAvailable()` và `ensureIndexExists()`. Chuyển sang `ElasticsearchProductDocument` (`specsText` nối `label + value + unit` từ `CategorySpecSchemaRegistry` để ES tìm được cả tên thông số như `LGA1700`, `DDR5`, `750W`; `createdAt` dạng ISO-8601 `yyyy-MM-dd'T'HH:mm:ss'Z'`; `embeddingVector` bỏ qua nếu null/sai số chiều để không làm hỏng upsert giá). Gửi `PUT /{index}/_doc/{productId}`.
  * `deleteProduct(String productId)`: gửi `DELETE /{index}/_doc/{productId}` (`200` hoặc `404` đều là thành công).
  * `countDocuments()`: `GET /{index}/_count`, trả `OptionalLong` (`empty` nếu ES tắt/lỗi).

### 3.4. Hook trong `ProductAdminService` & Concurrency
* `updateProduct`: khi `!semanticChange` (chỉ đổi giá, tồn kho, ảnh, `is_active`) → sau save DB, tra `embeddingRepository.findById(id)` (nếu có thì kèm vector) rồi gọi best-effort `elasticsearchClient.upsertProduct(saved, vector)`.
* `updateStatus`: sau save DB, tương tự gọi best-effort `elasticsearchClient.upsertProduct(saved, vector)` (hoặc để `is_active` cập nhật ngay trên ES).
* `softDeleteProduct`: sau `embeddingRepository.deleteById(id)`, gọi best-effort `elasticsearchClient.deleteProduct(id)`.
* `triggerReindexSearch()`: đếm số SP active chưa xóa, gọi `syncService.processReindexAllAsync(jobId)` (qua bean khác để `@Async` có hiệu lực), trả `SearchReindexAcceptedDTO`.
* **Quyền ghi an toàn:** các lời gọi ES trong `ProductAdminService` đều được chạy **sau khi transaction DB commit** (`TransactionSynchronizationManager.registerSynchronization` `afterCommit`, nếu có transaction đang chạy) và bọc `try/catch` (trả `boolean`) để sự cố ES không giữ DB connection và không bao giờ làm hỏng giao dịch CRUD sản phẩm hoặc bị lệch khi DB rollback.

### 3.5. Frontend Admin UI (`AdminProductListPage.tsx`)
* Thêm nút **`"Đồng bộ tất cả"`** ở thanh tiêu đề cạnh `"Thêm linh kiện"` (chỉ hiện icon `RefreshCw` + chữ `"Đồng bộ tất cả"`, không nhắc tên Elasticsearch/Vector DB theo `AGENTS.md` Mục 8).
* Bấm gọi `productAdminService.triggerReindexSearch()`; đang gửi thì disable nút và xoay icon; thành công hiện thông báo số sản phẩm đã tiếp nhận (`Đã tiếp nhận đồng bộ N sản phẩm. Tiến trình đang chạy ngầm.`), lỗi hiện `extractErrorMessage(err, 'Không thể bắt đầu đồng bộ')`.
* Khi backend offline, `productAdminService.triggerReindexSearch()` trả mock `202` đồng bộ với `triggerBatchSyncVectors`; khi server trả lỗi HTTP (`4xx`/`5xx`), ném nguyên lỗi (đúng quy ước `dd-uc5-admin-api-errors.md`).

---

## 4. Đặc tả REST API

### `POST /api/v1/admin/products/reindex-search`
* **Phân quyền:** `ROLE_ADMIN` (khớp `.requestMatchers("/api/v1/admin/**").hasRole("ADMIN")` trong `SecurityConfig.java`).
* **Request Body:** Không bắt buộc.
* **Response (`202 Accepted`):**
```json
{
  "success": true,
  "status_code": 202,
  "message": "Đã tiếp nhận yêu cầu đồng bộ toàn bộ dữ liệu tìm kiếm",
  "data": {
    "job_id": "a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d",
    "total_products": 97,
    "elasticsearch_available": true
  },
  "timestamp": "2026-12-26T18:45:00"
}
```
* **Lỗi:** `401 UNAUTHORIZED` (chưa đăng nhập), `403 FORBIDDEN` (không phải Admin), `500 INTERNAL_SERVER_ERROR` (lỗi hệ thống). Phân quyền kế thừa trực tiếp rule `.requestMatchers("/api/v1/admin/**").hasRole("ADMIN")` của `SecurityConfig.java`.
* **Không đổi API cũ:** `POST /api/v1/admin/products/{id}/sync-vector` và `POST /api/v1/admin/products/batch-sync-vectors` giữ nguyên hợp đồng; riêng `embedding_model` trả về nay là `gemini-embedding-001` (cấu hình được).

---

## 5. Migration, Cấu hình & Hạ tầng Docker

### 5.1. Migration `V19__reset_mock_embeddings_pending.sql`
```sql
-- Đặt lại các sản phẩm chưa có embedding gemini-embedding-001 về PENDING
-- để ProductSyncRecoveryJob / Admin reindex tạo vector thật.
UPDATE products
   SET sync_status = 'PENDING',
       sync_requested_at = CURRENT_TIMESTAMP
 WHERE deleted_at IS NULL
   AND is_active = TRUE
   AND product_id NOT IN (
       SELECT product_id
         FROM product_embeddings
        WHERE embedding_model = 'gemini-embedding-001'
          AND dimensions = 768
   );
```
Idempotent, an toàn trên dữ liệu có sẵn, không xóa bản ghi nào.

### 5.2. Cấu hình Mapping Index Elasticsearch `smartpc_products`
```json
{
  "settings": {
    "number_of_shards": 1,
    "number_of_replicas": 0,
    "analysis": {
      "char_filter": {
        "vn_d_mapping": { "type": "mapping", "mappings": ["đ => d", "Đ => D"] },
        "compact_strip": { "type": "pattern_replace", "pattern": "[\\s.\\-]+", "replacement": "" }
      },
      "analyzer": {
        "vn_analyzer": {
          "type": "custom",
          "char_filter": ["vn_d_mapping"],
          "tokenizer": "standard",
          "filter": ["lowercase", "asciifolding"]
        },
        "vn_compact_analyzer": {
          "type": "custom",
          "char_filter": ["vn_d_mapping", "compact_strip"],
          "tokenizer": "keyword",
          "filter": ["lowercase", "asciifolding"]
        }
      }
    }
  },
  "mappings": {
    "properties": {
      "product_id": { "type": "keyword" },
      "name": {
        "type": "text",
        "analyzer": "vn_analyzer",
        "fields": {
          "raw": { "type": "keyword" },
          "compact": { "type": "text", "analyzer": "vn_compact_analyzer" }
        }
      },
      "brand": { "type": "keyword", "fields": { "text": { "type": "text", "analyzer": "vn_analyzer" } } },
      "category_code": { "type": "keyword" },
      "category_name": { "type": "text", "analyzer": "vn_analyzer" },
      "description": { "type": "text", "analyzer": "vn_analyzer" },
      "specs_text": { "type": "text", "analyzer": "vn_analyzer" },
      "specs": { "type": "flattened" },
      "price": { "type": "integer" },
      "benchmark_score": { "type": "double" },
      "is_active": { "type": "boolean" },
      "in_stock": { "type": "boolean" },
      "created_at": { "type": "date" },
      "embedding_vector": { "type": "dense_vector", "dims": 768, "index": true, "similarity": "cosine" }
    }
  }
}
```

### 5.3. Biến môi trường (`application.yml`, `.env.example`, `docker-compose.yml`)
* `application.yml` thêm dưới `smartpc`:
  * `smartpc.ai.embedding.model: ${GEMINI_EMBEDDING_MODEL:gemini-embedding-001}`
  * `smartpc.ai.embedding.dimensions: ${GEMINI_EMBEDDING_DIMENSIONS:768}`
  * `smartpc.ai.embedding.timeout-ms: ${GEMINI_EMBEDDING_TIMEOUT_MS:10000}`
  * `smartpc.elasticsearch.enabled: ${ELASTICSEARCH_ENABLED:true}`
  * `smartpc.elasticsearch.url: ${ELASTICSEARCH_URL:http://localhost:9200}`
  * `smartpc.elasticsearch.index: ${ELASTICSEARCH_INDEX:smartpc_products}`
  * `smartpc.elasticsearch.timeout-ms: ${ELASTICSEARCH_TIMEOUT_MS:3000}`
  * `smartpc.elasticsearch.circuit-breaker-seconds: 30`
* `docker-compose.yml` thêm service `elasticsearch`:
  * Image `docker.elastic.co/elasticsearch/elasticsearch:8.17.3`
  * Env: `discovery.type=single-node`, `xpack.security.enabled=false`, `xpack.ml.enabled=false`, `ES_JAVA_OPTS=-Xms512m -Xmx512m`
  * Port `9200:9200`, volume `elasticsearch-data:/usr/share/elasticsearch/data` (khai báo `elasticsearch-data:` ở khối top-level `volumes:`), healthcheck `curl -sf http://localhost:9200/_cluster/health`.
  * Service `backend` thêm env `ELASTICSEARCH_ENABLED: ${ELASTICSEARCH_ENABLED:-true}`, `ELASTICSEARCH_URL: ${ELASTICSEARCH_URL:-http://elasticsearch:9200}`, `GEMINI_EMBEDDING_MODEL`, `GEMINI_EMBEDDING_DIMENSIONS` (không ép `service_healthy` cứng để vẫn khởi động được nếu ES tắt). Lưu ý: mapping ES cố định `"dims": 768`; nếu đổi `GEMINI_EMBEDDING_DIMENSIONS` thì phải xóa & tạo lại index `smartpc_products`.

---

## 6. Kịch bản Kiểm thử (Test Cases)

| Mã Test | File test | Kịch bản | Kỳ vọng |
| :--- | :--- | :--- | :--- |
| **`TC-PROD-46`** | `GeminiEmbeddingModelTest` | Mock `HttpServer` trả 768 số thực | Gửi `x-goog-api-key`, `outputDimensionality=768`, `taskType=RETRIEVAL_DOCUMENT` / `RETRIEVAL_QUERY`; vector trả về 768 chiều, chuẩn L2 ≈ `1.0` |
| **`TC-PROD-47`** | `GeminiEmbeddingModelTest` | Thiếu key / HTTP `429` / HTTP `500` / timeout | Ném đúng exception (429 chứa `"429"`, timeout chứa `"timeout"`), không trả vector giả |
| **`TC-PROD-48`** | `ProductVectorSyncServiceTest` | `EmbeddingModel` trả 768 chiều, ES online | Lưu `product_embeddings` với `embedding_model = gemini-embedding-001`, `sync_status = SYNCED`, gọi `upsertProduct` kèm vector |
| **`TC-PROD-49`** | `ProductVectorSyncServiceTest` | ES offline / ném lỗi khi `upsertProduct` | Vẫn lưu MySQL `SYNCED`, không rollback, không trả lỗi HTTP |
| **`TC-PROD-50`** | `ProductVectorSyncServiceTest` | `embeddingModel == null` hoặc lỗi API / sai chiều vector | Cập nhật `sync_status = FAILED`, ném `PROD_AI_GATEWAY_ERROR` hoặc `PROD_AI_GATEWAY_TIMEOUT` (xác nhận bỏ `generateMockVector`) |
| **`TC-PROD-51`** | `ElasticsearchProductClientTest` | Index chưa có (`404`), sau đó upsert/delete; ES lỗi/timeout | Tự tạo index với mapping `vn_analyzer` + `dense_vector(768)`, upsert/delete thành công; lỗi thì mở circuit-breaker 30s |
| **`TC-PROD-52`** | `ProductAdminServiceTest` | `softDeleteProduct`, `updateProduct` không đổi ngữ nghĩa, `triggerReindexSearch` | Xóa ES doc khi xóa mềm; cập nhật ES doc khi đổi giá; `reindex-search` trả `202` với `SearchReindexAcceptedDTO` và gọi async job |
| **`TC-PROD-53`** | `AdminProductListPage.test.tsx`, `productAdminService.test.ts` | Bấm `"Đồng bộ tất cả"` thành công & lỗi server | Không lộ thuật ngữ kỹ thuật; gọi `POST /api/v1/admin/products/reindex-search`; hiện thông báo thành công / lỗi server |
