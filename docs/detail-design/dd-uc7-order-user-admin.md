# TÀI LIỆU THIẾT KẾ CHI TIẾT (MASTER DETAILED DESIGN)
## Phân hệ: Quản lý Đơn hàng & Người dùng Admin (UC7 & WBS 7.8)

* **Mã tài liệu:** `DD-UC7-ORDER-USER-ADMIN`
* **Phiên bản:** `v1.0`
* **Kiến trúc áp dụng:** Master DD + Sub-DD (Hub-and-Spoke theo `AGENTS.md` §1 & §2.2)
* **Package Backend:** `com.smartpc.modules.order` (Admin API, FSM Workflow, ACID Cancel/Restore, Async Status Email) & mở rộng đối soát rủi ro tại `com.smartpc.modules.user` *(kế thừa CRUD Người dùng đã hoàn thiện tại [DD-UC0-AUTH-SECURITY](./dd-uc0-auth-security.md))*
* **Thư mục Frontend:** `frontend/src/features/admin/orders`, `frontend/src/services/orderAdminService.ts`, mở rộng liên kết rủi ro tại `frontend/src/features/admin/users`, hiển thị vận đơn/lý do hủy tại `OrderConfirmationPage.tsx` & `AccountProfilePage.tsx`
* **Use-Case liên quan:** `UC7` (Quản lý Đơn hàng & Người dùng — Admin); tiêu thụ đơn hàng từ `UC4` (`orders`, `order_details`, `payment_transactions`, `vouchers`), đồng bộ hoàn điểm với `UC9` (`LoyaltyService`), liên kết khóa tài khoản với `UC0` (`UserAdminService`), và cung cấp dữ liệu sạch cho `UC8` (Dashboard & Thống kê).
* **Liên kết WBS (`sdd.md` §7):** `7.8 Quản lý Đơn hàng & Người dùng Admin (UC7)` (`7.8.1` $\rightarrow$ `7.8.4`; hạng mục `7.8.5` dành riêng cho `UC8` Dashboard & Thống kê).
* **Tuân thủ Quy chuẩn Giao diện:** Giữ nguyên **Bright Global Header 3 tầng** theo `AGENTS.md` §4 (bổ sung lối tắt **`Quản lý đơn hàng`** `/admin/orders` ở Tầng 3 Admin Submenu, tuyệt đối **không** gắn mã `UCx`/`WBS` lên nhãn hoặc mô tả hiển thị trên web).

---

## 1. Tổng quan Phân hệ & Kiến trúc Tổng thể

Phân hệ **Quản lý Đơn hàng & Người dùng (`UC7`)** cung cấp quy trình vận hành khép kín cho Quản trị viên (`ROLE_ADMIN`) sau khi khách hàng đặt đơn từ `UC4`:
1. **Giám sát & Đối soát Đơn hàng (`7.8.1`):** Tra cứu, lọc đa tiêu chí, đếm KPI nhanh toàn hệ thống theo trạng thái, xem chi tiết cấu hình/tương thích/giao dịch VNPAY/timeline xử lý, ghi chú nội bộ và cảnh báo tài khoản có dấu hiệu boom hàng (`UC7 - 7b`).
2. **Máy trạng thái Đơn hàng & Hủy đơn ACID (`7.8.2`):** Chuyển đổi nghiêm ngặt `PENDING` $\rightarrow$ `CONFIRMED` $\rightarrow$ `SHIPPING` $\rightarrow$ `DELIVERED` (kèm kiểm tra thanh toán VNPAY & tự động ghi nhận `PAID` khi giao thành công đơn `COD`/`INSTALLMENT`); hủy đơn từ `PENDING`/`CONFIRMED`/`SHIPPING` $\rightarrow$ `CANCELLED` với hoàn kho nguyên tử chống Deadlock & chống hoàn trùng (`stock_restored`), trả lượt voucher, đánh dấu hoàn tiền `PAID` $\rightarrow$ `REFUNDED`, hủy phiên VNPAY treo và hoàn điểm thưởng `UC9`.
3. **Thông báo Email Tự động theo Trạng thái (`7.8.3`):** Gửi email HTML chống XSS bất đồng bộ (`@Async("orderMailExecutor")`, `AFTER_COMMIT`) cho từng chuyển trạng thái (`CONFIRMED`, `SHIPPING` kèm mã vận đơn, `DELIVERED`, `CANCELLED` kèm lý do & trạng thái hoàn tiền).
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
    WorkflowSvc --> ProdRepo & VoucherRepo & PayTxRepo & LoyaltySvc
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
│   ├── model/OrderActorType.java                     # Enum: ADMIN | CUSTOMER | SYSTEM
│   ├── repository/
│   │   ├── OrderStatusHistoryRepository.java
│   │   └── OrderAdminSpecifications.java             # JPA Specification lọc đa tiêu chí
│   ├── validator/OrderStatusTransitionValidator.java # FSM + thanh toán + lý do hủy
│   ├── event/OrderStatusChangedEvent.java            # Domain event cho email AFTER_COMMIT
│   ├── mapper/OrderAdminMapper.java
│   ├── service/
│   │   ├── OrderAdminQueryService.java               # Danh sách, KPI thống kê, chi tiết, ghi chú nội bộ
│   │   └── OrderAdminWorkflowService.java            # Chuyển trạng thái & Hủy đơn ACID hoàn kho/voucher/tiền/điểm
│   └── dto/
│       ├── request/{AdminOrderFilterCriteria,UpdateOrderStatusRequest,CancelOrderRequest,UpdateOrderNoteRequest}.java
│       └── response/{AdminOrderSummaryDTO,AdminOrderDetailDTO,AdminOrderStatsDTO,OrderStatusHistoryDTO,AdminOrderCustomerDTO,AdminPaymentTransactionDTO}.java
└── user/                                             # Mở rộng read-only phục vụ đối soát boom hàng (UC7 - 7b)
    ├── repository/UserOrderReadRepository.java       # Đếm cancelled/delivered + mở rộng UserOrderSummaryDTO
    └── dto/response/{AdminUserDTO,UserOrderSummaryDTO}.java

