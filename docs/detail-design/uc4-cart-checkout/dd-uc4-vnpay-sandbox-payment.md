# SUB-DD `7.7.6`: Tích hợp Cổng Thanh toán VNPAY Sandbox (QR Code & Thẻ ATM/Quốc tế)

> **Agent Context Card (Đọc nhanh phạm vi trước khi code)**
> * **Parent DD:** [dd-uc4-cart-checkout.md](../dd-uc4-cart-checkout.md) *(đọc Mục 2 Shared Contracts: `V13` bảng `payment_transactions` + cột mở rộng `orders`, `ErrorCode.PAYMENT_*`, `PaymentMethod`, `PaymentChannel`, `OrderCreatedEvent`, `CurrentUserResolver`)*
> * **WBS:** `7.7.6` — Tích hợp thực tế **VNPAY Sandbox API v2.1.0** (`vpcpay.html`) hỗ trợ cả **QR Code (`VNPAYQR`)** và **Thẻ ATM Nội địa (`VNBANK`) / Thẻ Quốc tế (`INTCARD`)**, xác thực chữ ký HMAC-SHA512 (IPN + ReturnURL), Thanh toán lại (`Retry`) và Job hoàn kho đơn quá hạn chưa thanh toán
> * **Owned Files:** `backend/.../payment/config/VNPayProperties.java`, `backend/.../payment/util/VNPayCryptoUtil.java`, `backend/.../payment/service/{VNPayPaymentService.java,VNPayResponseCodeMapper.java,UnpaidOrderExpirationScheduler.java}`, `backend/.../payment/controller/PaymentController.java`, `backend/.../payment/dto/request/RetryPaymentRequest.java`, `backend/.../payment/dto/response/{VNPayPaymentInitDTO.java,VNPayCallbackResultDTO.java,VNPayIpnResponseDTO.java}`, `frontend/src/services/paymentService.ts`, `frontend/src/features/checkout/pages/VNPayReturnPage.tsx`, `frontend/src/features/checkout/components/VNPaySandboxGuideCard.tsx`; riêng khối VNPAY chờ thanh toán của `OrderConfirmationPage.tsx` (chủ sở hữu `7.7.5`) được sửa theo §3.4
> * **Shared / Read-only Dependencies:** `Order`, `OrderDetail`, `PaymentTransaction`, `OrderRepository`, `PaymentTransactionRepository`, `ProductRepository.findAllActiveForUpdateOrderByIdAsc`, `VoucherRepository.releaseVoucherAtomically`, `OrderCreatedEvent`, `CurrentUserResolver`, `ErrorCode.PAYMENT_*`, `VNPayProperties` env bindings trong `application*.yml` & `docker-compose.yml` (`Wave 0`); `CheckoutStepper.tsx` (`Wave 0`)
> * **Test Target:** `VNPayCryptoUtilTest.java`, `VNPayPaymentServiceTest.java`, `UnpaidOrderExpirationSchedulerTest.java`, `PaymentControllerIpnTest.java`, `BulkQueryFlushTest.java`, `VNPayReturnPage.test.tsx`, `OrderConfirmationPage.test.tsx` (`TC-UC4-31` $\rightarrow$ `TC-UC4-44`)

---

## 1. Mục tiêu & Phạm vi (`WBS 7.7.6`)

Chức năng `7.7.6` kết nối trực tiếp luồng Checkout (`UC4`) với cổng thanh toán **VNPAY Sandbox (`https://sandbox.vnpaytest.vn/paymentv2/vpcpay.html`, API v2.1.0)** để có thể kiểm thử thực tế hai nhóm phương thức thanh toán trực tuyến:
1. **Thanh toán QR Code (`payment_method = TRANSFER` $\rightarrow$ `payment_channel = VNPAYQR` hoặc `ALL`):** Chuyển hướng sang cổng VNPAY Sandbox hiển thị màn hình **VNPAY-QR** (hoặc trang chọn phương thức tổng hợp VNPAY).
2. **Thanh toán bằng Thẻ (`payment_method = CARD` $\rightarrow$ `payment_channel = VNBANK` / `INTCARD` / `ALL`):** Chuyển hướng sang cổng VNPAY Sandbox cho **Thẻ ATM nội địa/Tài khoản ngân hàng (`VNBANK` — test bằng thẻ NCB Sandbox)** hoặc **Thẻ Quốc tế Visa/MasterCard/JCB (`INTCARD`)**.
3. **IPN là nguồn cập nhật đơn duy nhất, Return URL chỉ hiển thị (theo tài liệu tích hợp VNPAY):**
   * **Server-to-Server IPN (`GET /api/v1/payments/vnpay/ipn`):** Chuẩn VNPAY v2.1.0 trả JSON gốc `{"RspCode": "...", "Message": "..."}` (không bọc `ApiResponse`). Đây là nơi **duy nhất** chuyển đơn sang `PAID`. Trên Local Dev cần tunnel public HTTPS trỏ vào backend (`ngrok http 8080`).
   * **Browser ReturnURL Verification (`GET /api/v1/payments/vnpay/return`):** Frontend `/payments/vnpay/return` gửi nguyên vẹn query params từ VNPAY về Backend để kiểm tra chữ ký `HMAC-SHA512(vnp_HashSecret)`. Backend **không ghi DB** ở luồng này: trả kết quả theo `vnp_ResponseCode` kèm trạng thái đơn đang có trong DB, và cờ `awaiting_ipn=true` khi VNPAY đã báo thành công nhưng IPN chưa về.
   * **Lối thoát khi chạy localhost không có tunnel:** đặt `VNPAY_ALLOW_RETURN_CONFIRM=true` để Return URL được phép xác nhận `PAID`. Mặc định `false` ở **mọi** profile; không bật khi demo/triển khai thật.
