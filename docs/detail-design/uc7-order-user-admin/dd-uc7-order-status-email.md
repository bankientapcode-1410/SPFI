# SUB-DD `7.8.3`: Gửi Email Thông báo Trạng thái Đơn hàng (`@Async AFTER_COMMIT`)

> **Agent Context Card (Đọc nhanh phạm vi trước khi code)**
> * **Parent DD:** [dd-uc7-order-user-admin.md](../dd-uc7-order-user-admin.md) *(đọc Mục 2 Shared Contracts: `OrderStatusChangedEvent`, `EmailDeliveryStatus`)*
> * **WBS:** `7.8.3` — Tích hợp gửi Email thông báo tự động tới khách hàng khi Admin cập nhật trạng thái đơn hàng (`CONFIRMED`, `SHIPPING`, `DELIVERED`, `CANCELLED`)
> * **Owned Files:** `backend/src/main/java/com/smartpc/modules/order/service/OrderEmailService.java`, `backend/src/main/java/com/smartpc/modules/order/event/OrderEmailEventListener.java`
> * **Shared / Read-only Dependencies:** `OrderStatusChangedEvent`, `Order`, `OrderRepository`, `AsyncConfig` (`orderMailExecutor`), `JavaMailSender` (`Wave 0` & `UC4`), `SmartPcEmailTemplate` ([DD-EMAIL-HTML-TEMPLATE](../dd-email-html-template-standard.md))
> * **Test Target:** `OrderStatusEmailServiceTest.java` (`TC-UC7-17` $\rightarrow$ `TC-UC7-21`)
> * **DD Check:** PASS (2026-12-26) — đã đối chiếu: Master DD, `dd-uc4`, `dd-email-html-template-standard`, code

---

## 1. Mục tiêu & Phạm vi (`WBS 7.8.3`)

Mở rộng hạ tầng gửi email bất đồng bộ có sẵn từ `UC4` (`OrderEmailService` & `OrderEmailEventListener` chạy trên `orderMailExecutor`) để tự động thông báo khách hàng ở mọi mốc vòng đời đơn hàng do Quản trị viên xử lý trong `UC7`:
1. **Đảm bảo tính Nhất quán (Transactional Outbox-like `AFTER_COMMIT`):** Chỉ kích hoạt gửi email sau khi giao dịch cập nhật trạng thái đơn hàng đã commit thành công vào MySQL; nếu giao dịch rollback (lỗi FSM, lỗi khóa kho), tuyệt đối không gửi email sai.
2. **Cô lập Lỗi SMTP (Fault Isolation):** Mọi ngoại lệ từ `JavaMailSender` hoặc khi `smartpc.mail.enabled = false` chỉ ghi log cảnh báo và cập nhật `orders.email_status = FAILED` trong một giao dịch `REQUIRES_NEW` tách biệt — không làm ảnh hưởng phản hồi HTTP của Admin.
3. **Nội dung HTML Rõ ràng & An toàn XSS (`AGENTS.md` §9):** Dựng bằng `SmartPcEmailTemplate` (`renderDocument`, `greeting`, `calloutText`, `detailBox`), các helper này tự escape toàn bộ dữ liệu động (`recipient_name`, `order_code`, `shipping_carrier`, `tracking_code`, `cancel_reason`, địa chỉ); tuyệt đối **không** đưa `admin_note` (ghi chú nội bộ) vào email gửi khách hàng.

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
    EmailSvc->>DB: findById(event.orderId)
    EmailSvc->>EmailSvc: buildOrderStatusChangedSubject & HTML (SmartPcEmailTemplate, không kèm admin_note)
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

Khung chung: `renderDocument(<ngữ cảnh header>, greeting + callout + detailBox, null, DEFAULT_MAX_WIDTH)`. Email không có bảng sản phẩm nên dùng độ rộng `520px`.

