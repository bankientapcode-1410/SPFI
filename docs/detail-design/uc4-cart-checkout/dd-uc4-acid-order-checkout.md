# SUB-DD `7.7.4`: Xử lý Trừ tồn kho ACID & Tạo Đơn hàng (`PENDING`)

> **Agent Context Card (Đọc nhanh phạm vi trước khi code)**
> * **Parent DD:** [dd-uc4-cart-checkout.md](../dd-uc4-cart-checkout.md) *(đọc Mục 2 Shared Contracts: `V13`, `ErrorCode`, `PaymentMethod`, `OrderStatus`, `CurrentUserResolver`)*
> * **WBS:** `7.7.4` — Động cơ Thanh toán ACID: Idempotency, Hidden Compatibility Gate (`force_bypass`), Khóa bi quan chuẩn hóa chống Overselling & Deadlock, Tiêu thụ Voucher nguyên tử và Tạo Đơn hàng `PENDING`
> * **Owned Files:** `backend/.../order/service/OrderCheckoutService.java`, `validator/OrderValidator.java`, `util/OrderCodeGenerator.java`, `mapper/OrderMapper.java`, `dto/request/CheckoutRequest.java`, `dto/response/{OrderResponseDTO.java,OrderDetailItemDTO.java,CheckoutConflictDataDTO.java}`, endpoints `POST /api/v1/orders/checkout` & `POST /api/v1/orders/{orderId}/cancel-unpaid` trong `OrderController.java`
> * **Shared / Read-only Dependencies:** `Order`, `OrderDetail`, `OrderRepository`, `OrderDetailRepository`, `CartRepository`, `CartItemRepository`, `OrderCreatedEvent`, `CurrentUserResolver`, `ErrorCode.*`, `ProductRepository.findAllActiveForUpdateOrderByIdAsc` (`Wave 0`); `CartCompatibilityService`, `VoucherService` (`7.7.2`); `VNPayPaymentService`, `UnpaidOrderExpirationScheduler` (`7.7.6`); `Product` (`UC5`); `CompatibilityResult` (`UC6`)
> * **Test Target:** `OrderCheckoutServiceTest.java`, `CheckoutConcurrencyIT.java` (`TC-UC4-19` $\rightarrow$ `TC-UC4-25`)

---

## 1. Mục tiêu & Phạm vi (`WBS 7.7.4`)

Chức năng `7.7.4` là trái tim bảo đảm toàn vẹn dữ liệu tài chính và tồn kho của **UC4** (`POST /api/v1/orders/checkout`):
1. **Chống trùng lặp giao dịch (`Idempotency-Key`):** Nếu cùng người dùng gửi lại cùng `idempotency_key` (VD: timeout mạng), trả ngay đơn hàng đã tạo trước đó (`200 OK`) mà không trừ tồn kho lần 2.
2. **Kiểm tra Tương thích Ngầm (`Hidden Compatibility Check`):** Trước khi mở khóa ghi DB, chạy `CartCompatibilityService` (`UC6`) trên toàn bộ sản phẩm đang chọn mua. Nếu tồn tại vi phạm mức `ERROR` và `force_bypass == false` $\rightarrow$ chặn ngay với `409 ORDER_COMPATIBILITY_CONFLICT` kèm danh sách vi phạm chi tiết. Nếu `force_bypass == true` $\rightarrow$ cho phép đi tiếp và lưu audit trail (`compatibility_bypassed = true`, `compatibility_snapshot = JSON`).
3. **Trừ Tồn kho ACID Chống Overselling & Deadlock:** Sắp xếp `product_id` theo thứ tự từ điển tăng dần (`ASC`) rồi khóa hàng bằng `SELECT ... FOR UPDATE`, kiểm tra gom đủ mọi sản phẩm thiếu kho (`409 PROD_OUT_OF_STOCK`), trừ tồn kho và tăng `version` trong cùng 1 transaction MySQL InnoDB.
4. **Tiêu thụ Voucher Nguyên tử, Tạo Đơn hàng `PENDING` & Khởi tạo Liên kết VNPAY (`7.7.6`):** Tiêu thụ lượt voucher bằng `UPDATE` điều kiện (`used_count < usage_limit`), tạo `orders` (`status = PENDING`, `payment_status = UNPAID`) + `order_details` (lưu snapshot đơn giá, tên, danh mục, ảnh), xóa riêng các `cart_items` đã chọn (`is_selected = true`). Nếu `payment_method` là `TRANSFER` (VNPAY-QR) hoặc `CARD` (Thẻ ATM/Quốc tế VNPAY): kiểm tra sẵn sàng cấu hình VNPAY trước khi khóa kho, sinh `PaymentTransaction(PENDING)` + `payment_url` ký HMAC-SHA512 trả về Client để chuyển hướng, và hoãn phát `OrderCreatedEvent` tới khi VNPAY xác nhận `PAID`; với `COD`/`INSTALLMENT`, phát `OrderCreatedEvent` ngay khi commit (`7.7.5`). Đồng thời cung cấp `POST /api/v1/orders/{orderId}/cancel-unpaid` cho phép chủ đơn hủy đơn VNPAY chưa thanh toán và hoàn kho tức thì.