frontend/src/
├── services/orderAdminService.ts                     # Client /api/v1/admin/orders/** + Mock Fallback
└── features/admin/orders/
    ├── types/adminOrder.types.ts
    ├── pages/AdminOrderListPage.tsx
    └── components/{OrderFilterBar,OrderTable,OrderStatusBadge,OrderDetailDrawer,OrderTransitionModal,OrderCancelModal}.tsx
```

### 1.2. Mục tiêu Kỹ thuật & Phi chức năng (SLAs)
* **Strict FSM & Concurrency Safety:** Mọi thao tác cập nhật trạng thái/hủy đơn chạy dưới khóa bi quan `SELECT ... FOR UPDATE` trên bảng `orders`; hoàn tồn kho tuân thủ khóa tăng dần `ORDER BY product_id ASC` (cùng thứ tự với `OrderCheckoutService`) $\Rightarrow$ **Zero Deadlock** & **Zero Double-Restore** (`stock_restored = true`).
* **Fault-Isolated Async Email:** Email thông báo trạng thái gửi qua `@Async("orderMailExecutor")` ở pha `AFTER_COMMIT`; lỗi SMTP không bao giờ làm rollback chuyển trạng thái hay hủy đơn.
* **Query Latency:** Danh sách phân trang và KPI theo trạng thái đạt **P99 $< 50\text{ms}$** nhờ composite index `(status, created_at DESC)` và `(payment_status, created_at DESC)`.

---

## 2. Shared Contracts (Hợp đồng Dùng chung Toàn Phân hệ)

### 2.1. Schema & Flyway Migration (`V19__admin_order_management.sql`)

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

-- Đánh dấu đơn đã hủy từ trước (UC4 scheduler/cancel-unpaid) để tuyệt đối không hoàn kho lại
UPDATE orders
SET stock_restored = true,
    cancelled_at = COALESCE(updated_at, created_at)
WHERE status = 'CANCELLED';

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
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_order_history_order FOREIGN KEY (order_id) REFERENCES orders (order_id) ON DELETE CASCADE,
    CONSTRAINT fk_order_history_user FOREIGN KEY (changed_by_user_id) REFERENCES users (user_id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX idx_order_history_order_created ON order_status_history (order_id, created_at ASC);
```

### 2.2. Hợp đồng `ErrorCode` Bổ sung (`com.smartpc.common.exception.ErrorCode`)

