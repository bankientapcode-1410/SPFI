# TÀI LIỆU THIẾT KẾ CHI TIẾT CHỨC NĂNG (SUB-DD)
## UC1 - Chuyển đổi giữa tìm kiếm AI và tìm kiếm thường

### Agent Context Card
* **Mã tài liệu:** `DD-UC1-SEARCH-MODE` — **Phiên bản:** `v1.1` — **Trạng thái:** Đã triển khai (2026-12-27) — User đã xác nhận; `TC-CHAT-29`, `TC-CHAT-34` đã pass trên cả Elasticsearch lẫn MySQL fallback (v1.0 đã triển khai 2026-12-26)
* **DD Check:** PASS (2026-12-27, v1.1) — đã đối chiếu: `sdd.md` UC1, `dd-uc1-ai-chat`, `dd-uc1-elasticsearch-fuzzy-search`, `CategorySpecSchemaRegistry.java`, `ProductKeywordQuery.java`, `ProductSpecifications.java`, `ProductKeywordSearchIT.java`, dữ liệu seed `V6`/`V7`/`V11` (v1.0: PASS 2026-12-26)
* **Parent DD:** [dd-uc1-ai-chat.md](../dd-uc1-ai-chat.md) (Mục 4.4, 4.8). API sản phẩm thuộc [dd-uc5-product-catalog.md](../dd-uc5-product-catalog.md) Mục 4.7, 5.2.A
* **WBS:** `7.3`, hai mục "Giao diện Chat/Thanh tìm kiếm AI" và "Fallback sang tìm kiếm từ khóa khi AI lỗi"
* **Owned Files:**
  * Backend (`com.smartpc.modules.product`): `repository/ProductKeywordQuery.java` (mới), `controller/ProductController.java`, `service/ProductService.java`, `cache/ProductListCacheManager.java`, `validator/ProductFilterValidator.java`, `dto/request/ProductFilterCriteria.java` (chỉ thêm `toBuilder`)
  * Frontend (`frontend/src/`): `stores/useSearchModeStore.ts` (mới), `hooks/useSearchMode.ts` (mới), `components/SearchModeToggle.tsx` (mới), `App.tsx` (chỉ ô tìm kiếm của Header), `features/product-catalog/pages/CategoryBrowsePage.tsx`, `features/product-catalog/hooks/useProductFilter.ts` (chỉ giữ `state` khi đổi URL), `features/ai-chat/pages/AISearchPage.tsx`, `features/ai-chat/components/RetryNotice.tsx`
  * Quy chuẩn Header: `AGENTS.md` Mục 4, `GEMINI.md` Mục 4, `.agents/rules/frontend-header-design.md`
  * Test: các file ở Mục 7
* **Chỉ đọc:** `ProductSpecifications.java`, `PCBuilderCandidateService.java`, `ProductAdminController.java`, `services/aiChatService.ts`, `services/productService.ts`, `AIChatWidget.tsx`
* **Test Target:** `TC-CHAT-29..40`, sửa `TC-CHAT-15`, `TC-CHAT-23`, `TC-CHAT-25`

---

## 1. Mục tiêu & Phạm vi

Khách tự chọn tìm bằng AI hoặc tìm thường. Khi AI không trả lời được, hệ thống tự chuyển sang tìm thường.

### 1.1. Quyết định của User (2026-12-26)

| # | Điểm | Quyết định |
|---|---|---|
| 1 | Vị trí nút | Cả 3 ô tìm kiếm: Header, trang `/products`, trang `/ai-search` |
| 2 | Kiểu nút | Công tắc 2 chế độ. Mặc định là AI; chế độ đang chọn được giữ cho các lần tìm sau; đổi chế độ khi đã có câu tìm thì tìm lại ngay |
| 3 | Nơi hiện kết quả tìm thường | `/products?search=...`, có bộ lọc, sắp xếp, phân trang |
| 4 | AI quá 25 giây hoặc lỗi | `/ai-search` tự chuyển sang tìm thường, kèm thông báo và nút thử lại với AI. Bỏ câu tư vấn viết sẵn trên trang này |

### 1.2. Hiện trạng

