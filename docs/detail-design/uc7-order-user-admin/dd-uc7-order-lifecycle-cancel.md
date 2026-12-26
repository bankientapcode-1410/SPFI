# SUB-DD `7.8.2`: Máy Trạng thái Đơn hàng & Hủy đơn ACID (Hoàn kho, Voucher, Hoàn tiền & Điểm thưởng)

> **Agent Context Card (Đọc nhanh phạm vi trước khi code)**
> * **Parent DD:** [dd-uc7-order-user-admin.md](../dd-uc7-order-user-admin.md) *(đọc Mục 2 Shared Contracts: `V20`, 5 mã `ErrorCode`, FSM §2.3, `OrderActor`, `OrderStatusChangedEvent`)*
> * **WBS:** `7.8.2` — Xử lý luồng cập nhật trạng thái `PENDING -> CONFIRMED -> SHIPPING -> DELIVERED` và luồng Hủy đơn hàng `CANCELLED` (UC7 - 7a & boom hàng) đảm bảo tính nguyên tử ACID
> * **Owned Files:** `OrderStatusTransitionValidator.java`, `OrderCancellationService.java`, `OrderAdminWorkflowService.java`, `UpdateOrderStatusRequest.java`, `CancelOrderRequest.java`, `OrderAdminController.java` *(chỉ bổ sung `PATCH /{orderId}/status` & `POST /{orderId}/cancel`)*, `OrderCheckoutService.java` *(ghi mốc history đầu tiên `null -> PENDING`; truyền đúng người hủy)*, `UnpaidOrderExpirationScheduler.java` *(bỏ phần hoàn kho riêng, gọi `OrderCancellationService`)*, `VNPayPaymentService.java` *(chỉ `processReturnCallback`, §3.2 mục 7)*, `OrderMapper.java`, `OrderResponseDTO.java` *(bổ sung `shipping_carrier`, `tracking_code`, `cancel_reason`)*, và các test dựng trực tiếp 2 service của UC4 (`OrderCheckoutServiceTest`, `UnpaidOrderExpirationSchedulerTest`)
> * **Shared / Read-only Dependencies:** `Order`, `OrderDetail`, `OrderStatusHistory`, `OrderRepository.findByIdForUpdate`, `OrderStatusHistoryRepository`, `ProductRepository.findAllByIdsForUpdateOrderByIdAsc`, `VoucherRepository.releaseVoucherAtomically`, `PaymentTransactionRepository.expirePendingByOrderId`, `LoyaltyService`, `OrderAdminQueryService` (`Wave 0` & `Wave 1`)
> * **Test Target:** `OrderStatusTransitionValidatorTest.java`, `OrderAdminWorkflowServiceTest.java` (`TC-UC7-07` $\rightarrow$ `TC-UC7-16`, `TC-UC7-35`), `OrderAdminControllerTest.java` (`TC-UC7-36`), `OrderCheckoutServiceTest.java` (`TC-UC7-29`), `UnpaidOrderExpirationSchedulerTest.java` (`TC-UC7-30`), `VNPayPaymentServiceTest.java` (`TC-UC7-52`), `OrderCancelConcurrencyIT.java` (`TC-UC7-32`, cần Docker)
> * **DD Check:** PASS (2026-12-26) — đã đối chiếu: Master DD, `dd-uc4`, `dd-uc9`, code

---

## 1. Mục tiêu & Phạm vi (`WBS 7.8.2`)

