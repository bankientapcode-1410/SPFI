# SUB-DD `7.8.1`: Truy vấn, Lọc, KPI, Chi tiết Đơn hàng & Cầu nối Rủi ro Người dùng

> **Agent Context Card (Đọc nhanh phạm vi trước khi code)**
> * **Parent DD:** [dd-uc7-order-user-admin.md](../dd-uc7-order-user-admin.md) *(đọc Mục 2 Shared Contracts: `V20`, `ErrorCode.ORDER_INVALID_FILTER`, `Order`, `OrderStatusHistory`, `OrderRepository`)*
> * **WBS:** `7.8.1` — API Tra cứu danh sách đơn hàng đa tiêu chí, thống kê KPI theo trạng thái, xem chi tiết đầy đủ, ghi chú nội bộ Admin & đối soát tỷ lệ hủy đơn của Người dùng (`UC7 - 7b`)
> * **Owned Files:** `OrderAdminSpecifications.java`, `OrderAdminMapper.java`, `OrderAdminQueryService.java`, `OrderAdminController.java` *(chỉ các endpoint `GET` & `PATCH /note`)*, `AdminOrderFilterCriteria.java`, `UpdateOrderNoteRequest.java`, `AdminOrderSummaryDTO.java`, `AdminOrderDetailDTO.java`, `AdminOrderStatsDTO.java`, `OrderStatusHistoryDTO.java`, `AdminOrderCustomerDTO.java`, `AdminPaymentTransactionDTO.java`, mở rộng read-only tại `UserOrderStats.java`, `UserOrderReadRepository.java`, `AdminUserDTO.java`, `UserOrderSummaryDTO.java`, `UserAdminService.java`
> * **Shared / Read-only Dependencies:** `Order`, `OrderDetail`, `OrderStatusHistory`, `OrderRepository` (`JpaSpecificationExecutor<Order>`), `OrderDetailRepository`, `OrderStatusHistoryRepository`, `PaymentTransactionRepository`, `UserRepository` (`Wave 0`)
> * **Test Target:** `OrderAdminQueryServiceTest.java` (`TC-UC7-01` $\rightarrow$ `TC-UC7-06`), `OrderAdminControllerTest.java` (`TC-UC7-31`), `UserAdminServiceTest.java` (`TC-UC7-33`)
> * **DD Check:** PASS (2026-12-26) — đã đối chiếu: Master DD, `dd-uc0`, `dd-uc4`, code

---

## 1. Mục tiêu & Phạm vi (`WBS 7.8.1`)

