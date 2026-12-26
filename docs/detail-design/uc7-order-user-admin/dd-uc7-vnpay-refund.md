# SUB-DD `7.8.6`: Hoàn tiền qua API VNPAY khi Hủy đơn

> **Agent Context Card (Đọc nhanh phạm vi trước khi code)**
> * **Parent DD:** [dd-uc7-order-user-admin.md](../dd-uc7-order-user-admin.md) *(đọc Mục 2 Shared Contracts; FSM §2.3)*
> * **WBS:** `7.8.6` — Gửi yêu cầu hoàn tiền toàn phần tới VNPAY khi Admin hủy đơn đã thanh toán; theo dõi, gửi lại và ghi nhận hoàn tiền thủ công
> * **Owned Files:** `V21__payment_refunds.sql`; `payment/entity/PaymentRefund.java`, `payment/model/RefundStatus.java`, `payment/repository/PaymentRefundRepository.java`, `payment/event/{RefundRequestedEvent,RefundRequestedListener}.java`, `payment/service/{VNPayRefundClient,PaymentRefundService,RefundRecoveryJob}.java`, `payment/controller/PaymentRefundAdminController.java`, `payment/dto/request/{RetryRefundRequest,ManualRefundRequest}.java`, `payment/dto/response/PaymentRefundDTO.java`; mở rộng `ErrorCode.java` *(3 mã `REFUND_*`)*, `PaymentTransaction.java`, `VNPayCryptoUtil.java` *(thêm hàm băm UTF-8)*, `VNPayPaymentService.java` *(chỉ lưu `vnp_create_date`)*, `VNPayProperties.java`, `AsyncConfig.java`, `application.yml`, `docker-compose.yml`, `.env.example`; `OrderCancellationService.java` *(chỉ thêm bước tạo yêu cầu hoàn tiền, sau `7.8.2`)*; các trường và bộ lọc `refund*` (§4) trong `OrderAdminQueryService`, `OrderAdminMapper`, `OrderAdminSpecifications`, `OrderAdminController`, `AdminOrderFilterCriteria`, `AdminOrder{Summary,Detail,Stats}DTO`, `AdminPaymentTransactionDTO`, `adminOrder.types.ts`
> * **Shared / Read-only Dependencies:** `Order`, `OrderRepository.findByIdForUpdate`, `PaymentTransactionRepository`, `OrderStatusHistoryRepository`, `OrderActor`
> * **Test Target:** `VNPayRefundClientTest` (`TC-UC7-40`, `41`), `PaymentRefundServiceTest` (`TC-UC7-42` $\rightarrow$ `46`), `PaymentRefundAdminControllerTest` (`TC-UC7-47`), `VNPayPaymentServiceTest` (`TC-UC7-48`), `OrderCancelConcurrencyIT` (`TC-UC7-49`, `50`, cần Docker)
> * **DD Check:** PASS (2026-12-27) — đã đối chiếu: Master DD, `dd-uc4`, `V13`, code `payment` / `order`, thư viện `vnpay` 2.5.2; có người kiểm tra độc lập. Chưa đối chiếu được tài liệu chính thức của VNPAY

---

## 1. Mục tiêu & Phạm vi (`WBS 7.8.6`)

1. Admin hủy đơn đã trả tiền qua VNPAY thì hệ thống tự gửi yêu cầu **hoàn toàn bộ** số tiền của giao dịch đó tới VNPAY.
2. Không bao giờ gửi 2 yêu cầu hoàn tiền cho cùng một giao dịch khi chưa biết chắc lần trước đã thất bại hay chưa.
3. VNPAY lỗi hoặc từ chối thì đơn vẫn hủy xong; khoản hoàn tiền nằm trong danh sách cần xử lý để Admin gửi lại, hoặc hoàn trên trang VNPAY rồi ghi nhận.
4. Admin hoàn được khoản tiền thu thừa: tiền về sau khi đơn đã hủy, hoặc khách trả 2 lần.