Hiện thực hóa lõi nghiệp vụ xử lý đơn hàng của Quản trị viên theo đúng Sơ đồ hoạt động `UC7` (`sdd.md` §1.1):
1. **Kiểm soát Máy Trạng thái Nghiêm ngặt (Strict FSM):** Chặn tuyệt đối nhảy cóc trạng thái (`PENDING -> DELIVERED`), đi lùi trạng thái (`SHIPPING -> CONFIRMED`), và sửa đổi các đơn đã kết thúc (`DELIVERED`, `CANCELLED`).
2. **Xác minh Thanh toán trước Xác nhận:** Đơn thanh toán trực tuyến qua `VNPAY` ở trạng thái `UNPAID` không thể chuyển `CONFIRMED`; đơn ngoài VNPAY còn `UNPAID` khi chuyển `DELIVERED` tự động ghi nhận `payment_status = PAID`, `paid_at = NOW()`.
3. **Hủy đơn ACID Toàn diện (`UC7 - 7a` & Hoàn trả Boom hàng):** Trong 1 giao dịch ACID dưới khóa bi quan `orders FOR UPDATE` và `products FOR UPDATE ORDER BY product_id ASC`:
   * Bắt buộc lý do hủy (`cancel_reason` 5–500 ký tự).
   * Hoàn lại chính xác số lượng tồn kho vào `products` (kể cả sản phẩm đã tắt `is_active = false`), chống hoàn trùng bằng cờ `stock_restored`.
   * Hoàn lại lượt sử dụng mã giảm giá (`voucher_code`) nếu đơn có áp voucher.
   * Nếu đơn đã thanh toán (`PAID`) $\rightarrow$ tự động chuyển `payment_status = REFUNDED` & ghi `refunded_at`; hủy các giao dịch VNPAY `PENDING` còn treo.
   * Nếu là đơn thành viên đã cộng điểm thưởng (`UC9`) $\rightarrow$ gọi `loyaltyService.reversePointsForOrder(order)` để hoàn điểm & tính lại hạng thành viên.
   * Toàn bộ phần trên nằm ở **một nơi duy nhất** là `OrderCancellationService`; Admin, scheduler quá hạn VNPAY và nút khách tự hủy (`UC4`) đều gọi vào đây, không lặp lại logic hoàn kho/tiền.
4. **Audit Trail & Domain Event:** Mọi chuyển đổi trạng thái đều lưu vào `order_status_history`. Riêng thao tác của Admin qua `OrderAdminWorkflowService` còn phát `OrderStatusChangedEvent` để Sub-DD `7.8.3` gửi email sau khi DB commit; scheduler và `cancel-unpaid` không phát event này (§3.2).

---

## 2. Sơ đồ Lớp & Tuần tự Cục bộ

### 2.1. Class Diagram
```mermaid
classDiagram
    class OrderAdminController {
        -OrderAdminWorkflowService workflowService
        +updateOrderStatus(String orderId, UpdateOrderStatusRequest, UserPrincipal) ApiResponse~AdminOrderDetailDTO~
        +cancelOrder(String orderId, CancelOrderRequest, UserPrincipal) ApiResponse~AdminOrderDetailDTO~
    }
    class OrderStatusTransitionValidator {
        +validateForwardTransition(Order order, OrderStatus targetStatus) void
        +validateCancellation(Order order, String cancelReason) String
    }
    class OrderAdminWorkflowService {
        -OrderRepository orderRepository
        -OrderStatusHistoryRepository historyRepository
        -OrderCancellationService cancellationService
        -OrderStatusTransitionValidator validator
        -OrderAdminQueryService queryService
        -ApplicationEventPublisher eventPublisher
        +updateOrderStatus(String orderId, UpdateOrderStatusRequest, OrderActor admin) AdminOrderDetailDTO
        +cancelOrder(String orderId, String cancelReason, OrderActor admin) AdminOrderDetailDTO
    }
    class OrderCancellationService {
        -OrderRepository orderRepository
        -OrderStatusHistoryRepository historyRepository
        -ProductRepository productRepository
        -VoucherRepository voucherRepository
        -PaymentTransactionRepository paymentTransactionRepository
        -LoyaltyService loyaltyService
        +cancelLockedOrder(Order lockedOrder, String reason, OrderActor actor) void
    }
    class UnpaidOrderExpirationScheduler {
        +expireUnpaidVNPayOrders() int
        +cancelUnpaidOrderAndRestoreStock(String orderId, String reason, OrderActor actor) boolean
    }
    class OrderCheckoutService {
        +cancelUnpaidOrder(String orderId, String userId, boolean isAdmin, String guestToken) OrderResponseDTO
    }
    OrderAdminController --> OrderAdminWorkflowService
    OrderAdminWorkflowService --> OrderStatusTransitionValidator
    OrderAdminWorkflowService --> OrderCancellationService
    UnpaidOrderExpirationScheduler --> OrderCancellationService
    OrderCheckoutService --> UnpaidOrderExpirationScheduler
    OrderCancellationService --> LoyaltyService
```

