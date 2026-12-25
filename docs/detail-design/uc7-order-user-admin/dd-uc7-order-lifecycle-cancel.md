# SUB-DD `7.8.2`: Máy Trạng thái Đơn hàng & Hủy đơn ACID (Hoàn kho, Voucher, Hoàn tiền & Điểm thưởng)

> **Agent Context Card (Đọc nhanh phạm vi trước khi code)**
> * **Parent DD:** [dd-uc7-order-user-admin.md](../dd-uc7-order-user-admin.md) *(đọc Mục 2 Shared Contracts: `V19`, 5 mã `ErrorCode`, FSM §2.3, `OrderStatusChangedEvent`)*
> * **WBS:** `7.8.2` — Xử lý luồng cập nhật trạng thái `PENDING -> CONFIRMED -> SHIPPING -> DELIVERED` và luồng Hủy đơn hàng `CANCELLED` (UC7 - 7a & boom hàng) đảm bảo tính nguyên tử ACID
> * **Owned Files:** `OrderStatusTransitionValidator.java`, `OrderAdminWorkflowService.java`, `UpdateOrderStatusRequest.java`, `CancelOrderRequest.java`, `OrderAdminController.java` *(chỉ bổ sung `PATCH /{orderId}/status` & `POST /{orderId}/cancel`)*, `OrderCheckoutService.java` *(ghi mốc history đầu tiên `null -> PENDING`)*, `UnpaidOrderExpirationScheduler.java` *(kiểm tra & đánh dấu `stock_restored = true`, ghi `cancelled_at`, `cancel_reason`, history)*, `OrderMapper.java`, `OrderResponseDTO.java` *(bổ sung `shipping_carrier`, `tracking_code`, `cancel_reason`, các timestamp trạng thái)*
> * **Shared / Read-only Dependencies:** `Order`, `OrderDetail`, `OrderStatusHistory`, `OrderRepository.findByIdForUpdate`, `OrderStatusHistoryRepository`, `ProductRepository.findAllByIdsForUpdateOrderByIdAsc`, `VoucherRepository.releaseVoucherAtomically`, `PaymentTransactionRepository.expirePendingByOrderId`, `LoyaltyService`, `OrderAdminQueryService` (`Wave 0` & `Wave 1`)
> * **Test Target:** `OrderStatusTransitionValidatorTest.java`, `OrderAdminWorkflowServiceTest.java` (`TC-UC7-07` $\rightarrow$ `TC-UC7-16`)

---

## 1. Mục tiêu & Phạm vi (`WBS 7.8.2`)

Hiện thực hóa lõi nghiệp vụ xử lý đơn hàng của Quản trị viên theo đúng Sơ đồ hoạt động `UC7` (`sdd.md` §1.1):
1. **Kiểm soát Máy Trạng thái Nghiêm ngặt (Strict FSM):** Chặn tuyệt đối nhảy cóc trạng thái (`PENDING -> DELIVERED`), đi lùi trạng thái (`SHIPPING -> CONFIRMED`), và sửa đổi các đơn đã kết thúc (`DELIVERED`, `CANCELLED`).
2. **Xác minh Thanh toán trước Xác nhận:** Đơn thanh toán trực tuyến qua `VNPAY` ở trạng thái `UNPAID` không thể chuyển `CONFIRMED`; đơn `COD`/`INSTALLMENT` chuyển `DELIVERED` tự động ghi nhận `payment_status = PAID`, `paid_at = NOW()`.
3. **Hủy đơn ACID Toàn diện (`UC7 - 7a` & Hoàn trả Boom hàng):** Trong 1 giao dịch ACID dưới khóa bi quan `orders FOR UPDATE` và `products FOR UPDATE ORDER BY product_id ASC`:
   * Bắt buộc lý do hủy (`cancel_reason` 5–500 ký tự).
   * Hoàn lại chính xác số lượng tồn kho vào `products` (kể cả sản phẩm đã tắt `is_active = false`), chống hoàn trùng bằng cờ `stock_restored`.
   * Hoàn lại lượt sử dụng mã giảm giá (`voucher_code`) nếu đơn có áp voucher.
   * Nếu đơn đã thanh toán (`PAID`) $\rightarrow$ tự động chuyển `payment_status = REFUNDED` & ghi `refunded_at`; hủy các giao dịch VNPAY `PENDING` còn treo.
   * Nếu là đơn thành viên đã cộng điểm thưởng (`UC9`) $\rightarrow$ gọi `loyaltyService.reversePointsForOrder(order)` để hoàn điểm & tính lại hạng thành viên.
