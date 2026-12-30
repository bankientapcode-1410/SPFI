# TÀI LIỆU THIẾT KẾ CHI TIẾT CHỨC NĂNG (SUB-DD)
## UC1 - Tìm kiếm từ khóa mờ (Fuzzy Search) bằng Elasticsearch

### Agent Context Card
* **Mã tài liệu:** `DD-UC1-ES-FUZZY-SEARCH` — **Phiên bản:** `v1.1` — **Trạng thái:** Đã triển khai (2026-12-27) — User đã xác nhận; `TC-CHAT-56` và `TC-CHAT-34` đã pass trên cả Elasticsearch lẫn MySQL fallback (v1.0 đã triển khai 2026-12-26)
* **DD Check:** PASS (2026-12-27, v1.1) — đã đối chiếu: `sdd.md` UC1, `dd-uc1-ai-chat`, `dd-uc1-search-mode`, `CategorySpecSchemaRegistry.java`, `ProductKeywordQuery.java`, `ElasticsearchProductSearchService.java`, `ProductSpecifications.java`, `ProductKeywordSearchIT.java`, dữ liệu seed `V6`/`V7`/`V11` (v1.0: PASS 2026-12-26)
* **Parent DD:** [dd-uc1-ai-chat.md](../dd-uc1-ai-chat.md), [dd-uc1-search-mode.md](dd-uc1-search-mode.md) (Mục 1.3, 4, 6)
* **WBS:** `7.3` (Fallback tìm kiếm từ khóa Elasticsearch khi AI lỗi hoặc khách chọn chế độ `Thường`)
* **Owned Files:**
  * Backend mới:
    * `backend/src/main/java/com/smartpc/modules/product/search/SearchHitPage.java`
    * `backend/src/main/java/com/smartpc/modules/product/search/ElasticsearchProductSearchService.java`
  * Backend sửa:
    * `backend/src/main/java/com/smartpc/modules/product/search/ElasticsearchProductClient.java` (thêm `searchFuzzy`)
    * `backend/src/main/java/com/smartpc/modules/product/service/ProductService.java` (nối ES Fuzzy Search vào `findPage`, fallback MySQL)
  * Test: `ElasticsearchProductSearchServiceTest.java`, `ProductServiceKeywordSearchTest.java`
* **Shared / Read-only Dependencies:** `ProductKeywordQuery.java`, `ProductSpecifications.java`, `ProductRepository.java`, `ProductFilterCriteria.java`, `ProductFilterValidator.java`, `ProductListCacheManager.java`, `ProductController.java` (`GET /api/v1/products`)
* **Test Target:** `TC-CHAT-41..47, TC-CHAT-56`

---

## 1. Mục tiêu & Phạm vi

### 1.1. Hiện trạng
* Công tắc `AI | Thường` và tham số `GET /api/v1/products?search=...` đã hoàn thiện trong [dd-uc1-search-mode.md](dd-uc1-search-mode.md).
* Tuy nhiên, `ProductService.findPage` hiện chỉ chạy SQL `REGEXP_LIKE` / `LIKE` trên MySQL nên chưa chịu được lỗi chính tả (VD: `"corsar"`, `"kinston"`, `"man hnh 27"`), chưa tận dụng được Elasticsearch như `sdd.md` Mục 1.1 và Mục 2.

### 1.2. Mục tiêu thiết kế
1. **Nối Elasticsearch Fuzzy Search vào `GET /api/v1/products?search=...`**, tái sử dụng bước bóc tách ngữ nghĩa có cấu trúc của `ProductKeywordQuery` (danh mục, hãng, khoảng giá, từ bắt buộc/tùy chọn) để giữ nguyên độ chính xác về giá và mã linh kiện (VD: `i5-12400F`, `dưới 8 triệu`, `rtx 5090`).
2. **Tự động fallback mượt mà về MySQL (`ProductKeywordQuery`)** khi Elasticsearch tắt, circuit breaker đang mở, gặp lỗi HTTP/timeout, hoặc index đang rỗng (`0` document).
3. **Giữ nguyên 100% hợp đồng API và giao diện Frontend:** không đổi query param, response `PageResponse<ProductSummaryDTO>`, và giữ đúng **4 tùy chọn `sort`** (`newest`, `oldest`, `price_asc`, `price_desc`) theo `AGENTS.md` Mục 6.

