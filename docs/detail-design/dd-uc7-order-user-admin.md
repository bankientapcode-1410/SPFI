# TÀI LIỆU THIẾT KẾ CHI TIẾT (MASTER DETAILED DESIGN)
## Phân hệ: Quản lý Đơn hàng & Người dùng Admin (UC7 & WBS 7.8)

* **Mã tài liệu:** `DD-UC7-ORDER-USER-ADMIN`
* **Phiên bản:** `v1.3` *(`v1.3` tách Header Portal Quản Trị cho tài khoản Admin và chọn hãng vận chuyển + tự sinh mã vận đơn trong `7.8.4`; `v1.2` thêm hoàn tiền qua API VNPAY, `7.8.6`; `v1.1` đối chiếu lại với code: `V20`, mẫu email chung, báo lỗi ô nhập, một nơi xử lý hủy đơn duy nhất)*
* **Trạng thái:** Đã triển khai (2026-12-27) — User đã xác nhận `v1.3` (2026-12-27); các phần `v1.1`–`v1.2` đã triển khai (2026-12-27)
* **DD Check:** PASS (2026-12-27) — đã đối chiếu: `sdd.md`, `dd-uc0`, `dd-uc4`, `dd-uc9`, `dd-uc7-admin-orders-ui`, `dd-uc7-order-lifecycle-cancel`, `AGENTS.md` §4–§8, `.agents/rules/frontend-header-design.md`, code
* **Kiến trúc áp dụng:** Master DD + Sub-DD (Hub-and-Spoke theo `AGENTS.md` §1 & §2.2)
* **Package Backend:** `com.smartpc.modules.order` (Admin API, FSM Workflow, ACID Cancel/Restore, Async Status Email) & mở rộng đối soát rủi ro tại `com.smartpc.modules.user` *(kế thừa CRUD Người dùng đã hoàn thiện tại [DD-UC0-AUTH-SECURITY](./dd-uc0-auth-security.md))*
* **Thư mục Frontend:** `frontend/src/features/admin/orders`, `frontend/src/services/orderAdminService.ts`, mở rộng liên kết rủi ro tại `frontend/src/features/admin/users`, hiển thị vận đơn/lý do hủy tại `OrderConfirmationPage.tsx` & `AccountProfilePage.tsx`
* **Use-Case liên quan:** `UC7` (Quản lý Đơn hàng & Người dùng — Admin); tiêu thụ đơn hàng từ `UC4` (`orders`, `order_details`, `payment_transactions`, `vouchers`), đồng bộ hoàn điểm với `UC9` (`LoyaltyService`), liên kết khóa tài khoản với `UC0` (`UserAdminService`), và cung cấp dữ liệu sạch cho `UC8` (Dashboard & Thống kê).
* **Liên kết WBS (`sdd.md` §7):** `7.8 Quản lý Đơn hàng & Người dùng Admin (UC7)` (`7.8.1` $\rightarrow$ `7.8.4`, `7.8.6`; hạng mục `7.8.5` dành riêng cho `UC8` Dashboard & Thống kê).
* **Tuân thủ Quy chuẩn Giao diện:** Tài khoản `ADMIN` chỉ hiển thị **Header Portal Quản Trị** (logo, nhãn `Portal Quản Trị`, tài khoản Admin với `Đăng xuất` và 6 mục điều hướng quản trị) và ẩn toàn bộ thành phần giao diện khách (Header/Footer/AI Chat/Popup giỏ hàng); Khách vãng lai / `USER` giữ nguyên **Bright Global Header 3 tầng** theo `AGENTS.md` §4. Tuyệt đối **không** gắn mã `UCx`/`WBS` lên nhãn hoặc mô tả hiển thị trên web.

---

## 1. Tổng quan Phân hệ & Kiến trúc Tổng thể