4. **Thanh toán lại (`Retry`) & Tự động Hoàn kho Quá hạn (`Expiration Scheduler`):**
   * Mỗi lần thử thanh toán sinh một bản ghi `payment_transactions` mới với `vnp_TxnRef` duy nhất (VNPAY từ chối trùng `vnp_TxnRef` trong ngày), cho phép khách hủy/lỗi thẻ bấm **"Thanh toán lại qua VNPAY"** hoặc đổi kênh (`VNPAYQR` $\leftrightarrow$ `VNBANK` $\leftrightarrow$ `INTCARD`) trong khung 15 phút.
   * Scheduler chạy mỗi 60 giây tự động hủy các đơn VNPAY `PENDING + UNPAID` đã quá `payment_expires_at` + thời gian ân hạn chờ IPN (§3.3), **hoàn lại `products.stock_quantity`** (khóa `FOR UPDATE` theo thứ tự `product_id ASC` chống deadlock) và nhả `vouchers.used_count`.

> [!NOTE]
> **Hành vi thực tế trên môi trường VNPAY Sandbox (Lưu ý kiểm thử):**
> * **Tài khoản Sandbox:** Đăng ký miễn phí tại `https://pay.vnpaytest.vn/dev-registration` (trang cũ `sandbox.vnpayment.vn/devreg/` tự chuyển hướng sang đây) để nhận `VNPAY_TMN_CODE`, `VNPAY_HASH_SECRET` và `vnp_Url` cấu hình vào `.env`. **IPN URL khai lúc đăng ký không sửa lại được**, nên phải có domain public cố định (ngrok static domain) **trước** khi đăng ký: `https://<domain>/api/v1/payments/vnpay/ipn`.
> * **`querydr`:** ngoài phạm vi; sandbox đang trả `99 Unexpected error` (12/2026) nên chỉ dựa vào IPN.
> * **VNPAY-QR trên Sandbox:** App ngân hàng thật trên điện thoại **không** quét được mã QR Sandbox (do khác mạng chuyển mạch production). Kênh `VNPAYQR` kiểm chứng được việc tạo URL ký số hợp lệ và mở đúng màn hình QR của VNPAY Sandbox; để hoàn tất giao dịch tới `payment_status = PAID` (`vnp_ResponseCode=00`), chọn đổi phương thức trên cổng VNPAY hoặc dùng **Thẻ ATM NCB Sandbox** (`9704198526191432198`, chủ thẻ `NGUYEN VAN A`, phát hành `07/15`, OTP `123456`) / **Thẻ Visa Sandbox** (`4456530000001096`, hết hạn tương lai, CVV `123`).

---

## 2. Sơ đồ Lớp & Tuần tự Cục bộ

### 2.1. Class Diagram (`VNPAY Sandbox Payment Module`)
```mermaid
classDiagram
    class PaymentController {
        -VNPayPaymentService vnpayPaymentService
        -CurrentUserResolver currentUserResolver
        +handleIpn(HttpServletRequest) ResponseEntity~VNPayIpnResponseDTO~
        +handleReturn(HttpServletRequest) ApiResponse~VNPayCallbackResultDTO~
        +retryPayment(String orderId, RetryPaymentRequest, HttpServletRequest, Authentication) ApiResponse~VNPayPaymentInitDTO~
    }

    class VNPayPaymentService {
        -VNPayProperties properties
        -PaymentTransactionRepository transactionRepository
        -OrderRepository orderRepository
        -ApplicationEventPublisher eventPublisher
        +assertGatewayReady(long amount) void
        +initiatePaymentForOrder(Order order, PaymentChannel channel, String clientIp) VNPayPaymentInitDTO
        +retryPaymentForOrder(String orderId, String userId, boolean isAdmin, PaymentChannel channel, String clientIp) VNPayPaymentInitDTO
        +processIpnCallback(Map~String, String~ rawParams) VNPayIpnResponseDTO
        +processReturnCallback(Map~String, String~ rawParams) VNPayCallbackResultDTO
    }

    class VNPayCryptoUtil {
        +hmacSha512(String secretKey, String data) String
        +buildSignedQueryString(Map~String, String~ params, String secretKey) String
        +verifySignature(Map~String, String~ rawParams, String secretKey) boolean
        +normalizeClientIp(HttpServletRequest request) String
        +toAsciiOrderInfo(String orderCode) String
    }

    class UnpaidOrderExpirationScheduler {
        -OrderRepository orderRepository
        -OrderCancellationService cancellationService
        +expireUnpaidVNPayOrders() int
        +cancelUnpaidOrderAndRestoreStock(String orderId, String reason, OrderActor actor) boolean
    }

    class VNPayProperties {
        +String payUrl
        +String tmnCode
        +String hashSecret
        +String returnUrl
        +String version
        +int expireMinutes
        +int expirationGraceMinutes
        +boolean allowReturnUrlConfirmation
    }

    PaymentController --> VNPayPaymentService
    VNPayPaymentService --> VNPayProperties
    VNPayPaymentService --> VNPayCryptoUtil
    VNPayPaymentService ..> OrderCreatedEvent : publishEvent when PAID
    UnpaidOrderExpirationScheduler --> OrderCancellationService : hủy đơn & hoàn kho (UC7)
```