| Mã lỗi (`ErrorCode`) | HTTP | Thông điệp mặc định | Nơi kích hoạt |
| :--- | :---: | :--- | :--- |
| `ORDER_INVALID_STATUS_TRANSITION` | `409` | `"Không thể chuyển trạng thái đơn hàng theo bước yêu cầu"` | `OrderStatusTransitionValidator` (`7.8.2`) |
| `ORDER_ALREADY_TERMINAL` | `409` | `"Đơn hàng đã ở trạng thái kết thúc (DELIVERED hoặc CANCELLED), không thể thay đổi"` | `OrderStatusTransitionValidator` (`7.8.2`) |
| `ORDER_PAYMENT_NOT_VERIFIED` | `409` | `"Không thể xác nhận đơn hàng thanh toán qua VNPAY khi chưa hoàn tất thanh toán"` | `OrderStatusTransitionValidator` (`7.8.2`) |
| `ORDER_CANCEL_REASON_REQUIRED` | `400` | `"Vui lòng nhập lý do hủy đơn hàng (từ 5 đến 500 ký tự)"` | `OrderStatusTransitionValidator` (`7.8.2`) |
| `ORDER_INVALID_FILTER` | `400` | `"Tham số lọc, sắp xếp hoặc khoảng ngày đơn hàng không hợp lệ"` | `OrderAdminQueryService` (`7.8.1`) |

> *Tái sử dụng:* `ORDER_NOT_FOUND` (`404`), `USER_NOT_FOUND` (`404`), `USER_SELF_LOCK_FORBIDDEN` (`400`), `USER_LAST_ADMIN_FORBIDDEN` (`409`), `FORBIDDEN` (`403`).

### 2.3. Hợp đồng Máy Trạng thái Đơn hàng (Finite State Machine)

| Trạng thái hiện tại | Chuyển hợp lệ | Điều kiện & Hệ quả tự động |
| :--- | :--- | :--- |
| `PENDING` | `CONFIRMED`, `CANCELLED` | `CONFIRMED`: chặn nếu `payment_gateway == 'VNPAY'` và `payment_status == UNPAID`; ghi `confirmed_at`. `CANCELLED`: yêu cầu `cancel_reason`, hoàn kho + voucher + tiền (`PAID -> REFUNDED`) + điểm thưởng + expire VNPAY pending. |
| `CONFIRMED` | `SHIPPING`, `CANCELLED` | `SHIPPING`: lưu tùy chọn `shipping_carrier` & `tracking_code`; ghi `shipped_at`. `CANCELLED`: chạy đủ luồng hoàn hủy như trên. |
| `SHIPPING` | `DELIVERED`, `CANCELLED` | `DELIVERED`: ghi `delivered_at`; nếu `COD`/`INSTALLMENT` đang `UNPAID` $\rightarrow$ tự chuyển `payment_status = PAID`, `paid_at = NOW()`. `CANCELLED` *(boom hàng/hoàn trả)*: chạy đủ luồng hoàn hủy như trên. |
| `DELIVERED` / `CANCELLED` | *(Không có — Terminal)* | Mọi yêu cầu chuyển trạng thái hoặc hủy đều trả `409 ORDER_ALREADY_TERMINAL`. |

### 2.4. Tổng hợp REST API Toàn Phân hệ (`UC7`)

| Method | Endpoint | Phân quyền | Sub-DD | Mục đích chính |
| :--- | :--- | :---: | :---: | :--- |
| `GET` | `/api/v1/admin/orders` | `ROLE_ADMIN` | `7.8.1` | Danh sách đơn hàng phân trang, lọc đa tiêu chí & sắp xếp |
| `GET` | `/api/v1/admin/orders/stats` | `ROLE_ADMIN` | `7.8.1` | Thống kê KPI nhanh số lượng đơn theo trạng thái toàn hệ thống |
| `GET` | `/api/v1/admin/orders/{orderId}` | `ROLE_ADMIN` | `7.8.1` | Chi tiết đầy đủ đơn hàng (items, compat, VNPAY tx, history, customer risk) |
| `PATCH` | `/api/v1/admin/orders/{orderId}/note` | `ROLE_ADMIN` | `7.8.1` | Cập nhật ghi chú nội bộ Admin (không gửi email khách hàng) |
| `PATCH` | `/api/v1/admin/orders/{orderId}/status` | `ROLE_ADMIN` | `7.8.2` | Chuyển trạng thái (`CONFIRMED`, `SHIPPING`, `DELIVERED`; ủy quyền nếu `CANCELLED`) |
| `POST` | `/api/v1/admin/orders/{orderId}/cancel` | `ROLE_ADMIN` | `7.8.2` | Hủy đơn hàng kèm lý do bắt buộc, hoàn kho/voucher/tiền/điểm & gửi email xin lỗi |
| `GET` / `PATCH` / `POST` | `/api/v1/admin/users/**` | `ROLE_ADMIN` | `DD-UC0` + `7.8.1` | Quản lý người dùng (đã có từ UC0, bổ sung `cancelled_order_count`, `delivered_order_count`, `high_cancel_risk`, `loyalty_points`, `member_tier`) |