### 2.2. Sequence Diagram: Admin Hủy đơn ACID & Hoàn kho / Voucher / Tiền / Điểm (`UC7 - 7a`)
```mermaid
sequenceDiagram
    autonumber
    actor Admin as Quản trị viên
    participant Ctrl as OrderAdminController
    participant Svc as OrderAdminWorkflowService
    participant Val as OrderStatusTransitionValidator
    participant Can as OrderCancellationService
    participant DB as MySQL (orders, products, vouchers, history)
    participant Loy as LoyaltyService (UC9)
    participant Evt as EventPublisher (AFTER_COMMIT)

    Admin->>Ctrl: POST /api/v1/admin/orders/{id}/cancel {cancel_reason}
    Ctrl->>Svc: cancelOrder(id, cancelReason, OrderActor(ADMIN))
    Note over Svc,DB: @Transactional (READ_COMMITTED)
    Svc->>DB: SELECT ... FROM orders WHERE order_id=? FOR UPDATE
    Svc->>Val: validateCancellation(order, cancelReason)
    alt Terminal (DELIVERED/CANCELLED) hoặc thiếu lý do
        Val-->>Ctrl: 409 ORDER_ALREADY_TERMINAL / 400 ORDER_CANCEL_REASON_REQUIRED
    else Hợp lệ (PENDING | CONFIRMED | SHIPPING)
        Svc->>Svc: Giữ lại fromStatus, fromPaymentStatus (dùng cho event); order.emailStatus = PENDING
        Svc->>Can: cancelLockedOrder(order, reason, actor)
        opt !order.stockRestored
            Can->>DB: findAllByIdsForUpdateOrderByIdAsc(sortedProductIds)
            Can->>DB: Cộng stock_quantity += qty; saveAll(products)
            Can->>Can: order.stockRestored = true
        end
        opt order.paymentStatus == PAID
            Can->>Can: order.paymentStatus = REFUNDED; order.refundedAt = NOW()
        end
        Can->>Can: order.status = CANCELLED; order.cancelReason = reason; order.cancelledAt = NOW()
        Can->>DB: orderRepository.save(order)
        Note over Can,DB: Từ đây chỉ còn bulk query (tự flush rồi clear), không sửa entity order nữa
        Can->>DB: paymentTransactionRepository.expirePendingByOrderId(orderId)
        opt order.voucherCode != null
            Can->>DB: voucherRepository.releaseVoucherAtomically(voucherCode)
        end
        opt order.userId != null && pointsAwardedAt != null && pointsEarned > 0
            Can->>Loy: reversePointsForOrder(order)
        end
        opt fromPaymentStatus == PAID
            Can->>DB: Tạo khoản hoàn tiền VNPAY (7.8.6, gửi đi sau khi commit)
        end
        Can->>DB: INSERT order_status_history (fromStatus -> CANCELLED, actor, reason)
        Svc->>Evt: publishEvent(OrderStatusChangedEvent)
        Svc->>DB: queryService.getOrderDetail(id) (đọc lại từ DB)
        Svc-->>Ctrl: AdminOrderDetailDTO
        Ctrl-->>Admin: 200 OK
    end
```

---

## 3. Thiết kế Logic & Quy tắc Nội bộ

