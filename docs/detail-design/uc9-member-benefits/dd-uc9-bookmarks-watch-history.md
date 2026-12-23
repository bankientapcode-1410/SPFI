# SUB-DD `7.9.3`: Bookmark Sản phẩm & Lịch sử Xem (Bookmarks & Watch History)

> **Agent Context Card (Đọc nhanh phạm vi trước khi code)**
> * **Parent DD:** [dd-uc9-member-benefits-personalization.md](../dd-uc9-member-benefits-personalization.md) *(đọc Mục 2 Shared Contracts: `V15`, `ErrorCode.BOOKMARK_PRODUCT_UNAVAILABLE`)*
> * **WBS:** `7.9.3` — Lưu sản phẩm yêu thích (Bookmark) & ghi nhận lịch sử xem sản phẩm (`Watch History`) cho thành viên đã đăng nhập
> * **Owned Files:** `BookmarkService.java`, `WatchHistoryService.java`, endpoints `/bookmarks/**` & `/watch-history/**` trong `PersonalizationController.java`, DTOs `{BookmarkedProductDTO.java,WatchHistoryItemDTO.java}`, `frontend/src/services/personalizationService.ts`, `frontend/src/stores/usePersonalizationStore.ts`, `frontend/src/features/personalization/components/{BookmarksTab.tsx,WatchHistoryTab.tsx}`, cập nhật nút Bookmark & view tracking trên `ProductCard.tsx`, `ProductDetailPage.tsx`
> * **Shared / Read-only Dependencies:** `UserBookmark`, `UserBookmarkRepository`, `UserWatchHistory`, `UserWatchHistoryRepository`, `CurrentUserResolver` (`Wave 0`); `ProductRepository` & `ProductSummaryDTO` (`UC5`); `useAuthStore.ts` (`UC0`); `useCartStore.ts` (`UC4`)
> * **Test Target:** `BookmarkServiceTest.java`, `WatchHistoryServiceTest.java` (`TC-UC9-17` $\rightarrow$ `TC-UC9-24`)

---

## 1. Mục tiêu & Phạm vi (`WBS 7.9.3`)

Giúp thành viên đã đăng nhập dễ dàng theo dõi linh kiện muốn mua sau (**Bookmark**) và xem lại các linh kiện đã từng tham khảo (**Watch History**), đồng thời tạo ra 2 nguồn tín hiệu hành vi chất lượng cao cho bộ gợi ý cá nhân hóa (`7.9.4`):
1. **Product Bookmarks (Yêu thích / Lưu xem sau):**
   * Thêm / bỏ lưu idempotent từ `ProductCard`, `ProductDetailPage`, và xóa trực tiếp trong tab `Sản phẩm đã lưu` tại `/account`.
   * Endpoint nhẹ `GET /api/v1/users/me/bookmarks/ids` giúp hydrate nhanh toàn bộ trạng thái icon Bookmark trên lưới sản phẩm chỉ bằng **1 request** (tránh N+1).
   * Khách vãng lai bấm nút Bookmark sẽ không gọi API mà hiển thị toast nhắc *"Đăng nhập để lưu sản phẩm yêu thích"* kèm link `/login`.
2. **Product Watch History (Đã xem gần đây):**
   * Tự động ghi nhận khi thành viên mở trang `ProductDetailPage` (fire-and-forget, không bao giờ chặn render chi tiết sản phẩm).
   * Upsert theo cặp `(user_id, product_id)`: tăng `view_count`, cập nhật `last_viewed_at = NOW()`.
   * Giới hạn tối đa **100 sản phẩm** gần nhất mỗi người dùng (tự cắt tỉa các bản ghi cũ nhất để tránh phình DB).
   * Cho phép xóa từng mục hoặc xóa toàn bộ lịch sử xem.

---

## 2. Sơ đồ Lớp & Tuần tự Cục bộ

### 2.1. Class Diagram (`Bookmarks & Watch History`)
```mermaid
classDiagram
    class PersonalizationController {
        -BookmarkService bookmarkService
        -WatchHistoryService watchHistoryService
        +getMyBookmarkIds(Authentication) ApiResponse~List~String~~
        +getMyBookmarks(Authentication, int page, int size) ApiResponse~PageResponse~BookmarkedProductDTO~~
        +addBookmark(Authentication, String productId) ApiResponse~BookmarkedProductDTO~
        +removeBookmark(Authentication, String productId) ApiResponse~Void~
        +getMyWatchHistory(Authentication, int page, int size) ApiResponse~PageResponse~WatchHistoryItemDTO~~
        +recordView(Authentication, String productId) ApiResponse~Void~
        +removeWatchItem(Authentication, String productId) ApiResponse~Void~
        +clearWatchHistory(Authentication) ApiResponse~Void~
    }
    class BookmarkService {
        -UserBookmarkRepository bookmarkRepository
        -ProductRepository productRepository
        +getBookmarkIds(String userId) List~String~
        +getBookmarks(String userId, int page, int size) PageResponse~BookmarkedProductDTO~
        +addBookmark(String userId, String productId) BookmarkedProductDTO
        +removeBookmark(String userId, String productId) void
    }
    class WatchHistoryService {
        +MAX_HISTORY_PER_USER = 100
        -UserWatchHistoryRepository watchRepository
        -ProductRepository productRepository
        +recordView(String userId, String productId) void
        +getWatchHistory(String userId, int page, int size) PageResponse~WatchHistoryItemDTO~
        +removeItem(String userId, String productId) void
        +clearAll(String userId) void
    }
    PersonalizationController --> BookmarkService
    PersonalizationController --> WatchHistoryService
```

