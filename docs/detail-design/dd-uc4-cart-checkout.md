# TÀI LIỆU THIẾT KẾ CHI TIẾT (MASTER DETAILED DESIGN)
## Phân hệ: Quản lý Giỏ hàng & Thanh toán ACID (UC4 & WBS 7.7)

* **Mã tài liệu:** `DD-UC4-CART-CHECKOUT`
* **Phiên bản:** `v1.1` *(Bổ sung Sub-DD `7.7.6` tích hợp Cổng Thanh toán VNPAY Sandbox cho QR Code & Thẻ ATM/Quốc tế)*
* **Kiến trúc áp dụng:** Master DD + Sub-DD (Hub-and-Spoke theo `AGENTS.md` §1 & §2.2)
* **Package Backend:** `com.smartpc.modules.cart`, `com.smartpc.modules.order`, `com.smartpc.modules.payment` (tích hợp nội bộ với `ruleengine`, `product`, `pcbuilder`, Spring Mail và VNPAY Sandbox API v2.1.0)
* **Thư mục Frontend:** `frontend/src/features/cart`, `frontend/src/features/checkout`, `frontend/src/stores/useCartStore.ts`, `frontend/src/services/{cartService.ts,voucherService.ts,orderService.ts,paymentService.ts}`
* **Use-Case liên quan:** `UC4` (Quản lý Giỏ hàng & Đặt hàng); nhận đầu vào từ `UC1a` (Storefront Catalog), `UC2` (PC Builder), `UC3` (PC Profile); kiểm tra chéo với `UC6` (Hardware Rule Engine); bàn giao dữ liệu đơn hàng sang `UC7` (Admin Order Management) và `UC8` (Dashboard Analytics).
* **Liên kết WBS (`sdd.md` §7):** `7.7 Quản lý Giỏ hàng & Thanh toán (UC4)` (`7.7.1` $\rightarrow$ `7.7.6`).

> [!NOTE]
> **Cập nhật Guest Checkout, Voucher Auth Gate & Điểm thưởng (`UC9 v1.0`):** Luồng `UC4` được mở rộng cho phép khách vãng lai (`user_id = NULL`) kiểm tra tương thích stateless và đặt hàng bằng `guest_access_token`; đồng thời khóa **Voucher** chỉ dành cho thành viên đăng nhập và tích hợp cộng/hoàn **Điểm thưởng SmartPC** — xem chi tiết tại [DD-UC9-MEMBER-BENEFITS](./dd-uc9-member-benefits-personalization.md) và [Sub-DD 7.9.1](./uc9-member-benefits/dd-uc9-guest-auth-boundary.md) / [7.9.2](./uc9-member-benefits/dd-uc9-loyalty-points.md).

---

## 1. Tổng quan Phân hệ & Kiến trúc Tổng thể

Phân hệ **Giỏ hàng & Thanh toán ACID (`UC4`)** hoàn thiện luồng mua sắm cốt lõi 3 bước (**Giỏ hàng & Rule Engine $\rightarrow$ Thông tin & Thanh toán $\rightarrow$ Hoàn tất đơn hàng**) của nền tảng SmartPC. Điểm khác biệt nghiệp vụ của SmartPC so với sàn TMĐT thông thường là **cổng kiểm tra tương thích phần cứng ngầm (`Hidden Compatibility Check`)** thông qua **Hardware Rule Engine (`UC6`)** trước khi đặt hàng (phát hiện xung đột khi khách thêm linh kiện lẻ từ trang sản phẩm, nhưng cho phép xác nhận `"Mua lẻ"` qua `force_bypass = true`), kết hợp giao dịch **ACID chống Overselling & Deadlock** và gửi **Email xác nhận bất đồng bộ (`AFTER_COMMIT`)**.

