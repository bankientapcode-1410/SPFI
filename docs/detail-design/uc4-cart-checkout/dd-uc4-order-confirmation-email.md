# SUB-DD `7.7.5`: Gửi Email Xác nhận (`@Async`) & Trang Xác nhận Đơn hàng

> **Agent Context Card (Đọc nhanh phạm vi trước khi code)**
> * **Parent DD:** [dd-uc4-cart-checkout.md](../dd-uc4-cart-checkout.md) *(đọc Mục 2 Shared Contracts: `EmailDeliveryStatus`, `ErrorCode.ORDER_NOT_FOUND` / `ORDER_ACCESS_DENIED`, `CurrentUserResolver`)*
> * **WBS:** `7.7.5` — Tích hợp Gửi Email xác nhận đặt hàng thành công (`@Async` + `AFTER_COMMIT`), API Tra cứu Đơn hàng chống IDOR và Trang Xác nhận Đơn hàng (Screen 5c)
> * **Owned Files:** Mở rộng `backend/.../common/config/AsyncConfig.java` (thêm bean `orderMailExecutor`), `backend/.../order/service/OrderEmailService.java`, `backend/.../order/event/OrderEmailEventListener.java`, `backend/.../order/service/OrderQueryService.java`, endpoints `GET /api/v1/orders/{orderId}` & `GET /api/v1/orders/my` trong `OrderController.java`, `frontend/src/features/checkout/pages/OrderConfirmationPage.tsx`, `frontend/src/features/checkout/components/OrderPrintInvoiceModal.tsx`, bổ sung `getOrderById`, `getMyOrders`, `cancelUnpaidOrder` vào `frontend/src/services/orderService.ts`
> * **Shared / Read-only Dependencies:** `Order`, `OrderDetail`, `OrderRepository`, `OrderDetailRepository`, `EmailDeliveryStatus`, `OrderCreatedEvent`, `CurrentUserResolver`, `ErrorCode.ORDER_*` (`Wave 0`); `OrderResponseDTO`, `OrderMapper` (`7.7.4`); `paymentService.ts` (`7.7.6`); `CheckoutStepper.tsx` (`Wave 0`); Mailhog SMTP (`application-dev.yml`, `docker-compose.yml`)
> * **Test Target:** `OrderEmailServiceTest.java`, `OrderQueryServiceTest.java`, `OrderConfirmationPage.test.tsx` (`TC-UC4-26` $\rightarrow$ `TC-UC4-30`)

---

## 1. Mục tiêu & Phạm vi (`WBS 7.7.5`)

Chức năng `7.7.5` hoàn tất trải nghiệm sau đặt hàng (Post-Checkout) và bảo đảm tính tin cậy vận hành:
1. **Gửi Email Xác nhận Bất đồng bộ & Cô lập Lỗi (`AFTER_COMMIT` + `@Async`):**
   * Sử dụng `@TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)` kết hợp `@Async("orderMailExecutor")` để chỉ gửi email khi giao dịch đã commit thành công xuống MySQL (từ `OrderCheckoutService` với `COD`/`INSTALLMENT`, hoặc từ `VNPayPaymentService` khi VNPAY xác nhận `PAID` ở `7.7.6`).
   * Tạo HTML Email chuyên nghiệp (UTF-8, tự escape HTML chống XSS trên tên người nhận/ghi chú) gồm: Mã đơn hàng (`#SPC-...`), Trạng thái thanh toán (kèm mã giao dịch VNPAY `vnp_transaction_no` & `paid_at` nếu đã thanh toán VNPAY), Bảng danh sách linh kiện + đơn giá snapshot, Tạm tính / Giảm giá Voucher / Tổng thanh toán, Thông tin giao hàng và Thông báo cảnh báo nếu khách đã chọn `"Mua lẻ"` (`compatibility_bypassed = true`).
   * Cập nhật `orders.email_status` sang `SENT` (thành công) hoặc `FAILED` (nếu SMTP/Mailhog lỗi/timeout) bằng giao dịch mới độc lập (`REQUIRES_NEW`) — **tuyệt đối không ảnh hưởng HTTP response đặt hàng**.
