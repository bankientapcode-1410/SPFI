# SUB-DD `7.9.1`: Ranh giới Auth Guest-First, Voucher Gate & Guest Order Token

> **Agent Context Card (Đọc nhanh phạm vi trước khi code)**
> * **Parent DD:** [dd-uc9-member-benefits-personalization.md](../dd-uc9-member-benefits-personalization.md) *(đọc Mục 2 Shared Contracts: Ma trận §2.1, `V15`, `ErrorCode.AUTH_REQUIRED_FOR_VOUCHER` & `GUEST_ORDER_TOKEN_INVALID`)*
> * **WBS:** `7.9.1` — Tách bạch mua sắm tự do cho Khách (`Guest`) và cổng bắt buộc đăng nhập cho Voucher / Giỏ hàng DB / Lịch sử đơn hàng
> * **Owned Files:** `SecurityConfig.java`, `CurrentUserResolver.java`, `CartEvaluateRequest.java`, `CartController.java`, `CartCompatibilityService.java`, `CheckoutRequest.java`, `OrderController.java`, `OrderCheckoutService.java`, `OrderQueryService.java`, `VNPayPaymentService.java`, `useCartStore.ts`, `useAuthStore.ts`, `CartPage.tsx`, `CartOrderSummary.tsx`, `CheckoutPage.tsx`, `CheckoutSummaryCard.tsx`, `OrderConfirmationPage.tsx`, `VNPayReturnPage.tsx`, `orderService.ts`
> * **Shared / Read-only Dependencies:** `Order` (`user_id` nullable, `guest_access_token_hash`), `ErrorCode` (`Wave 0`), `CompatibilityService` (`UC6`), `ProductRepository` (`UC5`), `paymentService.ts` (`UC4`)
> * **Test Target:** `GuestAuthBoundaryTest.java`, `OrderCheckoutServiceTest.java`, `useCartStore.test.ts` (`TC-UC9-01` $\rightarrow$ `TC-UC9-08`)

---

## 1. Mục tiêu & Phạm vi (`WBS 7.9.1`)

Trước `UC9`, một số endpoint giỏ hàng/thanh toán dựa vào fallback `DEMO_USER_ID` hoặc yêu cầu đăng nhập khi gọi API `/api/v1/**`. Điều này làm trộn lẫn đơn hàng khách vãng lai vào một tài khoản mẫu duy nhất và gây lỗi `401` khi khách chưa đăng nhập duyệt trang. Chức năng `7.9.1` chuẩn hóa:
1. **Guest Mua sắm Tự do (Zero-401):** Khách vãng lai giữ giỏ hàng hoàn toàn trong `localStorage`, kiểm tra tương thích chéo stateless qua `POST /api/v1/cart/evaluate { items }`, và đặt hàng COD / VNPAY Sandbox bình thường với `orders.user_id = NULL`.
2. **Voucher Auth Gate:** Cấm áp dụng mã giảm giá khi chưa đăng nhập cả ở tầng Backend (`SecurityConfig` chặn `401` trên `/api/v1/vouchers/preview`; `OrderCheckoutService` ném `AUTH_REQUIRED_FOR_VOUCHER` nếu request Guest mang `voucher_code`) lẫn tầng UI (ẩn input voucher, thay bằng thẻ mời đăng nhập).
3. **Bảo mật Đơn hàng Khách (`X-Guest-Order-Token`):** Mỗi đơn Guest sinh một token ngẫu nhiên mật mã 32 byte URL-safe, chỉ lưu bản băm SHA-256 vào `orders.guest_access_token_hash` và trả token gốc duy nhất 1 lần ở `POST /api/v1/orders/checkout`. Các thao tác xem/hủy/thanh toán lại đơn Guest bắt buộc đối chiếu token theo thời gian hằng (`MessageDigest.isEqual`).
4. **Gộp Giỏ hàng khi Đăng nhập (`mergeGuestCartToServer`):** Khi khách đã chọn linh kiện trong `localStorage` rồi đăng nhập để dùng voucher hoặc tích điểm, Frontend tự động gọi `POST /api/v1/cart/items/merge` để đồng bộ lên giỏ DB.

---