```mermaid
flowchart LR
    subgraph Frontend ["Frontend (React 18 + Zustand)"]
        Storefront["ProductCard / Detail<br/>(+ Gio hang)"] --> CartStore["useCartStore<br/>(Server Sync + Local Fallback)"]
        Builder["PC Builder (UC2)"] --> CartStore
        CartPage["CartPage (/cart)"] <--> CartStore
        CartPage --> CheckoutPage["CheckoutPage (/checkout)"]
        CheckoutPage -->|COD / Installment| ConfirmPage["OrderConfirmationPage<br/>(/orders/:id/confirmation)"]
        CheckoutPage -->|VNPAY QR / Card| VNPayGW(["VNPAY Sandbox<br/>(vpcpay.html)"])
        VNPayGW -->|ReturnURL| VNPayReturn["VNPayReturnPage<br/>(/payments/vnpay/return)"]
        VNPayReturn --> ConfirmPage
    end

    subgraph Backend ["Core Backend (Spring Boot Monolith)"]
        CartCtrl["CartController &<br/>VoucherController"]
        OrderCtrl["OrderController"]
        PayCtrl["PaymentController<br/>(IPN / Return / Retry)"]
        CartSvc["CartService &<br/>CartCompatibilityService"]
        VoucherSvc["VoucherService"]
        CheckoutSvc["OrderCheckoutService<br/>(ACID + FOR UPDATE)"]
        PaySvc["VNPayPaymentService &<br/>ExpirationScheduler"]
        MailSvc["OrderEmailEventListener<br/>(@Async AFTER_COMMIT)"]
        RuleEng["CompatibilityService &<br/>AggregateCalculator (UC6)"]
        ProdRepo["ProductRepository (UC5)"]
    end

    CartPage & CheckoutPage -->|REST JSON| CartCtrl & OrderCtrl
    ConfirmPage -->|REST JSON| OrderCtrl
    VNPayReturn -->|Verify Return| PayCtrl
    VNPayGW -.->|Server IPN| PayCtrl
    CartCtrl --> CartSvc & VoucherSvc
    OrderCtrl --> CheckoutSvc
    CheckoutSvc --> PaySvc
    PayCtrl --> PaySvc
    CartSvc & CheckoutSvc --> RuleEng
    CartSvc & CheckoutSvc & PaySvc --> ProdRepo
    CheckoutSvc & PaySvc -.->|OrderCreatedEvent| MailSvc
    MailSvc -->|SMTP| Mailhog[("SMTP / Mailhog")]
    CheckoutSvc & CartSvc & PaySvc --> MySQL[("MySQL 8.0 InnoDB")]
```

### 1.1. Cấu trúc Package & Thư mục Phân hệ (`UC4`)

```text
backend/src/main/java/com/smartpc/modules/
├── cart/
│   ├── controller/{CartController.java,VoucherController.java}
│   ├── entity/{Cart.java,CartItem.java,Voucher.java}
│   ├── model/VoucherDiscountType.java
│   ├── repository/{CartRepository.java,CartItemRepository.java,VoucherRepository.java}
│   ├── service/{CartService.java,CartCompatibilityService.java,VoucherService.java}
│   ├── mapper/CartMapper.java
│   ├── support/CurrentUserResolver.java
│   └── dto/{request,response}/
├── order/
│   ├── controller/OrderController.java
│   ├── entity/{Order.java,OrderDetail.java}
│   ├── event/{OrderCreatedEvent.java,OrderEmailEventListener.java}
│   ├── model/{OrderStatus.java,PaymentMethod.java,PaymentStatus.java,ShippingMethod.java,EmailDeliveryStatus.java}
│   ├── repository/{OrderRepository.java,OrderDetailRepository.java}
│   ├── service/{OrderCheckoutService.java,OrderQueryService.java,OrderEmailService.java}
│   ├── validator/OrderValidator.java
│   ├── util/OrderCodeGenerator.java
│   ├── mapper/OrderMapper.java
│   └── dto/{request,response}/
└── payment/
    ├── config/VNPayProperties.java
    ├── controller/PaymentController.java
    ├── entity/PaymentTransaction.java
    ├── model/{PaymentGateway.java,PaymentChannel.java,PaymentTransactionStatus.java}
    ├── repository/PaymentTransactionRepository.java
    ├── service/{VNPayPaymentService.java,VNPayResponseCodeMapper.java,UnpaidOrderExpirationScheduler.java}
    ├── util/VNPayCryptoUtil.java
    └── dto/{request,response}/

frontend/src/
├── features/
│   ├── cart/{pages/CartPage.tsx,components/*,types/cart.types.ts}
│   └── checkout/{pages/{CheckoutPage.tsx,VNPayReturnPage.tsx,OrderConfirmationPage.tsx},components/*,types/checkout.types.ts}
├── stores/useCartStore.ts
└── services/{cartService.ts,voucherService.ts,orderService.ts,paymentService.ts}
```