---

## 2. Sơ đồ Lớp & Tuần tự Cục bộ

### 2.1. Class Diagram (`ACID Order Checkout Engine`)
```mermaid
classDiagram
    class OrderController {
        -OrderCheckoutService checkoutService
        -CurrentUserResolver currentUserResolver
        +checkout(String idempotencyHeader, CheckoutRequest, HttpServletRequest, Authentication) ResponseEntity~ApiResponse~OrderResponseDTO~~
        +cancelUnpaidOrder(String orderId, HttpServletRequest, Authentication) ApiResponse~OrderResponseDTO~
    }

    class OrderCheckoutService {
        -CartRepository cartRepository
        -CartItemRepository cartItemRepository
        -ProductRepository productRepository
        -OrderRepository orderRepository
        -OrderDetailRepository orderDetailRepository
        -CartCompatibilityService cartCompatibilityService
        -VoucherService voucherService
        -VNPayPaymentService vnpayPaymentService
        -UnpaidOrderExpirationScheduler expirationScheduler
        -OrderValidator orderValidator
        -OrderCodeGenerator orderCodeGenerator
        -OrderMapper orderMapper
        -ApplicationEventPublisher eventPublisher
        +checkout(String userId, CheckoutRequest request, String idempotencyKey, String clientIp) CheckoutOutcome
        +cancelUnpaidOrder(String orderId, String userId, boolean isAdmin) OrderResponseDTO
    }

    class OrderValidator {
        +validateCheckoutRequest(CheckoutRequest) void
        +normalizePhone(String phone) String
    }

    class OrderCodeGenerator {
        +generateOrderCode() String
    }

    class OrderCreatedEvent {
        +String orderId
        +String orderCode
        +String recipientEmail
        +String recipientName
    }

    OrderController --> OrderCheckoutService
    OrderCheckoutService --> CartCompatibilityService : Step 1 hidden compat check
    OrderCheckoutService --> VoucherService : Step 3 atomic voucher consume
    OrderCheckoutService --> ProductRepository : Step 2 sorted FOR UPDATE + stock deduct
    OrderCheckoutService --> OrderValidator
    OrderCheckoutService --> OrderCodeGenerator
    OrderCheckoutService ..> OrderCreatedEvent : publishEvent (AFTER_COMMIT)
```