## 2. Sơ đồ Lớp & Tuần tự Cục bộ

### 2.1. Class Diagram (`Guest Auth Boundary`)
```mermaid
classDiagram
    class SecurityConfig {
        +securityFilterChain(HttpSecurity) SecurityFilterChain
    }
    class CurrentUserResolver {
        +resolveOptionalUserId(Authentication) Optional~String~
        +requireAuthenticatedUserId(Authentication) String
        +isAdmin(Authentication) boolean
        +hashGuestToken(String rawToken) String
        +verifyGuestToken(String rawToken, String storedHash) boolean
    }
    class CartCompatibilityService {
        +evaluateSelectedCartItems(String userId, List~CartItemInput~ itemsOverride) CartEvaluationResponseDTO
        +evaluateProductQuantities(Map~String, Integer~ qtyMap) CartEvaluationResponseDTO
    }
    class OrderCheckoutService {
        +checkout(String userIdOrNull, CheckoutRequest req, String idempotencyKey, String clientIp) CheckoutOutcome
        +cancelUnpaidOrder(String orderId, String userIdOrNull, boolean isAdmin, String guestToken) OrderResponseDTO
    }
    class OrderQueryService {
        +getOrderById(String orderId, String userIdOrNull, boolean isAdmin, String guestToken) OrderResponseDTO
    }
    SecurityConfig --> CurrentUserResolver
    OrderCheckoutService --> CurrentUserResolver
    OrderQueryService --> CurrentUserResolver
    OrderCheckoutService --> CartCompatibilityService
```

### 2.2. Sequence Diagram: Guest Checkout (Cấm Voucher) & Tra cứu bằng Guest Token
```mermaid
sequenceDiagram
    autonumber
    actor Guest as Khách vãng lai
    participant UI as CartPage / CheckoutPage
    participant CartCtrl as CartController
    participant OrderCtrl as OrderController
    participant CheckoutSvc as OrderCheckoutService
    participant DB as MySQL

    Guest->>UI: Mở Giỏ hàng (localStorage có CPU + Mainboard)
    UI->>CartCtrl: POST /api/v1/cart/evaluate { items: [...] } (No JWT)
    CartCtrl-->>UI: 200 OK (CompatibilityResult + Power Telemetry)
    Note over UI: Ẩn input Voucher, hiện CTA "Đăng nhập để dùng Voucher & tích điểm"

    Guest->>UI: Điền giao hàng & Đặt hàng (COD / VNPAY)
    UI->>OrderCtrl: POST /api/v1/orders/checkout { items: [...], idempotency_key }
    OrderCtrl->>CheckoutSvc: checkout(null, req, key, ip)
    alt req.voucher_code != null/blank
        CheckoutSvc-->>UI: 401 AUTH_REQUIRED_FOR_VOUCHER
    else Hợp lệ
        CheckoutSvc->>CheckoutSvc: Sinh guest_access_token (32B CSPRNG) & SHA-256 hash
        CheckoutSvc->>DB: ACID trừ kho + INSERT orders (user_id=NULL, points_earned=0, guest_access_token_hash)
        CheckoutSvc-->>UI: 201 Created { order_id, order_code, guest_access_token, points_earned: 0 }
        Note over UI: Lưu token vào sessionStorage["smartpc_guest_order_token:<order_id>"]
        UI->>OrderCtrl: GET /api/v1/orders/{order_id} (Header X-Guest-Order-Token)
        OrderCtrl-->>UI: 200 OK (OrderConfirmationPage + Banner mời đăng ký lưu lịch sử)
    end
```

---

## 3. Thiết kế Logic & Thuật toán Nội bộ