### 1.2. Mục tiêu Kỹ thuật & Phi chức năng (Objectives & SLAs)
* **Zero Overselling & Zero Deadlock:** Trừ tồn kho trong giao dịch ACID sử dụng **khóa bi quan có thứ tự chuẩn hóa (`SELECT ... FOR UPDATE ORDER BY product_id ASC`)** kết hợp lớp kiểm chứng nguyên tử (`stock_quantity >= qty`).
* **Idempotency tuyệt đối:** Mọi yêu cầu `POST /api/v1/orders/checkout` bắt buộc mang `Idempotency-Key` (hoặc trường `idempotency_key`); gửi trùng khi mạng chập chờn trả về đúng đơn hàng đã tạo mà không trừ tồn kho lần 2.
* **Server-Authoritative Pricing:** Toàn bộ `unit_price`, `subtotal_amount`, `discount_amount`, `shipping_fee`, `total_amount` đều tính từ DB tại thời điểm khóa; tuyệt đối bỏ qua giá do client gửi lên.
* **Độ trễ & Cô lập lỗi Email:** Đánh giá tương thích giỏ hàng **P99 $< 15\text{ms}$** (Caffeine Cache `UC6`). Gửi Email xác nhận chạy `@Async("orderMailExecutor")` sau khi DB commit (`AFTER_COMMIT`); lỗi SMTP không bao giờ làm rollback đơn hàng.

---

## 2. Shared Contracts (Hợp đồng Dùng chung Toàn Phân hệ)

Mọi Sub-DD (`7.7.1` $\rightarrow$ `7.7.6`) phải tuân thủ nghiêm ngặt các hợp đồng bên dưới; không tự ý đổi tên cột, tên trường JSON `snake_case`, mã lỗi hay enum.

### 2.1. Schema & Flyway Migration Dùng chung (`V13__cart_checkout_and_vouchers.sql`)
Phân hệ tái sử dụng 4 bảng lõi từ `V1__init_schema.sql` (`carts`, `cart_items`, `orders`, `order_details`) và mở rộng qua duy nhất 1 migration **`V13__cart_checkout_and_vouchers.sql`** (do Coordinator quản lý ở `Wave 0`):
* **`cart_items`:** Bổ sung `is_selected BOOLEAN NOT NULL DEFAULT true`, `created_at`, `updated_at`.
* **`orders`:** Mở rộng `payment_method ENUM('COD','TRANSFER','CARD','EWALLET','INSTALLMENT')`; nâng `total_amount`, `discount_amount` lên `BIGINT` (chống tràn số `INT` khi đơn hàng > 2,14 tỷ VNĐ); bổ sung `order_code VARCHAR(32) UNIQUE NOT NULL`, `recipient_name`, `recipient_email`, `shipping_method ENUM('SMARTSPEED_2H','STANDARD_ESD')`, `payment_gateway VARCHAR(32)`, `payment_channel VARCHAR(32)`, `paid_at TIMESTAMP NULL`, `payment_expires_at TIMESTAMP NULL`, `subtotal_amount BIGINT`, `shipping_fee BIGINT`, `compatibility_bypassed BOOLEAN`, `compatibility_snapshot JSON`, `idempotency_key VARCHAR(64)`, `email_status ENUM('PENDING','SENT','FAILED')`, `updated_at`, và ràng buộc `UNIQUE(user_id, idempotency_key)`.
* **`order_details`:** Nâng `unit_price` lên `BIGINT`; bổ sung `line_total BIGINT`, `product_name_snapshot`, `category_code_snapshot`, `image_url_snapshot`.
* **`vouchers` (Bảng mới):** `voucher_id`, `code UNIQUE`, `description`, `discount_type ENUM('FIXED_AMOUNT','PERCENTAGE')`, `discount_value BIGINT`, `max_discount_amount BIGINT`, `min_order_amount BIGINT`, `usage_limit INT`, `used_count INT`, `starts_at`, `expires_at`, `is_active`, `version BIGINT`. Seed 3 mã chuẩn: `SMARTAI500` (-500.000đ, đơn $\ge$ 5tr), `SMARTPC10` (-10% tối đa 1tr, đơn $\ge$ 10tr), `SMARTPC2025` (-250.000đ, đơn $\ge$ 2tr).
* **`payment_transactions` (Bảng mới — VNPAY Audit & Retry):** `transaction_id`, `order_id FK`, `gateway ENUM('VNPAY')`, `bank_code_requested`, `vnp_txn_ref UNIQUE`, `amount BIGINT`, `status ENUM('PENDING','SUCCESS','FAILED','EXPIRED')`, `vnp_transaction_no`, `vnp_bank_code`, `vnp_card_type`, `vnp_response_code`, `vnp_transaction_status`, `vnp_pay_date`, `raw_callback_params JSON`, `expires_at`, `created_at`, `updated_at`.
* **Seed Demo User (Cầu nối tiền UC0):** `INSERT IGNORE` 1 tài khoản khách hàng mẫu `u0000001-0000-0000-0000-000000000001` (`demo.customer@smartpc.vn`, `role = USER`) phục vụ khóa ngoại `carts.user_id` & `orders.user_id` ở môi trường `dev` trước khi `UC0` hoàn thiện.

