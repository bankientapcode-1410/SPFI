# SUB-DD `7.7.1`: Quản lý Giỏ hàng (CRUD, Đồng bộ Storefront & PC Builder)

> **Agent Context Card (Đọc nhanh phạm vi trước khi code)**
> * **Parent DD:** [dd-uc4-cart-checkout.md](../dd-uc4-cart-checkout.md) *(đọc Mục 2 Shared Contracts: `V13`, `ErrorCode`, `CurrentUserResolver`, giới hạn biên `30` SP / `qty 1..16`)*
> * **WBS:** `7.7.1` — Quản lý Giỏ hàng (Thêm, sửa số lượng, chọn/bỏ chọn, xóa, gộp giỏ từ PC Builder & Storefront)
> * **Owned Files:** `backend/.../cart/service/CartService.java`, `mapper/CartMapper.java`, `dto/request/{AddCartItemRequest.java,MergeCartItemsRequest.java,UpdateCartItemRequest.java,SelectAllCartItemsRequest.java}`, `dto/response/{CartResponseDTO.java,CartItemDTO.java}`, endpoints CRUD/merge trong `CartController.java`, tích hợp `CartService` vào `PCBuilderCartService.java`, `frontend/src/stores/useCartStore.ts`, `frontend/src/services/cartService.ts`, `frontend/src/features/cart/pages/CartPage.tsx`, `frontend/src/features/cart/components/CartItemRow.tsx`, `frontend/src/features/cart/components/AddToCartSuccessModal.tsx`, `frontend/src/features/cart/utils/cartRecommendations.ts`, nối nút `+ Giỏ hàng` trong `ProductCard.tsx`, `ProductDetailPage.tsx`, `PCBuilderPage.tsx` và mount popup toàn cục tại `App.tsx`
> * **Shared / Read-only Dependencies:** `Cart`, `CartItem`, `CartRepository`, `CartItemRepository`, `CurrentUserResolver`, `ErrorCode.CART_*` & `PROD_OUT_OF_STOCK` (`Wave 0`); `ProductRepository` (`UC5`); `CheckoutStepper.tsx` (`Wave 0`)
> * **Test Target:** `CartServiceTest.java`, `PCBuilderCartServiceTest.java` (`TC-UC2-27`), `useCartStore.test.ts`, `AddToCartSuccessModal.test.tsx` (`TC-UC4-01` $\rightarrow$ `TC-UC4-06`, `TC-UC4-06b`)

---

## 1. Mục tiêu & Phạm vi (`WBS 7.7.1`)

Chức năng `7.7.1` xây dựng tầng quản lý Giỏ hàng bền vững trên MySQL (`carts`, `cart_items`) và đồng bộ hai chiều với Frontend (`useCartStore`), khép kín 3 điểm vào mua hàng của SmartPC:
1. **CRUD Giỏ hàng phía Server:** Xem giỏ hàng (luôn nạp giá & tồn kho thực tế mới nhất từ `products`), thêm mới/cộng dồn số lượng, cập nhật số lượng hoặc trạng thái chọn mua (`is_selected`), chọn/bỏ chọn tất cả, xóa lẻ hoặc xóa toàn bộ mục đã chọn.
2. **Gộp Giỏ hàng Nguyên tử (`POST /api/v1/cart/items/merge`):** Dùng cho 2 kịch bản: (a) đẩy trọn bộ từ `PCBuilderCartService` (`UC2` — mở khóa bài kiểm thử `TC-UC2-27` đã hoãn ở UC2), và (b) gộp giỏ hàng tạm trong `localStorage` (`smartpc_cart_v1`) lên server khi người dùng đăng nhập hoặc đồng bộ phiên.
3. **Nối nút `"Thêm vào giỏ hàng"` thực tế trên Storefront:** Thay thế nhánh toast giả ở `ProductCard.tsx` và `ProductDetailPage.tsx` bằng lệnh gọi `useCartStore.addItemAndSync(...)`, cập nhật tức thời badge số lượng trên Header và cung cấp liên kết nhanh `"Xem giỏ hàng"` (`/cart`).
4. **Khung giao diện Trang Giỏ hàng (`CartPage.tsx` — Screen 5a):** Hiển thị 3-step `CheckoutStepper` (Bước 1 active), danh sách dòng linh kiện (`CartItemRow`) với checkbox chọn mua, stepper `- / qty / +`, cảnh báo trực tiếp nếu sản phẩm hết hàng (`available_stock == 0`) hoặc vượt tồn kho, và các thao tác nhanh (`Chọn tất cả`, `Xóa các mục đã chọn`).