Phân hệ **Quản lý Đơn hàng & Người dùng (`UC7`)** cung cấp quy trình vận hành khép kín cho Quản trị viên (`ROLE_ADMIN`) sau khi khách hàng đặt đơn từ `UC4`:
1. **Giám sát & Đối soát Đơn hàng (`7.8.1`):** Tra cứu, lọc đa tiêu chí, đếm KPI nhanh toàn hệ thống theo trạng thái, xem chi tiết cấu hình/tương thích/giao dịch VNPAY/timeline xử lý, ghi chú nội bộ và cảnh báo tài khoản có dấu hiệu boom hàng (`UC7 - 7b`).
2. **Máy trạng thái Đơn hàng & Hủy đơn ACID (`7.8.2`):** Chuyển đổi nghiêm ngặt `PENDING` $\rightarrow$ `CONFIRMED` $\rightarrow$ `SHIPPING` $\rightarrow$ `DELIVERED` (kèm kiểm tra thanh toán VNPAY & tự động ghi nhận `PAID` khi giao thành công đơn `COD`/`INSTALLMENT`); hủy đơn từ `PENDING`/`CONFIRMED`/`SHIPPING` $\rightarrow$ `CANCELLED` với hoàn kho nguyên tử chống Deadlock & chống hoàn trùng (`stock_restored`), trả lượt voucher, đánh dấu hoàn tiền `PAID` $\rightarrow$ `REFUNDED`, hủy phiên VNPAY treo và hoàn điểm thưởng `UC9`.
3. **Thông báo Email Tự động theo Trạng thái (`7.8.3`):** Gửi email HTML theo khung chung `SmartPcEmailTemplate` (`AGENTS.md` §9), chống XSS, bất đồng bộ (`@Async("orderMailExecutor")`, `AFTER_COMMIT`) cho từng chuyển trạng thái (`CONFIRMED`, `SHIPPING` kèm mã vận đơn, `DELIVERED`, `CANCELLED` kèm lý do & trạng thái hoàn tiền).
4. **Portal Quản trị Đơn hàng & Liên kết Người dùng (`7.8.4`):** Giao diện `/admin/orders` kèm Drawer chi tiết, Modal xác nhận/vận đơn/hủy đơn và luồng chuyển chéo 2 chiều giữa `/admin/orders` $\leftrightarrow$ `/admin/users` (khóa ngay tài khoản boom hàng theo `UC7 - 7b`).

```mermaid
flowchart LR
    subgraph Frontend ["Frontend Admin Portal (ROLE_ADMIN)"]
        OrdersUI["AdminOrderListPage<br/>(/admin/orders)"]
        OrderDrawer["OrderDetailDrawer +<br/>Transition / Cancel Modals"]
        UsersUI["AdminUserListPage<br/>(/admin/users — UC0+UC7)"]
        CustUI["AccountProfilePage &<br/>OrderConfirmationPage"]
        OrdersUI <--> OrderDrawer
        OrderDrawer <-->|"Xem đơn / Khóa tài khoản"| UsersUI
    end

    subgraph Backend ["Core Backend (Spring Boot Monolith)"]
        OrderAdminCtrl["OrderAdminController<br/>(/api/v1/admin/orders/**)"]
        UserAdminCtrl["UserAdminController<br/>(/api/v1/admin/users/**)"]
        QuerySvc["OrderAdminQueryService<br/>& OrderAdminSpecifications"]
        WorkflowSvc["OrderAdminWorkflowService<br/>& OrderStatusTransitionValidator"]
        CancelSvc["OrderCancellationService<br/>(dùng chung Admin / Scheduler / Khách)"]
        Uc4Cancel["UnpaidOrderExpirationScheduler<br/>& OrderCheckoutService (UC4)"]
        EmailListener["OrderEmailEventListener<br/>(@Async AFTER_COMMIT)"]
        EmailSvc["OrderEmailService"]
        LoyaltySvc["LoyaltyService (UC9)"]
        ProdRepo["ProductRepository<br/>(FOR UPDATE ASC)"]
        VoucherRepo["VoucherRepository<br/>(releaseVoucherAtomically)"]
        PayTxRepo["PaymentTransactionRepository"]
    end

    OrdersUI & OrderDrawer -->|REST JWT ADMIN| OrderAdminCtrl
    UsersUI -->|REST JWT ADMIN| UserAdminCtrl
    OrderAdminCtrl --> QuerySvc & WorkflowSvc
    WorkflowSvc & Uc4Cancel --> CancelSvc
    CancelSvc --> ProdRepo & VoucherRepo & PayTxRepo & LoyaltySvc
    WorkflowSvc -.->|"OrderStatusChangedEvent"| EmailListener --> EmailSvc
    EmailSvc -->|SMTP| Mailhog[("SMTP / Mailhog")]
    QuerySvc & WorkflowSvc & UserAdminCtrl --> MySQL[("MySQL 8.0 InnoDB")]
    CustUI -.->|"Read tracking / cancel_reason"| MySQL
```

### 1.1. Cấu trúc Package & Thư mục Phân hệ (`UC7`)