Cung cấp tầng đọc (Read/Audit) toàn diện cho Quản trị viên xử lý đơn hàng và phát hiện khách hàng có hành vi boom hàng nhiều lần (`UC7 - 7b`):
1. **Tra cứu & Lọc Danh sách Đơn hàng (`GET /api/v1/admin/orders`):** Hỗ trợ tìm theo từ khóa (`order_code`, `recipient_name`, `phone`, `recipient_email`), trạng thái đơn (`status`), trạng thái thanh toán (`payment_status`), phương thức thanh toán (`payment_method`), lọc theo `user_id`, lọc đơn có bỏ qua cảnh báo tương thích (`compatibility_bypassed`), khoảng thời gian (`from_date`, `to_date`), phân trang và sắp xếp ổn định.
2. **Thống kê KPI Toàn hệ thống (`GET /api/v1/admin/orders/stats`):** Trả chính xác số lượng đơn theo từng trạng thái (`PENDING`, `CONFIRMED`, `SHIPPING`, `DELIVERED`, `CANCELLED`), số đơn VNPAY đang chờ thanh toán (`PENDING` + `UNPAID`, không tính đơn đã hủy) và số đơn bỏ qua cảnh báo tương thích trong toàn DB (không bị sai lệch theo trang hiện tại).
3. **Chi tiết Đơn hàng Admin (`GET /api/v1/admin/orders/{orderId}`):** Gom đầy đủ danh sách linh kiện (`items`), snapshot tương thích phần cứng (`compatibility_snapshot`), danh sách giao dịch cổng thanh toán (`payment_transactions`), timeline lịch sử chuyển trạng thái (`status_history`), và hồ sơ rủi ro khách hàng (`customer_summary` với `total_orders`, `cancelled_orders`, `delivered_orders`, `failed_deliveries`, `high_cancel_risk`).
4. **Ghi chú Nội bộ Admin (`PATCH /api/v1/admin/orders/{orderId}/note`):** Cho phép lưu ghi chú đối soát kho/thanh toán mà không thay đổi trạng thái đơn và không gửi email khách hàng.
5. **Cầu nối Rủi ro Tài khoản (`UC7 - 7b`):** Mở rộng `UserOrderReadRepository` và `AdminUserDTO` (từ `DD-UC0-AUTH-SECURITY`) bổ sung `cancelled_order_count`, `delivered_order_count`, `failed_delivery_count`, `high_cancel_risk`, `loyalty_points`, `member_tier` để màn hình `/admin/users` đánh dấu ngay tài khoản có dấu hiệu boom hàng; đồng thời sửa kiểu `Long` và bổ sung `order_code`, `cancel_reason`, `shipping_carrier`, `tracking_code` cho `UserOrderSummaryDTO` trên trang `/account`.

---

## 2. Sơ đồ Lớp & Tuần tự Cục bộ

### 2.1. Class Diagram
```mermaid
classDiagram
    class OrderAdminController {
        -OrderAdminQueryService queryService
        +getOrders(...) ApiResponse~PageResponse~AdminOrderSummaryDTO~~
        +getOrderStats() ApiResponse~AdminOrderStatsDTO~
        +getOrderDetail(String orderId) ApiResponse~AdminOrderDetailDTO~
        +updateAdminNote(String orderId, UpdateOrderNoteRequest) ApiResponse~AdminOrderDetailDTO~
    }
    class OrderAdminQueryService {
        -OrderRepository orderRepository
        -OrderDetailRepository orderDetailRepository
        -OrderStatusHistoryRepository historyRepository
        -PaymentTransactionRepository paymentTransactionRepository
        -UserRepository userRepository
        -UserOrderReadRepository userOrderReadRepository
        -OrderAdminMapper mapper
        +getOrders(AdminOrderFilterCriteria, int page, int size) PageResponse~AdminOrderSummaryDTO~
        +getOrderStats() AdminOrderStatsDTO
        +getOrderDetail(String orderId) AdminOrderDetailDTO
        +updateAdminNote(String orderId, String adminNote) AdminOrderDetailDTO
    }
    class OrderAdminSpecifications {
        +buildFilter(AdminOrderFilterCriteria, LocalDate from, LocalDate to) Specification~Order~
    }
    class OrderAdminMapper {
        +toSummaryDto(Order, long itemCount) AdminOrderSummaryDTO
        +toDetailDto(Order, List~OrderStatusHistory~, List~PaymentTransaction~, AdminOrderCustomerDTO) AdminOrderDetailDTO
    }
    OrderAdminController --> OrderAdminQueryService
    OrderAdminQueryService --> OrderAdminSpecifications
    OrderAdminQueryService --> OrderAdminMapper
```