---

## 2. Sơ đồ Lớp & Tuần tự Cục bộ

### 2.1. Class Diagram (`Cart Management`)
```mermaid
classDiagram
    class CartController {
        -CartService cartService
        -CurrentUserResolver currentUserResolver
        +getCart(HttpServletRequest, Authentication) ApiResponse~CartResponseDTO~
        +addItem(AddCartItemRequest, HttpServletRequest, Authentication) ApiResponse~CartResponseDTO~
        +mergeItems(MergeCartItemsRequest, HttpServletRequest, Authentication) ApiResponse~CartResponseDTO~
        +updateItem(String productId, UpdateCartItemRequest, HttpServletRequest, Authentication) ApiResponse~CartResponseDTO~
        +selectAll(SelectAllCartItemsRequest, HttpServletRequest, Authentication) ApiResponse~CartResponseDTO~
        +removeItem(String productId, HttpServletRequest, Authentication) ApiResponse~CartResponseDTO~
        +removeSelected(HttpServletRequest, Authentication) ApiResponse~CartResponseDTO~
    }

    class CartService {
        -CartRepository cartRepository
        -CartItemRepository cartItemRepository
        -ProductRepository productRepository
        -CartMapper cartMapper
        +getCart(String userId) CartResponseDTO
        +addItem(String userId, String productId, int quantity) CartResponseDTO
        +mergeItems(String userId, Map~String, Integer~ productQuantities) CartResponseDTO
        +updateItem(String userId, String productId, Integer quantity, Boolean isSelected) CartResponseDTO
        +selectAll(String userId, boolean selected) CartResponseDTO
        +removeItem(String userId, String productId) CartResponseDTO
        +removeSelectedItems(String userId) CartResponseDTO
        +getOrCreateCart(String userId) Cart
    }

    class PCBuilderCartService {
        -CartService cartService
        +addBuildToCart(AddBuildToCartRequest, String userId) AddBuildToCartResponseDTO
    }

    class useCartStore {
        +CartItemDTO[] items
        +boolean isSyncing
        +fetchCart() Promise~void~
        +addItemAndSync(ProductSummary, qty) Promise~void~
        +toggleSelectItem(productId, selected) Promise~void~
        +updateItemQuantityAndSync(productId, qty) Promise~void~
        +removeItemAndSync(productId) Promise~void~
    }

    CartController --> CartService
    CartController --> CurrentUserResolver
    PCBuilderCartService --> CartService : persist build when userId != null
    useCartStore ..> CartController : REST /api/v1/cart/**
```

### 2.2. Sequence Diagram: Thêm Sản phẩm & Gộp Giỏ hàng (Optimistic UI + Server Authoritative)
```mermaid
sequenceDiagram
    autonumber
    actor User
    participant UI as ProductDetail / CartPage
    participant Store as useCartStore
    participant Ctrl as CartController
    participant Svc as CartService
    participant DB as MySQL (carts / cart_items / products)

    User->>UI: Click "Them vao gio hang" (productId, qty=1)
    UI->>Store: addItemAndSync(product, 1)
    Store->>Ctrl: POST /api/v1/cart/items { product_id, quantity: 1 }
    Ctrl->>Ctrl: CurrentUserResolver.resolveUserId(req, auth)
    Ctrl->>Svc: addItem(userId, productId, 1)
    Svc->>DB: findAllActiveWithCategoryByIds([productId])
    alt SP khong ton tai hoac ngung ban
        Svc-->>Ctrl: Throw PROD_NOT_FOUND (404)
    else Tong so luong moi > stock_quantity
        Svc-->>Ctrl: Throw PROD_OUT_OF_STOCK (409)
    else Vuot qua 30 ma SP hoac qty > 16
        Svc-->>Ctrl: Throw CART_MAX_ITEMS_EXCEEDED / CART_QUANTITY_INVALID (400)
    else Hop le
        Svc->>DB: @Transactional getOrCreateCart + upsert cart_items
        DB-->>Svc: Cart + fresh CartItems (JOIN products)
        Svc-->>Ctrl: CartResponseDTO (server unit_price, line_total, stock)
        Ctrl-->>Store: 200 OK ApiResponse~CartResponseDTO~
        Store->>Store: Hydrate state + persist localStorage (smartpc_cart_v1)
        Store-->>UI: Cap nhat Header Badge + Toast "Xem gio hang"
    end
```

---