```text
backend/src/main/java/com/smartpc/modules/
├── order/
│   ├── controller/OrderAdminController.java          # /api/v1/admin/orders/** (ROLE_ADMIN)
│   ├── entity/OrderStatusHistory.java                # Audit timeline trạng thái đơn hàng
│   ├── model/{OrderActorType,OrderActor}.java        # Enum ADMIN | CUSTOMER | SYSTEM; record (type, userId, name)
│   ├── repository/
│   │   ├── OrderStatusHistoryRepository.java
│   │   └── OrderAdminSpecifications.java             # JPA Specification lọc đa tiêu chí
│   ├── validator/OrderStatusTransitionValidator.java # FSM + thanh toán + lý do hủy
│   ├── event/OrderStatusChangedEvent.java            # Domain event cho email AFTER_COMMIT
│   ├── mapper/OrderAdminMapper.java
│   ├── service/
│   │   ├── OrderAdminQueryService.java               # Danh sách, KPI thống kê, chi tiết, ghi chú nội bộ
│   │   ├── OrderAdminWorkflowService.java            # Chuyển trạng thái & điều phối hủy đơn của Admin
│   │   └── OrderCancellationService.java             # Nơi DUY NHẤT hoàn kho/voucher/tiền/điểm khi hủy đơn (UC4 + UC7)
│   └── dto/
│       ├── request/{AdminOrderFilterCriteria,UpdateOrderStatusRequest,CancelOrderRequest,UpdateOrderNoteRequest}.java
│       └── response/{AdminOrderSummaryDTO,AdminOrderDetailDTO,AdminOrderStatsDTO,OrderStatusHistoryDTO,AdminOrderCustomerDTO,AdminPaymentTransactionDTO}.java
└── user/                                             # Mở rộng read-only phục vụ đối soát boom hàng (UC7 - 7b)
    ├── dto/UserOrderStats.java                       # Record đếm đơn theo user + ngưỡng cảnh báo boom hàng
    ├── repository/UserOrderReadRepository.java       # Đếm đơn theo trạng thái + mở rộng UserOrderSummaryDTO
    └── dto/response/{AdminUserDTO,UserOrderSummaryDTO}.java

frontend/src/
├── services/orderAdminService.ts                     # Client /api/v1/admin/orders/** (không có dữ liệu mẫu)
├── utils/orderLabels.ts                              # Nhãn & màu trạng thái đơn / thanh toán dùng chung Admin + Storefront
└── features/admin/orders/
    ├── types/adminOrder.types.ts
    ├── pages/AdminOrderListPage.tsx
    └── components/{OrderFilterBar,OrderTable,OrderStatusBadge,OrderDetailDrawer,OrderTransitionModal,OrderCancelModal,LockCustomerModal,RefundModal}.tsx
```

### 1.2. Mục tiêu Kỹ thuật & Phi chức năng (SLAs)
* **Strict FSM & Concurrency Safety:** Mọi thao tác cập nhật trạng thái/hủy đơn chạy dưới khóa bi quan `SELECT ... FOR UPDATE` trên bảng `orders`; hoàn tồn kho tuân thủ khóa tăng dần `ORDER BY product_id ASC` (cùng thứ tự với `OrderCheckoutService`) và cờ `stock_restored` $\Rightarrow$ **không hoàn kho 2 lần**. Trường hợp hiếm còn lại là Admin hủy đơn VNPAY đúng lúc IPN về (IPN khóa giao dịch trước, đơn sau): InnoDB tự rollback một bên, dữ liệu vẫn đúng, Admin bấm lại hoặc VNPAY gọi lại IPN. Bước tạo khoản hoàn tiền cũng chịu rủi ro này.
* **Fault-Isolated Async Email:** Email thông báo trạng thái gửi qua `@Async("orderMailExecutor")` ở pha `AFTER_COMMIT`; lỗi SMTP không bao giờ làm rollback chuyển trạng thái hay hủy đơn.
* **Query Latency:** Danh sách phân trang và KPI theo trạng thái đạt **P99 $< 50\text{ms}$** nhờ index `(created_at DESC)`, `(status, created_at DESC)` và `(payment_status, created_at DESC)` khi sắp theo thời gian. Tìm theo từ khóa (`LIKE %q%`) và sắp theo giá phải quét bảng nên không nằm trong cam kết này.

---

## 2. Shared Contracts (Hợp đồng Dùng chung Toàn Phân hệ)