### 2.2. Sequence Diagram: Thanh toán VNPAY Sandbox, ReturnURL / IPN & Retry
```mermaid
sequenceDiagram
    autonumber
    actor User
    participant FE as CheckoutPage / VNPayReturnPage
    participant BE as OrderCheckoutService / PaymentController
    participant VPSvc as VNPayPaymentService
    participant DB as MySQL InnoDB (FOR UPDATE)
    participant VNP as VNPAY Sandbox (vpcpay.html)

    User->>FE: Chon VNPAY-QR (TRANSFER) hoac The (CARD) -> Bam "THANH TOAN QUA VNPAY"
    FE->>BE: POST /api/v1/orders/checkout { payment_method, payment_channel }
    BE->>VPSvc: assertGatewayReady(totalAmount) & initiatePaymentForOrder(order, channel, ip)
    VPSvc->>DB: INSERT payment_transactions (PENDING, vnp_txn_ref duy nhat)
    VPSvc-->>BE: payment_url (ky HMAC-SHA512)
    BE-->>FE: 201 Created OrderResponseDTO (payment_url)
    FE->>VNP: window.location.assign(payment_url)

    User->>VNP: Xem QR / Nhap the NCB 9704198526191432198 + OTP 123456 (hoac Huy)
    par Server-to-Server IPN (nguon cap nhat don duy nhat)
        VNP->>BE: GET /api/v1/payments/vnpay/ipn?vnp_...&vnp_SecureHash=...
        BE->>VPSvc: processIpnCallback(params)
        VPSvc->>VPSvc: Verify HMAC-SHA512 (constant-time) + vnp_TmnCode
        VPSvc->>DB: Lock PaymentTransaction & Order (FOR UPDATE) + Verify amount
        alt Hop le & 00/00 & chua PAID
            VPSvc->>DB: tx=SUCCESS, order.payment_status=PAID, paid_at=NOW + OrderCreatedEvent
            VPSvc-->>VNP: 200 OK { "RspCode": "00", "Message": "Confirm Success" }
        else Da PAID truoc do
            VPSvc-->>VNP: 200 OK { "RspCode": "02", "Message": "Order already confirmed" }
        end
    and Browser Redirect ReturnURL
        VNP-->>FE: Redirect /payments/vnpay/return?vnp_...&vnp_SecureHash=...
        FE->>BE: GET /api/v1/payments/vnpay/return?vnp_...
        BE->>VPSvc: processReturnCallback(params)
        VPSvc->>VPSvc: Verify HMAC-SHA512, doc trang thai don (KHONG ghi DB)
        VPSvc-->>FE: 200 OK VNPayCallbackResultDTO (order_id, awaiting_ipn, response_message, can_retry)
        alt awaiting_ipn == true
            FE->>BE: Hoi lai /return moi 3 giay (toi da 10 lan) cho toi khi IPN ve
            FE-->>User: "Dang cho VNPAY xac nhan", khong cho thanh toan lai
        else payment_succeeded == true
            FE-->>User: Hien thi "Thanh toan thanh cong" -> Chuyen /orders/{id}/confirmation
        else That bai / Khach huy
            FE-->>User: Hien thi ly do loi + nut "Thanh toan lai qua VNPAY" (doi kenh) / "Huy don"
        end
    end
```

---

## 3. Thiết kế Chi tiết Thuật toán, Bảo mật & Quy tắc Nghiệp vụ

