# SUB-DD `7.8.3`: Gửi Email Thông báo Trạng thái Đơn hàng (`@Async AFTER_COMMIT`)

> **Agent Context Card (Đọc nhanh phạm vi trước khi code)**
> * **Parent DD:** [dd-uc7-order-user-admin.md](../dd-uc7-order-user-admin.md) *(đọc Mục 2 Shared Contracts: `OrderStatusChangedEvent`, `EmailDeliveryStatus`, `V19`)*
> * **WBS:** `7.8.3` — Tích hợp gửi Email thông báo tự động tới khách hàng khi Admin cập nhật trạng thái đơn hàng (`CONFIRMED`, `SHIPPING`, `DELIVERED`, `CANCELLED`)
> * **Owned Files:** `backend/src/main/java/com/smartpc/modules/order/service/OrderEmailService.java`, `backend/src/main/java/com/smartpc/modules/order/event/OrderEmailEventListener.java`
> * **Shared / Read-only Dependencies:** `OrderStatusChangedEvent`, `Order`, `OrderDetail`, `OrderRepository`, `AsyncConfig` (`orderMailExecutor`), `JavaMailSender` (`Wave 0` & `UC4`)
> * **Test Target:** `OrderStatusEmailServiceTest.java` (`TC-UC7-17` $\rightarrow$ `TC-UC7-21`)

---

## 1. Mục tiêu & Phạm vi (`WBS 7.8.3`)

Mở rộng hạ tầng gửi email bất đồng bộ có sẵn từ `UC4` (`OrderEmailService` & `OrderEmailEventListener` chạy trên `orderMailExecutor`) để tự động thông báo khách hàng ở mọi mốc vòng đời đơn hàng do Quản trị viên xử lý trong `UC7`:
1. **Đảm bảo tính Nhất quán (Transactional Outbox-like `AFTER_COMMIT`):** Chỉ kích hoạt gửi email sau khi giao dịch cập nhật trạng thái đơn hàng đã commit thành công vào MySQL; nếu giao dịch rollback (lỗi FSM, lỗi khóa kho), tuyệt đối không gửi email sai.
2. **Cô lập Lỗi SMTP (Fault Isolation):** Mọi ngoại lệ từ `JavaMailSender` hoặc khi `smartpc.mail.enabled = false` chỉ ghi log cảnh báo và cập nhật `orders.email_status = FAILED` trong một giao dịch `REQUIRES_NEW` tách biệt — không làm ảnh hưởng phản hồi HTTP của Admin.
3. **Nội dung HTML Rõ ràng & An toàn XSS:** Thoát ký tự HTML (`HtmlUtils.htmlEscape`) cho toàn bộ dữ liệu động (`recipient_name`, `order_code`, `shipping_carrier`, `tracking_code`, `cancel_reason`, tên sản phẩm); tuyệt đối **không** đưa `admin_note` (ghi chú nội bộ) vào email gửi khách hàng.

---

## 2. Sơ đồ Lớp & Tuần tự Cục bộ

### 2.1. Class Diagram
```mermaid
classDiagram
    class OrderStatusChangedEvent {
        <<record>>
        +String orderId
        +String orderCode
        +OrderStatus fromStatus
        +OrderStatus toStatus
        +PaymentStatus fromPaymentStatus
        +PaymentStatus toPaymentStatus
        +String recipientEmail
        +String recipientName
        +String reason
        +String shippingCarrier
        +String trackingCode
        +String changedByName
    }
    class OrderEmailEventListener {
        -OrderEmailService orderEmailService
        +onOrderCreated(OrderCreatedEvent) void
        +onOrderStatusChanged(OrderStatusChangedEvent) void
    }
    class OrderEmailService {
        -JavaMailSender mailSender
        -OrderRepository orderRepository
        -TransactionTemplate requiresNewTxTemplate
        +sendOrderConfirmationEmail(String orderId) void
        +sendOrderStatusChangedEmail(OrderStatusChangedEvent event) void
        +buildOrderStatusChangedSubject(OrderStatusChangedEvent event) String
        +buildOrderStatusChangedHtml(Order order, OrderStatusChangedEvent event) String
    }
    OrderEmailEventListener ..> OrderStatusChangedEvent : listens AFTER_COMMIT
    OrderEmailEventListener --> OrderEmailService
```

### 2.2. Sequence Diagram: Gửi Email Bất đồng bộ sau Chuyển Trạng thái
```mermaid
sequenceDiagram
    autonumber
    participant Tx as ACID TX (OrderAdminWorkflowService)
    participant Listener as OrderEmailEventListener (@Async)
    participant EmailSvc as OrderEmailService
    participant SMTP as JavaMailSender / Mailhog
    participant DB as MySQL (orders.email_status)

    Tx->>Tx: Commit cập nhật trạng thái / hủy đơn
    Tx-->>Listener: AFTER_COMMIT: onOrderStatusChanged(event)
    Listener->>EmailSvc: sendOrderStatusChangedEmail(event)
    EmailSvc->>DB: findWithDetailsByOrderId(event.orderId)
    EmailSvc->>EmailSvc: buildOrderStatusChangedSubject & HTML (escaped, không kèm admin_note)
    alt SMTP thành công
        EmailSvc->>SMTP: mailSender.send(MimeMessage)
        EmailSvc->>DB: [REQUIRES_NEW] updateEmailStatus(orderId, SENT)
    else mailEnabled == false hoặc SMTP lỗi
        EmailSvc->>DB: [REQUIRES_NEW] updateEmailStatus(orderId, FAILED)
    end
```

