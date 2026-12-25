# SUB-DD `7.8.1`: Truy vấn, Lọc, KPI, Chi tiết Đơn hàng & Cầu nối Rủi ro Người dùng

> **Agent Context Card (Đọc nhanh phạm vi trước khi code)**
> * **Parent DD:** [dd-uc7-order-user-admin.md](../dd-uc7-order-user-admin.md) *(đọc Mục 2 Shared Contracts: `V19`, `ErrorCode.ORDER_INVALID_FILTER`, `Order`, `OrderStatusHistory`, `OrderRepository`)*
> * **WBS:** `7.8.1` — API Tra cứu danh sách đơn hàng đa tiêu chí, thống kê KPI theo trạng thái, xem chi tiết đầy đủ, ghi chú nội bộ Admin & đối soát tỷ lệ hủy đơn của Người dùng (`UC7 - 7b`)
> * **Owned Files:** `OrderAdminSpecifications.java`, `OrderAdminMapper.java`, `OrderAdminQueryService.java`, `OrderAdminController.java` *(chỉ các endpoint `GET` & `PATCH /note`)*, `AdminOrderFilterCriteria.java`, `UpdateOrderNoteRequest.java`, `AdminOrderSummaryDTO.java`, `AdminOrderDetailDTO.java`, `AdminOrderStatsDTO.java`, `OrderStatusHistoryDTO.java`, `AdminOrderCustomerDTO.java`, `AdminPaymentTransactionDTO.java`, mở rộng read-only tại `UserOrderReadRepository.java`, `AdminUserDTO.java`, `UserOrderSummaryDTO.java`, `UserAdminService.java`
> * **Shared / Read-only Dependencies:** `Order`, `OrderDetail`, `OrderStatusHistory`, `OrderRepository` (`JpaSpecificationExecutor<Order>`), `OrderStatusHistoryRepository`, `PaymentTransactionRepository`, `UserRepository` (`Wave 0`)
> * **Test Target:** `OrderAdminQueryServiceTest.java` (`TC-UC7-01` $\rightarrow$ `TC-UC7-06`)

---

## 1. Mục tiêu & Phạm vi (`WBS 7.8.1`)