## 3. Thiết kế Chi tiết Logic & Quy tắc Nghiệp vụ

### 3.1. Quy tắc Xác thực & Giới hạn Giỏ hàng (`CartService`)

| Quy tắc | Điều kiện kiểm tra | Mã lỗi trả về |
| :--- | :--- | :--- |
| Sản phẩm hợp lệ | `product != null && isActive && deletedAt == null` | `PROD_NOT_FOUND` (`404`) |
| Biên số lượng 1 dòng | `1 <= targetQty <= 16` (`CompatibilityService.MAX_QUANTITY_PER_PRODUCT`) | `CART_QUANTITY_INVALID` (`400`) |
| Biên số dòng phân biệt | Tổng số mã SP khác nhau trong giỏ $\le 30$ (`MAX_DISTINCT_PRODUCTS`) | `CART_MAX_ITEMS_EXCEEDED` (`400`) |
| Kiểm tra tồn kho mềm | `targetQty <= product.stockQuantity` (khi thêm mới hoặc tăng số lượng) | `PROD_OUT_OF_STOCK` (`409`) |
| Dòng hàng tồn tại | Khi `PATCH`/`DELETE`, `(cartId, productId)` phải tồn tại | `CART_ITEM_NOT_FOUND` (`404`) |

### 3.2. Tự động Làm sạch & Phát hiện Sai lệch Giá/Kho khi Đọc (`getCart`)
Khi gọi `GET /api/v1/cart`:
1. Truy vấn toàn bộ `cart_items` của user kèm `JOIN FETCH product` và `product.category`.
2. Nếu một sản phẩm đã bị Admin xóa mềm (`deletedAt != null`) hoặc ngừng kinh doanh (`!isActive`), đánh dấu `is_available = false`, tự động loại khỏi `selected_subtotal` (và trả `unavailable_reason = "Sản phẩm đã ngừng kinh doanh"` để UI bôi xám & gợi ý bấm xóa — không tự ý xóa âm thầm gây bất ngờ cho khách).
3. Nếu `item.quantity > product.stockQuantity`, đánh dấu `stock_insufficient = true` kèm `available_stock` thực tế để UI hiển thị cảnh báo đỏ `"Chỉ còn X sản phẩm trong kho"` ngay tại dòng hàng.
4. Tính `selected_items_count`, `total_items_count`, `selected_subtotal` **100% từ `product.price` hiện tại trong DB**.

### 3.3. Nâng cấp `PCBuilderCartService` (Mở khóa `TC-UC2-27`)
* Trong `PCBuilderCartService.addBuildToCart(request, userId)`:
  * Giữ nguyên constructor 3 & 4 tham số cho các unit test UC2 cũ; bổ sung `@Autowired(required = false)` hoặc constructor đầy đủ với `CartService`.
  * Khi `userId != null && !userId.isBlank()` và `cartService != null`: gọi `CartResponseDTO persistedCart = cartService.mergeItems(userId, context.quantityMap())` trong cùng `@Transactional` boundary. Nếu có bất kỳ sản phẩm nào vượt tồn kho sau khi cộng dồn với giỏ cũ $\rightarrow$ rollback toàn bộ giao dịch (ACID). Trả về `cart_persisted = true`, `cart_id = persistedCart.getCartId()`.
  * Khi `userId == null`: giữ nguyên hành vi Guest Mode (`cart_persisted = false`).

### 3.4. Chính sách Local Dev Fallback trên Frontend (`useCartStore.ts`)
* Giữ nguyên khóa `smartpc_cart_v1` và bảo toàn tương thích với các phương thức cũ (`addBuildBundle`, `totalItemsCount`, `subtotalPrice`, `removeItem`, `clearCart`) để không vỡ các test UC2 hiện có (`useCartStore.test.ts`).
* Bổ sung trường `is_selected: boolean` (mặc định `true` khi đọc dữ liệu cũ từ `localStorage`), `stock_insufficient?: boolean`, `is_available?: boolean`, cùng các hàm async `fetchCart()`, `addItemAndSync()`, `updateItemAndSync()`, `toggleSelectAll()`, `removeSelectedItems()`. Nếu API Backend không khả dụng (network error ở chế độ UI-only offline), fallback tự động về trạng thái local tương tự `pcBuilderService.ts`.