* Trước commit `7fac29a`, Header và `/products` tìm bằng `/products?search=`. Sau đó cả 3 ô chỉ gọi AI.
* `GET /api/v1/products` không nhận `search`, nên `/products?search=...` hiện trả toàn bộ sản phẩm. `productService.getProducts` và `useProductFilter` đã gửi và đọc sẵn tham số này.
* Bộ lọc từ khóa có sẵn (`ProductSpecifications.of`, bước 8) dùng cho PC Builder và trang quản trị. Không nối thẳng vào API công khai được, vì đã thử và thấy sai:

| Câu tìm | Kết quả của bộ lọc có sẵn |
|---|---|
| `i5-12400F` | Từ khóa thành `i512400f`, không khớp tên `i5-12400F`. Ngoài ra `5-12400` bị hiểu là khoảng giá từ 5 triệu |
| `card đồ họa dưới 8 triệu` | Đòi tên sản phẩm chứa "đồ", "họa", "dưới" hoặc "triệu" |
| `vi xử lý amd` | Không nhận ra danh mục CPU, vì `\b` của Java không coi "ý" là chữ |
| `main b760 ddr4` | Nhận thành danh mục RAM |

### 1.3. Ngoài phạm vi

* **PC Builder và trang quản trị:** giữ bộ lọc từ khóa cũ. Các lỗi ở bảng trên vẫn còn ở hai nơi này, là việc riêng.
* **Chat popup:** không có công tắc; vẫn hiện câu dự phòng của server khi AI lỗi (Parent DD Mục 4.8).
* **Dữ liệu giả lập khi backend không chạy:** vẫn lọc bằng `applySemanticIntentFilter`.
* **Elasticsearch / Vector DB** nêu trong `sdd.md`: được đặc tả riêng tại [dd-uc1-elasticsearch-fuzzy-search.md](dd-uc1-elasticsearch-fuzzy-search.md) (tìm mờ ES kèm fallback MySQL) và [dd-uc1-vector-semantic-rag.md](dd-uc1-vector-semantic-rag.md).

---

## 2. Luồng xử lý

```mermaid
sequenceDiagram
    actor U as Khách
    participant Box as Ô tìm kiếm (3 nơi)
    participant AI as AISearchPage
    participant List as CategoryBrowsePage
    participant API as ProductController
    participant Svc as ProductService

    U->>Box: Chọn chế độ, nhập câu tìm, bấm tìm
    alt Chế độ AI
        Box->>AI: /ai-search?q=...
        alt AI trả lời được
            AI-->>U: Câu tư vấn + thẻ sản phẩm (như hiện tại)
        else Lỗi, quá giờ hoặc is_fallback = true
            AI->>List: Thay URL bằng /products?search=..., state.failedQuestion = câu hỏi
            List-->>U: Thông báo + nút "Thử lại với AI" + kết quả tìm thường
        else Khách bấm "Thường" khi đang chờ
            AI->>List: /products?search=...
            Note over AI: Bỏ câu trả lời AI về sau
        end
    else Chế độ Thường
        Box->>List: /products?search=...
    end
    List->>API: GET /api/v1/products?search=...
    API->>Svc: getFilteredProducts(criteria)
    Svc->>Svc: ProductKeywordQuery.parse(search)
    Svc->>Svc: Tìm khớp đủ mọi từ, không có thì nới (Mục 4.3)
    Svc-->>List: Trang kết quả (có thể rỗng)
```

---

## 3. Thiết kế Lớp (Backend)

```mermaid
classDiagram
    class ProductController {
        +getProducts(category, brand, minPrice, maxPrice, search, sort, page, size, allParams)
    }
    class ProductService {
        +getFilteredProducts(criteria, pageable) PageResponse~ProductSummaryDTO~
        -findPage(criteria, pageRequest) Page~Product~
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
        +parse(String search, String categoryFilter)$ ProductKeywordQuery
        +canRelax() boolean
        +matchingAll() Specification~Product~
        +matchingRelaxed() Specification~Product~
        +termPattern(String term)$ String
    }
    class ProductListCacheManager {
        -buildCacheKey(ns, criteria) String
    }
    ProductController --> ProductService
    ProductService --> ProductKeywordQuery : khi có search
    ProductService --> ProductSpecifications : các bộ lọc khác
    ProductService --> ProductListCacheManager
```