### 3.1. Luật Chuyển Trạng thái (`OrderStatusTransitionValidator`)
1. **Terminal Guard:** Nếu `order.status == DELIVERED || order.status == CANCELLED` $\rightarrow$ ném `BusinessException(ErrorCode.ORDER_ALREADY_TERMINAL)` (`409`).
2. **Forward Transition Matrix:**
   * `PENDING` $\rightarrow$ chỉ cho phép `CONFIRMED`
   * `CONFIRMED` $\rightarrow$ chỉ cho phép `SHIPPING`
   * `SHIPPING` $\rightarrow$ chỉ cho phép `DELIVERED`
   * Nếu `targetStatus == order.status` hoặc không nằm trong cặp hợp lệ trên $\rightarrow$ ném `BusinessException(ErrorCode.ORDER_INVALID_STATUS_TRANSITION)` (`409`).
3. **Kiểm tra Thanh toán VNPAY khi `PENDING -> CONFIRMED`:**
   * Nếu `"VNPAY".equalsIgnoreCase(order.getPaymentGateway()) && order.getPaymentStatus() != PaymentStatus.PAID` $\rightarrow$ ném `BusinessException(ErrorCode.ORDER_PAYMENT_NOT_VERIFIED)` (`409`).
4. **Kiểm tra Lý do Hủy (`validateCancellation`):**
   * Trim chuỗi; nếu null hoặc độ dài `< 5` hoặc `> 500` $\rightarrow$ ném `BusinessException(ErrorCode.ORDER_CANCEL_REASON_REQUIRED)` (`400`), kèm `errors[] = [{field: "cancel_reason", message: "Vui lòng nhập lý do hủy đơn hàng (từ 5 đến 500 ký tự)"}]` để giao diện hiện lỗi đúng ô (`useFieldErrors` bỏ qua phần tử thiếu `message`). `CancelOrderRequest` **không** gắn `@NotBlank`/`@Size`, nếu không lỗi sẽ thành `VALIDATION_ERROR`.
   * Lý do hủy được gửi cho khách qua email và hiện ở trang đơn hàng; nội dung chỉ dành cho nội bộ thì ghi vào `admin_note`.
5. **Kiểm tra Thông tin Vận đơn (khi chuyển `SHIPPING`):**
   * `shipping_carrier` (tùy chọn, tối đa `100` ký tự; nếu để trống khi `shipping_method == SMARTSPEED_2H` mặc định `"SmartSpeed 2H"`), `tracking_code` (tùy chọn, tối đa `100` ký tự), `note` (lý do/ghi chú history, tùy chọn tối đa `500` ký tự). Vượt độ dài trả `400 VALIDATION_ERROR` (`@Size`). `shipping_carrier`/`tracking_code` gửi kèm trạng thái khác `SHIPPING` thì bỏ qua.
6. **Trạng thái đích:** `UpdateOrderStatusRequest.status` có `@NotNull` (`"Vui lòng chọn trạng thái đơn hàng"`), thiếu thì trả `400 VALIDATION_ERROR`.
7. **Người thực hiện:** `OrderAdminController` tạo `OrderActor(ADMIN, principal.getUserId(), principal.getName())`; tên rỗng thì dùng `"Quản trị viên"`.
8. **Trạng thái email:** đơn có `recipient_email` thì đặt `email_status = PENDING` trong cùng transaction, trước khi phát event. Nếu không, email bị hàng đợi `orderMailExecutor` bỏ qua vẫn hiện `SENT` của lần gửi trước.
9. **Giá trị `from*` của event:** đọc `fromStatus` và `fromPaymentStatus` **trước** khi sửa `order` hoặc gọi `cancelLockedOrder`, vì hàm này đổi trực tiếp entity. Đọc sau thì email hủy đơn đã thanh toán mất phần hoàn tiền.