### 3.1. Chuẩn Ký số & Tham số VNPAY API v2.1.0 (`VNPayCryptoUtil`)
1. **Tập tham số gửi tới `VNPAY_PAY_URL` (mặc định `https://sandbox.vnpaytest.vn/paymentv2/vpcpay.html`):**
   * `vnp_Version = "2.1.0"`, `vnp_Command = "pay"`, `vnp_TmnCode = properties.tmnCode`, `vnp_CurrCode = "VND"`, `vnp_OrderType = "other"`, `vnp_Locale = "vn"`.
   * `vnp_Amount = String.valueOf(order.getTotalAmount() * 100L)` (đơn vị đồng $\times 100$). Ràng buộc biên VNPAY: `5_000L <= totalAmount < 1_000_000_000L` (nếu `totalAmount == 0` do voucher 100%, bỏ qua cổng VNPAY và ghi nhận `PAID` trực tiếp; nếu `0 < totalAmount < 5_000` hoặc `>= 1_000_000_000` $\rightarrow$ ném `400 PAYMENT_AMOUNT_OUT_OF_RANGE`).
   * `vnp_TxnRef`: Sinh chuỗi alphanumeric duy nhất cho mỗi lần thanh toán: `order.getOrderCode().replace("-", "") + String.format("%02d", attemptSeq)` + 4 ký tự ngẫu nhiên `[A-Z0-9]` (tối đa 32 ký tự, đảm bảo không bao giờ trùng trong ngày kể cả khi Retry nhiều lần).
   * `vnp_OrderInfo`: ASCII thuần không dấu, không ký tự đặc biệt: `"Thanh toan don hang " + order.getOrderCode()`.
   * `vnp_BankCode` (tùy chọn theo `PaymentChannel`):
     * `VNPAYQR` $\rightarrow$ truyền `vnp_BankCode=VNPAYQR`.
     * `VNBANK` $\rightarrow$ truyền `vnp_BankCode=VNBANK`.
     * `INTCARD` $\rightarrow$ truyền `vnp_BankCode=INTCARD`.
     * `ALL` (hoặc `null`) $\rightarrow$ **KHÔNG đưa khóa `vnp_BankCode` vào map** để VNPAY mở màn hình chọn đầy đủ QR + Thẻ nội địa + Thẻ quốc tế.
   * **Múi giờ Việt Nam chuẩn (`Asia/Ho_Chi_Minh`):** Sử dụng `ZonedDateTime.now(ZoneId.of("Asia/Ho_Chi_Minh"))` định dạng `yyyyMMddHHmmss` cho `vnp_CreateDate` và cộng `expireMinutes` (mặc định `15`) cho `vnp_ExpireDate`. *(Tuyệt đối KHÔNG dùng `"Etc/GMT+7"` vì chuẩn POSIX đảo dấu thành UTC-7.)*
   * **Chuẩn hóa `vnp_IpAddr`:** Đọc IP đầu tiên trong `X-Forwarded-For` (nếu có), fallback `request.getRemoteAddr()`. Nếu là IPv6 loopback (`0:0:0:0:0:0:0:1` hoặc `::1`) $\rightarrow$ chuẩn hóa thành `"127.0.0.1"`.
2. **Thuật toán ký & xác thực HMAC-SHA512:**
   * Đưa toàn bộ tham số không rỗng (bỏ qua `vnp_SecureHash`, `vnp_SecureHashType`) vào `TreeMap<String, String>` (sắp xếp key tăng dần theo ASCII).
   * Nối chuỗi `hashData`: `URLEncoder.encode(key, StandardCharsets.US_ASCII) + "=" + URLEncoder.encode(value, StandardCharsets.US_ASCII)` phân cách bằng `&`.
   * Ký bằng `Mac.getInstance("HmacSHA512")` với khóa `secretKey.getBytes(StandardCharsets.UTF_8)` $\rightarrow$ hex chữ thường 128 ký tự.
   * Khi kiểm tra callback: chỉ lấy các tham số bắt đầu bằng `"vnp_"`, kiểm tra `vnp_TmnCode` khớp cấu hình, và so sánh chữ ký bằng **constant-time `MessageDigest.isEqual(...)`** chống timing attack.

### 3.2. Xử lý Đồng thời (Concurrency) & Trạng thái Chuyển đổi (`processCallback`)
1. Khóa bi quan theo thứ tự cố định: khóa `PaymentTransaction` theo `vnp_TxnRef` (`FOR UPDATE`), sau đó khóa `Order` theo `order_id` (`FOR UPDATE`). Cơ chế này loại bỏ hoàn toàn race condition khi VNPAY IPN và Browser ReturnURL chạm Backend cùng mili-giây.
2. **Kiểm tra số tiền nghiêm ngặt:** `Long.parseLong(vnpAmount) == transaction.getAmount() * 100L`. Nếu lệch $\rightarrow$ IPN trả `RspCode = "04"`, ReturnURL ném `400 PAYMENT_AMOUNT_MISMATCH`.
3. **Idempotency:** Nếu `transaction.status == SUCCESS` hoặc `order.paymentStatus == PAID` $\rightarrow$ không ghi đè, không phát lại `OrderCreatedEvent`; IPN trả `RspCode = "02"`, ReturnURL trả `200 OK` trạng thái `SUCCESS`.
   * **Thanh toán trùng:** khách trả tiền bằng cả link cũ lẫn link Retry $\rightarrow$ IPN thứ hai (khác `vnp_TxnRef`) vẫn được ghi `transaction.status = SUCCESS` + `vnp_transaction_no` và log `ERROR` để đối soát hoàn tiền; đơn giữ nguyên, trả `RspCode = "02"`.