### 2.2. Sequence Diagram: Giao dịch ACID Đặt hàng & Khóa Bi quan Chống Deadlock
```mermaid
sequenceDiagram
    autonumber
    participant Ctrl as OrderController
    participant Svc as OrderCheckoutService
    participant Compat as CartCompatibilityService
    participant Voucher as VoucherService
    participant DB as MySQL InnoDB (ACID Tx)
    participant Bus as Spring EventBus

    Ctrl->>Svc: checkout(userId, request, idempotencyKey)
    Svc->>DB: findByUserIdAndIdempotencyKey(userId, key)
    alt Da ton tai don hang truoc do
        DB-->>Svc: Existing Order
        Svc-->>Ctrl: 200 OK (Idempotent replay)
    else Chua ton tai
        Svc->>DB: Load selected cart_items (is_selected=true)
        alt Gio hang / selected rong
            Svc-->>Ctrl: Throw 400 CART_EMPTY
        end
        Svc->>Compat: evaluateProductQuantities(qtyMap)
        alt Co ERROR va force_bypass == false
            Svc-->>Ctrl: Throw 409 ORDER_COMPATIBILITY_CONFLICT (kèm chi tiết lỗi)
        end

        Note over Svc,DB: Bat dau ACID Transaction (READ_COMMITTED)
        Svc->>Svc: Sort productIds ASC (chong Deadlock vong)
        Svc->>DB: SELECT ... FROM products WHERE id IN (:sortedIds) ORDER BY product_id ASC FOR UPDATE
        DB-->>Svc: Locked Product rows
        Svc->>Svc: Kiem tra active & stock_quantity >= qty cho TAT CA san pham
        alt Bat ky SP nao thieu / het hang
            Svc->>DB: Rollback Transaction
            Svc-->>Ctrl: Throw 409 PROD_OUT_OF_STOCK (list tat ca SP thieu)
        else Du ton kho
            Svc->>DB: Tru stock_quantity & tang version (tung product theo thu tu ASC)
            opt Co voucher_code
                Svc->>Voucher: validateAndCalculateDiscount + consumeVoucherAtomically
                alt Het luot / khong hop le
                    Svc->>DB: Rollback Transaction (hoan nguyen ton kho)
                    Svc-->>Ctrl: Throw 400/409 VOUCHER_*
                end
            end
            Svc->>DB: INSERT orders (PENDING, UNPAID, snapshot) + INSERT order_details
            Svc->>DB: DELETE cart_items WHERE cart_id = :cid AND is_selected = true
            Svc->>Bus: publishEvent(OrderCreatedEvent)
            Svc->>DB: COMMIT Transaction
            Svc-->>Ctrl: 201 Created OrderResponseDTO
        end
    end
```

---

## 3. Thiết kế Chi tiết Logic, Concurrency & Rollback

### 3.1. Phân tách Pha Ngoài Lock vs Pha Trong Transaction (Bảo vệ DB Connection Pool)
Để tránh giữ DB row lock trong khi xử lý nghiệp vụ không cần thiết, `OrderCheckoutService` tuân thủ quy trình 2 pha rõ rệt (sử dụng `TransactionTemplate` hoặc service coordinator gọi transactional method):
1. **Pha 1 — Tiền kiểm (Không giữ lock ghi):**
   * Validate Bean + `OrderValidator` (tên, SĐT VN, email, địa chỉ, phương thức giao/thanh toán). Nếu `payment_method` là `TRANSFER` hoặc `CARD`: gọi `vnpayPaymentService.assertGatewayConfigured()` ngay tại Pha 1 (`503 PAYMENT_GATEWAY_NOT_CONFIGURED`) để fail-fast trước khi khóa DB.
   * Kiểm tra `Idempotency-Key` (ưu tiên HTTP header `Idempotency-Key`, fallback `request.idempotency_key`; độ dài 8–64 ký tự). Nếu tìm thấy đơn hàng cũ của đúng `userId` $\rightarrow$ trả về `200 OK` (replay; nếu là đơn VNPAY `PENDING/UNPAID` chưa hết hạn, có thể trả lại trạng thái đơn kèm liên kết hoặc gọi retry).
   * Nạp danh sách `cart_items` có `is_selected = true`. Nếu rỗng $\rightarrow$ `400 CART_EMPTY`.
   * Gọi `CartCompatibilityService.evaluateProductQuantities(qtyMap)` chạy hoàn toàn trên Caffeine Cache (`UC6`). Nếu `!compatibility.isCompatible()` và `!request.isForceBypass()`: ném `BusinessException(ErrorCode.ORDER_COMPATIBILITY_CONFLICT, message, violationFieldErrors)` (`409`).