### 1.3. Ngoài phạm vi
* Không thay đổi bộ lọc của PC Builder (`PCBuilderCandidateService`) và trang quản trị (`ProductAdminService`).
* Không thêm lựa chọn sắp xếp `relevance` (vi phạm `AGENTS.md` Mục 6).

---

## 2. Sơ đồ Lớp & Sơ đồ Tuần tự

### 2.1. Class Diagram

```mermaid
classDiagram
    class ProductService {
        -ProductRepository productRepository
        -ElasticsearchProductSearchService esSearchService
        -ProductListCacheManager listCache
        -findPage(ProductFilterCriteria, PageRequest) Page~Product~
    }

    class ElasticsearchProductSearchService {
        -ElasticsearchProductClient esClient
        -ProductRepository productRepository
        +search(ProductFilterCriteria, ProductKeywordQuery, PageRequest) Optional~Page~Product~~
        ~buildQueryBody(ProductFilterCriteria, ProductKeywordQuery, PageRequest, boolean relaxed) Map~String, Object~
    }

    class ElasticsearchProductClient {
        +isAvailable() boolean
        +countDocuments() OptionalLong
        +searchFuzzy(Map~String, Object~ queryBody) Optional~SearchHitPage~
    }

    class SearchHitPage {
        <<record>>
        +List~String~ productIds
        +long totalElements
    }

    class ProductKeywordQuery {
        <<record>>
        +List~String~ categories
        +List~String~ brands
        +Integer minPrice
        +Integer maxPrice
        +List~String~ connectionTypes
        +List~String~ requiredTerms
        +List~String~ optionalTerms
        +boolean hasCondition
        +canRelax() boolean
    }

    ProductService --> ElasticsearchProductSearchService : "gọi khi có search"
    ProductService --> ProductKeywordQuery : "parse"
    ElasticsearchProductSearchService --> ElasticsearchProductClient
    ElasticsearchProductSearchService --> ProductRepository : "hydrate active Product"
    ElasticsearchProductClient ..> SearchHitPage
```

### 2.2. Sequence Diagram

```mermaid
sequenceDiagram
    participant Ctrl as "ProductController"
    participant Svc as "ProductService"
    participant KQ as "ProductKeywordQuery"
    participant ESS as "ElasticsearchProductSearchService"
    participant ES as "Elasticsearch 8"
    participant DB as "MySQL"

    Ctrl->>Svc: "getFilteredProducts(criteria, pageable)"
    Svc->>KQ: "parse(search, criteria.category)"
    KQ-->>Svc: "keywords"
    alt "Không có điều kiện và không có từ khóa"
        Svc-->>Ctrl: "Trang rỗng (VD: '20 triệu build gì')"
    else "Có điều kiện hoặc từ khóa"
        Svc->>ESS: "search(criteria, keywords, pageRequest)"
        alt "ES khả dụng và count > 0"
            ESS->>ES: "POST /smartpc_products/_search (bool + fuzzy + sort)"
            ES-->>ESS: "SearchHitPage (mức 1)"
            opt "totalElements == 0 và keywords.canRelax()"
                ESS->>ES: "POST /smartpc_products/_search (mức 2 nới optionalTerms)"
                ES-->>ESS: "SearchHitPage (mức 2)"
            end
            ESS->>DB: "findAllActiveWithCategoryByIds(ids)"
            DB-->>ESS: "Product mới nhất (giá, in_stock)"
            ESS-->>Svc: "Optional.of(Page<Product>)"
        else "ES tắt / lỗi / index rỗng"
            ESS-->>Svc: "Optional.empty()"
            Svc->>DB: "Fallback ProductKeywordQuery (mức 1 -> mức 2)"
            DB-->>Svc: "Page<Product>"
        end
        Svc-->>Ctrl: "PageResponse<ProductSummaryDTO>"
    end
```