`ProductService.findPage` tách `search` khỏi `criteria` (`toBuilder().search(null)`) rồi ghép `ProductSpecifications.of(...)` với điều kiện của `ProductKeywordQuery`. Nhờ vậy `ProductSpecifications` và các nơi đang dùng nó không đổi.

---

## 4. Thuật toán tìm kiếm thường (`ProductKeywordQuery`)

### 4.1. Phân tích câu tìm

Câu tìm được chuẩn hóa Unicode NFKC (chữ kiểu như `𝐫𝐭𝐱` về `rtx`), bỏ ký tự ngoài BMP, viết thường, rồi xử lý theo thứ tự. Phần đã hiểu ở mỗi bước bị lấy ra khỏi câu. Mọi bước nhận diện so trên bản bỏ dấu (`đ` thành `d`), nên `ban phim`, `duoi 8 trieu` cũng hiểu được; từ một âm tiết dễ nhầm khi bỏ dấu (`màn`, `tản`, `vỏ`) chỉ nhận khi có dấu hoặc nằm trong cụm (`man hinh`, `tan nhiet`, `vo case`).

| Bước | Quy tắc | Ví dụ |
|---|---|---|
| 1. Viết gọn | `r5` → `ryzen5`, `ryzen 5` → `ryzen5`; nối số với đơn vị `gb`, `tb`, `mhz`, `hz`, `w`, `inch`, `fps`, `quạt`, `cổng`...; `16 nhân` → `16cores`, `24 luồng` → `24threads`, `240mm` → `240`; `16g` → `16gb`; `lga 1700`, `socket 1700` → `lga1700`; `7tr5`, `7 triệu rưỡi` → `7.5 triệu` | `27 inch` → `27inch` |
| 2. Giá | Khoảng, cận trên, cận dưới, mức ước lượng (bảng dưới) | `dưới 8 triệu` |
| 3. Danh mục | Một hoặc nhiều danh mục, cùng bộ từ với `detectExplicitCategories` ở Frontend, so theo ranh giới từ. "Card màn hình" là `GPU`, không phải `MONITOR`. Từ chỉ nhu cầu (`chiến lol`, `fps`, `esports`) là `GPU` chỉ khi không có danh mục khác và không hỏi cả bộ máy. `ddr4`, `ddr5` là `RAM` chỉ khi không có danh mục khác. Câu đã gọi tên danh mục thì danh mục hoặc mã đứng sau `cho`, `lắp`, `hỗ trợ`, `kèm`, và dòng / mã của danh mục khác, là linh kiện đi kèm nên bỏ qua. Khách đã chọn danh mục ở bộ lọc thì chỉ xét danh mục được gọi tên, kết hợp AND với bộ lọc | `main b760` → `MOTHERBOARD`; `nguồn cho rtx 4060` → `PSU`; lọc `CPU` + `chuột` → rỗng |
| 4. Hãng | Hãng trong danh sách `ProductSpecifications` đang dùng; nhiều hãng thì lấy tất cả. `AMD`, `INTEL` chỉ là hãng khi câu không nêu danh mục hoặc có `CPU`; với `GPU` thì `amd` đổi thành từ bắt buộc `radeon` | `card asus` → hãng `ASUS` |
| 5. Chuẩn kết nối | So trên bản bỏ dấu theo ranh giới từ trước khi tách từ tự do rồi xóa khỏi câu để không rơi vào `optionalTerms`. Không dây (`khong day`, `ko day`, `wireless`) → thêm `["Wireless", "Bluetooth / Wireless", "Bluetooth / Wireless / Type-C"]` vào `connectionTypes`. Có dây (`co day`, `wired`) → thêm `["Wired"]`. Nếu câu nêu cả hai thì lấy hợp. `hasCondition` tính thêm `!connectionTypes.isEmpty()` nên đây là điều kiện cứng, **không** bị bỏ khi nới ở Mức 2 (`matchingRelaxed`) | `ban phim khong day` → `connectionTypes = ["Wireless", "Bluetooth / Wireless", "Bluetooth / Wireless / Type-C"]` |
| 6. Từ bắt buộc | Từ có chữ số, và `rtx`, `gtx`, `rx`, `geforce`, `radeon`, `ryzen`; `nvidia` đổi thành `geforce` | `4060`, `b760`, `nv2`, `1tb` |
| 7. Từ tùy chọn | Các từ còn lại, trừ từ nối và từ chỉ danh mục đã hiểu ở bước 3. Gồm cả từ có số nhưng chỉ nhu cầu: `2k`, `4k`, `1080p`, `1440p`, `3d`, `100fps`, `3 quạt`, `cs2`, `fo4`, `gta5`, `dota2` | `tuf`, `gaming`, `ngon` |