### 2.2. Sequence Diagram: Xem Chi tiết Đơn hàng & Đánh giá Rủi ro Khách hàng
```mermaid
sequenceDiagram
    autonumber
    actor Admin as Quản trị viên
    participant Ctrl as OrderAdminController
    participant Svc as OrderAdminQueryService
    participant DB as MySQL (orders, history, payment_tx, users)

    Admin->>Ctrl: GET /api/v1/admin/orders/{orderId} (JWT ROLE_ADMIN)
    Ctrl->>Svc: getOrderDetail(orderId)
    Svc->>DB: findWithDetailsByOrderId(orderId)
    alt Không tìm thấy đơn
        Svc-->>Ctrl: 404 ORDER_NOT_FOUND
    else Tìm thấy đơn
        Svc->>DB: findByOrderIdOrderByCreatedAtAsc(orderId) [order_status_history]
        Svc->>DB: findByOrder_OrderIdOrderByCreatedAtDesc(orderId) [payment_transactions]
        opt order.userId != null (Đơn thành viên)
            Svc->>DB: findById(order.userId) + countOrderStatsByUserIds([order.userId])
            Svc->>Svc: UserOrderStats.highCancelRisk() (§3.1.5)
        end
        Svc-->>Ctrl: AdminOrderDetailDTO
        Ctrl-->>Admin: 200 OK
    end
```

---

## 3. Thiết kế Logic, Validation & Quy tắc Nghiệp vụ

### 3.1. Quy tắc Lọc & Sắp xếp (`OrderAdminQueryService` & `OrderAdminSpecifications`)
1. **Whitelist tham số `sort` (`AGENTS.md` §6):** Chỉ chấp nhận `{newest, oldest, price_asc, price_desc}` (mặc định `newest` nếu rỗng/null; với đơn hàng, "giá" là `total_amount`). Nếu truyền giá trị ngoài whitelist $\rightarrow$ ném `BusinessException(ErrorCode.ORDER_INVALID_FILTER)` (`400`):
   * `newest`: `createdAt DESC, orderId ASC`
   * `oldest`: `createdAt ASC, orderId ASC`
   * `price_asc`: `totalAmount ASC, orderId ASC`
   * `price_desc`: `totalAmount DESC, orderId ASC`
2. **Kiểm tra khoảng ngày (`from_date`, `to_date` định dạng ISO `yyyy-MM-dd`):**
   * Controller và `AdminOrderFilterCriteria` giữ 2 tham số này ở dạng `String`, `OrderAdminQueryService` tự `LocalDate.parse`, để ngày sai định dạng trả đúng `ORDER_INVALID_FILTER` thay vì `BAD_REQUEST`.
   * `from_date` chuyển thành `fromDate.atStartOfDay()`, `to_date` chuyển thành `toDate.plusDays(1).atStartOfDay()` (exclusive upper bound).
   * Nếu `from_date > to_date` hoặc sai định dạng ngày $\rightarrow$ ném `ErrorCode.ORDER_INVALID_FILTER` (`400`).
   * Ngày tính theo giờ của máy chạy backend, nên backend phải chạy giờ Việt Nam: container Docker đặt `TZ: Asia/Ho_Chi_Minh` ([dd-local-dev-automation.md](../dd-local-dev-automation.md) §5.5).
   * Giá trị enum sai (`status`, `payment_status`, `payment_method`) do `GlobalExceptionHandler` trả `400 BAD_REQUEST`.
