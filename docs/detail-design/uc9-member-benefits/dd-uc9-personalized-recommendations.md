# SUB-DD `7.9.4`: Gợi ý Sản phẩm Cá nhân hóa ("Gợi ý cho bạn")

> **Agent Context Card (Đọc nhanh phạm vi trước khi code)**
> * **Parent DD:** [dd-uc9-member-benefits-personalization.md](../dd-uc9-member-benefits-personalization.md) *(đọc Mục 2 Shared Contracts: `RecommendationReasonSource`)*
> * **WBS:** `7.9.4` — Thuật toán gợi ý sản phẩm dựa trên lịch sử **Mua hàng**, **Bookmark** & **Xem gần đây** kết hợp tương thích phần cứng PC
> * **Owned Files:** `RecommendationService.java`, endpoint `GET /api/v1/users/me/recommendations` trong `PersonalizationController.java`, DTOs `{RecommendedProductDTO.java,RecommendationsResponseDTO.java}`, bổ sung `getRecommendations` trong `personalizationService.ts`, `PersonalizedRecommendationsStrip.tsx`, `ForYouRecommendationsTab.tsx`, gắn strip vào `CategoryBrowsePage.tsx`
> * **Shared / Read-only Dependencies:** `OrderRepository`, `UserBookmarkRepository`, `UserWatchHistoryRepository`, `ProductRepository`, `ProductSummaryDTO` (`Wave 0` / `UC5`); `useAuthStore` (`UC0`); `usePersonalizationStore` (`7.9.3`)
> * **Test Target:** `RecommendationServiceTest.java`, `PersonalizedRecommendationsStrip.test.tsx` (`TC-UC9-25` $\rightarrow$ `TC-UC9-30`)

---

## 1. Mục tiêu & Phạm vi (`WBS 7.9.4`)

Cung cấp danh sách **Gợi ý cá nhân hóa nhanh, xác định (deterministic) và có lý do giải thích rõ ràng** cho thành viên đã đăng nhập mà không phụ thuộc độ trễ LLM bên ngoài (**P99 $< 50\text{ms}$**):
1. **Đa tín hiệu hành vi (Weighted Behavioral Signals):** Tổng hợp có trọng số suy giảm theo thời gian từ 3 nguồn của người dùng: **Đã mua (`3.0x`) > Đã lưu Bookmark (`2.0x`) > Đã xem (`1.0x` × hệ số lặp lại)**.
2. **Hiểu đặc thù phần cứng PC (Hardware-Aware Complementary & Spec Affinity):** Không chỉ gợi ý sản phẩm cùng loại mà ưu tiên **linh kiện bổ trợ** (VD: vừa mua `CPU` $\rightarrow$ gợi ý `MOTHERBOARD`, `CPU_COOLER`, `RAM`) và **khớp token thông số** (`socket_type`/`supported_sockets`, `memory_type`/`supported_memory_types`, `form_factor`/`supported_form_factors`).
3. **Vị trí hiển thị trên Frontend (Chỉ hiện cho thành viên đã đăng nhập):**
   * Dải gợi ý gọn trên **Trang chủ / Danh mục (`CategoryBrowsePage.tsx`)**, ngay dưới khối Hero.
   * Tab **`Gợi ý cho bạn`** đầy đủ trong trang **`/account` (`AccountProfilePage.tsx`)** kèm thống kê tín hiệu (`X đã mua · Y đã lưu · Z đã xem`).

---

## 2. Sơ đồ Lớp & Tuần tự Cục bộ

### 2.1. Class Diagram (`Recommendation Engine`)
```mermaid
classDiagram
    class PersonalizationController {
        -RecommendationService recommendationService
        +getMyRecommendations(Authentication, int limit) ApiResponse~RecommendationsResponseDTO~
    }
    class RecommendationService {
        -OrderRepository orderRepository
        -UserBookmarkRepository bookmarkRepository
        -UserWatchHistoryRepository watchRepository
        -ProductRepository productRepository
        +getRecommendations(String userId, int limit) RecommendationsResponseDTO
        -collectSignals(String userId) UserSignalProfile
        -scoreCandidate(Product candidate, UserSignalProfile profile) ScoredCandidate
        -applyDiversityCap(List~ScoredCandidate~ ranked, int limit) List~RecommendedProductDTO~
    }
    class UserSignalProfile {
        +Map~String, Double~ categoryAffinity
        +Map~String, Double~ complementaryAffinity
        +Map~String, Double~ brandAffinity
        +Set~String~ specTokens
        +Set~String~ excludedProductIds
        +double averagePrice
        +int purchasedCount
        +int bookmarkedCount
        +int watchedCount
    }
    PersonalizationController --> RecommendationService
    RecommendationService ..> UserSignalProfile
```