### 2.2. Sequence Diagram: Toggle Bookmark & Ghi nhận Lượt xem
```mermaid
sequenceDiagram
    autonumber
    actor User
    participant Card as ProductCard / DetailPage
    participant Store as usePersonalizationStore
    participant Ctrl as PersonalizationController
    participant Svc as BookmarkService / WatchHistoryService
    participant DB as MySQL

    User->>Card: Bấm icon Bookmark
    alt Chưa đăng nhập (Guest)
        Card-->>User: Toast "Đăng nhập để lưu sản phẩm yêu thích" (Link /login)
    else Đã đăng nhập
        Card->>Store: toggleBookmark(productId) [Optimistic update]
        Store->>Ctrl: POST (hoặc DELETE) /api/v1/users/me/bookmarks/{productId}
        Ctrl->>Svc: addBookmark / removeBookmark
        Svc->>DB: Kiểm tra product active & upsert/delete user_bookmarks
        alt Lỗi mạng / 404 BOOKMARK_PRODUCT_UNAVAILABLE
            Svc-->>Store: Error -> Rollback state optimistic
        else Thành công
            Svc-->>Store: 200 OK
        end
    end

    User->>Card: Mở ProductDetailPage (Authenticated)
    Card-)Ctrl: POST /api/v1/users/me/watch-history/{productId} (fire-and-forget)
    Ctrl->>Svc: recordView(userId, productId)
    Svc->>DB: Upsert view_count + 1, last_viewed_at = NOW() & prune > 100 dòng
```

---

## 3. Thiết kế Logic & Quy tắc Nội bộ

### 3.1. `BookmarkService`
1. **`addBookmark(userId, productId)` (Idempotent):**
   * Tìm sản phẩm `productRepository.findById(productId)` với `Boolean.TRUE.equals(p.getIsActive())`; nếu không tồn tại hoặc ngừng bán $\rightarrow$ ném `ErrorCode.BOOKMARK_PRODUCT_UNAVAILABLE` (`404`).
   * Nếu `bookmarkRepository.findByUserIdAndProductId(userId, productId)` đã tồn tại $\rightarrow$ trả về ngay `BookmarkedProductDTO` hiện có (không ném lỗi `409`).
   * Nếu chưa có $\rightarrow$ lưu bản ghi mới (`created_at = NOW()`).
2. **`removeBookmark(userId, productId)` (Idempotent):** gọi `deleteByUserIdAndProductId(userId, productId)`.
3. **`getBookmarks(userId, page, size)`:** truy vấn phân trang `ORDER BY created_at DESC`, kẹp `size` trong `[1, 50]`, luôn hydrate giá bán & trạng thái `in_stock` **trực tiếp từ bảng `products`** tại thời điểm đọc.

### 3.2. `WatchHistoryService`
1. **`recordView(userId, productId)`:**
   * Bỏ qua nhẹ nhàng (log debug, không trả 500) nếu `productId` không tồn tại hoặc `is_active = false`.
   * Upsert dòng `(user_id, product_id)`: nếu đã có tăng `view_count = Math.min(view_count + 1, 9999)` và đặt `last_viewed_at = LocalDateTime.now()`.
   * **Cắt tỉa giới hạn 100 sản phẩm (`MAX_HISTORY_PER_USER = 100`):** sau khi lưu, nếu tổng bản ghi của `userId` > `100`, xóa các dòng có `last_viewed_at` cũ nhất vượt ngưỡng.
2. **`getWatchHistory(userId, page, size)`:** sắp xếp `ORDER BY last_viewed_at DESC`, chỉ trả các sản phẩm còn `is_active = true`, kèm `view_count` và `last_viewed_at`.

### 3.3. Frontend (`usePersonalizationStore`, `ProductCard`, `ProductDetailPage`, Account Tabs)
1. **`usePersonalizationStore.ts`:**
   * Lưu `bookmarkedIds: Set<string>` và cờ `isHydrated: boolean`.
   * Tự động gọi `hydrateBookmarks()` khi `isAuthenticated` chuyển `true`; gọi `reset()` khi đăng xuất.
   * `toggleBookmark(productId)`: cập nhật UI ngay lập tức (**optimistic**), gọi API nền, rollback và throw message nếu API lỗi.