2. **API Tra cứu Đơn hàng An toàn (`OrderQueryService`):**
   * `GET /api/v1/orders/{orderId}`: Phục vụ trang xác nhận đơn hàng (kể cả khi người dùng F5 tải lại trang). Kiểm tra chặt quyền sở hữu `order.userId.equals(currentUserId)` (hoặc role `ADMIN`), trả `403 ORDER_ACCESS_DENIED` nếu truy cập chéo đơn của người khác (chống IDOR).
   * `GET /api/v1/orders/my`: Danh sách đơn hàng phân trang của người dùng hiện tại, sắp xếp mới nhất trước (`created_at DESC`).
3. **Trang Xác nhận Đơn hàng (`OrderConfirmationPage.tsx` — Screen 5c, route `/orders/:orderId/confirmation`):**
   * Hiển thị `CheckoutStepper` (Bước 3 active), thanh thông tin nổi bật (`Mã đơn hàng`, `Thời gian đặt`, `Tổng thanh toán`, `Phương thức thanh toán`, `Trạng thái đơn` + `Badge Thanh toán VNPAY`: xanh `Đã thanh toán VNPAY` kèm `vnp_transaction_no` khi `PAID`; vàng `Chờ thanh toán VNPAY` kèm bộ đếm tới `payment_expires_at`, nút **"Thanh toán lại qua VNPAY"** & **"Hủy đơn hàng"** khi `PENDING + UNPAID + payment_gateway == VNPAY`), danh sách linh kiện đã đặt, thông tin nhận hàng & kỹ thuật, lộ trình xử lý đơn hàng (Live Tracker stepper), nút **In hóa đơn / Đơn hàng** (mở `OrderPrintInvoiceModal` xem trước A4 và tải xuống ngay file PDF vector), nút **Xem cấu hình trong PC Builder** (`/builder?items=...`), nút **Tiếp tục mua sắm** (`/products`), và khối CTA teaser `"Lưu vào PC Profile"` (kết nối sang UC3).

---

## 2. Sơ đồ Lớp & Tuần tự Cục bộ

### 2.1. Class Diagram (`Async Order Email & Confirmation`)
```mermaid
classDiagram
    class OrderController {
        -OrderQueryService orderQueryService
        -CurrentUserResolver currentUserResolver
        +getOrderDetail(String orderId, HttpServletRequest, Authentication) ApiResponse~OrderResponseDTO~
        +getMyOrders(int page, int size, HttpServletRequest, Authentication) ApiResponse~PageResponse~OrderResponseDTO~~
    }

    class OrderEmailEventListener {
        -OrderEmailService orderEmailService
        +onOrderCreated(OrderCreatedEvent event) void
    }

    class OrderEmailService {
        -JavaMailSender mailSender
        -OrderRepository orderRepository
        -String senderAddress
        +sendOrderConfirmationEmail(String orderId) void
        +buildOrderConfirmationHtml(Order order) String
    }

    class OrderQueryService {
        -OrderRepository orderRepository
        -OrderMapper orderMapper
        +getOrderByIdForUser(String orderId, String userId, boolean isAdmin) OrderResponseDTO
        +getMyOrders(String userId, Pageable pageable) PageResponse~OrderResponseDTO~
    }

    class OrderConfirmationPage {
        -OrderResponseDTO order
        -boolean isPrintModalOpen
        +handleOpenInBuilder() void
        +handlePrintInvoice() void
    }

    OrderEmailEventListener --> OrderEmailService : @Async("orderMailExecutor")
    OrderController --> OrderQueryService
    OrderConfirmationPage ..> OrderController : GET /api/v1/orders/{orderId}
```