| Mức giá | Mẫu | Điều kiện |
|---|---|---|
| Khoảng | `5-10 triệu`, `từ 5 đến 10 triệu`, `500 đến 1 triệu` (500 nghìn) | Giữa hai số |
| Cận trên | `dưới`, `tối đa`, `không quá`, `<`, `X đổ lại`, `X trở xuống` | `<= X` |
| Cận dưới | `trên`, `hơn`, `ít nhất`, `>`, `từ X`, `X trở lên` | `>= X` |
| Ước lượng | `tầm`, `khoảng`, `ngân sách`, hoặc chỉ có số tiền: `X triệu`, `500k`, `500 nghìn`, `500.000` | Trong khoảng ±45%, chỉ khi có danh mục (cùng mức với Frontend) |

* Số đứng liền sau chữ cái không phải là giá (`i5-12400F`, `DDR5-6000`). Dấu `-` chỉ là khoảng giá khi có đơn vị `triệu`, `tr`, `củ`, `k`, `nghìn`, `ngàn`.
* Số không có đơn vị: tới 200 thì tính là triệu, từ 100.000 thì tính là đồng, còn lại không phải là giá (`hơn 4060`). Số đã nối với đơn vị ở bước 1 không phải là giá (`trên 8 nhân`, `trên 100 fps`).
* Không nhầm mã thành giá: `triệu` tối đa 1.000; `k` từ 10 đến dưới 10.000, và khi đứng một mình phải là số tròn (`500k`, `1500k`, không phải `265K`, `9900K`, `13600K`); `d` không dấu chỉ là đồng khi từ 100.000 (`4000D` là tên case); chữ `cũ` không phải là `củ`; `đen` không phải là `đến` (`360 đen 3 triệu`).
* Câu hỏi về cả bộ máy (`build`, `cấu hình`, `dàn`, `nguyên bộ`, `trọn bộ`) mà không gọi tên danh mục thì bỏ qua giá, kể cả khi có mã như `build pc rtx 4060 25 triệu`, vì đó là giá cả bộ.

### 4.2. So khớp một từ với sản phẩm

`termPattern(term)` tạo biểu thức chính quy, so bằng `REGEXP_LIKE(name, pattern, 'i')` của MySQL 8. Từ tùy chọn khớp khi biểu thức khớp `name`, hoặc `name` hay `brand` chứa từ đó bằng `LIKE`; từ tối đa 2 ký tự phải đứng riêng trong `name`. Collation `utf8mb4_unicode_ci` không phân biệt dấu thanh nên `khong day` khớp `không dây`, nhưng vẫn phân biệt `đ` với `d`, nên đổi `đ` thành `d` ở cả hai bên trước khi so (`do hoa` khớp `Đồ họa`).

* Cho phép dấu cách, `-`, `.` giữa các ký tự: `i512400f` khớp `i5-12400F`, `rtx4060` khớp `RTX 4060`, `gskill` khớp `G.Skill`.
* Từ bắt đầu bằng số thì ký tự liền trước không được là số: `4gb` không khớp `24GB`. Với dung lượng `gb` thì cũng không được là `x`: `16gb` không khớp `32GB (2x16GB)`. Chữ `b` được phép thiếu: `16gb` khớp `16G GAMING`.
* Từ có số mà bắt đầu bằng chữ thì ký tự liền trước không được là chữ. Từ dài tối đa 2 ký tự (`ti`, `xt`, `rx`) phải đứng riêng.
* Socket và loại RAM (`am5`, `lga1700`, `ddr5`) thường không có trong tên, nên khớp thêm khi thông số của sản phẩm có đúng giá trị đó: `JSON_SEARCH(specs, 'one', 'AM5')`.
* Từ chỉ còn chữ và số sau khi làm sạch nên không chèn được cú pháp biểu thức.
* Chuẩn kết nối (`connectionTypes`) ở MySQL lọc bằng `JSON_UNQUOTE(JSON_EXTRACT(specs, '$.connection_type')) IN (...)` trong `conditions(...)`, tự động kết hợp `AND` với bộ lọc `specs[connection_type]` từ sidebar nếu có.