### 3.1. Phân tách `SecurityConfig.java` & `CurrentUserResolver.java`
1. **Quy tắc `SecurityConfig.java` (khai báo trước `.requestMatchers("/api/**").authenticated()`):**
   * `permitAll()`:
     * `/api/v1/auth/{register,login,social,refresh,forgot-password,reset-password}`
     * `GET /api/v1/products/**`, `GET /api/v1/categories/**`
     * `/api/v1/compatibility/**`, `/api/v1/ai/**`, `/api/v1/pc-builder/**`
     * `POST /api/v1/cart/evaluate`
     * `POST /api/v1/orders/checkout`
     * `GET /api/v1/orders/{orderId}` *(không khớp `/api/v1/orders/my` — khai báo `/api/v1/orders/my` là `.authenticated()` trước!)*
     * `POST /api/v1/orders/{orderId}/cancel-unpaid`
     * `GET /api/v1/payments/vnpay/{ipn,return}`, `POST /api/v1/payments/vnpay/retry/{orderId}`
   * `authenticated()` *(bắt buộc JWT)*:
     * `GET /api/v1/orders/my`
     * `POST /api/v1/vouchers/preview` *(entry point trả `AUTH_REQUIRED_FOR_VOUCHER` khi chưa đăng nhập)*
     * `GET/POST/PATCH/DELETE /api/v1/cart`, `/api/v1/cart/items/**`, `/api/v1/cart/select-all`, `/api/v1/cart/selected`
     * `/api/v1/auth/{me,logout}`, `/api/v1/users/me/**`
   * `hasRole("ADMIN")`: `/api/v1/admin/**`.
2. **Bỏ fallback sang `DEMO_USER_ID` trong `CurrentUserResolver.java`:**
   * `resolveOptionalUserId(Authentication)` trả `Optional.empty()` nếu `null`, ẩn danh, hoặc `anonymousUser`.
   * `requireAuthenticatedUserId(Authentication)` ném `ErrorCode.UNAUTHORIZED` (`401`) nếu `Optional.empty()`.
   * `verifyGuestToken(rawToken, storedHash)`: tính `SHA-256` hex chữ thường của `rawToken`, so sánh byte-array với `storedHash` bằng `MessageDigest.isEqual(...)` để chống timing attack.

### 3.2. Logic Backend (`CartCompatibilityService`, `OrderCheckoutService`, `OrderQueryService`, `VNPayPaymentService`)
1. **`CartCompatibilityService` (Stateless Mode):**
   * Nếu `userId == null`: bắt buộc đọc từ `CartEvaluateRequest.items` (danh sách `{ product_id, quantity }`, tối đa 30 mã, mỗi mã `1..16`). Nếu rỗng trả kết quả tương thích rỗng (`has_hardware_items = false`).
   * Nếu `userId != null`: ưu tiên đọc `cart_items` đã chọn trong DB; nếu có truyền `items` override thì dùng override.
2. **`OrderCheckoutService.checkout(userIdOrNull, ...)`:**
   * **Idempotency toàn cục:** Kiểm tra `orderRepository.findWithDetailsByIdempotencyKey(idempotencyKey)` thay cho `(user_id, idempotency_key)` để đảm bảo Guest (`user_id = NULL`) không bao giờ bị tạo đơn trùng khi retry mạng. *(Lưu ý: nếu replay đơn Guest, chỉ trả về khi `X-Guest-Order-Token` khớp hoặc không làm lộ PII).*
   * **Nhánh Guest (`userIdOrNull == null`):**
     * Nếu `request.getVoucherCode() != null && !request.getVoucherCode().isBlank()` $\rightarrow$ ném `ErrorCode.AUTH_REQUIRED_FOR_VOUCHER` (`401`).
     * Đọc danh sách sản phẩm từ `request.getItems()` (validate không rỗng, không trùng lặp sau merge, max 30 distinct, qty `1..16`).
     * Sinh `rawGuestToken = Base64.getUrlEncoder().withoutPadding().encodeToString(32 random bytes)`, lưu `guestAccessTokenHash = sha256Hex(rawGuestToken)`.
     * Không gọi `cartItemRepository.deleteByCartIdAndIsSelectedTrue(...)` (không có giỏ DB).
     * Đặt `points_earned = 0` và đính kèm `guest_access_token = rawGuestToken` duy nhất trong response trả về.
   * **Nhánh Member (`userIdOrNull != null`):** Giữ nguyên luồng đọc giỏ DB, áp voucher, xóa mục đã chọn; điểm thưởng do `7.9.2` xử lý.