2. **`ProductCard.tsx`:** Đặt nút icon `Bookmark` nhỏ gọn ở góc phải trên của vùng ảnh sản phẩm (`aria-label="Lưu sản phẩm"` / `"Bỏ lưu sản phẩm"`, active tô xanh `text-smart-blue fill-smart-blue`). Không làm xê dịch bố cục thẻ sản phẩm hiện tại.
3. **`ProductDetailPage.tsx`:**
   * Đặt nút `Bookmark` (Lưu yêu thích) cạnh cụm hành động chính.
   * `useEffect` gọi `personalizationService.recordView(product.product_id).catch(() => {})` duy nhất 1 lần mỗi khi `product.product_id` thay đổi **và** `isAuthenticated === true`.
4. **`BookmarksTab.tsx` & `WatchHistoryTab.tsx`:**
   * Hiển thị lưới / danh sách thẻ sản phẩm gọn kèm giá trực tiếp, trạng thái còn hàng, số lần xem + thời điểm xem gần nhất (ở Watch History), nút `"Thêm vào giỏ"`, `"Đưa vào PC Builder"`, nút `"Xóa"` từng dòng và nút `"Xóa toàn bộ lịch sử xem"` (có xác nhận).

---

## 4. Đặc tả REST API (Bắt buộc Authenticated)

### 4.1. `GET /api/v1/users/me/bookmarks/ids`
```json
{ "success": true, "status_code": 200, "data": ["p-cpu-01", "p-gpu-04"] }
```

### 4.2. `GET /api/v1/users/me/bookmarks?page=0&size=20`
```json
{
  "success": true,
  "status_code": 200,
  "data": {
    "content": [
      {
        "bookmark_id": "bm-001",
        "product": {
          "product_id": "p-gpu-04",
          "name": "ASUS Dual RTX 4070 SUPER 12GB",
          "brand": "ASUS",
          "category_code": "GPU",
          "category_name": "VGA / Card đồ họa",
          "image_url": "...",
          "price": 17990000,
          "in_stock": true,
          "benchmark_score": 19200,
          "key_specs": { "vram_gb": 12 }
        },
        "created_at": "2026-12-23T18:05:00"
      }
    ],
    "page": 0, "size": 20, "total_elements": 1, "total_pages": 1
  }
}
```

### 4.3. `POST /api/v1/users/me/watch-history/{productId}`
```json
{ "success": true, "status_code": 200, "message": "Đã ghi nhận lượt xem sản phẩm", "data": null }
```

### 4.4. `GET /api/v1/users/me/watch-history?page=0&size=20`
Trả `PageResponse<WatchHistoryItemDTO>` với các trường: `watch_id`, `product` (`ProductSummaryDTO`), `view_count`, `last_viewed_at`.

### 4.5. `DELETE /api/v1/users/me/watch-history/{productId}` & `DELETE /api/v1/users/me/watch-history`
Xóa 1 sản phẩm hoặc xóa sạch toàn bộ lịch sử xem của người dùng hiện tại (`200 OK`).

---

## 5. Delta DDL & Chỉ mục (`V15__member_benefits_and_personalization.sql`)

Đã khai báo tập trung tại Master DD §2.2:
* Bảng `user_bookmarks` (`UNIQUE(user_id, product_id)`, `INDEX(user_id, created_at DESC)`, FK `ON DELETE CASCADE`).
* Bảng `user_watch_history` (`UNIQUE(user_id, product_id)`, `INDEX(user_id, last_viewed_at DESC)`, FK `ON DELETE CASCADE`).

---

## 6. Kịch bản Kiểm thử (`Test Cases & Scenarios`)

| Mã Test Case | Phạm vi | Đầu vào / Thao tác | Kết quả kỳ vọng |
| :--- | :--- | :--- | :--- |
| `TC-UC9-17` | Bookmark Idempotent | Gọi `addBookmark` 2 lần cho cùng `(userId, productId)` | Chỉ lưu 1 dòng DB, cả 2 lần đều trả `200 OK` |
| `TC-UC9-18` | Bookmark SP ngừng bán | Gọi `addBookmark` với SP `is_active = false` hoặc không tồn tại | Ném `404 BOOKMARK_PRODUCT_UNAVAILABLE` |
| `TC-UC9-19` | Remove & List IDs | Lưu 2 SP, xóa 1 SP, gọi `getBookmarkIds` | Trả đúng 1 `product_id` còn lại |
| `TC-UC9-20` | Watch History Upsert | Gọi `recordView` 3 lần cho cùng SP | 1 dòng DB duy nhất, `view_count = 3`, `last_viewed_at` mới nhất |
| `TC-UC9-21` | Watch History Cap 100 | Ghi nhận 105 SP khác nhau | DB chỉ giữ lại đúng 100 SP có `last_viewed_at` gần nhất |
| `TC-UC9-22` | Xóa 1 / Xóa toàn bộ | Gọi `removeItem` rồi `clearAll` | Đúng SP bị xóa; sau `clearAll` còn `0` bản ghi |
| `TC-UC9-23` | Bảo mật API Personalization | Guest gọi `/bookmarks` hoặc `/watch-history` | Trả `401 UNAUTHORIZED` |
| `TC-UC9-24` | FE Guest Click & Tracking | Guest bấm Bookmark trên `ProductCard` & mở `ProductDetailPage` | Zero API call 401; hiện toast mời đăng nhập khi bấm Bookmark |