4. **Audit Trail & Domain Event:** Mọi chuyển đổi trạng thái đều lưu vào `order_status_history` và phát `OrderStatusChangedEvent` để Sub-DD `7.8.3` gửi email bất đồng bộ sau khi DB commit.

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
        +validateForwardTransition(Order order, OrderStatus targetStatus, UpdateOrderStatusRequest req) void
        +validateCancellation(Order order, String cancelReason) String
    }
    class OrderAdminWorkflowService {
        -OrderRepository orderRepository
        -OrderStatusHistoryRepository historyRepository
        -ProductRepository productRepository
        -VoucherRepository voucherRepository
        -PaymentTransactionRepository paymentTransactionRepository
        -LoyaltyService loyaltyService
        -OrderStatusTransitionValidator validator
        -OrderAdminQueryService queryService
        -ApplicationEventPublisher eventPublisher
        +updateOrderStatus(String orderId, UpdateOrderStatusRequest, String adminId, String adminName) AdminOrderDetailDTO
        +cancelOrder(String orderId, CancelOrderRequest, String adminId, String adminName) AdminOrderDetailDTO
    }
    OrderAdminController --> OrderAdminWorkflowService
    OrderAdminWorkflowService --> OrderStatusTransitionValidator
    OrderAdminWorkflowService --> LoyaltyService
```

### 2.2. Sequence Diagram: Admin Hủy đơn ACID & Hoàn kho / Voucher / Tiền / Điểm (`UC7 - 7a`)
```mermaid
sequenceDiagram
    autonumber
    actor Admin as Quản trị viên
    participant Ctrl as OrderAdminController
    participant Svc as OrderAdminWorkflowService
    participant Val as OrderStatusTransitionValidator
    participant DB as MySQL (orders, products, vouchers, history)
    participant Loy as LoyaltyService (UC9)
    participant Evt as EventPublisher (AFTER_COMMIT)

    Admin->>Ctrl: POST /api/v1/admin/orders/{id}/cancel {cancel_reason}
    Ctrl->>Svc: cancelOrder(id, req, adminId, adminName)
    Note over Svc,DB: @Transactional (READ_COMMITTED)
    Svc->>DB: SELECT ... FROM orders WHERE order_id=? FOR UPDATE
    Svc->>Val: validateCancellation(order, req.cancelReason)
    alt Terminal (DELIVERED/CANCELLED) hoặc thiếu lý do
        Val-->>Ctrl: 409 ORDER_ALREADY_TERMINAL / 400 ORDER_CANCEL_REASON_REQUIRED
    else Hợp lệ (PENDING | CONFIRMED | SHIPPING)
        opt !order.stockRestored
            Svc->>DB: findAllByIdsForUpdateOrderByIdAsc(sortedProductIds)
            Svc->>DB: Cộng stock_quantity += qty; saveAll(products)
            Svc->>Svc: order.stockRestored = true
        end
        opt order.voucherCode != null
            Svc->>DB: voucherRepository.releaseVoucherAtomically(voucherCode)
        end
        Svc->>DB: paymentTransactionRepository.expirePendingByOrderId(orderId)
        opt order.paymentStatus == PAID
            Svc->>Svc: order.paymentStatus = REFUNDED; order.refundedAt = NOW()
        end
        Svc->>Svc: order.status = CANCELLED; order.cancelReason = reason; order.cancelledAt = NOW()
        Svc->>DB: orderRepository.save(order)
        opt order.userId != null && pointsAwardedAt != null && pointsEarned > 0
            Svc->>Loy: reversePointsForOrder(order)
        end
        Svc->>DB: INSERT order_status_history (fromStatus -> CANCELLED, ADMIN)
        Svc->>Evt: publishEvent(OrderStatusChangedEvent)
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
   * Trim chuỗi; nếu null hoặc độ dài `< 5` hoặc `> 500` $\rightarrow$ ném `BusinessException(ErrorCode.ORDER_CANCEL_REASON_REQUIRED)` (`400`).
5. **Kiểm tra Thông tin Vận đơn (khi chuyển `SHIPPING`):**
   * `shipping_carrier` (tùy chọn, tối đa `100` ký tự; nếu để trống khi `shipping_method == SMARTSPEED_2H` mặc định `"SmartSpeed 2H"`), `tracking_code` (tùy chọn, tối đa `100` ký tự), `note` (lý do/ghi chú history, tùy chọn tối đa `500` ký tự).

### 3.2. Thứ tự Khóa & Nhất quán Đồng bộ với `UC4`
1. **Thứ tự khóa bất biến (Deadlock Prevention):**
   * Luôn khóa `orders` trước (`findByIdForUpdate`), sau đó khóa `products` theo thứ tự tăng dần `product_id ASC` (`findAllByIdsForUpdateOrderByIdAsc`), sau đó `vouchers`, sau đó `users` (trong `LoyaltyService`).
   * `OrderCheckoutService` khóa `products` (ASC) $\rightarrow$ `vouchers` $\rightarrow$ tạo `orders` mới (chưa tồn tại) $\rightarrow$ khóa `users`, nên không tạo vòng khóa với luồng hủy đơn trên đơn đã commit.
2. **Đồng bộ `UnpaidOrderExpirationScheduler` (`UC4`):**
   * Trước khi hoàn kho trong `cancelUnpaidOrderAndRestoreStock`, kiểm tra `if (!Boolean.TRUE.equals(order.getStockRestored()))` rồi đặt `order.setStockRestored(true)`, `order.setCancelledAt(LocalDateTime.now())`, `order.setCancelReason("Đơn hàng VNPAY quá hạn thanh toán hoặc được hủy trước khi thanh toán")`, và lưu 1 bản ghi `OrderStatusHistory` (`PENDING -> CANCELLED`, `actor_type = SYSTEM`).