### 3.2. Thứ tự Khóa & Nhất quán Đồng bộ với `UC4`
1. **Thứ tự khóa bất biến (Deadlock Prevention):**
   * Luôn khóa `orders` trước (`findByIdForUpdate`), sau đó khóa `products` theo thứ tự tăng dần `product_id ASC` (`findAllByIdsForUpdateOrderByIdAsc`), sau đó `payment_transactions`, `vouchers`, cuối cùng `users` (trong `LoyaltyService`). `payment_refunds` và `order_status_history` ghi **sau cùng**, vì khóa ngoại tới `users` cũng khóa dòng `users`; ghi trước `vouchers` sẽ ngược thứ tự với checkout.
   * `OrderCheckoutService` khóa `products` (ASC) $\rightarrow$ `vouchers` $\rightarrow$ tạo `orders` mới (chưa tồn tại) $\rightarrow$ khóa `users`, nên không tạo vòng khóa với luồng hủy đơn trên đơn đã commit.
2. **Đồng bộ `UnpaidOrderExpirationScheduler` (`UC4`):**
   * `cancelUnpaidOrderAndRestoreStock(orderId, reason, actor)` chỉ còn khóa đơn, kiểm tra `PENDING` + `UNPAID`, rồi gọi `OrderCancellationService.cancelLockedOrder(...)`. Hành vi hoàn kho, voucher, giao dịch và điểm giữ nguyên như `TC-UC4-37`.
   * Lý do và người hủy theo nơi gọi (cả 3 trường hợp đều không gửi email trạng thái, giữ nguyên hành vi `UC4`):

     | Nơi gọi | `OrderActor` | `cancel_reason` |
     | :--- | :--- | :--- |
     | Scheduler quá hạn | `OrderActor.system()` | `Đơn hàng quá hạn thanh toán VNPAY` |
     | Khách bấm hủy (`cancel-unpaid`, thành viên hoặc khách vãng lai) | `(CUSTOMER, order.userId, order.recipientName)` | `Khách hàng hủy đơn trước khi thanh toán` |
     | Admin gọi `cancel-unpaid` cho đơn không phải của mình | `(ADMIN, adminId, "Quản trị viên")` | `Quản trị viên hủy đơn chưa thanh toán` |
3. **Đồng bộ `OrderCheckoutService` (`UC4`):**
   * Sau `orderRepository.saveAndFlush(order)`, ghi 1 bản ghi `OrderStatusHistory` khởi tạo (`from_status = null`, `to_status = PENDING`, `to_payment_status = order.paymentStatus`, `changed_by_user_id = order.userId`, `changed_by_name = order.recipientName`, `actor_type = CUSTOMER`, `reason = "Khách hàng tạo đơn hàng"`).
4. **Ủy quyền nhất quán trên Endpoint:** Nếu client gửi `PATCH /api/v1/admin/orders/{id}/status` với `status = CANCELLED`, `OrderAdminWorkflowService` tự động ủy quyền sang `cancelOrder(...)`, lấy `note` làm lý do hủy (vẫn bắt buộc 5–500 ký tự và chạy đủ quy trình hoàn kho/voucher/tiền/điểm).
5. **Transaction:** `updateOrderStatus` và `cancelOrder` chạy `@Transactional(isolation = READ_COMMITTED)`; hai Admin thao tác cùng lúc thì người đến sau đọc trạng thái mới và nhận `409`.
6. **Test `UC4` phải sửa theo:** `UnpaidOrderExpirationSchedulerTest` dựng `OrderCancellationService` **thật** với repository giả lập để giữ nguyên các kiểm tra kho và voucher của `TC-UC4-37`; `OrderCheckoutServiceTest` thêm `OrderStatusHistoryRepository` vào constructor.
7. **Trang kết quả VNPAY của đơn bị hủy sau khi đã trả tiền (`processReturnCallback`):** trước UC7, đơn `CANCELLED` có giao dịch thành công chắc chắn là trả tiền trễ. Nay Admin hủy được đơn đã `PAID`, nên khi giao dịch đã `SUCCESS` từ trước và đơn đang `CANCELLED` + `REFUNDED` thì trả `late_payment_detected = false`, `payment_succeeded = false`, câu `"Đơn hàng đã bị hủy sau khi thanh toán. SmartPC đang hoàn tiền cho bạn."`, không ghi lại giao dịch và không ghi log trả tiền trễ.