**Ngoài phạm vi:** hoàn một phần; tự động hoàn khoản thu thừa (Admin phải bấm); theo dõi tiền đã về tài khoản khách hay chưa (API chỉ cho biết VNPAY đã nhận yêu cầu, Admin đối soát trên trang VNPAY); hoàn tiền cho đơn không qua VNPAY; khoản tiền về trễ mà VNPAY không bao giờ gọi IPN (hệ thống không có giao dịch `SUCCESS` để hoàn, khách được hướng dẫn liên hệ hỗ trợ như `UC4`).

> **Nguồn đặc tả API:** máy phát triển không kết nối được trang tài liệu VNPAY ngày 2026-12-27, nên định dạng dưới đây lấy từ mã nguồn thư viện [`vnpay`](https://vnpay.js.org/en/refund) `2.5.2` (npm). VNPAY **hạn chế** hàm hoàn tiền ở môi trường thử, phải liên hệ VNPAY để mở. Trước khi dùng tiền thật bắt buộc hoàn thử 1 giao dịch với tài khoản VNPAY của dự án.

---

## 2. Sơ đồ Lớp & Tuần tự Cục bộ

### 2.1. Class Diagram
```mermaid
classDiagram
    class OrderCancellationService {
        +cancelLockedOrder(Order, String reason, OrderActor) void
    }
    class PaymentRefundService {
        +createForCancelledOrder(String orderId, OrderActor actor) void
        +requestRefund(String orderId, String transactionId, boolean acknowledgeUnknown, OrderActor admin) void
        +markManual(String orderId, String transactionId, String reference, OrderActor admin) void
        +send(String refundId) void
    }
    class VNPayRefundClient {
        +refund(RefundCommand command) RefundResult
    }
    class RefundRequestedListener {
        +onRefundRequested(RefundRequestedEvent) void
    }
    class RefundRecoveryJob {
        +recover() void
    }
    class PaymentRefundAdminController {
        +requestRefund(...) ApiResponse~AdminOrderDetailDTO~
        +markManual(...) ApiResponse~AdminOrderDetailDTO~
    }
    OrderCancellationService --> PaymentRefundService : đơn vừa hủy đã PAID
    PaymentRefundAdminController --> PaymentRefundService
    PaymentRefundService ..> RefundRequestedListener : RefundRequestedEvent (AFTER_COMMIT)
    RefundRequestedListener --> PaymentRefundService : send() trên refundExecutor
    RefundRecoveryJob --> PaymentRefundService
    PaymentRefundService --> VNPayRefundClient
```

### 2.2. Sequence Diagram: Hủy đơn đã thanh toán & Gửi hoàn tiền
```mermaid
sequenceDiagram
    autonumber
    participant Can as OrderCancellationService
    participant Ref as PaymentRefundService
    participant DB as MySQL (payment_refunds)
    participant Exec as refundExecutor
    participant VNP as VNPAY API

    Can->>Ref: createForCancelledOrder(orderId, actor) (cùng transaction hủy đơn, sau hoàn điểm, trước khi ghi history)
    Ref->>DB: INSERT payment_refunds (PENDING) cho giao dịch SUCCESS của đơn
    Ref-->>Exec: RefundRequestedEvent (chỉ chạy sau khi commit)
    Exec->>DB: [TX 1] khóa dòng, PENDING -> SENDING, ghi request_id mới
    Exec->>VNP: POST refund (ngoài transaction, không giữ khóa DB)
    alt VNPAY nhận yêu cầu
        Exec->>DB: [TX 2] SENDING -> ACCEPTED
    else VNPAY từ chối rõ ràng hoặc chưa kết nối được
        Exec->>DB: [TX 2] SENDING -> FAILED
    else Hết giờ chờ, phản hồi lạ, sai chữ ký
        Exec->>DB: [TX 2] SENDING -> UNKNOWN
    end
```

---

## 3. Thiết kế Logic & Quy tắc Nội bộ

### 3.1. Trạng thái khoản hoàn tiền (`RefundStatus`)

| Trạng thái | Ý nghĩa | Chuyển tiếp |
| :--- | :--- | :--- |
| `PENDING` | Đã ghi nhận, chưa gửi | `SENDING` |
| `SENDING` | Đang gọi VNPAY | `ACCEPTED`, `FAILED`, `UNKNOWN` |
| `ACCEPTED` | VNPAY đã nhận yêu cầu (chưa chắc tiền đã về khách) | `MANUAL` (VNPAY từ chối sau khi đã nhận, Admin tự hoàn) |
| `FAILED` | Chắc chắn chưa hoàn: VNPAY từ chối, chưa cấu hình, hoặc chưa kết nối được | `PENDING` (Admin gửi lại), `MANUAL` |
| `UNKNOWN` | Không rõ VNPAY đã nhận hay chưa | `PENDING` (Admin xác nhận rồi gửi lại), `MANUAL` |
| `MANUAL` | Admin đã hoàn trên trang quản trị VNPAY | *(kết thúc)* |

`orders.payment_status` chuyển `REFUNDED` ngay khi hủy (Master §2.3); tiến độ thật của khoản hoàn nằm ở `payment_refunds.status`. `request_id` mới, `attempt_count + 1` và `last_attempt_at` ghi ở TX 1 của `send()`; `completed_at` ghi khi thành `ACCEPTED` hoặc `MANUAL`. Gửi lại và hoàn thủ công cập nhật `requested_by_*` theo Admin vừa bấm.

### 3.2. Chống hoàn tiền 2 lần
1. `payment_refunds.transaction_id` là `UNIQUE`: mỗi giao dịch chỉ có đúng một khoản hoàn, gửi lại là cập nhật chính dòng đó.
2. `send()` chỉ gửi khi khóa được dòng và dòng đang `PENDING`. TX 2 chỉ ghi kết quả khi dòng vẫn `SENDING` với đúng `request_id` đã gửi. TX 1 và TX 2 dùng `TransactionTemplate` `REQUIRES_NEW`; không giữ transaction nào khi gọi HTTP.
3. **Không** tự gửi lại `FAILED` hay `UNKNOWN`. Gửi lại `UNKNOWN` cần `acknowledge_unknown = true`, thiếu thì `409 REFUND_CONFIRMATION_REQUIRED`.
4. Số tiền luôn lấy từ `payment_transactions.amount`; API không nhận số tiền từ client.
5. `createForCancelledOrder` chỉ chạy khi đơn đang `PAID` trước lúc hủy, và tạo khoản hoàn cho **mọi** giao dịch `SUCCESS` của đơn chưa có dòng hoàn tiền (khách trả 2 lần thì hoàn cả 2). Đơn 0đ không có giao dịch nên không tạo gì. Đơn qua VNPAY có tổng tiền lớn hơn 0 mà không tìm thấy giao dịch `SUCCESS` là dữ liệu sai: ghi log `ERROR`, vẫn hủy đơn.

### 3.3. Giao dịch được phép hoàn (`refundable`)
**"Chưa có khoản hoàn"** nghĩa là giao dịch chưa có dòng nào trong `payment_refunds`, bất kể trạng thái dòng đó. Khoản hoàn `FAILED` vẫn tính là **đã có**; nếu không, đơn đang giao có 2 giao dịch sẽ hoàn được cả 2.

Giao dịch phải thuộc đúng `orderId`, có `status = SUCCESS`, và khớp một trong các dòng:

| Tình huống | Được hoàn |
| :--- | :---: |
| Đã có khoản hoàn `FAILED` / `UNKNOWN` | Có (gửi lại) |
| Đã có khoản hoàn `PENDING` / `SENDING` / `ACCEPTED` / `MANUAL` | Không, `409 REFUND_ALREADY_PROCESSED` |
| Chưa có khoản hoàn, đơn `CANCELLED` | Có |
| Chưa có khoản hoàn, đơn chưa hủy, đơn có từ 2 giao dịch `SUCCESS` chưa có khoản hoàn | Có (luôn giữ lại 1 giao dịch để thanh toán cho đơn) |
| Còn lại | Không, `409 REFUND_NOT_ALLOWED` |

`requestRefund` và `markManual` chạy `READ_COMMITTED`, câu lệnh đầu tiên là khóa đơn (`findByIdForUpdate`), rồi đọc dòng hoàn bằng `FOR UPDATE`, nên 2 Admin bấm cùng lúc chỉ 1 người thành công. `markManual` áp dụng cho `FAILED`, `UNKNOWN`, `ACCEPTED`, và cho giao dịch chưa có khoản hoàn mà được phép hoàn (Admin đã tự hoàn từ trước, khỏi phải gọi API); trường hợp khác trả `409` như bảng trên. Mỗi lần gửi lại, hoàn khoản thu thừa hoặc ghi nhận thủ công đều thêm 1 dòng `order_status_history` (`from_status = to_status` = trạng thái hiện tại, `from/to_payment_status` rỗng, `reason` nêu việc đã làm).

**Khoản cần xử lý (`refund_attention`):** đơn có khoản hoàn `FAILED` / `UNKNOWN`, hoặc có giao dịch được phép hoàn mà chưa có khoản hoàn. Tính bằng 1 truy vấn dùng chung cho bộ lọc, số đếm và cờ trên từng đơn (`PaymentRefundRepository.findOrderIdsNeedingAttention()`).

### 3.4. Gọi API VNPAY (`VNPayRefundClient`)
* **Địa chỉ:** `smartpc.vnpay.api-url` (`VNPAY_API_URL`); để trống thì **chỉ** khi máy chủ của `pay-url` bắt đầu bằng `sandbox.` mới suy ra `https://<máy chủ đó>/merchant_webapi/api/transaction`. Ở môi trường thật VNPAY có thể dùng máy chủ hoàn tiền khác máy chủ thanh toán, nên thiếu `VNPAY_API_URL` thì coi như chưa cấu hình. Địa chỉ phải là `https`, trừ `localhost` / `127.0.0.1` để kiểm thử.
* `POST`, `Content-Type: application/json`, Java `HttpClient`, kết nối tối đa 5 giây, không theo chuyển hướng. Giới hạn 30 giây tính cho **cả** lần gọi bằng `sendAsync(...).get(30s)` rồi `cancel` (như `LlmClient`), vì `HttpRequest.timeout` không tính lúc đọc nội dung phản hồi.
* **Tham số và thứ tự ký** (`HMAC-SHA512`, nối bằng `|`, khóa là `hash-secret`):

  | # | Tham số | Giá trị |
  | :---: | :--- | :--- |
  | 1 | `vnp_RequestId` | 32 ký tự hex ngẫu nhiên, mới cho mỗi lần gửi |
  | 2 | `vnp_Version` | `2.1.0` |
  | 3 | `vnp_Command` | `refund` |
  | 4 | `vnp_TmnCode` | cấu hình |
  | 5 | `vnp_TransactionType` | `02` (hoàn toàn phần) |
  | 6 | `vnp_TxnRef` | `payment_transactions.vnp_txn_ref` |
  | 7 | `vnp_Amount` | `amount * 100` |
  | 8 | `vnp_TransactionNo` | `vnp_transaction_no`; thiếu thì `0` |
  | 9 | `vnp_TransactionDate` | `vnp_create_date` đã gửi lúc thanh toán |
  | 10 | `vnp_CreateBy` | `requested_by_user_id`, rỗng thì `system` (không gửi tên hay email ra ngoài) |
  | 11 | `vnp_CreateDate` | giờ Việt Nam `yyyyMMddHHmmss` |
  | 12 | `vnp_IpAddr` | `smartpc.vnpay.server-ip` (`VNPAY_SERVER_IP`), mặc định `127.0.0.1` |
  | 13 | `vnp_OrderInfo` | `Hoan tien don hang <order_code>` (ASCII) |

* **Thứ tự kiểm tra chữ ký phản hồi:** `vnp_ResponseId | vnp_Command | vnp_ResponseCode | vnp_Message | vnp_TmnCode | vnp_TxnRef | vnp_Amount | vnp_BankCode | vnp_PayDate | vnp_TransactionNo | vnp_TransactionType | vnp_TransactionStatus | vnp_OrderInfo`, trường thiếu là chuỗi rỗng, so sánh bằng `MessageDigest.isEqual`. Băm theo `UTF-8` vì `vnp_Message` có thể có dấu (`VNPayCryptoUtil.hmacSha512` băm `US_ASCII`, nên thêm hàm riêng). `vnp_Amount` băm đúng giá trị gốc VNPAY trả về; thư viện nguồn lại chia 100 trước khi băm, nên phải kiểm tra điểm này ở lần hoàn thử thật.
* **Đổi phản hồi thành kết quả** (xét lần lượt):

  | Điều kiện | Kết quả | Câu hiện cho Admin |
  | :--- | :--- | :--- |
  | Thiếu `tmn-code` / `hash-secret` / địa chỉ API hợp lệ (không gọi API) | `FAILED` | `Chưa cấu hình hoàn tiền qua VNPAY` |
  | Không kết nối được (`ConnectException`, `HttpConnectTimeoutException`, `UnknownHostException`) | `FAILED` | `Không kết nối được tới VNPAY` |
  | **Mọi** ngoại lệ khác (hết giờ chờ, đứt kết nối, lỗi SSL, luồng bị ngắt khi ứng dụng tắt), HTTP khác 200, không đọc được JSON | `UNKNOWN` | `Không nhận được kết quả từ VNPAY` |
  | `vnp_ResponseCode` là `02`, `03`, `91`, `95`, `97` | `FAILED` | theo mã, VD `91`: `VNPAY không tìm thấy giao dịch cần hoàn` |
  | Sai chữ ký, hoặc `vnp_TxnRef` / `vnp_Amount` khác giao dịch đã gửi | `UNKNOWN` | `Phản hồi từ VNPAY không xác thực được` |
  | `94` | `UNKNOWN` | `VNPAY báo giao dịch này đã có yêu cầu hoàn tiền trước đó` |
  | `00` và `vnp_TransactionStatus` là `00`, `05`, `06` | `ACCEPTED` | `VNPAY đã nhận yêu cầu hoàn tiền` |
  | `00` và `vnp_TransactionStatus` là `02`, `09` | `FAILED` | `VNPAY từ chối hoàn tiền` |
  | Còn lại (gồm `99`) | `UNKNOWN` | `VNPAY trả về lỗi chưa xác định (mã <code>)` |

* `94` không được coi là thành công: yêu cầu trước đó có thể đã bị từ chối, hoặc chỉ hoàn một phần. Admin kiểm tra trên trang VNPAY rồi bấm `Đã hoàn thủ công`.
* `RefundCommand` và `RefundResult` là record lồng trong `VNPayRefundClient`. `RefundRequestedEvent` chỉ có `refundId`.
* Log chỉ ghi `refund_id`, `vnp_txn_ref`, mã phản hồi; không ghi chữ ký, khóa hay toàn bộ phản hồi.

### 3.5. Lưu `vnp_create_date`
VNPAY đối chiếu `vnp_TransactionDate` với `vnp_CreateDate` lúc thanh toán, mà hệ thống chưa lưu giá trị này. `VNPayPaymentService.initiatePaymentForOrder` lưu thêm vào `payment_transactions.vnp_create_date`. Giao dịch có trước `V21` dùng `created_at` đổi từ `ZoneId.systemDefault()` sang giờ Việt Nam; giá trị này có thể lệch 1 giây và bị VNPAY báo `91`, khi đó Admin hoàn thủ công.

### 3.6. Khôi phục khi ứng dụng dừng giữa chừng (`RefundRecoveryJob`)
Chạy mỗi 60 giây (`smartpc.vnpay.refund-recovery-ms`; tắt bằng `smartpc.vnpay.refund-recovery-enabled=false`, `VNPAY_REFUND_RECOVERY_ENABLED`):
* `PENDING` quá 2 phút: chắc chắn chưa gửi nên đưa vào `refundExecutor` để `send()`, tối đa 20 dòng mỗi lần quét. Không gọi HTTP ngay trên luồng lịch, vì luồng đó dùng chung với việc hủy đơn quá hạn.
* `SENDING` quá 5 phút: chuyển `UNKNOWN`, **không** gửi lại. Dùng `UPDATE ... WHERE status = 'SENDING' AND last_attempt_at < :mốc` để không đè lên kết quả vừa ghi.
* Các mốc thời gian đều tính bằng `LocalDateTime.now()` của ứng dụng, không trộn với giờ của DB.

`refundExecutor`: 1–2 luồng, hàng đợi 100, `DiscardPolicy`; việc bị bỏ qua vẫn `PENDING` nên được khôi phục.

---

## 4. Đặc tả REST API (`ROLE_ADMIN`)

| Method | Endpoint | Body | Kết quả |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/admin/orders/{orderId}/payment-transactions/{transactionId}/refund` | `{ "acknowledge_unknown": false }` (có thể bỏ trống) | `200` `AdminOrderDetailDTO`, khoản hoàn ở trạng thái `PENDING` |
| `POST` | `/api/v1/admin/orders/{orderId}/payment-transactions/{transactionId}/refund/manual` | `{ "reference": "Mã GD hoàn 14226112" }` (bắt buộc, 3–100 ký tự sau khi trim, lỗi `Vui lòng nhập mã giao dịch hoàn tiền (từ 3 đến 100 ký tự)`) | `200` `AdminOrderDetailDTO`, khoản hoàn `MANUAL` |

* Lỗi: `404 ORDER_NOT_FOUND`, `404 PAYMENT_TRANSACTION_NOT_FOUND` (gồm cả giao dịch của đơn khác), `409 REFUND_NOT_ALLOWED`, `409 REFUND_ALREADY_PROCESSED`, `409 REFUND_CONFIRMATION_REQUIRED`, `400 VALIDATION_ERROR`.
* **`AdminPaymentTransactionDTO` thêm:** `refundable` (boolean) và `refund` (`null` nếu chưa có) gồm `status`, `amount`, `attempt_count`, `message`, `manual_reference`, `requested_by_name`, `last_attempt_at`, `completed_at`.
* **`AdminOrderSummaryDTO`, `AdminOrderDetailDTO` thêm** `refund_attention`; **`AdminOrderStatsDTO` thêm** `refund_attention_count`; **`GET /admin/orders` thêm** tham số `refund_attention=true`.

---

## 5. Delta DDL & Chỉ mục (`V21__payment_refunds.sql`)

```sql
ALTER TABLE payment_transactions
    ADD COLUMN vnp_create_date VARCHAR(14) NULL AFTER vnp_txn_ref;

CREATE INDEX idx_payment_tx_status_order ON payment_transactions (status, order_id);

CREATE TABLE payment_refunds (
    refund_id VARCHAR(36) PRIMARY KEY DEFAULT (UUID()),
    transaction_id VARCHAR(36) NOT NULL,
    order_id VARCHAR(36) NOT NULL,
    amount BIGINT NOT NULL CHECK (amount > 0),
    status ENUM('PENDING', 'SENDING', 'ACCEPTED', 'FAILED', 'UNKNOWN', 'MANUAL') NOT NULL DEFAULT 'PENDING',
    request_id VARCHAR(32) NULL,
    attempt_count INT NOT NULL DEFAULT 0,
    vnp_response_code VARCHAR(16) NULL,
    vnp_transaction_status VARCHAR(16) NULL,
    vnp_refund_transaction_no VARCHAR(64) NULL,
    message VARCHAR(255) NULL,
    manual_reference VARCHAR(100) NULL,
    requested_by_user_id VARCHAR(36) NULL,
    requested_by_name VARCHAR(255) NOT NULL,
    last_attempt_at TIMESTAMP NULL,
    completed_at TIMESTAMP NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT uq_payment_refund_tx UNIQUE (transaction_id),
    CONSTRAINT fk_payment_refund_tx FOREIGN KEY (transaction_id) REFERENCES payment_transactions (transaction_id) ON DELETE RESTRICT,
    CONSTRAINT fk_payment_refund_order FOREIGN KEY (order_id) REFERENCES orders (order_id) ON DELETE RESTRICT,
    CONSTRAINT fk_payment_refund_user FOREIGN KEY (requested_by_user_id) REFERENCES users (user_id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX idx_payment_refund_status_updated ON payment_refunds (status, updated_at);
CREATE INDEX idx_payment_refund_order ON payment_refunds (order_id);
```

`ON DELETE RESTRICT`: không cho xóa đơn hay giao dịch đã có khoản hoàn tiền.

---

## 6. Kịch bản Kiểm thử

`VNPayRefundClientTest` chạy với máy chủ HTTP giả lập trong test, tự tính lại chữ ký của yêu cầu.

| Mã Test Case | Phạm vi | Đầu vào / Thao tác | Kết quả kỳ vọng |
| :--- | :--- | :--- | :--- |
| `TC-UC7-40` | Định dạng & chữ ký yêu cầu | Gửi hoàn giao dịch 15.480.000đ | Đủ 13 tham số, `vnp_Amount = 1548000000`, chữ ký đúng thứ tự §3.4; `api-url` trống thì suy ra được từ máy chủ thử, còn máy chủ thật thì báo chưa cấu hình và không gọi mạng |
| `TC-UC7-41` | Đổi phản hồi thành kết quả | Mọi dòng của bảng §3.4, gồm: `94`, sai chữ ký, `vnp_TxnRef` lạ, số tiền lệch, `vnp_Message` có dấu, HTTP 500, không phải JSON, hết giờ chờ, luồng bị ngắt, cổng đóng, thiếu cấu hình | Đúng `RefundStatus` từng dòng; thiếu cấu hình thì không gọi mạng |
| `TC-UC7-42` | Tạo khoản hoàn khi hủy đơn | Hủy đơn `PAID` có 1 và có 2 giao dịch `SUCCESS`; đơn `UNPAID`; đơn 0đ; đơn `PAID` không có giao dịch | Mỗi giao dịch có 1 khoản `PENDING` đúng số tiền và phát event; các đơn sau không tạo và vẫn hủy được |
| `TC-UC7-43` | Gửi đúng 1 lần | `send()` 2 lần cho cùng khoản; `send()` khi đang `ACCEPTED`; kết quả về trễ sau khi dòng đã bị chuyển `UNKNOWN` | VNPAY chỉ được gọi 1 lần; kết quả trễ không ghi đè |
| `TC-UC7-44` | Gửi lại | Từ `FAILED`; từ `UNKNOWN` thiếu xác nhận rồi có xác nhận; từ `ACCEPTED` | `PENDING` + 1 dòng lịch sử, lần `send()` sau dùng `request_id` mới; `409 REFUND_CONFIRMATION_REQUIRED` rồi thành công; `409 REFUND_ALREADY_PROCESSED` |
| `TC-UC7-45` | Khoản thu thừa & ghi nhận thủ công | Đơn `CANCELLED` có giao dịch `SUCCESS` chưa hoàn; đơn `CONFIRMED` có 2 và có 1 giao dịch `SUCCESS`; đơn `CONFIRMED` có giao dịch 1 hoàn `FAILED` rồi hoàn giao dịch 2; giao dịch của đơn khác; `markManual` từ `FAILED`, `ACCEPTED`, chưa có khoản hoàn, và từ `PENDING` | Được hoàn; được hoàn / `409 REFUND_NOT_ALLOWED`; `409 REFUND_NOT_ALLOWED`; `404`; 3 trường hợp đầu thành `MANUAL` kèm mã tham chiếu, `PENDING` trả `409` |
| `TC-UC7-46` | Khôi phục | `PENDING` quá 2 phút; `SENDING` quá 5 phút; dòng vừa thành `ACCEPTED` | Được đưa vào hàng gửi; chuyển `UNKNOWN`, không gọi VNPAY; không bị đè |
| `TC-UC7-47` | Phân quyền & dữ liệu xấu | 2 endpoint không token / token `USER`; `reference` 2 và 101 ký tự | `401` / `403`; `400 VALIDATION_ERROR` |
| `TC-UC7-48` | Lưu `vnp_create_date` | Khởi tạo thanh toán VNPAY; hoàn giao dịch cũ chưa có giá trị này | Giá trị lưu trùng `vnp_CreateDate` trong `payment_url`; giao dịch cũ dùng `created_at` theo giờ Việt Nam |
| `TC-UC7-49` | Đồng thời trên MySQL thật | 2 luồng cùng hủy 1 đơn `PAID`; 2 luồng cùng gửi lại khoản `FAILED` | Đúng 1 dòng `payment_refunds`; đúng 1 lần chuyển `PENDING` |
| `TC-UC7-50` | Danh sách cần xử lý trên MySQL thật | Đơn có khoản hoàn `FAILED`; đơn `CANCELLED` có giao dịch `SUCCESS` chưa hoàn; đơn `CONFIRMED` trả 2 lần; đơn `CONFIRMED` trả 1 lần; đơn đã `ACCEPTED` | Bộ lọc `refund_attention`, `refund_attention_count` và cờ trên từng đơn đều chỉ gồm 3 đơn đầu |