### 2.1. Schema & Flyway Migration (`V20__admin_order_management.sql`)

> `V19` đã thuộc về `V19__reset_mock_embeddings_pending.sql` ([DD-UC5-EMBEDDING-ES-SYNC](uc5-product-catalog/dd-uc5-embedding-and-es-sync.md)), nên UC7 dùng `V20` và phải merge sau `V19`.

```sql
-- 1. Mở rộng bảng orders phục vụ quy trình xử lý, vận đơn, hủy đơn & chống hoàn kho trùng
ALTER TABLE orders
    ADD COLUMN cancel_reason VARCHAR(500) NULL AFTER note,
    ADD COLUMN admin_note TEXT NULL AFTER cancel_reason,
    ADD COLUMN shipping_carrier VARCHAR(100) NULL AFTER shipping_method,
    ADD COLUMN tracking_code VARCHAR(100) NULL AFTER shipping_carrier,
    ADD COLUMN confirmed_at TIMESTAMP NULL AFTER paid_at,
    ADD COLUMN shipped_at TIMESTAMP NULL AFTER confirmed_at,
    ADD COLUMN delivered_at TIMESTAMP NULL AFTER shipped_at,
    ADD COLUMN cancelled_at TIMESTAMP NULL AFTER delivered_at,
    ADD COLUMN refunded_at TIMESTAMP NULL AFTER cancelled_at,
    ADD COLUMN stock_restored BOOLEAN NOT NULL DEFAULT false AFTER compatibility_bypassed;

-- Đánh dấu đơn đã hủy từ trước (UC4 scheduler/cancel-unpaid) để tuyệt đối không hoàn kho lại.
-- Gán lại updated_at để cột ON UPDATE CURRENT_TIMESTAMP không bị đổi thành giờ chạy migration.
UPDATE orders
SET stock_restored = true,
    cancelled_at = COALESCE(updated_at, created_at),
    updated_at = updated_at
WHERE status = 'CANCELLED';

CREATE INDEX idx_orders_created ON orders (created_at DESC);
CREATE INDEX idx_orders_status_created ON orders (status, created_at DESC);
CREATE INDEX idx_orders_payment_status_created ON orders (payment_status, created_at DESC);

-- 2. Bảng lịch sử chuyển trạng thái đơn hàng (Audit Trail)
CREATE TABLE order_status_history (
    history_id VARCHAR(36) PRIMARY KEY DEFAULT (UUID()),
    order_id VARCHAR(36) NOT NULL,
    from_status ENUM('PENDING', 'CONFIRMED', 'SHIPPING', 'DELIVERED', 'CANCELLED') NULL,
    to_status ENUM('PENDING', 'CONFIRMED', 'SHIPPING', 'DELIVERED', 'CANCELLED') NOT NULL,
    from_payment_status ENUM('UNPAID', 'PAID', 'REFUNDED') NULL,
    to_payment_status ENUM('UNPAID', 'PAID', 'REFUNDED') NULL,
    changed_by_user_id VARCHAR(36) NULL,
    changed_by_name VARCHAR(255) NOT NULL,
    actor_type ENUM('ADMIN', 'CUSTOMER', 'SYSTEM') NOT NULL DEFAULT 'ADMIN',
    reason VARCHAR(500) NULL,
    shipping_carrier VARCHAR(100) NULL,
    tracking_code VARCHAR(100) NULL,
    created_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6), -- micro giây: 2 lần đổi trong cùng 1 giây vẫn đúng thứ tự
    CONSTRAINT fk_order_history_order FOREIGN KEY (order_id) REFERENCES orders (order_id) ON DELETE CASCADE,
    CONSTRAINT fk_order_history_user FOREIGN KEY (changed_by_user_id) REFERENCES users (user_id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX idx_order_history_order_created ON order_status_history (order_id, created_at ASC);

-- 3. Mốc lịch sử cho đơn đã có trước V20 (trước đây chỉ có 2 sự kiện: tạo đơn, hủy đơn chưa thanh toán)
INSERT INTO order_status_history
    (history_id, order_id, from_status, to_status, changed_by_user_id, changed_by_name, actor_type, reason, created_at)
SELECT UUID(), order_id, NULL, 'PENDING', user_id, recipient_name, 'CUSTOMER', 'Khách hàng tạo đơn hàng',
       COALESCE(created_at, CURRENT_TIMESTAMP)
FROM orders;

INSERT INTO order_status_history
    (history_id, order_id, from_status, to_status, changed_by_name, actor_type, reason, created_at)
SELECT UUID(), order_id, 'PENDING', 'CANCELLED', 'Hệ thống', 'SYSTEM', 'Hủy đơn chưa thanh toán',
       COALESCE(cancelled_at, CURRENT_TIMESTAMP)
FROM orders
WHERE status = 'CANCELLED';
```