3. **Đồng bộ `OrderCheckoutService` (`UC4`):**
   * Sau `orderRepository.saveAndFlush(order)`, ghi 1 bản ghi `OrderStatusHistory` khởi tạo (`from_status = null`, `to_status = PENDING`, `to_payment_status = order.paymentStatus`, `changed_by_user_id = order.userId`, `changed_by_name = order.recipientName`, `actor_type = CUSTOMER`, `reason = "Khách hàng tạo đơn hàng"`).
4. **Ủy quyền nhất quán trên Endpoint:** Nếu client gửi `PATCH /api/v1/admin/orders/{id}/status` với `status = CANCELLED`, `OrderAdminWorkflowService` tự động ủy quyền sang `cancelOrder(...)` (vẫn bắt buộc `cancel_reason` / `note` 5–500 ký tự và chạy đủ quy trình hoàn kho/voucher/tiền/điểm).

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
  "cancel_reason": "Khách hàng từ chối nhận hàng (boom hàng) sau 3 lần liên hệ giao",
  "admin_note": "Đã nhập lại kho nguyên seal"
}
```
* **Response (`200 OK`):** `ApiResponse<AdminOrderDetailDTO>` với `status = CANCELLED`, `stock_restored = true`, `payment_status = REFUNDED` (nếu trước đó `PAID`), `cancel_reason`, `cancelled_at`, `refunded_at`.

---

## 5. Delta DDL & Chỉ mục

Sử dụng DDL tập trung tại Master DD §2.1 (`V19__admin_order_management.sql`).

---

## 6. Kịch bản Kiểm thử (`OrderStatusTransitionValidatorTest` & `OrderAdminWorkflowServiceTest`)

| Mã Test Case | Phạm vi | Đầu vào / Thao tác | Kết quả kỳ vọng |
| :--- | :--- | :--- | :--- |
| `TC-UC7-07` | Happy path chuỗi trạng thái COD | `PENDING -> CONFIRMED -> SHIPPING (GHN/TRACK1) -> DELIVERED` | Cập nhật đủ timestamps, lưu 3 dòng `OrderStatusHistory`, phát 3 `OrderStatusChangedEvent`; ở bước `DELIVERED` tự đổi `UNPAID -> PAID` + `paid_at` |
| `TC-UC7-08` | Chặn nhảy cóc & đi lùi trạng thái | `PENDING -> SHIPPING`, `PENDING -> DELIVERED`, `CONFIRMED -> PENDING`, `SHIPPING -> CONFIRMED` | Đều ném `409 ORDER_INVALID_STATUS_TRANSITION`, không lưu DB |
| `TC-UC7-09` | Chặn sửa đơn Terminal | Cập nhật hoặc hủy đơn đang `DELIVERED` hoặc `CANCELLED` | Ném `409 ORDER_ALREADY_TERMINAL` |
| `TC-UC7-10` | Chặn xác nhận đơn VNPAY chưa thanh toán | `PENDING -> CONFIRMED` trên đơn `payment_gateway = VNPAY`, `payment_status = UNPAID` | Ném `409 ORDER_PAYMENT_NOT_VERIFIED`; khi `PAID` thì cho phép `CONFIRMED` |
| `TC-UC7-11` | Hủy đơn `PENDING` (COD + Voucher + Điểm) | `cancelOrder` với lý do hợp lệ | Hoàn kho theo thứ tự `product_id ASC`, đặt `stock_restored = true`, gọi `releaseVoucherAtomically`, gọi `reversePointsForOrder`, giữ `UNPAID`, ghi history & phát event |
| `TC-UC7-12` | Hủy đơn `CONFIRMED` đã thanh toán VNPAY (`PAID`) | `cancelOrder` trên đơn `PAID` | Hoàn kho + voucher + điểm, chuyển `payment_status = REFUNDED`, đặt `refunded_at`, ghi history (`from_payment_status = PAID -> REFUNDED`) |
| `TC-UC7-13` | Hủy đơn `SHIPPING` (Boom hàng/Hoàn trả) | `cancelOrder` khi `status = SHIPPING` | Cho phép hủy, hoàn kho nguyên tử, ghi `cancel_reason` & phát event |
| `TC-UC7-14` | Chống hoàn kho 2 lần (`stock_restored = true`) | Đơn có sẵn `stock_restored = true` (hoặc gọi hủy lại) | Không cộng tồn kho thêm lần 2; lần hủy thứ 2 bị chặn `409 ORDER_ALREADY_TERMINAL` |
| `TC-UC7-15` | Validate lý do hủy bắt buộc | `cancel_reason = ""` hoặc `"hủy"` (`< 5` ký tự) | Ném `400 ORDER_CANCEL_REASON_REQUIRED` |
| `TC-UC7-16` | Hoàn kho khi sản phẩm đã ngừng bán | `Product` có `is_active = false`, `stock = 2`, hủy đơn qty `3` | Dùng `findAllByIdsForUpdateOrderByIdAsc` hoàn đúng `stock = 5` |