---

## 3. Thiết kế Logic & Thuật toán

### 3.1. Quy tắc kết hợp bộ lọc (`filter`)
* Luôn có `term: { is_active: true }`.
* **Danh mục:** chuẩn hóa **UPPERCASE** trước khi giao (`AND`) giữa `criteria.category` (nếu khách chọn) và `keywords.categories` (nếu câu tìm nhắc tới danh mục). Nếu cả hai đều có nhưng giao rỗng (VD lọc `CPU` + gõ `"chuột"`) → trả ngay `Optional.of(Page.empty(pageRequest))`, không gọi ES/MySQL.
* **Hãng:** chuẩn hóa **UPPERCASE** trước khi giao (`AND`) giữa `criteria.brand` và `keywords.brands`. Nếu giao rỗng → trả trang rỗng.
* **Giá:** `minPrice = max(criteria.minPrice, keywords.minPrice)`, `maxPrice = min(criteria.maxPrice, keywords.maxPrice)`. Nếu `minPrice > maxPrice` → trả trang rỗng.
* **Dynamic specs (`criteria.specs`):** với từng cặp `(key, rawValue)` (trừ `connection_type` xử lý riêng bên dưới) đã qua `ProductFilterValidator`, tách theo `,` và thêm `terms` trên `specs.<key>` (field `flattened` của ES). Chuẩn hóa số nguyên/số thực (VD `27` / `27.0`) khớp cách `ProductSpecifications` đang so sánh.
* **Chuẩn kết nối (`specs.connection_type`):** giao (`AND`, so khớp không phân biệt hoa thường và giữ nguyên giá trị chuẩn từ `CategorySpecSchemaRegistry`) giữa `criteria.specs["connection_type"]` (nếu khách chọn ở bộ lọc sidebar) và `keywords.connectionTypes()` (nếu câu tìm nhắc tới `có dây` / `không dây` / `wired` / `wireless`). Nếu cả hai đều có nhưng giao rỗng (VD lọc `Wired` + tìm `"bàn phím không dây"`) → trả ngay `Optional.of(Page.empty(pageRequest))`, không gọi ES. Khi tạo `filters`: bỏ qua key `"connection_type"` trong vòng lặp `criteria.specs` chung và thêm đúng 1 mệnh đề `{"terms": {"specs.connection_type": effectiveConnectionTypes}}` (nếu danh sách khác rỗng).

### 3.2. Quy tắc Fuzzy Search cho `requiredTerms` & `optionalTerms`
| Loại từ | Chiến lược Elasticsearch | Lý do |
| :--- | :--- | :--- |
| `requiredTerms` nén / có chữ số / độ dài ≤ 3 (`4060`, `i512400f`, `27inch`, `ryzen5`, `rtx4060`, `ti`, `xt`, `rx`, `am5`) | `bool.should` (`minimum_should_match: 1`): (a) `multi_match` trên `["name^4", "specs_text^2", "brand.text^2"]` với `fuzziness: "0"`, `operator: "and"`, và (b) `wildcard` `*<term>*` trên `name.compact` (nơi đã bỏ `[\s.\-]+`, chữ `đ→d`, lowercase, asciifolding — nên `*i512400f*` khớp `"Intel Core i5-12400F"`, `*27inch*` khớp `"27 inch"`). Với số thuần hoặc dung lượng `gb` (VD `4gb`, `16gb`, `5090`) tránh substring sai bằng cách dùng `regexp` trên `name.compact` với ranh giới `[^0-9x]`/`[^0-9]` hoặc `match` trên `name` `fuzziness: "0"` | Khớp đúng mã liền/gạch (`i5-12400F`, `RTX 4060`, `27 inch`) và chống nhầm `rtx 5090` thành `rtx 4090`, `4gb` thành `24gb` |
| `requiredTerms` dạng chữ > 3 ký tự (`geforce`, `radeon`, `ryzen`) | `multi_match` trên `["name^4", "specs_text^2", "brand.text^2"]`, `fuzziness: "AUTO"` | Nhận đúng dòng sản phẩm dù có biến thể chính tả nhẹ |
| `optionalTerms` khác (`corsar`, `kinston`, `geforc`, `gaming`) | `multi_match` trên `["name^3", "brand.text^2", "specs_text", "description"]`, `fuzziness: "AUTO"` | Cho phép lỗi chính tả 1–2 ký tự trên cả tên lẫn hãng (`brand.text` dùng `vn_analyzer`) |