Cung cấp tầng đọc (Read/Audit) toàn diện cho Quản trị viên xử lý đơn hàng và phát hiện khách hàng có hành vi boom hàng nhiều lần (`UC7 - 7b`):
1. **Tra cứu & Lọc Danh sách Đơn hàng (`GET /api/v1/admin/orders`):** Hỗ trợ tìm theo từ khóa (`order_code`, `recipient_name`, `phone`, `recipient_email`), trạng thái đơn (`status`), trạng thái thanh toán (`payment_status`), phương thức thanh toán (`payment_method`), lọc theo `user_id`, lọc đơn có bỏ qua cảnh báo tương thích (`compatibility_bypassed`), khoảng thời gian (`from_date`, `to_date`), phân trang và sắp xếp ổn định.
2. **Thống kê KPI Toàn hệ thống (`GET /api/v1/admin/orders/stats`):** Trả chính xác số lượng đơn theo từng trạng thái (`PENDING`, `CONFIRMED`, `SHIPPING`, `DELIVERED`, `CANCELLED`), số đơn VNPAY chưa thanh toán và số đơn bỏ qua cảnh báo tương thích trong toàn DB (không bị sai lệch theo trang hiện tại).
3. **Chi tiết Đơn hàng Admin (`GET /api/v1/admin/orders/{orderId}`):** Gom đầy đủ danh sách linh kiện (`items`), snapshot tương thích phần cứng (`compatibility_snapshot`), danh sách giao dịch cổng thanh toán (`payment_transactions`), timeline lịch sử chuyển trạng thái (`status_history`), và hồ sơ rủi ro khách hàng (`customer_summary` với `total_orders`, `cancelled_orders`, `delivered_orders`, `high_cancel_risk`).
4. **Ghi chú Nội bộ Admin (`PATCH /api/v1/admin/orders/{orderId}/note`):** Cho phép lưu ghi chú đối soát kho/thanh toán mà không thay đổi trạng thái đơn và không gửi email khách hàng.
5. **Cầu nối Rủi ro Tài khoản (`UC7 - 7b`):** Mở rộng `UserOrderReadRepository` và `AdminUserDTO` (từ `DD-UC0-AUTH-SECURITY`) bổ sung `cancelled_order_count`, `delivered_order_count`, `high_cancel_risk`, `loyalty_points`, `member_tier` để màn hình `/admin/users` đánh dấu ngay tài khoản có dấu hiệu boom hàng; đồng thời sửa kiểu `Long` và bổ sung `order_code`, `cancel_reason`, `shipping_carrier`, `tracking_code` cho `UserOrderSummaryDTO` trên trang `/account`.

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
        +buildFilter(AdminOrderFilterCriteria) Specification~Order~
    }
    class OrderAdminMapper {
        +toSummaryDto(Order, int itemCount) AdminOrderSummaryDTO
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
            Svc->>DB: findById(order.userId) + countOrderStatsByUserId(order.userId)
            Svc->>Svc: Tính high_cancel_risk = (cancelledOrders >= 3)
        end
        Svc-->>Ctrl: AdminOrderDetailDTO
        Ctrl-->>Admin: 200 OK
    end
```

---

## 3. Thiết kế Logic, Validation & Quy tắc Nghiệp vụ

### 3.1. Quy tắc Lọc & Sắp xếp (`OrderAdminQueryService` & `OrderAdminSpecifications`)
1. **Whitelist tham số `sort`:** Chỉ chấp nhận `{newest, oldest, total_asc, total_desc}` (mặc định `newest` nếu rỗng/null). Nếu truyền giá trị ngoài whitelist $\rightarrow$ ném `BusinessException(ErrorCode.ORDER_INVALID_FILTER)` (`400`):
   * `newest`: `createdAt DESC, orderId ASC`
   * `oldest`: `createdAt ASC, orderId ASC`
   * `total_asc`: `totalAmount ASC, orderId ASC`
   * `total_desc`: `totalAmount DESC, orderId ASC`
2. **Kiểm tra khoảng ngày (`from_date`, `to_date` định dạng ISO `yyyy-MM-dd`):**
   * `from_date` chuyển thành `fromDate.atStartOfDay()`, `to_date` chuyển thành `toDate.plusDays(1).atStartOfDay()` (exclusive upper bound).
   * Nếu `from_date > to_date` hoặc sai định dạng ngày $\rightarrow$ ném `ErrorCode.ORDER_INVALID_FILTER` (`400`).
3. **Tìm kiếm từ khóa `search`:** Escape wildcard `%`/`_` nếu cần, `LOWER(field) LIKE %q%` trên 4 cột: `orderCode`, `recipientName`, `phone`, `recipientEmail`.
4. **Phân trang an toàn & Tránh N+1:** `page = Math.max(0, page)`, `size = Math.min(Math.max(1, size), 100)`. Khi ánh xạ danh sách `Page<Order>` sang `AdminOrderSummaryDTO`, tính `item_count` theo lô 1 truy vấn `GROUP BY order_id` trên `order_details` (tránh truy vấn từng đơn N+1).
5. **Quy tắc Cảnh báo Boom hàng (`HIGH_CANCEL_RISK_THRESHOLD = 3`):**
   * Với thành viên (`user_id != null`): đếm `total_orders`, `cancelled_orders`, `delivered_orders` từ bảng `orders`. Đặt `high_cancel_risk = cancelled_orders >= 3`.
   * Với khách vãng lai (`user_id == null`): `customer_summary = null`, gắn cờ `is_guest_order = true`.
6. **Ghi chú Nội bộ (`updateAdminNote`):** Trim chuỗi; cho phép xóa trắng (`null` hoặc `""` $\rightarrow$ lưu `null`); độ dài tối đa `1000` ký tự (`@Size(max = 1000)`).

### 3.2. Cập nhật Read-only trên Module `user`
* `UserOrderReadRepository`:
  * Bổ sung `countOrderStatsByUserIds(List<String> userIds)` trả `Map<String, UserOrderStats>` gồm `(totalCount, cancelledCount, deliveredCount)` trong 1 truy vấn `GROUP BY user_id`.
  * Nâng `UserOrderSummaryDTO.totalAmount` & `discountAmount` từ `Integer` $\rightarrow$ `Long` (khớp cột `BIGINT` ở `V13`, tránh tràn số đơn > 2,14 tỷ đồng), bổ sung `order_code`, `cancel_reason`, `shipping_carrier`, `tracking_code`.
* `AdminUserDTO`: Bổ sung `cancelled_order_count`, `delivered_order_count`, `high_cancel_risk`, `loyalty_points`, `member_tier` (tương thích ngược hoàn toàn với các trường cũ).

---

## 4. Đặc tả REST API (`ROLE_ADMIN`)

### 4.1. `GET /api/v1/admin/orders`
* **Query Params:** `search`, `status`, `payment_status`, `payment_method`, `user_id`, `compatibility_bypassed`, `from_date` (`yyyy-MM-dd`), `to_date` (`yyyy-MM-dd`), `sort` (`newest|oldest|total_asc|total_desc`), `page` (`0`), `size` (`20`).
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
* **Response (`200 OK`):** `ApiResponse<AdminOrderDetailDTO>` bao gồm toàn bộ thông tin đơn hàng (`order_code`, `status`, `payment_*`, `shipping_*`, `subtotal/discount/shipping_fee/total`, `voucher_code`, `note`, `cancel_reason`, `admin_note`, `stock_restored`, `points_earned`, `confirmed_at`, `shipped_at`, `delivered_at`, `cancelled_at`, `refunded_at`), `items[]`, `compatibility_snapshot` (JSON string/object), `payment_transactions[]`, `status_history[]`, và `customer_summary` (`user_id`, `name`, `email`, `phone`, `is_active`, `member_tier`, `loyalty_points`, `total_orders`, `cancelled_orders`, `delivered_orders`, `high_cancel_risk`).

### 4.4. `PATCH /api/v1/admin/orders/{orderId}/note`
* **Request:** `{ "admin_note": "Đã gọi xác nhận địa chỉ giao giờ hành chính" }`
* **Response (`200 OK`):** `ApiResponse<AdminOrderDetailDTO>`.

---

## 5. Delta DDL & Chỉ mục

Sử dụng các cột và chỉ mục đã khai báo ở Master DD §2.1 (`V19__admin_order_management.sql`): `idx_orders_status_created`, `idx_orders_payment_status_created`, `idx_order_history_order_created`.

---

## 6. Kịch bản Kiểm thử (`OrderAdminQueryServiceTest`)

| Mã Test Case | Phạm vi | Đầu vào / Thao tác | Kết quả kỳ vọng |
| :--- | :--- | :--- | :--- |
| `TC-UC7-01` | Lọc đa tiêu chí & Tìm kiếm | `search="SPC2026"`, `status=PENDING`, `payment_status=PAID`, `sort=total_desc` | Trả đúng trang `AdminOrderSummaryDTO`, đếm `item_count` theo batch không N+1 |
| `TC-UC7-02` | Validate tham số lọc xấu | `sort="hack_sql"` hoặc `from_date="2026-12-25" > to_date="2026-12-20"` | Ném `BusinessException(ORDER_INVALID_FILTER)` (`400`) |
| `TC-UC7-03` | KPI thống kê toàn hệ thống | DB có đủ 5 trạng thái + 2 đơn VNPAY `UNPAID` + 1 đơn `compatibility_bypassed` | `getOrderStats()` trả chính xác từng bộ đếm và tổng `total_orders` |
| `TC-UC7-04` | Chi tiết đơn thành viên có rủi ro boom hàng | Đơn của User có `cancelled_orders = 3`, có `payment_transactions` & `status_history` | `getOrderDetail()` trả đủ `items`, `payment_transactions`, `status_history`, `customer_summary.high_cancel_risk = true` |
| `TC-UC7-05` | Chi tiết đơn Guest & Đơn không tồn tại | Đơn `user_id = null` và `orderId = "missing"` | Đơn Guest trả `is_guest_order = true`, `customer_summary = null`; đơn thiếu ném `404 ORDER_NOT_FOUND` |
| `TC-UC7-06` | Cập nhật ghi chú nội bộ Admin | `updateAdminNote(orderId, "  Đã kiểm tra kho  ")` và chuỗi rỗng | Lưu trimmed note (hoặc `null` nếu rỗng), giữ nguyên `status`, không publish email event |