### 2.1.1. Thành phần dùng chung do `Wave 0` tạo

* **`Order`:** thêm `cancelReason`, `adminNote`, `shippingCarrier`, `trackingCode`, `confirmedAt`, `shippedAt`, `deliveredAt`, `cancelledAt`, `refundedAt`, `stockRestored` (mặc định `false`).
* **`OrderActor`** (record): `(OrderActorType type, String userId, String name)`; `OrderActor.system()` trả `(SYSTEM, null, "Hệ thống")`.
* **`OrderStatusChangedEvent`** (record): `orderId`, `orderCode`, `fromStatus`, `toStatus`, `fromPaymentStatus`, `toPaymentStatus`, `recipientEmail`, `recipientName`, `reason`, `shippingCarrier`, `trackingCode`.
* **Repository:** `OrderRepository` kế thừa thêm `JpaSpecificationExecutor<Order>` và có `List<OrderStatusCount> countGroupByStatus()` (projection `getStatus()`, `getTotal()`), `long countPendingUnpaidVnpay()`, `long countByCompatibilityBypassedTrue()`; `OrderDetailRepository.sumQuantityByOrderIds(Collection<String>)` trả `List<OrderItemCount>` (projection `getOrderId()`, `getItemCount()`); `PaymentTransactionRepository.findByOrder_OrderIdOrderByCreatedAtDesc(String)`; `OrderStatusHistoryRepository.findByOrderIdOrderByCreatedAtAsc(String)`.
* **Quy tắc ghi `orders`:** entity `Order` cập nhật mọi cột khi lưu, nên **mọi** thao tác ghi của UC7 (kể cả lưu ghi chú) phải lấy đơn bằng `findByIdForUpdate`, nếu không sẽ ghi đè trạng thái vừa được người khác đổi.
* **Type Frontend:** `adminOrder.types.ts` khai báo đủ trường theo Sub-DD `7.8.1` §4. Trường mới thêm vào type đã có (`AdminUser`, `UserOrderSummary`, `OrderResponseDTO`) khai báo tùy chọn (`?`), để `userService.ts`, `mockAuthDb.ts` và các test sẵn có vẫn build được từ `Wave 0`.

### 2.2. Hợp đồng `ErrorCode` Bổ sung (`com.smartpc.common.exception.ErrorCode`)

| Mã lỗi (`ErrorCode`) | HTTP | Thông điệp mặc định | Nơi kích hoạt |
| :--- | :---: | :--- | :--- |
| `ORDER_INVALID_STATUS_TRANSITION` | `409` | `"Không thể chuyển trạng thái đơn hàng theo bước yêu cầu"` | `OrderStatusTransitionValidator` (`7.8.2`) |
| `ORDER_ALREADY_TERMINAL` | `409` | `"Đơn hàng đã giao thành công hoặc đã hủy, không thể thay đổi"` | `OrderStatusTransitionValidator` (`7.8.2`) |
| `ORDER_PAYMENT_NOT_VERIFIED` | `409` | `"Không thể xác nhận đơn hàng thanh toán qua VNPAY khi chưa hoàn tất thanh toán"` | `OrderStatusTransitionValidator` (`7.8.2`) |
| `ORDER_CANCEL_REASON_REQUIRED` | `400` | `"Vui lòng nhập lý do hủy đơn hàng (từ 5 đến 500 ký tự)"` | `OrderStatusTransitionValidator` (`7.8.2`) |
| `ORDER_INVALID_FILTER` | `400` | `"Tham số lọc, sắp xếp hoặc khoảng ngày đơn hàng không hợp lệ"` | `OrderAdminQueryService` (`7.8.1`) |
| `REFUND_NOT_ALLOWED` | `409` | `"Giao dịch này không thể hoàn tiền"` | `PaymentRefundService` (`7.8.6`) |
| `REFUND_ALREADY_PROCESSED` | `409` | `"Giao dịch này đã được gửi yêu cầu hoàn tiền"` | `PaymentRefundService` (`7.8.6`) |
| `REFUND_CONFIRMATION_REQUIRED` | `409` | `"Chưa rõ kết quả lần hoàn tiền trước. Vui lòng kiểm tra trên trang quản trị VNPAY rồi xác nhận gửi lại"` | `PaymentRefundService` (`7.8.6`) |