4. **Điều kiện thành công bắt buộc:** `"00".equals(vnpResponseCode) && "00".equals(vnpTransactionStatus)`.
   * Nếu đơn đang `status == PENDING`: cập nhật `transaction.status = SUCCESS`, lưu `vnp_transaction_no`, `vnp_bank_code`, `vnp_card_type`, `vnp_pay_date`, `raw_callback_params` (đã loại bỏ `vnp_SecureHash`); cập nhật `order.paymentStatus = PAID`, `order.paidAt = LocalDateTime.now()`; phát `OrderCreatedEvent` để `OrderEmailEventListener` (`7.7.5`) gửi email xác nhận sau khi commit.
   * **Phòng vệ thanh toán trễ sau khi đơn đã hủy (`order.status == CANCELLED`):** Ghi nhận `transaction.status = SUCCESS` + log `ERROR` cảnh báo đối soát hoàn tiền (`late_payment_detected = true`), không tự mở lại đơn đã hoàn kho để tránh bán âm kho. Đơn đã `PAID` rồi mới bị Admin hủy **không** phải trả tiền trễ, xem [DD-UC7 `7.8.2`](../uc7-order-user-admin/dd-uc7-order-lifecycle-cancel.md) §3.2.
5. **Trường hợp thất bại / khách hủy (`vnp_ResponseCode != "00"`):** Cập nhật `transaction.status = FAILED`, giữ nguyên `order.status = PENDING`, `order.paymentStatus = UNPAID` để khách có thể bấm Retry hoặc hủy đơn thủ công.
6. **Lỗi ngoài dự kiến $\rightarrow$ `RspCode = "99"`:** bắt ở `PaymentController.handleIpn`, **bên ngoài** `@Transactional`. Nhờ vậy transaction được rollback trọn vẹn và cả lỗi lúc commit cũng trả đúng JSON gốc `99` (HTTP 200) để VNPAY gọi lại, thay vì rơi vào `GlobalExceptionHandler` thành HTTP 500 bọc `ApiResponse`.

### 3.3. Hoàn kho Tự động Khi Quá hạn (`UnpaidOrderExpirationScheduler`)
* Chạy định kỳ `@Scheduled(fixedDelayString = "${smartpc.vnpay.expiration-scan-ms:60000}")` (tắt được trong unit test bằng `smartpc.vnpay.expiration-scheduler-enabled=false`).
* Tìm danh sách tối đa 50 đơn có `payment_gateway = 'VNPAY'`, `status = 'PENDING'`, `payment_status = 'UNPAID'`, `payment_expires_at < NOW() - expirationGraceMinutes`.
* **Ân hạn chờ IPN (`VNPAY_EXPIRATION_GRACE_MINUTES`, mặc định `10`):** `vnp_ExpireDate` trùng `payment_expires_at`, nên khách trả tiền ở phút cuối thì IPN về **sau** hạn; VNPAY lại gọi lại cách nhau 5 phút nếu lần đầu lỗi. Không có ân hạn, scheduler sẽ hủy đơn đã được trả tiền. Trong thời gian ân hạn, Retry vẫn bị chặn như cũ.
* Với mỗi đơn, chạy trong transaction độc lập (`REQUIRES_NEW`):
  1. Khóa `Order` (`FOR UPDATE`), kiểm tra lại lần 2 vẫn là `PENDING` & `UNPAID` (tránh tranh chấp với IPN vừa về).
  2. Gọi `OrderCancellationService.cancelLockedOrder(...)` (dùng chung với `UC7`, đặc tả tại [dd-uc7-order-lifecycle-cancel.md](../uc7-order-user-admin/dd-uc7-order-lifecycle-cancel.md)), thực hiện bước 3–5.
  3. Đánh dấu `order.status = CANCELLED`, chuyển các `payment_transactions` đang `PENDING` của đơn sang `EXPIRED`.
  4. Sắp xếp `product_id ASC` từ `order.orderDetails`, gọi `productRepository.findAllByIdsForUpdateOrderByIdAsc(sortedIds)` (gồm cả sản phẩm đã ngừng bán) và cộng hoàn `stockQuantity += detail.quantity`.
  5. Nếu `order.voucherCode != null`, gọi `voucherRepository.releaseVoucherAtomically(order.voucherCode)` (`SET used_count = GREATEST(0, used_count - 1)`).