### 4.3. Hai mức kết quả

1. **Khớp đủ:** danh mục, hãng, giá, mọi từ bắt buộc và mọi từ tùy chọn.
2. **Nới**, chỉ khi mức 1 không có sản phẩm nào: giữ danh mục, hãng, giá, từ bắt buộc và bỏ các từ tùy chọn. Nếu câu chỉ có từ tùy chọn thì cần khớp ít nhất một từ.

Câu không còn điều kiện hay từ nào sau khi phân tích thì trả rỗng, không trả toàn bộ sản phẩm.

| Câu tìm | Kết quả |
|---|---|
| `i5-13400F` | Đúng CPU đó |
| `card chiến LOL ngon` | Mức 2: mọi card màn hình |
| `rtx 5090` (kho không có) | Rỗng, không đưa mẫu khác vào |
| `20 triệu build gì` | Rỗng (User chốt 2026-12-26): tìm thường không dựng được cấu hình, cần dùng AI |

**Giới hạn:** mỗi câu chỉ tìm một loại hàng. Nêu nhiều mã hoặc một dải thông số (`rtx 4060 hay rtx 4070`, `nguồn 650-750w`) thì trả rỗng, vì mọi từ bắt buộc phải nằm trong cùng một tên; các câu này dùng AI.

Kết quả xếp theo 4 lựa chọn của `AGENTS.md` Mục 6, mặc định "Mới nhất"; không xếp theo độ liên quan.

### 4.4. Cache & Kiểm tra tham số

* `buildCacheKey` thêm `search` (đã trim, viết thường). Thiếu bước này thì hai câu tìm khác nhau dùng chung một kết quả ở trang đầu. Mọi giá trị do khách gửi được mã hóa URL trước khi ghép, để `&` và `=` trong giá trị không làm trùng khóa.
* Khi không có Redis, bộ nhớ đệm trong RAM giữ tối đa 500 khóa: đầy thì xóa khóa hết hạn, vẫn đầy thì không lưu thêm.
* `search` rỗng hoặc chỉ có khoảng trắng: coi như không truyền.
* `search` dài hơn 200 ký tự: `400 PROD_INVALID_FILTER`, `errors[0].field = "search"`, "Từ khóa tìm kiếm không được vượt quá 200 ký tự." PC Builder dùng chung validator nên cũng có giới hạn này.

---

## 5. Thiết kế Frontend

### 5.1. Chế độ đang chọn

* `useSearchModeStore`: `{ mode: 'ai' | 'keyword', setMode }`, lưu ở `localStorage` khóa `smartpc_search_mode` bằng `persist`. Mặc định, hoặc giá trị lưu không hợp lệ: `ai`.
* `useSearchMode()` trả `{ mode, failedQuestion, maxLength, search(query, inMode?), changeMode(next, typedText) }`, dùng cho cả 3 ô. `inMode` mặc định là `mode`; câu gợi ý và nút "Thử lại với AI" truyền `ai`.

| Trang đang mở | `mode` hiện trên công tắc |
|---|---|
| `/ai-search?q=...` | `ai` |
| `/products?search=...` do khách tìm | `keyword` |
| `/products?search=...` do AI lỗi (`state.failedQuestion`) | Chế độ đã lưu |
| Còn lại | Chế độ đã lưu |

Lấy theo URL để công tắc luôn đúng với kết quả đang xem khi khách bấm Back hoặc mở liên kết được chia sẻ.

* **`search(query)`:** `ai` → `/ai-search?q=...`; `keyword` → `/products?search=...`, cắt còn 200 ký tự, bỏ các bộ lọc cũ. Câu rỗng: `/ai-search` hoặc `/products`.
* **`changeMode(next, typedText)`:** lưu `next`. Nếu đang ở trang kết quả (hai dòng URL đầu của bảng, kể cả do AI lỗi) thì tìm lại ngay với chữ trong ô, ô trống thì dùng câu tìm trên URL. Ở trang khác thì chỉ đổi chế độ.