3. **Kiểm tra Quyền sở hữu Đơn hàng (dùng chung cho `getOrderById`, `cancelUnpaidOrder`, `retryPaymentForOrder`):**
   * Nếu `isAdmin` $\rightarrow$ cho phép.
   * Else nếu `order.getUserId() != null` $\rightarrow$ chỉ cho phép khi `userIdOrNull != null && order.getUserId().equals(userIdOrNull)`, ngược lại ném `ORDER_ACCESS_DENIED` (`403`).
   * Else (`order.getUserId() == null`, đơn Guest) $\rightarrow$ lấy token từ header `X-Guest-Order-Token` (fallback query param `access_token`), xác thực bằng `verifyGuestToken(...)`; sai hoặc thiếu ném `GUEST_ORDER_TOKEN_INVALID` (`403`).

### 3.3. Logic Frontend (`useCartStore`, `useAuthStore`, `Cart*`, `Checkout*`, `OrderConfirmationPage`)
1. **`useCartStore.ts` & `useAuthStore.ts`:**
   * Mọi action `fetchCart`, `addItemAndSync`, `syncBuildBundle`, `updateItemAndSync`, `toggleSelectItem`, `toggleSelectAll`, `removeItemAndSync`, `removeSelectedItems`: kiểm tra `useAuthStore.getState().isAuthenticated`. Nếu `false` $\rightarrow$ cập nhật thẳng state Zustand (`localStorage`), **không gọi API `/api/v1/cart/**`**.
   * Thêm hàm `mergeGuestCartToServer()`: sau khi `login()` hoặc `register()` thành công ở `useAuthStore.ts`, nếu `localStorage` đang có sản phẩm $\rightarrow$ gọi `POST /api/v1/cart/items/merge` rồi `fetchCart()`. Khi `logout()`, xóa `cartId` và `appliedVoucherCode` (tránh rò voucher phiên trước).
2. **`CartPage.tsx`:** Khi Guest, gửi `items: selectedItems.map(i => ({ product_id, quantity }))` tới `POST /api/v1/cart/evaluate`.
3. **`CartOrderSummary.tsx` & `CheckoutSummaryCard.tsx`:** Khi `!isAuthenticated`, ẩn ô nhập Voucher và hiển thị thẻ nhắc nhẹ: *"Đăng nhập để áp dụng mã giảm giá & tích điểm thưởng SmartPC"* kèm `<Link to="/login?redirect=/cart">` (hoặc `/checkout`).
4. **`CheckoutPage.tsx`:**
   * Khi `isAuthenticated`: tự động điền sẵn `recipient_name`, `phone`, `recipient_email`, `street_address` từ `user` (nếu trống) và hiện dự kiến điểm thưởng `calculateLoyaltyPoints(totalAmount)` (`1 điểm / 50.000₫`, xem [Sub-DD 7.9.2](dd-uc9-loyalty-points.md) §3.3).
   * Khi Guest: truyền `items` trong body checkout, luôn gửi `voucher_code: null`, và lưu `res.data.guest_access_token` vào `sessionStorage.setItem("smartpc_guest_order_token:" + order.order_id, token)`.
5. **`orderService.ts`, `OrderConfirmationPage.tsx`, `VNPayReturnPage.tsx`:**
   * Tự động đính kèm header `X-Guest-Order-Token` đọc từ `sessionStorage` khi `!isAuthenticated`.
   * Trên `OrderConfirmationPage.tsx`, nếu là đơn Guest (`!isAuthenticated`), hiển thị banner: *"Đăng ký / Đăng nhập SmartPC để lưu lịch sử mua hàng, dùng mã giảm giá và tích điểm thưởng cho đơn tiếp theo"*.

---

## 4. Đặc tả REST API

### 4.1. `POST /api/v1/orders/checkout` (Guest Mode — không cần JWT)
```json
// Request
{
  "recipient_name": "Trần Văn Khách",
  "phone": "0988111222",
  "recipient_email": "guest@example.com",
  "shipping_address": "123 Cầu Giấy, Hà Nội",
  "shipping_method": "SMARTSPEED_2H",
  "payment_method": "COD",
  "voucher_code": null,
  "force_bypass": false,
  "idempotency_key": "8f2a9c4b-1111-4444-8888-000000000001",
  "items": [{ "product_id": "p-cpu-1", "quantity": 1 }]
}

// Response 201 Created
{
  "success": true,
  "status_code": 201,
  "data": {
    "order_id": "ord-guest-001",
    "order_code": "SPC20261223-ABCD",
    "status": "PENDING",
    "total_amount": 5500000,
    "points_earned": 0,
    "guest_access_token": "x7K9mP2qR5tV8wY1zB4cD6eF0gH3jL..."
  }
}
```