### 3.5. Popup "Đã thêm vào giỏ hàng thành công" & Đề xuất Sản phẩm khác (`AddToCartSuccessModal`)
* **Trạng thái điều khiển toàn cục trong `useCartStore.ts` (không lưu `localStorage`):**
  * `addToCartPopup: AddToCartPopupState | null` gồm `{ isOpen, source: 'PRODUCT' | 'BUILDER', addedItems: AddToCartPopupItem[], addedTotalQuantity, triggeredAt }`.
  * `openAddToCartPopup(payload)` và `closeAddToCartPopup()`.
  * Hàm `addItemAndSync(product, quantity = 1, options?: { openPopup?: boolean })` mặc định `openPopup = true`: khi thêm thành công (online hoặc offline fallback) tự động mở popup toàn cục; khi người dùng bấm `+ Thêm giỏ` ngay trên danh sách đề xuất bên trong popup sẽ truyền `{ openPopup: false }` để cập nhật giỏ hàng tại chỗ mà không thay thế ngữ cảnh popup.
  * Khi `PCBuilderPage` thêm trọn bộ cấu hình vào giỏ hàng thành công, gọi `openAddToCartPopup({ source: 'BUILDER', ... })` để đồng bộ trải nghiệm trên toàn Storefront.
* **Thành phần UI `AddToCartSuccessModal.tsx` (mount 1 lần tại `App.tsx`):**
  1. **Header thành công (`bg-emerald-50`):** Icon `CheckCircle2`, thông điệp `"Đã thêm vào giỏ hàng thành công!"` (hoặc số lượng món của bộ PC vừa thêm), nút đóng `X` (hỗ trợ `Escape` & click backdrop).
  2. **Tóm tắt sản phẩm vừa thêm & Giỏ hàng:** Ảnh thumbnail, tên sản phẩm, danh mục/hãng, đơn giá, số lượng vừa thêm; tổng số lượng & tạm tính giỏ hàng hiện tại kèm 2 nút **`Tiếp tục mua sắm`** (đóng popup) và **`Xem giỏ hàng`** (`<Link to="/cart">`).
  3. **Danh sách Đề xuất Sản phẩm khác (`cartRecommendations.ts`, tối đa 4 sản phẩm):**
     * Gọi 1 lần `productService.getProducts({ page: 0, size: 48, sort: 'newest' })` (tái sử dụng cache Backend & tự fallback `MOCK_PRODUCTS` khi offline). Server trả lỗi thì khung gợi ý báo "Không tải được sản phẩm gợi ý." ([Sub-DD lỗi API](../uc5-product-catalog/dd-uc5-catalog-api-errors.md)).
     * **Quy tắc lọc & xếp hạng đa dạng:** Loại trừ sản phẩm vừa thêm, sản phẩm đã có trong giỏ hàng và sản phẩm hết hàng (`!in_stock`). Ưu tiên vòng 1 lấy 1 sản phẩm tiêu biểu cho mỗi danh mục bổ trợ (`CPU -> [MOTHERBOARD, CPU_COOLER, RAM, SSD_M2]`, `GPU -> [PSU, MONITOR, CPU, CASE]`, `MOTHERBOARD -> [CPU, RAM, SSD_M2, CASE]`, `MONITOR -> [KEYBOARD, MOUSE, GPU, SSD_M2]`, `BUILDER -> [MONITOR, KEYBOARD, MOUSE, SSD_SATA, CPU_COOLER]`...), sau đó bổ sung các sản phẩm còn hàng khác nếu chưa đủ 4 món.
     * Mỗi thẻ đề xuất cho phép bấm vào xem chi tiết (`/products/:id`, tự đóng popup) hoặc bấm nhanh **`+ Thêm giỏ`** ngay trong popup (cập nhật trạng thái nút thành `"Đã thêm"` và tăng tổng giỏ hàng trực tiếp).

---

## 4. Đặc tả REST API (`Cart CRUD & Merge`)

### 4.1. `POST /api/v1/cart/items` & `PATCH /api/v1/cart/items/{productId}`
```json
// POST /api/v1/cart/items Request
{
  "product_id": "e0000001-0000-0000-0000-000000000001",
  "quantity": 1
}

// PATCH /api/v1/cart/items/{productId} Request (quantity hoặc is_selected tùy chọn)
{
  "quantity": 2,
  "is_selected": true
}
```