> *Tái sử dụng:* `ORDER_NOT_FOUND` (`404`), `USER_NOT_FOUND` (`404`), `USER_SELF_LOCK_FORBIDDEN` (`400`), `USER_LAST_ADMIN_FORBIDDEN` (`409`), `FORBIDDEN` (`403`).

### 2.3. Hợp đồng Máy Trạng thái Đơn hàng (Finite State Machine)

| Trạng thái hiện tại | Chuyển hợp lệ | Điều kiện & Hệ quả tự động |
| :--- | :--- | :--- |
| `PENDING` | `CONFIRMED`, `CANCELLED` | `CONFIRMED`: chặn nếu `payment_gateway == 'VNPAY'` và `payment_status == UNPAID`; ghi `confirmed_at`. `CANCELLED`: yêu cầu `cancel_reason`, hoàn kho + voucher + tiền (`PAID -> REFUNDED`) + điểm thưởng + expire VNPAY pending. |
| `CONFIRMED` | `SHIPPING`, `CANCELLED` | `SHIPPING`: lưu tùy chọn `shipping_carrier` & `tracking_code`; ghi `shipped_at`. `CANCELLED`: chạy đủ luồng hoàn hủy như trên. |
| `SHIPPING` | `DELIVERED`, `CANCELLED` | `DELIVERED`: ghi `delivered_at`; nếu còn `UNPAID` (chỉ có thể là đơn không qua VNPAY: `COD`, `INSTALLMENT`, `EWALLET`) $\rightarrow$ tự chuyển `payment_status = PAID`, `paid_at = NOW()`. `CANCELLED` *(boom hàng/hoàn trả)*: chạy đủ luồng hoàn hủy như trên. |
| `DELIVERED` / `CANCELLED` | *(Không có — Terminal)* | Mọi yêu cầu chuyển trạng thái hoặc hủy đều trả `409 ORDER_ALREADY_TERMINAL`. |

> **Chi tiêu tích lũy (`UC9`):** đơn cộng 0 điểm (dưới 50.000đ) khi hủy không bị trừ lại `lifetime_spent_vnd`, vì `LoyaltyService.reversePointsForOrder` bỏ qua đơn 0 điểm ([DD-UC9 §3](uc9-member-benefits/dd-uc9-loyalty-points.md)). Hạng thành viên tính theo điểm nên không sai; giữ nguyên hành vi của `UC9`, không sửa trong `UC7`.
>
> **Hoàn tiền:** `REFUNDED` nghĩa là đơn đã hủy và phải hoàn tiền. Hệ thống gửi yêu cầu hoàn toàn phần qua API VNPAY sau khi hủy đơn xong; tiến độ nằm ở bảng `payment_refunds` ([7.8.6](uc7-order-user-admin/dd-uc7-vnpay-refund.md)). VNPAY lỗi không làm rollback việc hủy đơn. Vì tiền chưa chắc đã về tới khách, nhãn hiển thị của `REFUNDED` ở mọi nơi (trang Admin, trang khách, email) là `Hoàn tiền`, **không** ghi `Đã hoàn tiền`.

### 2.4. Tổng hợp REST API Toàn Phân hệ (`UC7`)