### 2.2. Hợp đồng `ErrorCode` Bổ sung (`com.smartpc.common.exception.ErrorCode`)

| Mã lỗi (`ErrorCode`) | HTTP | Thông điệp mặc định | Nơi kích hoạt |
| :--- | :---: | :--- | :--- |
| `CART_ITEM_NOT_FOUND` | `404` | `"Không tìm thấy sản phẩm yêu cầu trong giỏ hàng"` | `CartService` (`7.7.1`) |
| `CART_EMPTY` | `400` | `"Giỏ hàng trống hoặc chưa có sản phẩm nào được chọn để thanh toán"` | `CartService`, `OrderCheckoutService` |
| `CART_MAX_ITEMS_EXCEEDED` | `400` | `"Giỏ hàng chỉ hỗ trợ tối đa 30 mã sản phẩm khác nhau"` | `CartService` (`7.7.1`) |
| `CART_QUANTITY_INVALID` | `400` | `"Số lượng sản phẩm trong giỏ phải từ 1 đến 16"` | `CartService` (`7.7.1`) |
| `VOUCHER_NOT_FOUND` | `404` | `"Mã giảm giá không tồn tại hoặc không hợp lệ"` | `VoucherService` (`7.7.2`) |
| `VOUCHER_EXPIRED_OR_INACTIVE` | `400` | `"Mã giảm giá đã hết hạn hoặc tạm ngừng áp dụng"` | `VoucherService` (`7.7.2`) |
| `VOUCHER_MIN_ORDER_NOT_MET` | `400` | `"Giá trị đơn hàng chưa đạt mức tối thiểu để áp dụng mã giảm giá"` | `VoucherService` (`7.7.2`) |
| `VOUCHER_USAGE_LIMIT_REACHED` | `409` | `"Mã giảm giá đã hết lượt sử dụng"` | `VoucherService`, `OrderCheckoutService` |
| `ORDER_COMPATIBILITY_CONFLICT` | `409` | `"Phát hiện linh kiện không tương thích trong giỏ hàng. Vui lòng xác nhận mua lẻ để tiếp tục"` | `OrderCheckoutService` (`7.7.4`) |
| `ORDER_NOT_FOUND` | `404` | `"Không tìm thấy đơn hàng yêu cầu"` | `OrderQueryService`, `VNPayPaymentService` |
| `ORDER_ACCESS_DENIED` | `403` | `"Bạn không có quyền truy cập thông tin đơn hàng này"` | `OrderQueryService`, `VNPayPaymentService` |
| `ORDER_IDEMPOTENCY_CONFLICT` | `409` | `"Yêu cầu đặt hàng đang được xử lý hoặc khóa chống trùng lặp không hợp lệ"` | `OrderCheckoutService` (`7.7.4`) |
| `PAYMENT_GATEWAY_NOT_CONFIGURED` | `503` | `"Cổng thanh toán VNPAY Sandbox chưa được cấu hình (thiếu VNPAY_TMN_CODE hoặc VNPAY_HASH_SECRET)"` | `VNPayPaymentService` (`7.7.6`) |
| `PAYMENT_AMOUNT_OUT_OF_RANGE` | `400` | `"Giá trị thanh toán qua VNPAY phải từ 5.000đ đến dưới 1.000.000.000đ"` | `VNPayPaymentService` (`7.7.6`) |
| `PAYMENT_INVALID_SIGNATURE` | `400` | `"Chữ ký xác thực từ cổng thanh toán VNPAY không hợp lệ"` | `VNPayPaymentService` (`7.7.6`) |
| `PAYMENT_TRANSACTION_NOT_FOUND` | `404` | `"Không tìm thấy giao dịch thanh toán tương ứng"` | `VNPayPaymentService` (`7.7.6`) |
| `PAYMENT_AMOUNT_MISMATCH` | `400` | `"Số tiền giao dịch không khớp với giá trị đơn hàng"` | `VNPayPaymentService` (`7.7.6`) |
| `PAYMENT_ALREADY_COMPLETED` | `409` | `"Đơn hàng này đã được thanh toán trước đó"` | `VNPayPaymentService` (`7.7.6`) |
| `PAYMENT_RETRY_NOT_ALLOWED` | `400` | `"Đơn hàng không thuộc trạng thái cho phép thanh toán lại hoặc hủy chưa thanh toán"` | `VNPayPaymentService`, `OrderCheckoutService` |