### 2.2. Sequence Diagram: Luồng `AFTER_COMMIT` Gửi Email & Hiển thị Xác nhận Đơn hàng
```mermaid
sequenceDiagram
    autonumber
    participant Tx as OrderCheckoutService (7.7.4)
    participant Listener as OrderEmailEventListener
    participant Pool as orderMailExecutor (Async Thread)
    participant MailSvc as OrderEmailService
    participant SMTP as Mailhog / SMTP (port 1025)
    participant DB as MySQL (orders)
    participant UI as OrderConfirmationPage (FE)

    Tx->>DB: COMMIT Order (email_status = PENDING)
    par Tra HTTP 201 ve Client
        Tx-->>UI: 201 Created -> navigate('/orders/{orderId}/confirmation')
        UI->>DB: GET /api/v1/orders/{orderId} (verify ownership)
        DB-->>UI: OrderResponseDTO -> Render Screen 5c
    and Gui Email bat dong bo sau Commit
        Tx->>Listener: AFTER_COMMIT OrderCreatedEvent(orderId)
        Listener->>Pool: Dispatch async task
        Pool->>MailSvc: sendOrderConfirmationEmail(orderId)
        MailSvc->>DB: Fetch Order + OrderDetails
        MailSvc->>MailSvc: Render HTML (HTML-escaped)
        MailSvc->>SMTP: MimeMessage (UTF-8)
        alt SMTP gui thanh cong
            SMTP-->>MailSvc: 250 OK
            MailSvc->>DB: UPDATE orders SET email_status = 'SENT'
        else SMTP loi / timeout
            SMTP-->>MailSvc: MailException
            MailSvc->>MailSvc: Log warn (khong nem exception len HTTP)
            MailSvc->>DB: UPDATE orders SET email_status = 'FAILED'
        end
    end
```

---

## 3. Thiết kế Logic & Cấu hình An toàn

### 3.1. Cấu hình Thread Pool `orderMailExecutor` (`AsyncConfig.java`)
* Bổ sung bean `@Bean(name = "orderMailExecutor")` song song với `vectorSyncExecutor` hiện có:
  * `corePoolSize = 2`, `maxPoolSize = 4`, `queueCapacity = 200`, `threadNamePrefix = "order-mail-"`.
  * `RejectedExecutionHandler = new ThreadPoolExecutor.DiscardPolicy()` (tuyệt đối không dùng `CallerRunsPolicy` để tránh nghẽn HTTP thread nếu hàng đợi mail đầy; đơn hàng giữ `email_status = PENDING` hoặc chuyển `FAILED` để theo dõi).
* Cấu hình thuộc tính trong `application.yml` / `application-dev.yml`:
  * `smartpc.mail.from: ${MAIL_FROM:no-reply@smartpc.vn}`
  * `smartpc.mail.enabled: ${MAIL_ENABLED:true}` (cho phép tắt nhanh trong các unit test không cần SMTP).
  * Thiết lập timeout SMTP ngắn (`mail.smtp.connectiontimeout=5000`, `mail.smtp.timeout=5000`, `mail.smtp.writetimeout=5000`) tránh treo thread worker.

### 3.2. Bảo mật Nội dung Email & Chống IDOR
* **HTML Escaping:** Mọi dữ liệu do người dùng nhập (`recipient_name`, `shipping_address`, `note`) đều đi qua `HtmlUtils.htmlEscape(...)` trước khi chèn vào template HTML Email.
* **Chống IDOR tại `OrderQueryService.getOrderByIdForUser`:**
  1. Tìm đơn hàng kèm `JOIN FETCH orderDetails` qua `orderRepository.findWithDetailsByOrderId(orderId)`. Nếu không tồn tại $\rightarrow$ `404 ORDER_NOT_FOUND`.
  2. Nếu `!isAdmin && !order.getUserId().equals(currentUserId)` $\rightarrow$ ném `403 ORDER_ACCESS_DENIED`.
* **Phân trang an toàn tại `GET /api/v1/orders/my`:** Kẹp `size` trong `[1..50]`, mặc định `page = 0, size = 10`, sắp xếp `created_at DESC`.