* **Flush trước khi clear:** các bulk query `@Modifying` nằm trong luồng checkout/hủy đơn (`expirePendingByOrderId`, `consumeVoucherAtomically`, `releaseVoucherAtomically`, `deleteByCartIdAndIsSelectedTrue`) phải khai báo `flushAutomatically = true` cùng `clearAutomatically = true`. Thiếu flush, Hibernate bỏ mất thay đổi chưa ghi: đơn không chuyển `CANCELLED` nhưng kho bị cộng ở mỗi lần quét, `payment_transactions` của thành viên không được lưu (IPN trả `01`), đơn có voucher không trừ kho.
* **Hoàn tiền:** `initiatePaymentForOrder` lưu `vnp_CreateDate` vào `payment_transactions.vnp_create_date` (`V21`) để `UC7` gọi API hoàn tiền; đặc tả tại [dd-uc7-vnpay-refund.md](../uc7-order-user-admin/dd-uc7-vnpay-refund.md).
* Hàm `cancelUnpaidOrderAndRestoreStock(orderId, reason, actor)` cũng được tái sử dụng cho nút **"Hủy đơn hàng"** của chủ đơn khi thanh toán VNPAY thất bại (`POST /api/v1/orders/{orderId}/cancel-unpaid`).

### 3.4. Frontend khi chờ IPN (`awaiting_ipn`)
* **`VNPayReturnPage`:** khi `awaiting_ipn=true`, gọi lại `verifyVNPayReturn` mỗi 3 giây, tối đa 10 lần; IPN về thì chuyển sang màn thành công. Hết lượt mà chưa về thì hiển thị thông báo giao dịch đã thành công, đang chờ xác nhận, **đừng thanh toán lại**.
* **`OrderConfirmationPage`:** link từ trang trên truyền `location.state.awaitingIpn`. Khi có cờ này và đơn còn `UNPAID`, khối chờ thanh toán ẩn nút "Thanh toán lại" / "Hủy đơn hàng", thay bằng nút "Cập nhật trạng thái" (gọi lại `getOrderById`) để tránh trả tiền hai lần.

---

## 4. Đặc tả REST API (`/api/v1/payments/vnpay/*`)

| Method | Endpoint | Phân quyền | Ghi chú quan trọng |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/payments/vnpay/ipn` | Public (VNPAY Server — xác thực HMAC-SHA512) | Trả JSON gốc chuẩn VNPAY `{"RspCode":"00","Message":"Confirm Success"}` (không bọc `ApiResponse`) |
| `GET` | `/api/v1/payments/vnpay/return` | Public / User (xác thực HMAC-SHA512) | Frontend `/payments/vnpay/return` chuyển tiếp query params từ VNPAY để xác thực & lấy trạng thái đơn |
| `POST` | `/api/v1/payments/vnpay/retry/{orderId}` | Owner / Admin | Tạo `PaymentTransaction` mới (`vnp_TxnRef` mới) & trả `payment_url` mới (hỗ trợ đổi `payment_channel`) |

### 4.1. `GET /api/v1/payments/vnpay/ipn` — Hợp đồng Phản hồi Chuẩn VNPAY
```json
// Thành công (HTTP 200)
{ "RspCode": "00", "Message": "Confirm Success" }
// Các mã chuẩn khác: "01" (Order not found), "02" (Order already confirmed),
// "04" (Invalid amount), "97" (Invalid signature), "99" (Unknown error)
```

### 4.2. `GET /api/v1/payments/vnpay/return?vnp_Amount=...&vnp_SecureHash=...`
```json
// Response 200 OK ApiResponse<VNPayCallbackResultDTO>
{
  "success": true,
  "status_code": 200,
  "data": {
    "signature_valid": true,
    "payment_succeeded": true,
    "order_id": "o0000001-0000-0000-0000-000000000001",
    "order_code": "SPC-20261129-882419",
    "payment_status": "PAID",
    "order_status": "PENDING",
    "amount": 15790000,
    "vnp_txn_ref": "SPC2026112988241901ABCD",
    "vnp_transaction_no": "14592031",
    "vnp_bank_code": "NCB",
    "vnp_card_type": "ATM",
    "vnp_response_code": "00",
    "response_message": "Giao dịch thanh toán thành công",
    "paid_at": "2026-11-29T04:12:30",
    "can_retry": false,
    "late_payment_detected": false,
    "awaiting_ipn": false
  }
}
```
* `payment_succeeded`: kết quả VNPAY báo (`00`/`00`) hoặc đơn đã `PAID`. `awaiting_ipn = true` khi `payment_succeeded = true` nhưng `payment_status` vẫn `UNPAID` (IPN chưa về).

### 4.3. `POST /api/v1/payments/vnpay/retry/{orderId}`
```json
// Request (tùy chọn đổi kênh thanh toán: VNPAYQR | VNBANK | INTCARD | ALL)
{ "payment_channel": "VNBANK" }