| `toStatus` | Tiêu đề Email (`Subject`) | Callout & Nội dung Trọng tâm |
| :--- | :--- | :--- |
| **`CONFIRMED`** | `[SmartPC] Đơn hàng #<orderCode> đã được xác nhận` | `INFO`: Đơn đã được xác nhận, SmartPC đang đóng gói linh kiện. |
| **`SHIPPING`** | `[SmartPC] Đơn hàng #<orderCode> đang được giao đến bạn` | `INFO`: Đơn đã được bàn giao cho đơn vị vận chuyển; `detailBox` có **Đơn vị vận chuyển** (`shipping_carrier`) và **Mã vận đơn** (`tracking_code`) nếu có. Đơn `COD` còn `UNPAID` thì nhắc số tiền cần thanh toán khi nhận hàng; đơn trả góp cũng `UNPAID` nhưng không thu tiền mặt nên không nhắc. |
| **`DELIVERED`** | `[SmartPC] Giao hàng thành công đơn #<orderCode>` | `SUCCESS`: Cảm ơn khách, đơn đã giao thành công, nhắc bảo hành 36 tháng 1 đổi 1 (hotline có sẵn ở chân trang). |
| **`CANCELLED`** | `[SmartPC] Thông báo hủy đơn hàng #<orderCode>` | `DANGER`: Xin lỗi khách hàng và báo đơn đã hủy; `detailBox` có **Lý do hủy** (`reason`). Nếu `fromPaymentStatus == PAID`, `toPaymentStatus == REFUNDED` và `total_amount > 0` (đơn 0đ không có tiền để hoàn) thì thêm callout `INFO` **Hoàn tiền**: `"SmartPC đang gửi yêu cầu hoàn <total_amount>đ về phương thức thanh toán ban đầu. Ngân hàng thường cần 3–5 ngày làm việc để xử lý."`. Nếu đơn đã cộng điểm (`pointsAwardedAt != null && pointsEarned > 0`) thì báo số điểm đã trừ lại. |

`detailBox` ở mọi email gồm: `Mã đơn hàng`, `Địa chỉ giao hàng`, `Tổng thanh toán`, `Thanh toán` (`Đã thanh toán` / `Chưa thanh toán` / `Hoàn tiền`), cộng các dòng riêng ở bảng trên. Dòng rỗng tự ẩn. Trạng thái, thanh toán, lý do và vận đơn lấy từ `event` (đúng thời điểm chuyển trạng thái); địa chỉ, số tiền và điểm lấy từ `Order`.

### 3.2. Quy tắc An toàn & Null-Safety
1. Nếu `event == null || event.orderId() == null || event.toStatus() == null || event.toStatus() == OrderStatus.PENDING` $\rightarrow$ bỏ qua (no-op).
2. Nếu `recipientEmail` rỗng hoặc không tìm thấy `Order` trong DB $\rightarrow$ ghi log cảnh báo và kết thúc an toàn.
3. Toàn bộ nội dung người dùng/Admin nhập (`recipientName`, `shippingAddress`, `reason`, `shippingCarrier`, `trackingCode`) phải đi qua helper có escape của `SmartPcEmailTemplate` (`greeting`, `calloutText`, `DetailRow.text`, `DetailRow.multiline`); không nối chuỗi thô vào `calloutHtml` hay thân email.
4. **Bảo mật thông tin nội bộ:** Không bao giờ render `order.getAdminNote()` trong HTML email.
5. **Giữ nguyên tương thích `UC4`:** Không thay đổi chữ ký hay hành vi của `sendOrderConfirmationEmail(String)` và `buildOrderConfirmationHtml(...)`.
6. `orders.email_status` là trạng thái của email **gần nhất** (xác nhận đơn hoặc đổi trạng thái). `OrderAdminWorkflowService` đặt lại `PENDING` trước khi phát event, nên email bị hàng đợi bỏ qua không còn hiện `SENT` của lần trước.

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
| `TC-UC7-18` | Email `SHIPPING` kèm mã vận đơn | `toStatus = SHIPPING`, `shippingCarrier = "GHN"`, `trackingCode = "GHN12345"` | HTML chứa rõ `"GHN"` và `"GHN12345"`; chỉ đơn `COD` chưa thanh toán mới có câu nhắc số tiền; cập nhật `email_status = SENT` |
| `TC-UC7-19` | Email `DELIVERED` | `toStatus = DELIVERED`, `toPaymentStatus = PAID` | Tiêu đề `"Giao hàng thành công"`, HTML hiển thị cảm ơn + bảo hành 36 tháng, cập nhật `email_status = SENT` |
| `TC-UC7-20` | Email `CANCELLED` kèm hoàn tiền & chống XSS + ẩn `admin_note` | `toStatus = CANCELLED`, `toPaymentStatus = REFUNDED`, `reason = "<script>alert(1)</script> Hết hàng"`, `admin_note = "INTERNAL_SECRET"` | HTML escape `&lt;script&gt;`, hiển thị khối hoàn tiền đúng số tiền, có `Đội ngũ SmartPC` và `1900 8899`, tuyệt đối **không** chứa `"INTERNAL_SECRET"` |
| `TC-UC7-21` | Cô lập lỗi SMTP & sự kiện không hợp lệ | (a) `mailSender.send(...)` ném `MailSendException`; (b) `mailEnabled = false`; (c) `toStatus = PENDING` hoặc `null` | (a), (b) không ném ngoại lệ ra ngoài, gọi `updateEmailStatus(orderId, FAILED)` trong giao dịch độc lập; (c) không gửi gì |