---

## 4. Đặc tả REST API (`ROLE_ADMIN`)

### 4.1. `PATCH /api/v1/admin/orders/{orderId}/status`
* **Request (`CONFIRMED` / `SHIPPING` / `DELIVERED`):**
```json
{
  "status": "SHIPPING",
  "shipping_carrier": "Giao Hàng Nhanh (GHN)",
  "tracking_code": "GHN88291045",
  "note": "Đã bàn giao kiện bọc chống sốc ESD cho shipper"
}
```
* **Response (`200 OK`):** `ApiResponse<AdminOrderDetailDTO>` (chứa `status`, `payment_status`, `shipping_carrier`, `tracking_code`, `status_history` đã cập nhật).

### 4.2. `POST /api/v1/admin/orders/{orderId}/cancel`
* **Request:**
```json
{
  "cancel_reason": "Đơn vị vận chuyển không giao được sau 3 lần liên hệ"
}
```
* **Response (`200 OK`):** `ApiResponse<AdminOrderDetailDTO>` với `status = CANCELLED`, `stock_restored = true`, `payment_status = REFUNDED` (nếu trước đó `PAID`), `cancel_reason`, `cancelled_at`, `refunded_at`.

---

## 5. Delta DDL & Chỉ mục

Sử dụng DDL tập trung tại Master DD §2.1 (`V20__admin_order_management.sql`).

---

## 6. Kịch bản Kiểm thử (`OrderStatusTransitionValidatorTest` & `OrderAdminWorkflowServiceTest`)