// Response 200 OK ApiResponse<VNPayPaymentInitDTO>
{
  "success": true,
  "status_code": 200,
  "message": "Khởi tạo liên kết thanh toán VNPAY thành công",
  "data": {
    "order_id": "o0000001-0000-0000-0000-000000000001",
    "order_code": "SPC-20261129-882419",
    "vnp_txn_ref": "SPC2026112988241902EFGH",
    "payment_channel": "VNBANK",
    "payment_url": "https://sandbox.vnpaytest.vn/paymentv2/vpcpay.html?vnp_Amount=...",
    "expires_at": "2026-11-29T04:28:00"
  }
}
```

---

## 5. Delta DDL, Indexing & Cấu hình Môi trường (`V13__cart_checkout_and_vouchers.sql`)

```sql
-- Mở rộng orders trong V13 (gộp chung với câu ALTER TABLE orders ở Wave 0)
ALTER TABLE orders
    MODIFY COLUMN payment_method ENUM('COD', 'TRANSFER', 'CARD', 'EWALLET', 'INSTALLMENT') NOT NULL DEFAULT 'COD',
    ADD COLUMN payment_gateway VARCHAR(32) NULL AFTER payment_status,
    ADD COLUMN payment_channel VARCHAR(32) NULL AFTER payment_gateway,
    ADD COLUMN paid_at TIMESTAMP NULL AFTER payment_channel,
    ADD COLUMN payment_expires_at TIMESTAMP NULL AFTER paid_at;

CREATE INDEX idx_orders_unpaid_expiry ON orders (payment_gateway, status, payment_status, payment_expires_at);