---

## 3. Bảng Điều phối Chức năng (Feature Index & Refer Table)

> Các Scoped Subagent chỉ đọc **Sub-DD** được giao + Mục **2. Shared Contracts** ở trên và tuân thủ `Shared-File Write Lock` tại [plan-uc7-order-user-admin.md](../implementation-plan/plan-uc7-order-user-admin.md).

| WBS | Chức năng | Sub-DD | Owned Files (Phạm vi code chính) | Depends on | Test Targets |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `7.8.1` | Truy vấn, Lọc, KPI, Chi tiết Đơn hàng & Cầu nối Rủi ro Người dùng | [dd-uc7-order-query-audit.md](uc7-order-user-admin/dd-uc7-order-query-audit.md) | `OrderAdminSpecifications.java`, `OrderAdminMapper.java`, `OrderAdminQueryService.java`, `OrderAdminController.java` (query & note), `UserOrderReadRepository.java`, `AdminUserDTO.java`, `UserOrderSummaryDTO.java`, `UserAdminService.java` | `Wave 0`, `UC0`, `UC4` | `OrderAdminQueryServiceTest` (`TC-UC7-01..06`) |
| `7.8.2` | Máy trạng thái Đơn hàng & Hủy đơn ACID Hoàn kho/Voucher/Tiền/Điểm | [dd-uc7-order-lifecycle-cancel.md](uc7-order-user-admin/dd-uc7-order-lifecycle-cancel.md) | `OrderStatusTransitionValidator.java`, `OrderAdminWorkflowService.java`, `OrderAdminController.java` (status & cancel), `OrderCheckoutService.java` (init history), `UnpaidOrderExpirationScheduler.java` (`stock_restored` + history), `OrderMapper.java`, `OrderResponseDTO.java` | `7.8.1`, `UC4`, `UC9` | `OrderStatusTransitionValidatorTest`, `OrderAdminWorkflowServiceTest` (`TC-UC7-07..16`) |
| `7.8.3` | Gửi Email Thông báo Trạng thái Đơn hàng (`@Async AFTER_COMMIT`) | [dd-uc7-order-status-email.md](uc7-order-user-admin/dd-uc7-order-status-email.md) | `OrderEmailService.java`, `OrderEmailEventListener.java` | `Wave 0`, `UC4` | `OrderStatusEmailServiceTest` (`TC-UC7-17..21`) |
| `7.8.4` | Giao diện Admin Quản lý Đơn hàng (`/admin/orders`) & Liên kết Người dùng | [dd-uc7-admin-orders-ui.md](uc7-order-user-admin/dd-uc7-admin-orders-ui.md) | `orderAdminService.ts`, `features/admin/orders/**`, `UserTable.tsx`, `UserDetailModal.tsx`, `userService.ts`, `OrderConfirmationPage.tsx`, `AccountProfilePage.tsx` | `7.8.1`, `7.8.2`, `7.8.3` | `AdminOrderListPage.test.tsx`, `OrderCancelModal.test.tsx` (`TC-UC7-22..28`) |

### 3.1. Phân quyền Ghi File Dùng chung (Shared-File Ownership)

| File dùng chung | Người tạo (Wave) | Sub-DD mở rộng theo thứ tự | Ghi chú |
| :--- | :--- | :--- | :--- |
| `V19__admin_order_management.sql`, `ErrorCode.java` | Coordinator (`Wave 0`) | — | Chốt DDL, backfill `stock_restored` & 5 mã lỗi 1 lần |
| `Order.java`, `OrderStatusHistory.java`, `OrderActorType.java`, `OrderRepository.java`, `OrderStatusHistoryRepository.java`, `OrderStatusChangedEvent.java`, `adminOrder.types.ts`, `auth.types.ts`, `checkout.types.ts` | Coordinator (`Wave 0`) | — | Tạo đầy đủ Entity, Repo, Event & TypeScript contract trước Wave 1 |
| `OrderAdminController.java` | Coordinator (`Wave 0`: skeleton) | `7.8.1` (`GET`, `PATCH /note`) $\rightarrow$ `7.8.2` (`PATCH /status`, `POST /cancel`) | Tuần tự Wave 1 $\rightarrow$ Wave 2a |
| `App.tsx`, `App.header.test.tsx` | Coordinator (`Final Wave`) | — | Gắn route `/admin/orders` & mục `Quản lý đơn hàng` ở Tầng 3 Admin Submenu (chuẩn `AGENTS.md` §4) |