3. **Tìm kiếm từ khóa `search`:** Escape wildcard `\`, `%`, `_`, `LOWER(field) LIKE %q%` trên 4 cột: `orderCode`, `recipientName`, `phone`, `recipientEmail`. Checkout lưu số điện thoại đúng như khách nhập (`0988123456` hoặc `+84988123456`), nên khi từ khóa là số điện thoại Việt Nam đầy đủ (bỏ khoảng trắng, dấu chấm, gạch ngang; đầu `0`, `84` hoặc `+84` kèm 9 số) thì cột `phone` so theo 9 số cuối.
4. **Phân trang an toàn & Tránh N+1:** `page = Math.max(0, page)`, `size = Math.min(Math.max(1, size), 100)`. Khi ánh xạ danh sách `Page<Order>` sang `AdminOrderSummaryDTO`, tính `item_count` (tổng `quantity`, giống trang `/account`) theo lô bằng `OrderDetailRepository.sumQuantityByOrderIds` (1 truy vấn `GROUP BY order_id`, tránh N+1).
5. **Quy tắc Cảnh báo Boom hàng (`UserOrderStats.HIGH_RISK_FAILED_DELIVERIES = 3`):**
   * Với thành viên (`user_id != null`): đếm `total_orders`, `cancelled_orders`, `delivered_orders`, `failed_deliveries` từ bảng `orders`. `failed_deliveries` là đơn bị hủy **sau khi đã giao cho vận chuyển** (`status = 'CANCELLED' AND shipped_at IS NOT NULL`).
   * `high_cancel_risk = failed_deliveries >= 3`. Đơn hủy vì hết hàng, vì quá hạn thanh toán VNPAY hoặc khách tự hủy trước khi giao **không** bị tính là boom hàng.
   * Ngưỡng chỉ nằm ở `UserOrderStats.highCancelRisk()`, dùng chung cho chi tiết đơn và danh sách tài khoản.
   * Với khách vãng lai (`user_id == null`): `customer_summary = null`, gắn cờ `is_guest_order = true`.
6. **Ghi chú Nội bộ (`updateAdminNote`):** `@Transactional` có quyền ghi (các hàm còn lại của service là `readOnly = true`). Lấy đơn bằng `findByIdForUpdate` (Master §2.1.1) để không ghi đè trạng thái vừa đổi. Trim chuỗi; cho phép xóa trắng (`null` hoặc `""` $\rightarrow$ lưu `null`); độ dài tối đa `1000` ký tự (`@Size(max = 1000)`, sai trả `400 VALIDATION_ERROR` kèm `errors[].field = adminNote`).

### 3.2. Cập nhật Read-only trên Module `user`
* `UserOrderReadRepository`:
  * Thay `countOrdersByUserIds` bằng `countOrderStatsByUserIds(List<String> userIds)` trả `Map<String, UserOrderStats>` gồm `(total, cancelled, delivered, failedDeliveries)` trong 1 truy vấn `GROUP BY user_id`; user chưa có đơn dùng `UserOrderStats.EMPTY`. Không nuốt lỗi truy vấn: trả `0` khi lỗi sẽ làm mất cảnh báo boom hàng.
  * `countOrdersByUserId` giữ nguyên, chỉ còn dùng để phân trang ở `findOrdersByUserId`.
  * Nâng `UserOrderSummaryDTO.totalAmount` & `discountAmount` từ `Integer` $\rightarrow$ `Long` (khớp cột `BIGINT` ở `V13`, tránh tràn số đơn > 2,14 tỷ đồng), bổ sung `order_code`, `cancel_reason`, `shipping_carrier`, `tracking_code`.
* `AdminUserDTO`: đổi `fromEntity(User, long)` thành `fromEntity(User, UserOrderStats)`; bổ sung `cancelled_order_count`, `delivered_order_count`, `failed_delivery_count`, `high_cancel_risk`, `loyalty_points`, `member_tier` (tương thích ngược hoàn toàn với các trường cũ).
* `UserAdminService`: cả danh sách và 4 hàm trả một tài khoản (`getUserDetail`, `updateUserStatus`, `updateUserRole`, `unlockUserTempLock`) đều lấy số liệu từ `countOrderStatsByUserIds`. `UserAdminServiceTest` đổi phần giả lập `countOrdersByUserId` theo hàm mới.

---

## 4. Đặc tả REST API (`ROLE_ADMIN`)

### 4.1. `GET /api/v1/admin/orders`
* **Query Params:** `search`, `status`, `payment_status`, `payment_method`, `user_id`, `compatibility_bypassed`, `from_date` (`yyyy-MM-dd`), `to_date` (`yyyy-MM-dd`), `sort` (`newest|oldest|price_asc|price_desc`), `page` (`0`), `size` (`20`).
* **Response (`200 OK`):** `ApiResponse<PageResponse<AdminOrderSummaryDTO>>` với mỗi phần tử gồm:
  `order_id`, `order_code`, `user_id`, `is_guest_order`, `recipient_name`, `phone`, `recipient_email`, `status`, `payment_method`, `payment_status`, `payment_gateway`, `shipping_method`, `shipping_carrier`, `tracking_code`, `total_amount`, `discount_amount`, `item_count`, `compatibility_bypassed`, `email_status`, `created_at`, `updated_at`.

### 4.2. `GET /api/v1/admin/orders/stats`
```json
{
  "success": true,
  "status_code": 200,
  "data": {
    "total_orders": 48,
    "pending_count": 7,
    "confirmed_count": 5,
    "shipping_count": 4,
    "delivered_count": 28,
    "cancelled_count": 4,
    "unpaid_vnpay_count": 2,
    "compatibility_bypassed_count": 3
  }
}
```

### 4.3. `GET /api/v1/admin/orders/{orderId}`
* **Response (`200 OK`):** `ApiResponse<AdminOrderDetailDTO>` gồm đúng các trường sau:
  * Định danh & người nhận: `order_id`, `order_code`, `user_id`, `is_guest_order`, `recipient_name`, `phone`, `recipient_email`, `shipping_address`.
  * Trạng thái & thanh toán: `status`, `payment_method`, `payment_status`, `payment_gateway`, `payment_channel`, `payment_expires_at`, `email_status`.
  * Vận chuyển: `shipping_method`, `shipping_carrier`, `tracking_code`.
  * Tiền: `subtotal_amount`, `discount_amount`, `shipping_fee`, `total_amount`, `voucher_code`, `points_earned`, `points_awarded_at`.
  * Ghi chú & cờ: `note`, `cancel_reason`, `admin_note`, `stock_restored`, `compatibility_bypassed`.
  * Mốc thời gian: `created_at`, `updated_at`, `paid_at`, `confirmed_at`, `shipped_at`, `delivered_at`, `cancelled_at`, `refunded_at`.
  * Lồng nhau: `items[]` (dùng lại `OrderDetailItemDTO`), `compatibility_snapshot`, `payment_transactions[]`, `status_history[]`, `customer_summary`.
* **Phần tử lồng nhau:**
  * `compatibility_snapshot`: object JSON đúng như đã lưu (`@JsonRawValue`), có `errors[].message`, `warnings[].message`; `null` nếu đơn không có. Checkout lưu `{}` khi không có kết quả kiểm tra, nên Frontend phải coi `errors` và `warnings` là tùy chọn.
  * `payment_transactions[]` (`AdminPaymentTransactionDTO`): `transaction_id`, `gateway`, `vnp_txn_ref`, `amount`, `status` (`PENDING|SUCCESS|FAILED|EXPIRED`), `vnp_transaction_no`, `vnp_bank_code`, `vnp_response_code`, `created_at`. **Không** trả `raw_callback_params`.
  * `status_history[]` (`OrderStatusHistoryDTO`, cũ đến mới): `from_status`, `to_status`, `from_payment_status`, `to_payment_status`, `changed_by_name`, `actor_type`, `reason`, `shipping_carrier`, `tracking_code`, `created_at`.
  * `customer_summary` (`AdminOrderCustomerDTO`): `user_id`, `name`, `email`, `phone`, `is_active`, `member_tier`, `loyalty_points`, `total_orders`, `cancelled_orders`, `delivered_orders`, `failed_deliveries`, `high_cancel_risk`.
* Mọi mốc thời gian định dạng `yyyy-MM-dd'T'HH:mm:ss`. **Không** trả `guest_access_token_hash`, `idempotency_key`.

### 4.4. `PATCH /api/v1/admin/orders/{orderId}/note`
* **Request:** `{ "admin_note": "Đã gọi xác nhận địa chỉ giao giờ hành chính" }`
* **Response (`200 OK`):** `ApiResponse<AdminOrderDetailDTO>`.

---

> Các trường `refundable`, `refund`, `refund_attention`, `refund_attention_count` và bộ lọc `refund_attention` do [`7.8.6`](dd-uc7-vnpay-refund.md) §4 thêm vào các API trên.

---

## 5. Delta DDL & Chỉ mục

Sử dụng các cột và chỉ mục đã khai báo ở Master DD §2.1 (`V20__admin_order_management.sql`): `idx_orders_created`, `idx_orders_status_created`, `idx_orders_payment_status_created`, `idx_order_history_order_created`.

---

## 6. Kịch bản Kiểm thử (`OrderAdminQueryServiceTest`)

| Mã Test Case | Phạm vi | Đầu vào / Thao tác | Kết quả kỳ vọng |
| :--- | :--- | :--- | :--- |
| `TC-UC7-01` | Lọc đa tiêu chí & Tìm kiếm | `search="SPC2026"`, `status=PENDING`, `payment_status=PAID`, `sort=price_desc` | Trả đúng trang `AdminOrderSummaryDTO`, đếm `item_count` theo batch không N+1 |
| `TC-UC7-02` | Validate tham số lọc xấu | `sort="hack_sql"` hoặc `from_date="2026-12-25" > to_date="2026-12-20"` | Ném `BusinessException(ORDER_INVALID_FILTER)` (`400`) |
| `TC-UC7-51` | Tìm theo số điện thoại | `0988123456`, `+84988123456`, `0988 123 456`, `0988.123.456`; `0988`, `SPC-2026`, `Nguyễn Văn A` | 4 giá trị đầu cùng so `phone` theo `988123456`; các giá trị sau so nguyên văn |
| `TC-UC7-03` | KPI thống kê toàn hệ thống | DB có đủ 5 trạng thái + 2 đơn VNPAY `PENDING`/`UNPAID` + 1 đơn `compatibility_bypassed`; một trạng thái không có đơn nào | `getOrderStats()` trả chính xác từng bộ đếm và tổng `total_orders`; trạng thái không có đơn trả `0` |
| `TC-UC7-04` | Chi tiết đơn thành viên có rủi ro boom hàng | Đơn của User có `failed_deliveries = 3`, có `payment_transactions` & `status_history` | `getOrderDetail()` trả đủ `items`, `payment_transactions`, `status_history`, `customer_summary.high_cancel_risk = true` |
| `TC-UC7-05` | Chi tiết đơn Guest & Đơn không tồn tại | Đơn `user_id = null` và `orderId = "missing"` | Đơn Guest trả `is_guest_order = true`, `customer_summary = null`; đơn thiếu ném `404 ORDER_NOT_FOUND` |
| `TC-UC7-06` | Cập nhật ghi chú nội bộ Admin | `updateAdminNote(orderId, "  Đã kiểm tra kho  ")` và chuỗi rỗng | Lưu trimmed note (hoặc `null` nếu rỗng), giữ nguyên `status`, dùng `findByIdForUpdate`, không publish email event |
| `TC-UC7-31` | Phân quyền & dữ liệu xấu (`OrderAdminControllerTest`) | Gọi `/api/v1/admin/orders` không token / token `USER` / token `ADMIN`; `PATCH /note` 1001 ký tự; `status=ABC` | `401 UNAUTHORIZED` / `403 FORBIDDEN` / `200`; `400 VALIDATION_ERROR`; `400 BAD_REQUEST` |
| `TC-UC7-33` | Cảnh báo boom hàng ở danh sách tài khoản (`UserAdminServiceTest`) | User A: 3 đơn hủy, `shipped_at` đều rỗng; User B: 3 đơn hủy sau khi giao; User C chưa có đơn | A: `cancelled_order_count = 3`, `high_cancel_risk = false`; B: `high_cancel_risk = true`; C: mọi bộ đếm `0` |