### 4.2. `POST /api/v1/cart/evaluate` (Stateless Guest Mode)
```json
// Request
{ "items": [{ "product_id": "p-cpu-1", "quantity": 1 }, { "product_id": "p-mb-1", "quantity": 1 }] }
```

### 4.3. `GET /api/v1/orders/{orderId}` (Guest Ownership Header)
```http
GET /api/v1/orders/ord-guest-001 HTTP/1.1
X-Guest-Order-Token: x7K9mP2qR5tV8wY1zB4cD6eF0gH3jL...
```

---

## 5. Delta DDL & Chỉ mục (`V15__member_benefits_and_personalization.sql`)

Thực hiện tại Master DD §2.2 (chỉ do Coordinator chạy ở `Wave 0`):
* `orders.user_id` chuyển thành `VARCHAR(36) NULL`, FK `ON DELETE SET NULL`.
* Đổi `uq_orders_user_idempotency` thành `uq_orders_idempotency_key UNIQUE (idempotency_key)` (khắc phục bẫy `NULL` của MySQL InnoDB cho phép trùng khóa `UNIQUE (NULL, 'same-key')`).
* Bổ sung `orders.guest_access_token_hash VARCHAR(64) NULL` (tách 2 lệnh `ALTER TABLE` khi xóa và tạo lại `fk_orders_user` để tránh lỗi MySQL 8.0 Error `1826`).

---

## 6. Kịch bản Kiểm thử (`Test Cases & Scenarios`)

| Mã Test Case | Phạm vi | Đầu vào / Thao tác | Kết quả kỳ vọng |
| :--- | :--- | :--- | :--- |
| `TC-UC9-01` | `SecurityConfig` Guest `permitAll` | Guest (không JWT) gọi `GET /products`, `POST /pc-builder/evaluate`, `POST /cart/evaluate`, `POST /orders/checkout` | Không bị chặn `401` bởi Security FilterChain |
| `TC-UC9-02` | Voucher Gate ở BE | Guest gọi `POST /vouchers/preview` hoặc `POST /orders/checkout` kèm `voucher_code="SMARTAI500"` | Trả `401` (`UNAUTHORIZED` / `AUTH_REQUIRED_FOR_VOUCHER`), không tạo đơn |
| `TC-UC9-03` | Stateless Cart Evaluate | Guest gọi `POST /cart/evaluate { items: [CPU, Main AM5] }` | Trả `is_compatible = false` + `power_telemetry` chuẩn `UC6` |
| `TC-UC9-04` | Guest Checkout thành công | Guest gửi `checkout` với `items`, không voucher | `201 Created`, `orders.user_id = NULL`, `points_earned = 0`, lưu hash SHA-256, trả `guest_access_token` |
| `TC-UC9-05` | Chống trùng lặp Guest Idempotency | Guest gửi lại cùng `idempotency_key` 2 lần | Không trừ kho lần 2, không vi phạm lỗi tạo 2 dòng NULL user |
| `TC-UC9-06` | Bảo mật `X-Guest-Order-Token` | Gọi `GET /orders/{id}` thiếu token hoặc sai token vs đúng token | Thiếu/sai trả `403 GUEST_ORDER_TOKEN_INVALID`; đúng trả `200 OK` |
| `TC-UC9-07` | FE Guest Zero-401 & Login Merge | Guest thêm 2 SP vào giỏ (localStorage) $\rightarrow$ đăng nhập | Khi Guest: 0 request `/api/v1/cart/**`; sau login: tự gọi `POST /cart/items/merge` |
| `TC-UC9-08` | FE Voucher Login Prompt | Render `CartOrderSummary` & `CheckoutSummaryCard` khi `!isAuthenticated` | Ẩn ô nhập Voucher, hiện link mời đăng nhập kèm `?redirect=` |