2. **Pha 2 — Giao dịch ACID (`Isolation.READ_COMMITTED`, `rollbackFor = Exception.class`):**
   * **Chống Deadlock bằng Khóa Thứ tự Chuẩn hóa (Canonical Lock Ordering):**
     * Sắp xếp `List<String> sortedIds = qtyMap.keySet().stream().sorted().toList()`.
     * Gọi `productRepository.findAllActiveForUpdateOrderByIdAsc(sortedIds)` (`@Lock(LockModeType.PESSIMISTIC_WRITE)` trên JPQL `SELECT p FROM Product p JOIN FETCH p.category WHERE p.productId IN :ids AND p.isActive = true AND p.deletedAt IS NULL ORDER BY p.productId ASC`).
     * Mọi giao dịch đồng thời chứa giao của 2 sản phẩm bất kỳ `(A, B)` luôn giành khóa theo cùng thứ tự `A -> B`, triệt tiêu tuyệt đối chu trình chờ (circular wait deadlock).
   * **Kiểm tra Tồn kho Toàn cục (Collect-All Shortages):**
     * Duyệt toàn bộ `sortedIds`. Nếu sản phẩm không có trong tập locked (bị ẩn/xóa mềm) hoặc `product.stockQuantity < requestedQty`, thêm vào `List<FieldErrorDTO> stockErrors` với `field = productId` và thông điệp nêu rõ `"Sản phẩm <tên> chỉ còn <stock> (yêu cầu <qty>)"`.
     * Nếu `!stockErrors.isEmpty()` $\rightarrow$ ném `BusinessException(ErrorCode.PROD_OUT_OF_STOCK, ..., stockErrors)` (`409`), transaction rollback ngay.
   * **Trừ Tồn kho & Tính tiền Server-Authoritative:**
     * Với từng sản phẩm: `product.setStockQuantity(product.getStockQuantity() - qty)` (kèm kiểm chứng `>= 0`; Hibernate tự động tăng `@Version` khi flush).
     * Tính `subtotalAmount = sum((long) product.getPrice() * qty)`.
     * Nếu có `voucher_code`: gọi `voucherService.validateAndCalculateDiscount(code, subtotalAmount)` và `voucherService.consumeVoucherAtomically(voucher.getVoucherId())`.
     * `shippingFee = 0L` (theo chính sách miễn phí giao hàng SmartSpeed 2H & ESD trên Screen 5b).
     * `totalAmount = Math.max(0L, subtotalAmount - discountAmount + shippingFee)`.
   * **Lưu Đơn hàng, Khởi tạo VNPAY (nếu online), Dọn Giỏ đã chọn & Xử lý Race `Idempotency-Key`:**
     * Sinh `orderCode` dạng `SPC-YYYYMMDD-XXXXXX` (`OrderCodeGenerator`, dùng `SecureRandom` chữ hoa + số không gây nhầm lẫn `ABCDEFGHJKLMNPQRSTUVWXYZ23456789`).
     * Chuẩn hóa kênh thanh toán khi `payment_method` là `TRANSFER` (mặc định `VNPAYQR`, chấp nhận `ALL`) hoặc `CARD` (mặc định `VNBANK`, chấp nhận `INTCARD` / `ALL`). Nếu `totalAmount == 0` sau voucher 100%: đánh dấu luôn `paymentStatus = PAID`, `paidAt = now` và bỏ qua chuyển hướng VNPAY; ngược lại kiểm tra `vnpayPaymentService.assertAmountInRange(totalAmount)` (`5.000đ <= totalAmount < 1 tỷ đ`), gán `paymentGateway = "VNPAY"`, `paymentChannel = resolvedChannel`, `paymentExpiresAt = now + 15m`.
     * Persist `Order` (`status = PENDING`, `paymentStatus = UNPAID` hoặc `PAID` nếu `totalAmount == 0`, `emailStatus = PENDING`, `compatibilityBypassed = !compat.isCompatible() && forceBypass`, `compatibilitySnapshot = serializeJson(compat)`) và `List<OrderDetail>` (chụp cứng `unit_price`, `line_total`, `product_name_snapshot`, `category_code_snapshot`, `image_url_snapshot`).
     * Nếu là đơn VNPAY cần thanh toán (`totalAmount > 0`): gọi `VNPayPaymentInitDTO init = vnpayPaymentService.initiatePaymentForOrder(order, resolvedChannel, clientIp)` trong cùng transaction để lưu `PaymentTransaction(PENDING)` và gắn `payment_url` vào `OrderResponseDTO`.
     * Xóa các dòng giỏ đã chọn: `cartItemRepository.deleteByCartIdAndIsSelectedTrue(cartId)`. Các sản phẩm khách **không** tick chọn trong giỏ vẫn được giữ nguyên.
     * Bắt `DataIntegrityViolationException` riêng cho ràng buộc `uq_orders_user_idempotency` (khi 2 request giống hệt nhau chạm DB cùng mili-giây): truy vấn lại đơn hàng đã commit theo `(userId, idempotencyKey)` và trả `200 OK` (nếu vẫn không thấy ném `409 ORDER_IDEMPOTENCY_CONFLICT`).
     * Phát `OrderCreatedEvent` (`AFTER_COMMIT`): phát **ngay lập tức** đối với `COD`/`INSTALLMENT` (hoặc đơn 0đ đã `PAID`); đối với đơn VNPAY `UNPAID`, sự kiện email sẽ được `VNPayPaymentService` (`7.7.6`) phát khi giao dịch được VNPAY xác nhận `PAID` (tránh gửi thư xác nhận cho đơn khách bấm hủy giữa chừng).
   * **Hủy đơn VNPAY chưa thanh toán (`POST /api/v1/orders/{orderId}/cancel-unpaid`):** Kiểm tra quyền sở hữu (`403 ORDER_ACCESS_DENIED`), xác minh đơn có `paymentGateway == "VNPAY"`, `status == PENDING`, `paymentStatus == UNPAID` (sai trạng thái $\rightarrow$ `400 PAYMENT_RETRY_NOT_ALLOWED`), sau đó ủy quyền cho `expirationScheduler.cancelUnpaidOrderAndRestoreStock(orderId, reason, actor)` (lý do và người hủy theo [dd-uc7-order-lifecycle-cancel.md](../uc7-order-user-admin/dd-uc7-order-lifecycle-cancel.md) §3.2) để hủy đơn & hoàn tồn kho + voucher nguyên tử.