> **Lưu ý:** `"có dây"` và `"không dây"` / `"wired"` / `"wireless"` đã được tách thành bộ lọc cấu trúc `specs.connection_type` ở Mục 3.1, tránh việc fuzzy `"khong"` / `"day"` khớp nhầm mô tả sản phẩm (VD `"khung"`, `"thông"`, `"chống"`, `"Không LED"`).

* **Mức 1 (khớp đủ):** tất cả `requiredTerms` và tất cả `optionalTerms` nằm trong `must`.
* **Mức 2 (nới, chỉ khi `total == 0` và `keywords.canRelax()`):**
  * Nếu `keywords.hasCondition()` là `true`: bỏ toàn bộ `optionalTerms`, chỉ giữ `filter` + `requiredTerms` (VD: `"card chiến LOL ngon"` → mọi GPU).
  * Nếu `keywords.hasCondition()` là `false`: chuyển `optionalTerms` sang `should` với `minimum_should_match: 1`.
* **Kiểm tra index rỗng:** trước khi tìm (có thể cache `countDocuments()` ngắn 10 giây hoặc kiểm tra khi `total == 0` mà chưa có bộ lọc nào), nếu `esClient.countDocuments()` trả `0` → trả `Optional.empty()` để fallback về MySQL, tránh hiện `"0 sản phẩm"` sai khi ES mới bật chưa được reindex.

### 3.3. Sắp xếp (`sort`) — đúng 4 lựa chọn (`AGENTS.md` Mục 6)
| Giá trị `sort` | Mảng `sort` gửi Elasticsearch |
| :--- | :--- |
| `newest` (mặc định) | `[{"created_at": "desc"}, {"product_id": "asc"}]` |
| `oldest` | `[{"created_at": "asc"}, {"product_id": "asc"}]` |
| `price_asc` | `[{"price": "asc"}, {"product_id": "asc"}]` |
| `price_desc` | `[{"price": "desc"}, {"product_id": "asc"}]` |

### 3.4. Hydrate từ MySQL & Fallback
* Elasticsearch chỉ trả danh sách `product_id` và `totalElements` (`_source: false` để payload gọn).
* **Tối ưu fallback & tránh `LazyInitializationException`:**
  * `ProductService` luôn hydrate bằng `productRepository.findAllActiveWithCategoryByIds(ids)` rồi sắp xếp lại đúng thứ tự ID từ ES → bảo đảm giá, `in_stock` và `key_specs` luôn lấy từ nguồn sự thật MySQL. Nếu một ID trong ES vừa bị ẩn ở MySQL thì loại khỏi `content` trang đó và giữ `totalElements = Math.max(hydrated.size(), hitPage.totalElements() - skippedCount)`.
* `ProductService` giữ null-check `if (esSearchService != null)` trong `findPage` để tương thích với các unit test dùng `@InjectMocks` mà không cung cấp ES bean.
* Khi ES trả `Optional.empty()` → chạy nguyên logic MySQL `ProductKeywordQuery` hiện có.

---

## 4. Đặc tả REST API