### 3.3. Liên kết Thông minh trên `OrderConfirmationPage` (Screen 5c)
* **Nút `"Xem cấu hình trong PC Builder"`:** Lọc các dòng `items` thuộc nhóm linh kiện PC (`isBuilderSlotCode(item.category_code)`), tạo đường dẫn `/builder?items=<productId>:<qty>,...` để mở ngay cấu hình vừa mua trong `UC2` (tái sử dụng `/api/v1/pc-builder/resolve`).
* **Nút `"In hóa đơn / Đơn hàng"`:** Mở `OrderPrintInvoiceModal` xem trước chuẩn A4 dùng `PrintPreviewModal` và bấm `"Tải xuống PDF"` để sinh/tải ngay file vector PDF `Hoa-don-MTPC-<order_code>.pdf` (cô lập portal `@media print` chỉ giữ dự phòng khi nhấn `Ctrl+P`) theo [dd-frontend-print-preview.md](../dd-frontend-print-preview.md).
* **Thông báo trạng thái Email:** Hiển thị nhãn nhỏ thân thiện `"Email xác nhận đã được gửi tới <recipient_email>"` (hoặc ghi chú kiểm tra hộp thư).

---

## 4. Đặc tả REST API (`Order Lookup`)

### 4.1. `GET /api/v1/orders/{orderId}`
* Trả về `200 OK ApiResponse<OrderResponseDTO>` (cùng cấu trúc với response của `POST /api/v1/orders/checkout` ở `7.7.4`).
* Lỗi: `404 ORDER_NOT_FOUND` | `403 ORDER_ACCESS_DENIED`.

### 4.2. `GET /api/v1/orders/my?page=0&size=10`
```json
// Response 200 OK ApiResponse<PageResponse<OrderResponseDTO>>
{
  "success": true,
  "status_code": 200,
  "data": {
    "content": [ /* OrderResponseDTO[] */ ],
    "page": 0,
    "size": 10,
    "total_elements": 1,
    "total_pages": 1,
    "last": true
  }
}
```

---

## 5. Thiết kế Lưu trữ & Hạ tầng SMTP
* **Thay đổi DDL / SQL:** Không có (cột `orders.email_status` đã tạo trong `V13__cart_checkout_and_vouchers.sql` ở `Wave 0`).
* **Kiểm thử Local Dev:** Tái sử dụng container `smartpc-mailhog` đã định nghĩa sẵn trong `docker-compose.yml` (`SMTP :1025`, Web UI xem thư tại `http://localhost:8025`).

---

## 6. Kịch bản Kiểm thử (`Test Cases & Scenarios`)

| Mã Test Case | Phạm vi kiểm thử | Đầu vào / Thao tác | Kết quả kỳ vọng |
| :--- | :--- | :--- | :--- |
| `TC-UC4-26` | Gửi Email HTML thành công sau Commit | Giao dịch đặt hàng commit, phát `OrderCreatedEvent` với `JavaMailSender` mock | Gửi 1 `MimeMessage` tới đúng `recipient_email`, chứa `order_code`, tổng tiền & tên SP; `orders.email_status` cập nhật thành `SENT` |
| `TC-UC4-27` | Cô lập Lỗi SMTP & Escape HTML | `JavaMailSender.send` ném `MailSendException`; đồng thời kiểm tra `recipient_name = "<script>alert(1)</script>"` | Không ném lỗi làm hỏng luồng đặt hàng, `orders.email_status = FAILED`; HTML sinh ra đã escape `<script>` thành `&lt;script&gt;` |
| `TC-UC4-28` | Không gửi Email khi Checkout Rollback | Checkout thất bại do `409 PROD_OUT_OF_STOCK` (transaction rollback) | `@TransactionalEventListener(AFTER_COMMIT)` **không** kích hoạt, `JavaMailSender` có `0` lời gọi |
| `TC-UC4-29` | Tra cứu Đơn hàng & Chống IDOR | User A gọi `GET /api/v1/orders/{orderIdOfUserB}`; sau đó User B gọi lại | User A nhận `403 ORDER_ACCESS_DENIED`; User B nhận `200 OK` đầy đủ chi tiết & snapshot đơn hàng |
| `TC-UC4-30` | Render `OrderConfirmationPage` & Header Compliance | Render `/orders/{id}/confirmation` và kiểm tra `App.tsx` với route `/cart`, `/checkout`, `/orders/:orderId/confirmation` | Hiển thị đúng `order_code`, danh sách linh kiện, nút `/builder?items=...`, nút In hóa đơn; Header giữ nguyên 3 tầng sáng & nhãn **`PC Builder`** đúng `AGENTS.md` §4 |