### 4.2. Response chuẩn `200 OK ApiResponse<CartResponseDTO>`
```json
{
  "success": true,
  "status_code": 200,
  "message": "Cập nhật giỏ hàng thành công",
  "data": {
    "cart_id": "c0000001-0000-0000-0000-000000000001",
    "total_items_count": 3,
    "selected_items_count": 3,
    "selected_subtotal": 16290000,
    "has_stock_issues": false,
    "items": [
      {
        "cart_item_id": "ci-001",
        "product_id": "e0000001-0000-0000-0000-000000000001",
        "name": "CPU Intel Core i5-13400F",
        "brand": "Intel",
        "category_code": "CPU",
        "category_name": "Vi xử lý (CPU)",
        "image_url": "/images/cpu-13400f.jpg",
        "unit_price": 5250000,
        "quantity": 1,
        "line_total": 5250000,
        "available_stock": 14,
        "is_selected": true,
        "is_available": true,
        "stock_insufficient": false,
        "key_specs": { "socket_type": "LGA1700", "tdp_w": 65 }
      }
    ]
  }
}
```

---

## 5. Delta DDL & Chỉ mục (`V13__cart_checkout_and_vouchers.sql`)

```sql
ALTER TABLE cart_items
    ADD COLUMN is_selected BOOLEAN NOT NULL DEFAULT true,
    ADD COLUMN created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    ADD COLUMN updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP;

CREATE INDEX idx_cart_items_cart_selected ON cart_items (cart_id, is_selected);
```
*(Đã gộp vào file `V13__cart_checkout_and_vouchers.sql` do Coordinator triển khai tại `Wave 0`.)*

---

## 6. Kịch bản Kiểm thử (`Test Cases & Scenarios`)

| Mã Test Case | Phạm vi kiểm thử | Đầu vào / Thao tác | Kết quả kỳ vọng |
| :--- | :--- | :--- | :--- |
| `TC-UC4-01` | Thêm mới & cộng dồn giỏ hàng | Gọi `addItem(userId, cpuId, 1)` 2 lần liên tiếp | Tạo đúng 1 bản ghi `carts` & 1 `cart_items` (`quantity = 2`), `line_total = 2 * dbPrice` |
| `TC-UC4-02` | Chặn vượt tồn kho & giới hạn biên | Gọi `addItem` với `qty = 17`; hoặc `qty > stock_quantity`; hoặc thêm mã SP thứ 31 | Lần lượt ném `400 CART_QUANTITY_INVALID`, `409 PROD_OUT_OF_STOCK`, `400 CART_MAX_ITEMS_EXCEEDED` |
| `TC-UC4-03` | Cập nhật `is_selected` & tính `selected_subtotal` | Giỏ có 2 món (5tr & 3tr), bỏ chọn món 3tr qua `PATCH` | `total_items_count = 2`, `selected_items_count = 1`, `selected_subtotal = 5000000` |
| `TC-UC4-04` | Phát hiện SP ngừng bán / thiếu kho khi đọc `GET /api/v1/cart` | Admin giảm `stock_quantity` từ 5 xuống 1 sau khi khách đã thêm 3 món vào giỏ | `GET /api/v1/cart` trả `has_stock_issues = true`, item có `stock_insufficient = true`, `available_stock = 1` |
| `TC-UC4-05` | Merge nguyên tử & mở khóa `TC-UC2-27` | Gọi `PCBuilderCartService.addBuildToCart` với `userId` hợp lệ (4 món, món thứ 4 hết hàng) | Rollback toàn bộ transaction, không lưu dở dang; khi đủ kho trả `cart_persisted = true` & `cart_id != null` |
| `TC-UC4-06` | Storefront `+ Giỏ hàng` UI | Click nút `"Thêm vào giỏ hàng"` trên `ProductCard` và `ProductDetailPage` | Gọi `useCartStore.addItemAndSync`, tăng badge Header, mở trạng thái `addToCartPopup` và hiển thị liên kết `/cart` |
| `TC-UC4-06b` | Popup thành công & Đề xuất sản phẩm (`AddToCartSuccessModal`) | Thêm 1 `CPU` vào giỏ khi `AddToCartSuccessModal` đang mount; sau đó bấm `+ Thêm giỏ` trên 1 sản phẩm đề xuất và kiểm tra đóng/điều hướng `/cart` | Hiện popup `add-to-cart-success-modal` với thông tin CPU vừa thêm, nút `Xem giỏ hàng` (`/cart`), `Tiếp tục mua sắm` và tối đa 4 sản phẩm đề xuất còn hàng (ưu tiên `MOTHERBOARD`/`CPU_COOLER`/`RAM`/`SSD_M2`, không trùng sản phẩm vừa thêm hoặc đã có trong giỏ); bấm `+ Thêm giỏ` trên sản phẩm đề xuất tăng giỏ hàng tại chỗ và chuyển nút sang `"Đã thêm"` |