### 2.2. Sequence Diagram: Tải Gợi ý Cá nhân hóa
```mermaid
sequenceDiagram
    autonumber
    actor Member as Thành viên
    participant UI as CategoryBrowsePage / AccountPage
    participant Ctrl as PersonalizationController
    participant Reco as RecommendationService
    participant DB as MySQL

    Member->>UI: Mở Trang chủ hoặc Tab "Gợi ý cho bạn"
    alt Khách vãng lai (Guest)
        Note over UI: Không render Strip & không gọi API (Zero-401)
    else Thành viên đã đăng nhập
        UI->>Ctrl: GET /api/v1/users/me/recommendations?limit=8
        Ctrl->>Reco: getRecommendations(userId, 8)
        Reco->>DB: Load tối đa 50 SP đã mua (không CANCELLED), 50 bookmark, 50 watch history
        alt 0 tín hiệu (Cold-start)
            Reco->>DB: Lấy top SP còn hàng có benchmark_score cao nhất
            Reco-->>UI: 200 OK (is_personalized=false, items=[...])
        else Có >= 1 tín hiệu
            Reco->>DB: Load ứng viên active & stock_quantity > 0
            Reco->>Reco: Tính Composite Score + Spec Affinity + Lý do + Diversity Cap (max 2/category)
            Reco-->>UI: 200 OK (is_personalized=true, signal_counts, items=[...])
        end
    end
```

---

## 3. Thiết kế Logic & Thuật toán Chấm điểm

### 3.1. Trọng số Tín hiệu & Suy giảm theo Thời gian (Recency Decay)
Với $\Delta d = \max(0, \text{số ngày từ lần tương tác đến hiện tại})$:
* **Đã mua (`order_details` của đơn có `status != CANCELLED`, tối đa 50 dòng mới nhất):**
  $$w_{\text{buy}} = 3.0 \cdot e^{-0.015 \cdot \Delta d}$$
* **Đã lưu Bookmark (`user_bookmarks`, tối đa 50 mới nhất):**
  $$w_{\text{bm}} = 2.0 \cdot e^{-0.03 \cdot \Delta d}$$
* **Đã xem (`user_watch_history`, tối đa 50 mới nhất):**
  $$w_{\text{watch}} = 1.0 \cdot \bigl(1 + 0.25 \cdot \min(\text{view\_count} - 1, 4)\bigr) \cdot e^{-0.05 \cdot \Delta d}$$

### 3.2. Ma trận Danh mục Bổ trợ PC (`COMPLEMENTARY_CATEGORIES`)
| Danh mục tín hiệu | Danh mục bổ trợ ưu tiên |
| :--- | :--- |
| `CPU` | `MOTHERBOARD`, `CPU_COOLER`, `RAM` |
| `GPU` | `PSU`, `MONITOR`, `CASE` |
| `MOTHERBOARD` | `CPU`, `RAM`, `SSD_M2` |
| `RAM` | `MOTHERBOARD`, `CPU` |
| `CASE` | `CPU_COOLER`, `PSU`, `MOTHERBOARD` |
| `PSU` | `GPU`, `CASE` |
| `SSD_M2` / `SSD_SATA` | `MOTHERBOARD`, `RAM` |
| `MONITOR` | `GPU`, `KEYBOARD`, `MOUSE` |
| `KEYBOARD` / `MOUSE` | `MOUSE` / `KEYBOARD`, `MONITOR` |

### 3.3. Lọc Ứng viên, Khớp Thông số & Điểm Tổng hợp
1. **Lọc ứng viên:** Chỉ lấy sản phẩm có `is_active = true` và `stock_quantity > 0`. Loại bỏ các sản phẩm phần cứng đơn khe (`CPU`, `MOTHERBOARD`, `GPU`, `PSU`, `CASE`) mà user **đã mua** để tránh gợi ý mua trùng.
2. **Trích xuất Spec Tokens (JSON `specs`):** Chuẩn hóa chữ hoa các giá trị từ `socket_type`, `supported_sockets`, `memory_type`, `supported_memory_types`, `form_factor`, `supported_form_factors`. Nếu ứng viên chia sẻ token với tập tín hiệu của user $\rightarrow$ cộng thưởng **`+0.35`** vào `complementary_score` (kẹp trần `1.0`).
3. **Điểm tổng hợp (`score`, chuẩn hóa `[0, 1]`):**
   $$\text{score} = 0.35 \cdot S_{\text{category}} + 0.25 \cdot S_{\text{complementary\_hw}} + 0.20 \cdot S_{\text{brand}} + 0.12 \cdot S_{\text{price\_fit}} + 0.08 \cdot S_{\text{benchmark}}$$
   * `S_price_fit`: `1.0 - min(1.0, |candidate.price - avgPrice| / max(avgPrice, 1_000_000))`.
   * `S_benchmark`: `min(1.0, benchmark_score / maxBenchmarkInCatalog)`.