---

## 3. Thiết kế Logic & Mẫu Email theo từng Trạng thái

### 3.1. Bảng Tiêu đề & Thông điệp theo Trạng thái Đích (`toStatus`)

| `toStatus` | Tiêu đề Email (`Subject`) | Banner & Nội dung Trọng tâm |
| :--- | :--- | :--- |
| **`CONFIRMED`** | `[SmartPC] Đơn hàng #<orderCode> đã được xác nhận` | Banner xanh dương (`#EFF6FF`): Xác nhận đơn hợp lệ, kho SmartPC đang đóng gói linh kiện chuẩn chống sốc ESD. |
| **`SHIPPING`** | `[SmartPC] Đơn hàng #<orderCode> đang được giao đến bạn` | Banner tím indigo (`#EEF2FF`): Thông báo đã bàn giao vận chuyển; hiển thị nổi bật **Đơn vị vận chuyển** (`shipping_carrier`) và **Mã vận đơn** (`tracking_code`) nếu có. |
| **`DELIVERED`** | `[SmartPC] Giao hàng thành công đơn #<orderCode>` | Banner xanh lá (`#ECFDF5`): Xác nhận hoàn tất giao hàng, thông báo trạng thái thanh toán `Đã thanh toán` (với COD), nhắc chính sách bảo hành 36 tháng 1 đổi 1 và hotline `1900 8899`. |
| **`CANCELLED`** | `[SmartPC] Thông báo hủy đơn hàng #<orderCode>` | Banner đỏ nhạt (`#FEF2F2`): Thư xin lỗi khách hàng, hiển thị rõ **Lý do hủy đơn** (`reason`), hiển thị hộp xác nhận **Hoàn tiền** nếu `toPaymentStatus == REFUNDED` (`"Khoản thanh toán của bạn đang được xử lý hoàn trả về phương thức ban đầu trong 3–5 ngày làm việc"`), và thông báo hoàn điểm thưởng nếu `order.pointsEarned > 0`. |

### 3.2. Quy tắc An toàn & Null-Safety
1. Nếu `event == null || event.orderId() == null || event.toStatus() == null || event.toStatus() == OrderStatus.PENDING` $\rightarrow$ bỏ qua (no-op).
2. Nếu `recipientEmail` rỗng hoặc không tìm thấy `Order` trong DB $\rightarrow$ ghi log cảnh báo và kết thúc an toàn.
3. Toàn bộ nội dung người dùng/Admin nhập (`recipientName`, `shippingAddress`, `reason`, `shippingCarrier`, `trackingCode`, `productNameSnapshot`) phải đi qua `HtmlUtils.htmlEscape(...)`.
4. **Bảo mật thông tin nội bộ:** Không bao giờ render `order.getAdminNote()` trong HTML email.
5. **Giữ nguyên tương thích `UC4`:** Không thay đổi chữ ký hay hành vi của `sendOrderConfirmationEmail(String)` và `buildOrderConfirmationHtml(...)`.

---

## 4. Đặc tả REST API

Sub-DD `7.8.3` không mở REST endpoint mới; kích hoạt nội bộ qua Spring `ApplicationEventPublisher` từ `OrderAdminWorkflowService` (`7.8.2`). Trạng thái gửi email mới nhất phản ánh tại trường `email_status` (`PENDING` | `SENT` | `FAILED`) của `AdminOrderSummaryDTO` và `AdminOrderDetailDTO`.

---

## 5. Delta DDL & Chỉ mục

Không phát sinh DDL mới; tái sử dụng cột `orders.email_status` từ `V13__cart_checkout_and_vouchers.sql`.

---

## 6. Kịch bản Kiểm thử (`OrderStatusEmailServiceTest`)

| Mã Test Case | Phạm vi | Đầu vào / Thao tác | Kết quả kỳ vọng |
| :--- | :--- | :--- | :--- |
| `TC-UC7-17` | Email `CONFIRMED` | `sendOrderStatusChangedEmail` với `toStatus = CONFIRMED` | Gửi `MimeMessage` tới `recipientEmail`, tiêu đề chứa `#orderCode` & `"đã được xác nhận"`, cập nhật `email_status = SENT` |
| `TC-UC7-18` | Email `SHIPPING` kèm mã vận đơn | `toStatus = SHIPPING`, `shippingCarrier = "GHN"`, `trackingCode = "GHN12345"` | HTML chứa rõ `"GHN"` và `"GHN12345"`, cập nhật `email_status = SENT` |
| `TC-UC7-19` | Email `DELIVERED` | `toStatus = DELIVERED`, `toPaymentStatus = PAID` | Tiêu đề `"Giao hàng thành công"`, HTML hiển thị cảm ơn + bảo hành 36T, cập nhật `email_status = SENT` |
| `TC-UC7-20` | Email `CANCELLED` kèm hoàn tiền & chống XSS + ẩn `admin_note` | `toStatus = CANCELLED`, `toPaymentStatus = REFUNDED`, `reason = "<script>alert(1)</script> Hết hàng"`, `admin_note = "INTERNAL_SECRET"` | HTML escape `&lt;script&gt;`, hiển thị khối hoàn tiền, tuyệt đối **không** chứa `"INTERNAL_SECRET"` |
| `TC-UC7-21` | Cô lập lỗi SMTP | `mailSender.send(...)` ném `MailSendException` | Không ném ngoại lệ ra ngoài, gọi `updateEmailStatus(orderId, FAILED)` trong giao dịch độc lập |