> *Lưu ý tồn kho:* Tái sử dụng `ErrorCode.PROD_OUT_OF_STOCK` (`409 Conflict`) đã có sẵn trong `ErrorCode.java` kèm danh sách `FieldErrorDTO` liệt kê chi tiết toàn bộ sản phẩm thiếu hàng (đồng nhất hoàn toàn với `UC5` & `UC2`).

### 2.3. Ranh giới Bảo mật (`UC0` Boundary) & Header Toàn cục (`AGENTS.md` §4)
* **`CurrentUserResolver`:** Ưu tiên lấy `userId` từ Spring Security `Authentication` (JWT khi `UC0` kích hoạt). Khi `Authentication` ẩn danh và cấu hình `smartpc.checkout.allow-demo-user-fallback=true` (chỉ bật ở `application-dev.yml`, mặc định `false` ở `prod`), cho phép fallback sang header `X-Demo-User-Id` hợp lệ hoặc Demo Customer UUID `u0000001-0000-0000-0000-000000000001`; nếu tắt fallback $\rightarrow$ ném `ErrorCode.UNAUTHORIZED` (`401`).
* **Tuân thủ `AGENTS.md` §4:** Khi gắn routes `/cart`, `/checkout`, `/payments/vnpay/return`, `/orders/:orderId/confirmation` vào `App.tsx`, giữ nguyên 100% **Bright Global Header 3 tầng** (chỉ đổi `to="/cart"` tại icon `ShoppingCart`, giữ nguyên nhãn **`PC Builder`** không thêm `(AI)` hay `PRO`).