---

## 4. Đặc tả REST API (`POST /api/v1/orders/checkout`)

### 4.1. Request (`Headers: Idempotency-Key: <uuid>`)
```json
{
  "recipient_name": "Nguyễn Thành Long",
  "phone": "0988123562",
  "recipient_email": "long.nguyen@example.com",
  "shipping_address": "Tầng 8, Tòa nhà TechHub, Phố Duy Tân, Cầu Giấy, Hà Nội",
  "shipping_method": "SMARTSPEED_2H",
  "payment_method": "CARD",
  "payment_channel": "VNBANK",
  "voucher_code": "SMARTAI500",
  "note": "Test POST & Bọc túi bóng khí 3 lớp",
  "force_bypass": false,
  "idempotency_key": "550e8400-e29b-41d4-a716-446655440000"
}
```

### 4.2. Response Thành công (`201 Created` hoặc `200 OK` khi replay Idempotency)
```json
{
  "success": true,
  "status_code": 201,
  "message": "Đặt hàng thành công",
  "data": {
    "order_id": "o0000001-0000-0000-0000-000000000001",
    "order_code": "SPC-20261121-882419",
    "status": "PENDING",
    "payment_method": "CARD",
    "payment_status": "UNPAID",
    "payment_gateway": "VNPAY",
    "payment_channel": "VNBANK",
    "payment_url": "https://sandbox.vnpaytest.vn/paymentv2/vpcpay.html?vnp_Amount=1579000000&...",
    "payment_expires_at": "2026-11-29T04:15:00",
    "paid_at": null,
    "vnp_transaction_no": null,
    "shipping_method": "SMARTSPEED_2H",
    "recipient_name": "Nguyễn Thành Long",
    "phone": "0988123562",
    "recipient_email": "long.nguyen@example.com",
    "shipping_address": "Tầng 8, Tòa nhà TechHub, Phố Duy Tân, Cầu Giấy, Hà Nội",
    "subtotal_amount": 16290000,
    "discount_amount": 500000,
    "shipping_fee": 0,
    "total_amount": 15790000,
    "voucher_code": "SMARTAI500",
    "note": "Test POST & Bọc túi bóng khí 3 lớp",
    "compatibility_bypassed": false,
    "email_status": "PENDING",
    "created_at": "2026-11-21T20:30:00",
    "items": [
      {
        "order_detail_id": "od-001",
        "product_id": "e0000001-0000-0000-0000-000000000001",
        "product_name": "CPU Intel Core i5-13400F",
        "category_code": "CPU",
        "image_url": "/images/cpu-13400f.jpg",
        "quantity": 1,
        "unit_price": 5250000,
        "line_total": 5250000
      }
    ]
  }
}
```