| Method | Endpoint | Phân quyền | Sub-DD | Mục đích chính |
| :--- | :--- | :---: | :---: | :--- |
| `GET` | `/api/v1/admin/orders` | `ROLE_ADMIN` | `7.8.1` | Danh sách đơn hàng phân trang, lọc đa tiêu chí & sắp xếp |
| `GET` | `/api/v1/admin/orders/stats` | `ROLE_ADMIN` | `7.8.1` | Thống kê KPI nhanh số lượng đơn theo trạng thái toàn hệ thống |
| `GET` | `/api/v1/admin/orders/{orderId}` | `ROLE_ADMIN` | `7.8.1` | Chi tiết đầy đủ đơn hàng (items, compat, VNPAY tx, history, customer risk) |
| `PATCH` | `/api/v1/admin/orders/{orderId}/note` | `ROLE_ADMIN` | `7.8.1` | Cập nhật ghi chú nội bộ Admin (không gửi email khách hàng) |
| `PATCH` | `/api/v1/admin/orders/{orderId}/status` | `ROLE_ADMIN` | `7.8.2` | Chuyển trạng thái (`CONFIRMED`, `SHIPPING`, `DELIVERED`; ủy quyền nếu `CANCELLED`) |
| `POST` | `/api/v1/admin/orders/{orderId}/cancel` | `ROLE_ADMIN` | `7.8.2` | Hủy đơn hàng kèm lý do bắt buộc, hoàn kho/voucher/tiền/điểm & gửi email xin lỗi |
| `POST` | `/api/v1/admin/orders/{orderId}/payment-transactions/{transactionId}/refund` | `ROLE_ADMIN` | `7.8.6` | Gửi hoặc gửi lại yêu cầu hoàn tiền tới VNPAY |
| `POST` | `/api/v1/admin/orders/{orderId}/payment-transactions/{transactionId}/refund/manual` | `ROLE_ADMIN` | `7.8.6` | Ghi nhận Admin đã hoàn tiền trên trang quản trị VNPAY |
| `GET` / `PATCH` / `POST` | `/api/v1/admin/users/**` | `ROLE_ADMIN` | `DD-UC0` + `7.8.1` | Quản lý người dùng (đã có từ UC0, bổ sung `cancelled_order_count`, `delivered_order_count`, `failed_delivery_count`, `high_cancel_risk`, `loyalty_points`, `member_tier`) |

---

## 3. Bảng Điều phối Chức năng (Feature Index & Refer Table)

> Các Scoped Subagent chỉ đọc **Sub-DD** được giao + Mục **2. Shared Contracts** ở trên và tuân thủ `Shared-File Write Lock` tại [plan-uc7-order-user-admin.md](../implementation-plan/plan-uc7-order-user-admin.md).

| WBS | Chức năng | Sub-DD | Owned Files (Phạm vi code chính) | Depends on | Test Targets |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `7.8.1` | Truy vấn, Lọc, KPI, Chi tiết Đơn hàng & Cầu nối Rủi ro Người dùng | [dd-uc7-order-query-audit.md](uc7-order-user-admin/dd-uc7-order-query-audit.md) | `OrderAdminSpecifications.java`, `OrderAdminMapper.java`, `OrderAdminQueryService.java`, `OrderAdminController.java` (query & note), `UserOrderStats.java`, `UserOrderReadRepository.java`, `AdminUserDTO.java`, `UserOrderSummaryDTO.java`, `UserAdminService.java` | `Wave 0`, `UC0`, `UC4` | `OrderAdminQueryServiceTest` (`TC-UC7-01..06`, `51`), `OrderAdminControllerTest` (`TC-UC7-31`), `UserAdminServiceTest` (`TC-UC7-33`) |
| `7.8.2` | Máy trạng thái Đơn hàng & Hủy đơn ACID Hoàn kho/Voucher/Tiền/Điểm | [dd-uc7-order-lifecycle-cancel.md](uc7-order-user-admin/dd-uc7-order-lifecycle-cancel.md) | `OrderStatusTransitionValidator.java`, `OrderCancellationService.java`, `OrderAdminWorkflowService.java`, `OrderAdminController.java` (status & cancel), `OrderCheckoutService.java` (init history, người hủy), `UnpaidOrderExpirationScheduler.java` (gọi `OrderCancellationService`), `OrderMapper.java`, `OrderResponseDTO.java` | `7.8.1`, `UC4`, `UC9` | `OrderStatusTransitionValidatorTest`, `OrderAdminWorkflowServiceTest` (`TC-UC7-07..16`, `TC-UC7-35`), `OrderAdminControllerTest` (`TC-UC7-36`), `OrderCheckoutServiceTest` (`TC-UC7-29`), `UnpaidOrderExpirationSchedulerTest` (`TC-UC7-30`), `VNPayPaymentServiceTest` (`TC-UC7-52`), `OrderCancelConcurrencyIT` (`TC-UC7-32`) |
| `7.8.3` | Gửi Email Thông báo Trạng thái Đơn hàng (`@Async AFTER_COMMIT`) | [dd-uc7-order-status-email.md](uc7-order-user-admin/dd-uc7-order-status-email.md) | `OrderEmailService.java`, `OrderEmailEventListener.java` | `Wave 0`, `UC4` | `OrderStatusEmailServiceTest` (`TC-UC7-17..21`) |
| `7.8.4` | Giao diện Admin Quản lý Đơn hàng (`/admin/orders`) & Liên kết Người dùng | [dd-uc7-admin-orders-ui.md](uc7-order-user-admin/dd-uc7-admin-orders-ui.md) | `orderAdminService.ts`, `orderLabels.ts`, `features/admin/orders/**`, `UserTable.tsx`, `UserDetailModal.tsx`, `AdminUserListPage.tsx`, `userService.ts`, `OrderConfirmationPage.tsx`, `VNPayReturnPage.tsx`, `AccountProfilePage.tsx` | `7.8.1`, `7.8.2`, `7.8.3` | `AdminOrderListPage.test.tsx`, `OrderCancelModal.test.tsx`, `shippingCarriers.test.ts`, `UserDetailModal.test.tsx`, `OrderConfirmationPage.test.tsx`, `VNPayReturnPage.test.tsx`, `AccountProfilePage.test.tsx`, `App.header.test.tsx` (`TC-UC7-22..28`, `34`, `38`, `39`, `53..55`) |
| `7.8.6` | Hoàn tiền qua API VNPAY, gửi lại & ghi nhận thủ công | [dd-uc7-vnpay-refund.md](uc7-order-user-admin/dd-uc7-vnpay-refund.md) | `V21__payment_refunds.sql`, `PaymentRefund*.java`, `VNPayRefundClient.java`, `RefundRecoveryJob.java`, `VNPayPaymentService.java` (lưu `vnp_create_date`), `VNPayProperties.java`, `AsyncConfig.java`, `application.yml`, `docker-compose.yml`, `.env.example` | `7.8.1`, `7.8.2` | `VNPayRefundClientTest`, `PaymentRefundServiceTest`, `PaymentRefundAdminControllerTest`, `VNPayPaymentServiceTest`, `OrderCancelConcurrencyIT` (`TC-UC7-40..50`) |