### 2.4. Hợp đồng Enum & Core DTO (`snake_case`, bọc trong `ApiResponse<T>`)
* **`PaymentMethod`:** `COD` | `TRANSFER` *(VNPAY-QR Sandbox)* | `CARD` *(Thẻ ATM/Quốc tế VNPAY Sandbox)* | `EWALLET` *(tương thích V1)* | `INSTALLMENT` *(Trả góp 0%)*.
* **`PaymentGateway` / `PaymentChannel`:** `VNPAY` / `VNPAYQR` | `VNBANK` | `INTCARD` | `ALL` *(không truyền `vnp_BankCode` để mở cổng chọn toàn bộ phương thức VNPAY)*.
* **`PaymentStatus` / `PaymentTransactionStatus`:** `UNPAID` | `PAID` | `REFUNDED` / `PENDING` | `SUCCESS` | `FAILED` | `EXPIRED`.
* **`OrderStatus`:** `PENDING` | `CONFIRMED` | `SHIPPING` | `DELIVERED` | `CANCELLED`.
* **`ShippingMethod`:** `SMARTSPEED_2H` (miễn phí nội thành) | `STANDARD_ESD` (miễn phí toàn quốc chuẩn bọc chống sốc 8 lớp).
* **`EmailDeliveryStatus`:** `PENDING` | `SENT` | `FAILED`.
* **Chính sách Số lượng & Biên:** Đồng bộ giới hạn `UC6` (`MAX_DISTINCT_PRODUCTS = 30`, `MAX_QUANTITY_PER_PRODUCT = 16`).

### 2.5. Tổng hợp Endpoint REST API Toàn phân hệ (`/api/v1/cart`, `/api/v1/vouchers`, `/api/v1/orders`, `/api/v1/payments`)