4. **Đa dạng hóa (Diversity Cap):** Duyệt danh sách xếp giảm dần theo `score`; mỗi `category_code` tối đa **2 sản phẩm** cho tới khi đủ `limit` (mặc định `8`, kẹp `[1, 20]`).
5. **Sinh Lý do Gợi ý (`reason_source` & `reason_text`):**
   * Ưu tiên khớp spec phần cứng với đồ đã mua/lưu $\rightarrow$ `COMPATIBLE_UPGRADE` (VD: `"Tương thích Socket LGA1700 với CPU bạn đã mua"`).
   * Ngược lại chọn nguồn tín hiệu đóng góp trọng số cao nhất: `PURCHASED` (`"Phù hợp với sản phẩm bạn đã mua"`), `BOOKMARKED` (`"Tương tự sản phẩm bạn đã lưu"`), hoặc `WATCHED` (`"Dựa trên sản phẩm bạn đã xem gần đây"`).
6. **Cold-start (0 tín hiệu):** Trả `is_personalized: false`, `reason_source: "COMPATIBLE_UPGRADE"`, `reason_text: "Linh kiện hiệu năng cao được ưa chuộng"` từ top sản phẩm còn hàng có `benchmark_score` cao nhất.

### 3.4. Giao diện Frontend
* **`PersonalizedRecommendationsStrip.tsx`:** Đặt ngay dưới khối Hero ở `CategoryBrowsePage.tsx`, **chỉ mount khi `isAuthenticated === true`**. Hiển thị tiêu đề `"Gợi ý dành riêng cho bạn"` (không gắn mã nội bộ `UC9`/`WBS`), lưới ngang 4 thẻ gọn trên desktop kèm badge lý do gợi ý, và nút `"Xem tất cả gợi ý →"` điều hướng tới `/account?tab=for-you`.
* **`ForYouRecommendationsTab.tsx`:** Tab trong `AccountProfilePage.tsx`, hiển thị chip tổng hợp tín hiệu (`X đã mua · Y đã lưu · Z đã xem`), lưới gợi ý tối đa `12` sản phẩm có badge lý do, nút Bookmark / Thêm giỏ / Đưa vào PC Builder, và trạng thái mời khám phá sản phẩm nếu Cold-start.

---

## 4. Đặc tả REST API (Bắt buộc Authenticated)

### 4.1. `GET /api/v1/users/me/recommendations?limit=8`
```json
{
  "success": true,
  "status_code": 200,
  "data": {
    "is_personalized": true,
    "signal_counts": { "purchased": 2, "bookmarked": 3, "watched": 5 },
    "items": [
      {
        "product": {
          "product_id": "p-mb-02",
          "name": "MSI MAG B760M Mortar WiFi II",
          "brand": "MSI",
          "category_code": "MOTHERBOARD",
          "category_name": "Mainboard / Bo mạch chủ",
          "image_url": "...",
          "price": 4690000,
          "in_stock": true,
          "benchmark_score": 0,
          "key_specs": { "supported_sockets": ["LGA1700"], "supported_memory_types": ["DDR5"] }
        },
        "score": 0.87,
        "reason_source": "COMPATIBLE_UPGRADE",
        "reason_text": "Tương thích Socket LGA1700 với CPU bạn đã mua"
      }
    ]
  }
}
```

---

## 5. Delta DDL & Chỉ mục

Không yêu cầu thêm bảng mới. Tái sử dụng trực tiếp các bảng và chỉ mục từ `V15`: `orders (user_id, created_at DESC)`, `user_bookmarks (user_id, created_at DESC)`, `user_watch_history (user_id, last_viewed_at DESC)`.

---

## 6. Kịch bản Kiểm thử (`Test Cases & Scenarios`)

| Mã Test Case | Phạm vi | Đầu vào / Thao tác | Kết quả kỳ vọng |
| :--- | :--- | :--- | :--- |
| `TC-UC9-25` | Cold-start | User mới chưa có đơn, bookmark, lượt xem | `is_personalized = false`, trả top SP còn hàng theo `benchmark_score` |
| `TC-UC9-26` | Thứ tự trọng số tín hiệu | User mua hãng `ASUS` (1 lần), xem hãng `MSI` (1 lần) | Điểm gợi ý của ứng viên `ASUS` cao hơn `MSI` cùng điều kiện |
| `TC-UC9-27` | Gợi ý bổ trợ & khớp Socket | User đã mua CPU `LGA1700` | Gợi ý `MOTHERBOARD` hỗ trợ `LGA1700` xếp trên `AM5`, `reason_source = COMPATIBLE_UPGRADE` |
| `TC-UC9-28` | Loại trừ SP đơn khe đã mua & Diversity Cap | User đã mua `CPU-1`; có 10 `RAM` điểm cao | `CPU-1` không xuất hiện lại; tối đa 2 `RAM` trong kết quả |
| `TC-UC9-29` | Lọc hết hàng & kẹp `limit` | Gọi `?limit=99` khi kho có SP `stock_quantity = 0` | `limit` kẹp về `20`; không trả sản phẩm hết hàng |
| `TC-UC9-30` | FE Guest Zero-401 Strip | Render `CategoryBrowsePage` khi Guest vs Authenticated | Guest: không render strip & không gọi API; Member: hiện strip + badge lý do |