### 3.1. Phân quyền Ghi File Dùng chung (Shared-File Ownership)

| File dùng chung | Người tạo (Wave) | Sub-DD mở rộng theo thứ tự | Ghi chú |
| :--- | :--- | :--- | :--- |
| `V20__admin_order_management.sql`, `ErrorCode.java` | Coordinator (`Wave 0`) | — | Chốt DDL, backfill `stock_restored` & 8 mã lỗi 1 lần (3 mã `REFUND_*` thêm ở `7.8.6`). `OrderAdminMigrationIT` (`TC-UC7-37`, cần Docker): nạp đơn cũ ở `V19` rồi chạy `V20`; đơn `CANCELLED` có `stock_restored = true`, `cancelled_at`, giữ nguyên `updated_at`, có 2 mốc history; đơn khác có 1 mốc |
| `Order.java`, `OrderStatusHistory.java`, `OrderActorType.java`, `OrderActor.java`, `OrderRepository.java`, `OrderDetailRepository.java`, `PaymentTransactionRepository.java`, `OrderStatusHistoryRepository.java`, `OrderStatusChangedEvent.java`, `adminOrder.types.ts`, `auth.types.ts`, `checkout.types.ts` | Coordinator (`Wave 0`) | — | Tạo đầy đủ Entity, Repo, Event & TypeScript contract trước Wave 1 |
| `OrderAdminController.java` | Coordinator (`Wave 0`: skeleton) | `7.8.1` (`GET`, `PATCH /note`) $\rightarrow$ `7.8.2` (`PATCH /status`, `POST /cancel`) | Tuần tự Wave 1 $\rightarrow$ Wave 2a |
| `OrderCancellationService.java`, `OrderAdminQueryService.java`, `OrderAdminMapper.java`, `OrderAdminSpecifications.java`, `AdminPaymentTransactionDTO.java`, `AdminOrder{Summary,Detail,Stats}DTO.java` | `7.8.1` / `7.8.2` | `7.8.6` (tạo khoản hoàn khi hủy; các trường và bộ lọc `refund*`) | Tuần tự Wave 1 $\rightarrow$ 2a $\rightarrow$ 2c |
| `App.tsx`, `App.header.test.tsx`, `AGENTS.md` §4, `.agents/rules/frontend-header-design.md` | Coordinator (`Final Wave`) | — | Gắn route `/admin/orders`, mục `Quản lý đơn hàng` ở Tầng 3 Admin Submenu và menu tài khoản; bổ sung 2 mục `Quản lý đơn hàng`, `Quản lý tài khoản` (đã có trên web) vào danh sách lối tắt Admin trong quy chuẩn Header. `TC-UC7-28` |