| Mã Test Case | Phạm vi | Đầu vào / Thao tác | Kết quả kỳ vọng |
| :--- | :--- | :--- | :--- |
| `TC-UC7-07` | Happy path chuỗi trạng thái COD | `PENDING -> CONFIRMED -> SHIPPING (GHN/TRACK1) -> DELIVERED` | Cập nhật đủ timestamps, lưu 3 dòng `OrderStatusHistory`, phát 3 `OrderStatusChangedEvent`; ở bước `DELIVERED` tự đổi `UNPAID -> PAID` + `paid_at` |
| `TC-UC7-08` | Chặn nhảy cóc & đi lùi trạng thái | `PENDING -> SHIPPING`, `PENDING -> DELIVERED`, `CONFIRMED -> PENDING`, `SHIPPING -> CONFIRMED`, `CONFIRMED -> CONFIRMED` | Đều ném `409 ORDER_INVALID_STATUS_TRANSITION`, không lưu DB |
| `TC-UC7-09` | Chặn sửa đơn Terminal | Cập nhật hoặc hủy đơn đang `DELIVERED` hoặc `CANCELLED` | Ném `409 ORDER_ALREADY_TERMINAL` |
| `TC-UC7-10` | Chặn xác nhận đơn VNPAY chưa thanh toán | `PENDING -> CONFIRMED` trên đơn `payment_gateway = VNPAY`, `payment_status = UNPAID` | Ném `409 ORDER_PAYMENT_NOT_VERIFIED`; khi `PAID` thì cho phép `CONFIRMED` |
| `TC-UC7-11` | Hủy đơn `PENDING` (COD + Voucher + Điểm) | `cancelOrder` với lý do hợp lệ | Hoàn kho theo thứ tự `product_id ASC`, đặt `stock_restored = true`, gọi `releaseVoucherAtomically`, gọi `reversePointsForOrder`, giữ `UNPAID`, ghi history & phát event |
| `TC-UC7-12` | Hủy đơn `CONFIRMED` đã thanh toán VNPAY (`PAID`) | `cancelOrder` trên đơn `PAID` | Hoàn kho + voucher + điểm, chuyển `payment_status = REFUNDED`, đặt `refunded_at`, ghi history (`from_payment_status = PAID -> REFUNDED`); event có `fromStatus = CONFIRMED`, `fromPaymentStatus = PAID`; `email_status = PENDING` |
| `TC-UC7-13` | Hủy đơn `SHIPPING` (Boom hàng/Hoàn trả) | `cancelOrder` khi `status = SHIPPING` | Cho phép hủy, hoàn kho nguyên tử, ghi `cancel_reason` & phát event |
| `TC-UC7-14` | Chống hoàn kho 2 lần (`stock_restored = true`) | Đơn có sẵn `stock_restored = true` (hoặc gọi hủy lại) | Không cộng tồn kho thêm lần 2; lần hủy thứ 2 bị chặn `409 ORDER_ALREADY_TERMINAL` |
| `TC-UC7-15` | Validate lý do hủy bắt buộc | `cancel_reason = ""` hoặc `"hủy"` (`< 5` ký tự) | Ném `400 ORDER_CANCEL_REASON_REQUIRED` |
| `TC-UC7-16` | Hoàn kho khi sản phẩm đã ngừng bán | `Product` có `is_active = false`, `stock = 2`, hủy đơn qty `3` | Dùng `findAllByIdsForUpdateOrderByIdAsc` hoàn đúng `stock = 5` |
| `TC-UC7-29` | Lịch sử khi tạo đơn & khách tự hủy (`OrderCheckoutServiceTest`) | Checkout COD thành công; khách / Admin gọi `cancelUnpaidOrder` | Lưu 1 history `null -> PENDING` (`CUSTOMER`); gọi scheduler với đúng `OrderActor` và lý do theo bảng §3.2 |
| `TC-UC7-30` | Scheduler dùng chung luồng hủy (`UnpaidOrderExpirationSchedulerTest`) | Đơn VNPAY quá hạn; đơn quá hạn nhưng đã `stock_restored = true` | Đơn 1: hoàn kho, `cancelled_at`, `cancel_reason`, history `SYSTEM`; Đơn 2: hủy nhưng không cộng kho |
| `TC-UC7-35` | Ủy quyền hủy & vận đơn mặc định | `updateOrderStatus` với `CANCELLED` + `note` hợp lệ, rồi `note` rỗng; `SHIPPING` không nhập hãng với `SMARTSPEED_2H`; `CONFIRMED` kèm `tracking_code` | Chạy đủ luồng hủy với lý do lấy từ `note`; `note` rỗng ném `400 ORDER_CANCEL_REASON_REQUIRED`; hãng là `SmartSpeed 2H`; `tracking_code` bị bỏ qua |
| `TC-UC7-36` | Phân quyền & dữ liệu xấu của 2 endpoint ghi (`OrderAdminControllerTest`) | `PATCH /status`, `POST /cancel` không token / token `USER`; `status` thiếu; `shipping_carrier` hoặc `tracking_code` 101 ký tự; `note` 501 ký tự | `401` / `403`, không gọi service; `400 VALIDATION_ERROR` kèm `errors[].field` |
| `TC-UC7-52` | Mở lại trang kết quả VNPAY sau khi Admin hủy đơn đã trả tiền (`VNPayPaymentServiceTest`) | Đơn `CANCELLED` + `REFUNDED`, giao dịch đã `SUCCESS`, bật và tắt `allow-return-url-confirmation`; đơn hủy khi chưa trả rồi tiền mới về | `late_payment_detected = false` + câu đang hoàn tiền, không lưu gì; trường hợp sau vẫn `late_payment_detected = true` |
| `TC-UC7-32` | Hủy đồng thời trên MySQL thật (`OrderCancelConcurrencyIT`, Testcontainers) | Đơn COD có voucher và điểm; 2 luồng cùng gọi `cancelOrder` | 1 luồng thành công, 1 luồng `409 ORDER_ALREADY_TERMINAL`; kho, `used_count` và điểm chỉ hoàn 1 lần; đọc lại DB thấy đủ `cancel_reason`, `cancelled_at`, history |