### 5.2. Công tắc `SearchModeToggle`

* Hai nút `AI` và `Thường` trong một khung `role="group"`, `aria-label="Chế độ tìm kiếm"`; nút đang chọn có `aria-pressed="true"`, nền `bg-smart-blue text-white`. Không bị khóa khi AI đang trả lời.
* `/products` và `/ai-search`: đặt ngay trên ô nhập, hiện ở mọi cỡ màn hình. Header: đặt trong ô, trước chữ nhập, hiện từ `md`; hẹp hơn thì không đủ chỗ, Header vẫn tìm theo chế độ đang chọn.

| | `ai` | `keyword` |
|---|---|---|
| Chữ gợi ý trong ô | Như hiện tại ở từng ô | `Nhập tên linh kiện, hãng hoặc mức giá` |
| Độ dài tối đa | 2000 | 200 |
| Nút ở `/ai-search` | `Phân tích cấu hình` | `Tìm kiếm` |
| Hàng "Gợi ý:" ở `/products`, `/ai-search` | Hiện | Ẩn, vì đó là câu hỏi dành cho AI |

### 5.3. `AISearchPage`

* `aiChatService.sendMessage` ném lỗi, hoặc trả `is_fallback = true`: `navigate('/products?search=...', { replace: true, state: { failedQuestion: q } })`. Giữ câu hỏi gốc vì từ khóa trên URL có thể đã bị cắt còn 200 ký tự. Dùng `replace` để bấm Back không phải chờ AI lần nữa. Chế độ đã lưu không đổi.
* Bỏ `chatError` và khung lỗi của chat. Câu trả lời thật, kể cả bị ngắt giữa chừng (`is_truncated`), hiển thị như cũ.
* Khách rời trang khi đang chờ thì câu trả lời về sau bị bỏ, không tự chuyển trang.

### 5.4. `CategoryBrowsePage`

* Có `state.failedQuestion`: hiện `RetryNotice` ngay dưới khung tìm kiếm, `role="alert"`, "AI tạm thời không khả dụng, hiển thị kết quả tìm kiếm theo từ khóa.", nút "Thử lại với AI" hỏi lại đúng câu gốc. Thông báo mất khi khách tìm câu khác hoặc chọn "Thường". Lọc, sắp xếp, chuyển trang vẫn là cùng một lần tìm nên `useProductFilter` giữ `state`; nếu không, chế độ sẽ tự đổi sang "Thường" dù khách không chọn.
* Có `search`: dòng số lượng là `Tìm thấy n sản phẩm cho "RTX 4060"`; đang tải thì `Đang tìm "RTX 4060"`, để không ghép số cũ với câu tìm mới.
* Danh sách lỗi hoặc rỗng: dùng khung sẵn có của trang.
* `RetryNotice` thêm `actionLabel`, mặc định "Thử lại".

---

## 6. REST API & Cơ sở Dữ liệu

`GET /api/v1/products` (công khai) thêm tham số tùy chọn `search`, tối đa 200 ký tự, kết hợp AND với các bộ lọc khác. Response không đổi. Lỗi: `400 PROD_INVALID_FILTER` (Mục 4.4).

```text
GET /api/v1/products?search=card%20asus%20d%C6%B0%E1%BB%9Bi%208%20tri%E1%BB%87u&sort=price_asc
```

Không đổi bảng, không thêm migration. `REGEXP_LIKE` không dùng được index, giống `LIKE '%...%'` hiện tại; với quy mô vài nghìn sản phẩm và cache 120 giây thì chấp nhận được.

---

## 7. Kịch bản Kiểm thử