### 4.3. Response Xung đột Tương thích (`409 Conflict` — Luồng 4b)
```json
{
  "success": false,
  "status_code": 409,
  "error_code": "ORDER_COMPATIBILITY_CONFLICT",
  "message": "Phát hiện linh kiện không tương thích trong giỏ hàng. Vui lòng xác nhận mua lẻ để tiếp tục",
  "errors": [
    {
      "field": "r-socket-01",
      "message": "CPU socket LGA1700 không tương thích với Mainboard (hỗ trợ: AM5)"
    }
  ]
}
```

---

## 5. Delta DDL & Indexing (`V13__cart_checkout_and_vouchers.sql`)

```sql
ALTER TABLE orders
    ADD COLUMN order_code VARCHAR(32) NOT NULL AFTER order_id,
    ADD COLUMN recipient_name VARCHAR(255) NOT NULL AFTER user_id,
    ADD COLUMN recipient_email VARCHAR(255) NOT NULL AFTER phone,
    ADD COLUMN shipping_method ENUM('SMARTSPEED_2H', 'STANDARD_ESD') NOT NULL DEFAULT 'SMARTSPEED_2H' AFTER recipient_email,
    MODIFY COLUMN payment_method ENUM('COD', 'TRANSFER', 'CARD', 'EWALLET', 'INSTALLMENT') NOT NULL DEFAULT 'COD',
    ADD COLUMN payment_gateway VARCHAR(32) NULL AFTER payment_status,
    ADD COLUMN payment_channel VARCHAR(32) NULL AFTER payment_gateway,
    ADD COLUMN paid_at TIMESTAMP NULL AFTER payment_channel,
    ADD COLUMN payment_expires_at TIMESTAMP NULL AFTER paid_at,
    ADD COLUMN subtotal_amount BIGINT NOT NULL DEFAULT 0 AFTER status,
    MODIFY COLUMN total_amount BIGINT NOT NULL DEFAULT 0,
    MODIFY COLUMN discount_amount BIGINT NOT NULL DEFAULT 0,
    ADD COLUMN shipping_fee BIGINT NOT NULL DEFAULT 0 AFTER discount_amount,
    ADD COLUMN compatibility_bypassed BOOLEAN NOT NULL DEFAULT false AFTER note,
    ADD COLUMN compatibility_snapshot JSON NULL AFTER compatibility_bypassed,
    ADD COLUMN idempotency_key VARCHAR(64) NULL AFTER compatibility_snapshot,
    ADD COLUMN email_status ENUM('PENDING', 'SENT', 'FAILED') NOT NULL DEFAULT 'PENDING' AFTER idempotency_key,
    ADD COLUMN updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP AFTER created_at,
    ADD CONSTRAINT uq_orders_order_code UNIQUE (order_code),
    ADD CONSTRAINT uq_orders_user_idempotency UNIQUE (user_id, idempotency_key);

ALTER TABLE order_details
    MODIFY COLUMN unit_price BIGINT NOT NULL DEFAULT 0,
    ADD COLUMN line_total BIGINT NOT NULL DEFAULT 0 AFTER unit_price,
    ADD COLUMN product_name_snapshot VARCHAR(255) NOT NULL DEFAULT '' AFTER product_id,
    ADD COLUMN category_code_snapshot VARCHAR(50) NOT NULL DEFAULT '' AFTER product_name_snapshot,
    ADD COLUMN image_url_snapshot TEXT NULL AFTER category_code_snapshot;

CREATE INDEX idx_orders_user_created ON orders (user_id, created_at DESC);
```