| Method | Endpoint | Phân quyền | Sub-DD đặc tả | Mục đích chính |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/cart` | User / Dev-Demo | `7.7.1` | Lấy giỏ hàng kèm giá/tồn kho thực tế mới nhất từ DB |
| `POST` | `/api/v1/cart/items` | User / Dev-Demo | `7.7.1` | Thêm 1 sản phẩm vào giỏ (cộng dồn nếu đã có) |
| `POST` | `/api/v1/cart/items/merge` | User / Dev-Demo | `7.7.1` | Gộp hàng loạt từ PC Builder / Guest LocalStorage vào DB |
| `PATCH` | `/api/v1/cart/items/{productId}` | User / Dev-Demo | `7.7.1` | Cập nhật `quantity` và/hoặc `is_selected` của 1 dòng hàng |
| `PATCH` | `/api/v1/cart/select-all` | User / Dev-Demo | `7.7.1` | Chọn hoặc bỏ chọn toàn bộ dòng hàng trong giỏ |
| `DELETE` | `/api/v1/cart/items/{productId}` | User / Dev-Demo | `7.7.1` | Xóa 1 sản phẩm khỏi giỏ hàng |
| `DELETE` | `/api/v1/cart/selected` | User / Dev-Demo | `7.7.1` | Xóa toàn bộ các dòng đang được chọn |
| `POST` | `/api/v1/cart/evaluate` | User / Dev-Demo | `7.7.2` | Kiểm tra tương thích chéo Rule Engine + TDP Telemetry cho các món đã chọn |
| `POST` | `/api/v1/vouchers/preview` | Public / User | `7.7.2` | Kiểm tra hợp lệ và tính trước mức giảm của mã voucher |
| `POST` | `/api/v1/orders/checkout` | User / Dev-Demo | `7.7.4` | Chạy Hidden Compat Gate + ACID trừ kho + tiêu thụ voucher + tạo đơn (`+ payment_url` nếu VNPAY) |
| `POST` | `/api/v1/orders/{orderId}/cancel-unpaid` | Owner / Admin | `7.7.4` | Hủy đơn VNPAY `PENDING/UNPAID` và hoàn lại tồn kho + voucher nguyên tử |
| `GET` | `/api/v1/orders/{orderId}` | Owner / Admin | `7.7.5` | Tra cứu chi tiết đơn hàng cho màn hình Order Confirmation (chống IDOR) |
| `GET` | `/api/v1/orders/my` | User / Dev-Demo | `7.7.5` | Lịch sử đơn hàng phân trang của người dùng hiện tại |
| `GET` | `/api/v1/payments/vnpay/ipn` | Public (HMAC-SHA512) | `7.7.6` | Webhook Server-to-Server chuẩn VNPAY (`RspCode`/`Message` JSON gốc) |
| `GET` | `/api/v1/payments/vnpay/return` | Public / User (HMAC) | `7.7.6` | Xác thực ReturnURL VNPAY cho FE `/payments/vnpay/return` (chỉ hiển thị; đơn chỉ `PAID` qua IPN) |
| `POST` | `/api/v1/payments/vnpay/retry/{orderId}` | Owner / Admin | `7.7.6` | Khởi tạo `vnp_TxnRef` & `payment_url` VNPAY mới cho đơn chưa thanh toán (hỗ trợ đổi kênh) |

---

## 3. Bảng Điều phối Chức năng (Feature Index & Refer Table)

> Các Scoped Subagent chỉ đọc **Sub-DD** được giao + Mục **2. Shared Contracts** ở trên và tuân thủ `Shared-File Write Lock` trong [plan-uc4-cart-checkout.md](../implementation-plan/plan-uc4-cart-checkout.md).

| WBS | Chức năng | Sub-DD | Owned Files (Phạm vi code chính) | Depends on | Test Targets |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `7.7.1` | Quản lý Giỏ hàng (CRUD, Sync, Storefront & PC Builder) | [dd-uc4-cart-management.md](uc4-cart-checkout/dd-uc4-cart-management.md) | `CartService.java`, `CartMapper.java`, `CartController.java` (CRUD), `PCBuilderCartService.java`, `useCartStore.ts`, `cartService.ts`, `CartPage.tsx`, `CartItemRow.tsx`, `ProductCard.tsx`, `ProductDetailPage.tsx` | `Wave 0`, `UC5`, `UC2` | `CartServiceTest`, `useCartStore.test.ts` (`TC-UC4-01..06`, `TC-UC2-27`) |
| `7.7.2` | Kiểm tra tương thích chéo Giỏ hàng & Voucher Preview | [dd-uc4-cart-compat-voucher.md](uc4-cart-checkout/dd-uc4-cart-compat-voucher.md) | `CartCompatibilityService.java`, `VoucherService.java`, `VoucherController.java`, `CartController.java` (`/evaluate`), `voucherService.ts`, `CartCompatibilityBanner.tsx`, `CartOrderSummary.tsx`, `CartPage.tsx` (mount banner/summary) | `7.7.1`, `UC6` | `CartCompatibilityServiceTest`, `VoucherServiceTest` (`TC-UC4-07..12`) |
| `7.7.3` | Giao diện One-Page Checkout & Modal Chặn Xung đột | [dd-uc4-checkout-ui.md](uc4-cart-checkout/dd-uc4-checkout-ui.md) | `CheckoutPage.tsx`, `ShippingInfoForm.tsx`, `ShippingMethodSelector.tsx`, `PaymentMethodSelector.tsx`, `CompatibilityBlockerModal.tsx`, `CheckoutSummaryCard.tsx`, `orderService.ts` (`submitCheckout`) | `7.7.2` | `CheckoutPage.test.tsx`, `CompatibilityBlockerModal.test.tsx` (`TC-UC4-13..18`) |
| `7.7.4` | Xử lý Trừ tồn kho ACID & Tạo Đơn hàng (`PENDING`) | [dd-uc4-acid-order-checkout.md](uc4-cart-checkout/dd-uc4-acid-order-checkout.md) | `OrderCheckoutService.java`, `OrderValidator.java`, `OrderCodeGenerator.java`, `OrderMapper.java`, `OrderController.java` (`/checkout`, `/cancel-unpaid`) | `7.7.2`, `7.7.6`, `UC5`, `UC6` | `OrderCheckoutServiceTest`, `CheckoutConcurrencyIT` (`TC-UC4-19..25`) |
| `7.7.5` | Gửi Email Xác nhận (`@Async`) & Trang Xác nhận Đơn | [dd-uc4-order-confirmation-email.md](uc4-cart-checkout/dd-uc4-order-confirmation-email.md) | `AsyncConfig.java` (`orderMailExecutor`), `OrderEmailService.java`, `OrderEmailEventListener.java`, `OrderQueryService.java`, `OrderController.java` (`GET`), `OrderConfirmationPage.tsx`, `OrderPrintInvoiceModal.tsx`, `orderService.ts` (`getOrderById`, `getMyOrders`, `cancelUnpaidOrder`) | `7.7.3`, `7.7.4`, `7.7.6` | `OrderEmailServiceTest`, `OrderQueryServiceTest`, `OrderConfirmationPage.test.tsx` (`TC-UC4-26..30`) |
| `7.7.6` | Cổng Thanh toán VNPAY Sandbox (QR Code & Thẻ ATM/Quốc tế) | [dd-uc4-vnpay-sandbox-payment.md](uc4-cart-checkout/dd-uc4-vnpay-sandbox-payment.md) | `VNPayCryptoUtil.java`, `VNPayPaymentService.java`, `VNPayResponseCodeMapper.java`, `UnpaidOrderExpirationScheduler.java`, `PaymentController.java`, `paymentService.ts`, `VNPayReturnPage.tsx`, `VNPaySandboxGuideCard.tsx` | `Wave 0`, `UC5` | `VNPayCryptoUtilTest`, `VNPayPaymentServiceTest`, `UnpaidOrderExpirationSchedulerTest`, `PaymentControllerIpnTest`, `BulkQueryFlushTest`, `VNPayReturnPage.test.tsx` (`TC-UC4-31..44`) |

### 3.1. Phân quyền Ghi File Dùng chung giữa các Sub-DD (Shared-File Ownership)

| File dùng chung | Người tạo (Wave) | Sub-DD được mở rộng (theo thứ tự Wave) | Ghi chú |
| :--- | :--- | :--- | :--- |
| `V13__cart_checkout_and_vouchers.sql` | Coordinator (`Wave 0`) | — | Chốt toàn bộ DDL (gồm `payment_transactions` & `orders.payment_*`) và seed 1 lần duy nhất |
| `ErrorCode.java` (19 mã ở §2.2) & `application*.yml` / `docker-compose.yml` | Coordinator (`Wave 0`) | — | Khai báo đủ `CART_*`, `VOUCHER_*`, `ORDER_*`, `PAYMENT_*` và biến `VNPAY_*` |
| Entities & Repos (`Cart`, `CartItem`, `Voucher`, `Order`, `OrderDetail`, `PaymentTransaction`), `OrderCreatedEvent`, `VNPayProperties`, `CurrentUserResolver`, `ProductRepository.findAllActiveForUpdateOrderByIdAsc` | Coordinator (`Wave 0`) | — | Đặt query lock & release voucher từ Wave 0 để `7.7.6` và `7.7.4` không đụng file chung |
| `CartController.java` | Coordinator (`Wave 0`: skeleton) | `7.7.1` (CRUD/merge) $\rightarrow$ `7.7.2` (`/evaluate`) | Append-only theo Wave |
| `PaymentController.java` | Coordinator (`Wave 0`: skeleton) | `7.7.6` (`/ipn`, `/return`, `/retry/{orderId}`) | Độc quyền ghi ở Wave 3 |
| `OrderController.java` | Coordinator (`Wave 0`: skeleton) | `7.7.4` (`POST /checkout`, `/cancel-unpaid`) $\rightarrow$ `7.7.5` (`GET /{id}`, `/my`) | Append-only theo Wave 4 $\rightarrow$ Wave 5 |
| `cart.types.ts`, `checkout.types.ts`, `CheckoutStepper.tsx` | Coordinator (`Wave 0`) | `7.7.1` $\rightarrow$ `7.7.2` $\rightarrow$ `7.7.3` | Mirror chuẩn DTO §2.4 (gồm `payment_url`, `payment_channel`, `VNPayCallbackResultDTO`) |
| `CartPage.tsx` | `7.7.1` | `7.7.2` (mount `CartCompatibilityBanner` & `CartOrderSummary`) | Không chạy song song |
| `orderService.ts` | `7.7.3` (`submitCheckout`) | `7.7.5` (`getOrderById`, `getMyOrders`, `cancelUnpaidOrder`) | Tuần tự Wave 3 $\rightarrow$ Wave 5 |
| `App.tsx` | Coordinator (`Final Wave`) | — | Gắn routes `/cart`, `/checkout`, `/payments/vnpay/return`, `/orders/:orderId/confirmation` & tuân thủ `AGENTS.md` §4 |