| Mã | File test | Kịch bản | Kỳ vọng |
|---|---|---|---|
| `TC-CHAT-29` | `ProductKeywordQueryTest` | Phân tích các câu ở Mục 1.2, 4.1, 4.3, có dấu và không dấu; tách `connectionTypes` cho `ban phim khong day`, `bàn phím không dây`, `bàn phím có dây`, `chuột có dây`, `chuột không dây`, `wireless`, `wired`, `không dây` (không nêu danh mục), `bàn phím không dây corsair` | Đúng danh mục, hãng, giá, chuẩn kết nối, từ bắt buộc, từ tùy chọn; `i5-12400F` và `hơn 4060` không có giá; `không dây` có `hasCondition = true`; `bàn phím không dây corsair` có `canRelax() = false` |
| `TC-CHAT-30` | như trên | `termPattern` với tên sản phẩm thật | `i5-12400f`, `rtx4060`, `gskill` khớp; `16gb` khớp `16G GAMING`, không khớp `32GB (2x16GB)`; `4gb` không khớp `24GB`; `ti` không khớp `Edition` |
| `TC-CHAT-31` | `ProductServiceKeywordSearchTest` | Mức 1 có / không có kết quả; `rtx 5090`; `search` trống | Chỉ gọi mức 2 khi mức 1 rỗng và có từ để bỏ; `rtx 5090` rỗng; `search` trống thì như không tìm |
| `TC-CHAT-32` | `ProductListCacheManagerTest` | Hai câu tìm khác nhau; khác hoa thường; giá trị chứa `&search=`; hơn 500 câu tìm khi không có Redis | Khóa khác nhau; dùng chung khóa; không trùng khóa; không lưu quá 500 |
| `TC-CHAT-33` | `ProductFilterValidatorTest` | `search` 200 và 201 ký tự | Qua; `PROD_INVALID_FILTER`, trường `search` |
| `TC-CHAT-34` | `ProductKeywordSearchIT` (MySQL, cần Docker) | Gọi API với các câu ở Mục 4.3, `ban phim khong day`, `bàn phím có dây`, `chuột có dây`, `chuột không dây`, `bàn phím không dây corsair`, kèm `category`, `sort`, `page` (kiểm tra được cả khi ES chạy lẫn khi tắt ES fallback MySQL) | Đúng sản phẩm từ dữ liệu seed, không lẫn có dây và không dây, `bàn phím không dây corsair` trả rỗng, đúng `total_elements` |
| `TC-CHAT-35` | `searchMode.test.tsx` | Mở lần đầu; chọn "Thường" ở trang chủ rồi tìm từ Header; tải lại | Mặc định AI; mở `/products?search=`; vẫn là "Thường" |
| `TC-CHAT-36` | như trên | Đang chờ AI thì bấm "Thường", sau đó AI trả lời hoặc lỗi | Chuyển ngay sang `/products?search=`; không bị chuyển trang lần nữa, không có thông báo AI lỗi |
| `TC-CHAT-37` | như trên | `500`, quá 30 giây, `is_fallback = true` | `/products?search=` kèm thông báo; "Thử lại với AI" mở lại `/ai-search`; chế độ đã lưu vẫn là AI, kể cả sau khi sắp xếp; câu 300 ký tự được hỏi lại đủ; không hiện câu viết sẵn |
| `TC-CHAT-38` | như trên | Bấm Back giữa hai loại kết quả; giá trị lưu hỏng; câu rỗng; câu 300 ký tự | Công tắc đúng với trang đang xem; về AI; không lỗi; cắt còn 200 |
| `TC-CHAT-39` | `CategoryBrowsePage.test.tsx` | `/products?search=RTX 4060` có / không có kết quả | Gửi `search`, hiện `cho "RTX 4060"`, ẩn hàng gợi ý; khung "Không tìm thấy linh kiện phù hợp" |
| `TC-CHAT-40` | `App.header.test.tsx` | Header 3 tầng có công tắc | Có nhóm "Chế độ tìm kiếm"; các phần khác của Header không đổi |

`TC-CHAT-15`, `TC-CHAT-23` và `TC-CHAT-25` ở `aiChat.test.tsx` chỉ còn phần popup, giữ nguyên; phần `/ai-search` do `TC-CHAT-37` thay.

**Cổng kiểm chứng:** `mvn -f backend/pom.xml test`, `mvn -f backend/pom.xml test "-Dtest=ProductKeywordSearchIT"` (cần Docker), `npx vitest run` (trong `frontend/`), `npm --prefix frontend run build`.