-- Bảng nhật ký giao dịch thanh toán (1 Order -> N lần thử, hỗ trợ Retry & Audit VNPAY)
CREATE TABLE payment_transactions (
    transaction_id VARCHAR(36) PRIMARY KEY DEFAULT (UUID()),
    order_id VARCHAR(36) NOT NULL,
    gateway ENUM('VNPAY') NOT NULL DEFAULT 'VNPAY',
    bank_code_requested VARCHAR(32) NULL,
    vnp_txn_ref VARCHAR(64) NOT NULL,
    amount BIGINT NOT NULL CHECK (amount > 0),
    status ENUM('PENDING', 'SUCCESS', 'FAILED', 'EXPIRED') NOT NULL DEFAULT 'PENDING',
    vnp_transaction_no VARCHAR(64) NULL,
    vnp_bank_code VARCHAR(32) NULL,
    vnp_card_type VARCHAR(32) NULL,
    vnp_response_code VARCHAR(16) NULL,
    vnp_transaction_status VARCHAR(16) NULL,
    vnp_pay_date VARCHAR(20) NULL,
    raw_callback_params JSON NULL,
    expires_at TIMESTAMP NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT uq_payment_tx_vnp_txn_ref UNIQUE (vnp_txn_ref),
    CONSTRAINT fk_payment_tx_order FOREIGN KEY (order_id) REFERENCES orders(order_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX idx_payment_tx_order_created ON payment_transactions (order_id, created_at DESC);
```

### Cấu hình Biến môi trường (`.env`, `application.yml`, `application-dev.yml`, `docker-compose.yml`)
* `VNPAY_PAY_URL`: mặc định `https://sandbox.vnpaytest.vn/paymentv2/vpcpay.html`; đặt theo `vnp_Url` trong email nếu khác
* `VNPAY_TMN_CODE`: lấy từ email đăng ký `pay.vnpaytest.vn/dev-registration` *(không hardcode secret trong git)*
* `VNPAY_HASH_SECRET`: chuỗi bí mật HMAC-SHA512 từ email Sandbox VNPAY *(không hardcode secret trong git)*
* `VNPAY_RETURN_URL`: mặc định `http://localhost:3000/payments/vnpay/return`
* `VNPAY_ALLOW_RETURN_CONFIRM`: mặc định `false` ở mọi profile (đơn chỉ `PAID` qua IPN); chỉ đặt `true` khi test localhost không có tunnel.
* `VNPAY_EXPIRATION_GRACE_MINUTES`: mặc định `10`.

---

## 6. Kịch bản Kiểm thử (`Test Cases & Scenarios`)

| Mã Test Case | Phạm vi kiểm thử | Đầu vào / Thao tác | Kết quả kỳ vọng |
| :--- | :--- | :--- | :--- |
| `TC-UC4-31` | Sinh URL & Ký HMAC-SHA512 (`VNPAYQR` / `VNBANK` / `INTCARD` / `ALL`) | Gọi `buildSignedQueryString` với `amount=15790000`, các kênh `VNPAYQR`, `VNBANK`, `INTCARD`, `ALL`, client IP `::1` | `vnp_Amount=1579000000`, `vnp_IpAddr=127.0.0.1`, `vnp_CreateDate` theo `Asia/Ho_Chi_Minh`, `ALL` không chứa `vnp_BankCode`, `verifySignature` trả `true` và trả `false` khi sửa bất kỳ 1 ký tự nào |
| `TC-UC4-32` | Fail-fast khi thiếu cấu hình Sandbox hoặc lệch biên tiền | `tmnCode`/`hashSecret` rỗng; hoặc `totalAmount = 3000` khi chọn `TRANSFER`/`CARD` | Ném `503 PAYMENT_GATEWAY_NOT_CONFIGURED` / `400 PAYMENT_AMOUNT_OUT_OF_RANGE` trước khi trừ kho |
| `TC-UC4-33` | IPN Thành công & Idempotency Replay | Gửi `GET /api/v1/payments/vnpay/ipn` chữ ký hợp lệ (`00`/`00`) 2 lần liên tiếp | Lần 1: trả `RspCode="00"`, `order.payment_status=PAID`, `tx.status=SUCCESS`, phát `OrderCreatedEvent` **1 lần**; Lần 2: trả `RspCode="02"`, không phát lại email |
| `TC-UC4-34` | IPN Chống Giả mạo & Sai số tiền | Gửi IPN với (a) sai `vnp_SecureHash`, (b) `vnp_TxnRef` lạ, (c) `vnp_Amount` khác `order.totalAmount * 100` | Trả tương ứng `RspCode="97"`, `RspCode="01"`, `RspCode="04"`; `order.payment_status` vẫn `UNPAID` |
| `TC-UC4-35` | ReturnURL Xác thực Dev vs Prod & Thanh toán thất bại (`24`) | (a) Gửi ReturnURL `00/00` với `allowReturnUrlConfirmation=true`; (b) Gửi ReturnURL `vnp_ResponseCode=24` (khách hủy) | (a) Xác nhận `PAID` & trả `payment_succeeded=true`; (b) `tx.status=FAILED`, `order` giữ `PENDING/UNPAID`, `can_retry=true`, thông điệp `"Khách hàng đã hủy giao dịch thanh toán"` |
| `TC-UC4-36` | Thanh toán lại (`Retry`) & Đổi kênh (`VNPAYQR` $\rightarrow$ `VNBANK`) | Gọi `POST /api/v1/payments/vnpay/retry/{orderId}` với `payment_channel="VNBANK"` cho đơn `PENDING/UNPAID` (và test đơn đã `PAID` / khác chủ) | Đơn hợp lệ sinh `PaymentTransaction` mới với `vnp_TxnRef` mới & URL chứa `vnp_BankCode=VNBANK`; đơn `PAID` ném `409 PAYMENT_ALREADY_COMPLETED`; sai chủ ném `403 ORDER_ACCESS_DENIED` |
| `TC-UC4-37` | Tự động Hủy & Hoàn kho Đơn VNPAY Quá hạn 15 phút | Tạo đơn VNPAY `PENDING/UNPAID` có `payment_expires_at` quá hạn và quá ân hạn (kèm voucher đã dùng), chạy `expireUnpaidVNPayOrders()` | Đơn chuyển `CANCELLED`, `tx` chuyển `EXPIRED`, `products.stock_quantity` được cộng hoàn chính xác, `vouchers.used_count` giảm `1` |
| `TC-UC4-38` | Frontend `VNPayReturnPage` UI Flow | Render `/payments/vnpay/return?vnp_ResponseCode=00...` và `?vnp_ResponseCode=24...` | Nhánh `00`: hiển thị thành công + mã giao dịch VNPAY + nút xem chi tiết `/orders/:id/confirmation`; Nhánh `24`: hiển thị lỗi tiếng Việt, bộ chọn đổi kênh (`VNPAYQR` / `VNBANK` / `INTCARD`) + nút `"Thanh toán lại qua VNPAY"` & `"Hủy đơn hàng"` |
| `TC-UC4-39` | ReturnURL chỉ đọc ở chế độ IPN (mặc định) | ReturnURL `00/00` khi `allowReturnUrlConfirmation=false`, trước rồi sau khi IPN về | Trước IPN: `payment_succeeded=true`, `awaiting_ipn=true`, đơn vẫn `UNPAID`, không ghi `tx`/`order`, không phát event; sau IPN: `payment_status=PAID`, `awaiting_ipn=false` |
| `TC-UC4-40` | IPN gặp lỗi ngoài dự kiến | Service ném exception (kể cả lỗi lúc commit) khi gọi `GET /ipn` không kèm token | HTTP 200, JSON gốc đúng 2 trường `{"RspCode":"99","Message":"Unknown error"}` |
| `TC-UC4-41` | Thanh toán trùng qua link cũ + link Retry | IPN `00/00` cho `vnp_TxnRef` thứ hai khi đơn đã `PAID` | Trả `02`; `tx` thứ hai lưu `SUCCESS` + `vnp_transaction_no`; không cộng điểm / gửi email lần hai |
| `TC-UC4-42` | Ân hạn chờ IPN của scheduler | Chạy `expireUnpaidVNPayOrders()` với ân hạn 10 phút | Mốc quét truyền xuống repository là `now - 10 phút` |
| `TC-UC4-43` | Frontend chờ IPN | (a) `/return` trả `awaiting_ipn=true` rồi `false`; (b) mở trang xác nhận với `state.awaitingIpn` khi đơn còn `UNPAID` | (a) Hiển thị đang chờ xác nhận rồi tự chuyển sang thành công; (b) không có nút "Thanh toán lại", có nút "Cập nhật trạng thái" |
| `TC-UC4-44` | Không mất dữ liệu quanh bulk query (§3.3) | Kiểm tra khai báo `@Modifying` của 4 query trong luồng checkout/hủy đơn | Cả 4 đều có `flushAutomatically = true` |