---

## 6. Kịch bản Kiểm thử (`Test Cases & Scenarios`)

| Mã Test Case | Phạm vi kiểm thử | Đầu vào / Thao tác | Kết quả kỳ vọng |
| :--- | :--- | :--- | :--- |
| `TC-UC4-19` | Happy Path Checkout ACID | Giỏ gồm 2 món hợp lệ + voucher `SMARTAI500` + `force_bypass = false` | Trả `201 Created`, `status = PENDING`, `payment_status = UNPAID`, tồn kho giảm đúng số lượng, `used_count` voucher tăng `1`, xóa các `cart_items` đã chọn (giữ nguyên món không chọn), phát `OrderCreatedEvent` |
| `TC-UC4-20` | Chặn Xung đột `ERROR` (`4b`) | Giỏ có CPU LGA1700 + Main AM5, gửi `force_bypass = false` | Trả `409 ORDER_COMPATIBILITY_CONFLICT`, KHÔNG trừ tồn kho, KHÔNG tạo `orders`, giỏ hàng giữ nguyên |
| `TC-UC4-21` | Xác nhận Mua lẻ (`force_bypass = true`) | Cùng giỏ xung đột trên, gửi lại với `force_bypass = true` | Trả `201 Created`, `orders.compatibility_bypassed = true`, `compatibility_snapshot` lưu đủ lỗi tại thời điểm mua |
| `TC-UC4-22` | Hết hàng & Rollback toàn phần (`4a`) | Giỏ có 2 món: món A đủ kho (`stock = 5`), món B thiếu kho (`stock = 0`, yêu cầu `1`) | Trả `409 PROD_OUT_OF_STOCK` liệt kê món B; tồn kho món A vẫn nguyên `5` (rollback sạch), không có dòng `orders` rác |
| `TC-UC4-23` | Rollback khi Voucher hết lượt ở phút cuối | Tồn kho đủ nhưng `consumeVoucherAtomically` trả `0` dòng | Ném `409 VOUCHER_USAGE_LIMIT_REACHED`, tồn kho sản phẩm được rollback hoàn toàn về giá trị ban đầu |
| `TC-UC4-24` | Idempotency Replay chống Double-Submit | Gửi 2 request `POST /checkout` với cùng `Idempotency-Key` | Lần 1 trả `201 Created`; lần 2 trả `200 OK` cùng `order_id`, tồn kho chỉ bị trừ **1 lần duy nhất** |
| `TC-UC4-25` | Concurrency Overselling & Deadlock (`CheckoutConcurrencyIT`) | 10 luồng đồng thời đặt cùng 1 sản phẩm chỉ còn `stock_quantity = 3` (và 2 luồng đặt chéo `{A,B}` & `{B,A}`) | Đúng **3** luồng thành công, **7** luồng nhận `409 PROD_OUT_OF_STOCK`, tồn kho cuối `== 0`, không âm, **0** deadlock |