Giữ nguyên 100% endpoint công khai `GET /api/v1/products` ([dd-uc1-search-mode.md](dd-uc1-search-mode.md) Mục 6 và [dd-uc5-product-catalog.md](../dd-uc5-product-catalog.md) Mục 5.2.A). Không thêm endpoint, không thêm `ErrorCode`, không đổi định dạng JSON.

---

## 5. Thiết kế Dữ liệu / Giao tiếp ES

Tái sử dụng index `smartpc_products` được định nghĩa ở [dd-uc5-embedding-and-es-sync.md](../uc5-product-catalog/dd-uc5-embedding-and-es-sync.md) Mục 5.2. Không cần migration MySQL riêng.

Mẫu body `POST /{index}/_search` (khi tìm `"card corsar dưới 8 triệu"`):
```json
{
  "from": 0,
  "size": 12,
  "_source": false,
  "track_total_hits": true,
  "query": {
    "bool": {
      "filter": [
        { "term": { "is_active": true } },
        { "terms": { "category_code": ["GPU"] } },
        { "range": { "price": { "lte": 8000000 } } }
      ],
      "must": [
        {
          "multi_match": {
            "query": "corsar",
            "fields": ["name^3", "brand.text^2", "specs_text", "description"],
            "fuzziness": "AUTO"
          }
        }
      ]
    }
  },
  "sort": [{ "created_at": "desc" }, { "product_id": "asc" }]
}
```

---

## 6. Kịch bản Kiểm thử (Test Cases)

| Mã Test | File test | Kịch bản | Kỳ vọng |
| :--- | :--- | :--- | :--- |
| **`TC-CHAT-41`** | `ElasticsearchProductSearchServiceTest` | Tìm có lỗi chính tả (`"corsar"`, `"kinston"`, `"man hnh 27"`) | Payload gửi `fuzziness: "AUTO"` với analyzer `vn_analyzer`, trả đúng danh sách sản phẩm |
| **`TC-CHAT-42`** | `ElasticsearchProductSearchServiceTest` | Tìm mã model không có (`"rtx 5090"`) | Gửi `fuzziness: "0"` cho `5090`; trả trang rỗng, không nới sang `4090` |
| **`TC-CHAT-43`** | `ElasticsearchProductSearchServiceTest` | Kết hợp `category`, `brand`, `min_price`/`max_price`, `specs[vram_gb]`, và 4 kiểu `sort` | Payload ES có đúng `filter` và mảng `sort`; xung đột danh mục trả trang rỗng không gọi ES |
| **`TC-CHAT-44`** | `ElasticsearchProductSearchServiceTest` | Mức 1 trả 0 kết quả (`"card chiến LOL ngon"`) | Tự gọi lần 2 ở mức 2 (bỏ `optionalTerms`), trả danh sách GPU |
| **`TC-CHAT-45`** | `ElasticsearchProductSearchServiceTest` | ES trả `[id2, id1]`; MySQL có giá mới hơn & 1 SP đã ẩn | Hydrate theo đúng thứ tự ES, lấy giá từ MySQL, bỏ SP không còn active |
| **`TC-CHAT-46`** | `ProductServiceKeywordSearchTest` | ES tắt / lỗi `500` / timeout | `ProductService` fallback về MySQL `ProductKeywordQuery`, không ném lỗi |
| **`TC-CHAT-47`** | `ProductServiceKeywordSearchTest` | ES index đang rỗng (`count = 0`) | `ElasticsearchProductSearchService` trả `Optional.empty()`, fallback về MySQL |
| **`TC-CHAT-56`** | `ElasticsearchProductSearchServiceTest` | Tìm `"ban phim khong day"`, `"bàn phím có dây"`, `"bàn phím không dây corsair"`; hoặc lọc `criteria.specs[connection_type]=Wired` + tìm `"bàn phím không dây"` | Tạo `filter` `terms` trên `specs.connection_type` (không gửi `multi_match` cho `khong`/`day`, không nới ra sản phẩm có dây); xung đột trả trang rỗng không gọi ES |
