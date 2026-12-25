# WAVE & COORDINATION PLAN
## Phân hệ: Quản lý Đơn hàng & Người dùng Admin (UC7 & WBS 7.8)

* **Mã kế hoạch:** `PLAN-UC7-ORDER-USER-ADMIN` (`v1.0`)
* **Master DD:** [dd-uc7-order-user-admin.md](../detail-design/dd-uc7-order-user-admin.md) — Feature Index §3 & Shared-File Ownership §3.1 (nguồn chuẩn về `Owned Files` / `Test Target`, plan này không lặp lại)
* **Use-Case & WBS:** `UC7` (`7.8.1` $\rightarrow$ `7.8.4`; liên kết với phần Quản lý Người dùng tại [dd-uc0-auth-security.md](../detail-design/dd-uc0-auth-security.md))
* **Trạng thái tổng:** `TODO` *(Chờ User xác nhận trước khi triển khai `Wave 0`)*

---

## 1. Sơ đồ Wave

```mermaid
flowchart LR
    W0["Wave 0 (Coordinator)<br/>V19 Migration, 5 ErrorCode,<br/>Entities/Repos, Event,<br/>Controller Skeleton & Types"]
    W1["Wave 1<br/>7.8.1 Order Query, Stats,<br/>Admin Note & User Risk Bridge"]
    W2a["Wave 2a<br/>7.8.2 FSM Lifecycle &<br/>ACID Cancel/Restore"]
    W2b["Wave 2b<br/>7.8.3 Async Status<br/>Change Email"]
    W3["Wave 3<br/>7.8.4 Admin Orders UI &<br/>User Management Cross-Link"]
    WF["Final Wave (Coordinator)<br/>App.tsx (/admin/orders + Header),<br/>Full Test & Build Gate"]

    W0 --> W1
    W1 --> W2a
    W0 --> W2b
    W2a --> W3
    W2b --> W3
    W3 --> WF
```

---

## 2. Bảng Điều phối Wave & Trạng thái

| Wave | Hạng mục (`WBS` / Scope) | Chế độ | Shared-File Write Lock | Depends on | Cổng kiểm chứng (Verify Gate) | Trạng thái |
|---|---|---|---|---|---|---|
| `Wave 0` | Shared Contracts & Schema: `V19__admin_order_management.sql`, 5 mã `ErrorCode` (Master §2.2), mở rộng `Order.java` & `OrderRepository.java`, tạo `OrderStatusHistory`, `OrderActorType`, `OrderStatusHistoryRepository`, `OrderStatusChangedEvent`, skeleton `OrderAdminController.java`, types (`adminOrder.types.ts`, `auth.types.ts`, `checkout.types.ts`) | `Coordinator` | `V19__admin_order_management.sql`, `ErrorCode.java`, `Order.java`, `OrderRepository.java`, `OrderStatusHistory.java`, `OrderStatusChangedEvent.java`, `OrderAdminController.java`, `*.types.ts` | `UC0`, `UC4`, `UC9` | `mvn -q test-compile` & `npm --prefix frontend run build` pass | `TODO` |
| `Wave 1` | `7.8.1` Order Query, KPI Stats, Admin Note & User Risk Bridge ([dd-uc7-order-query-audit.md](../detail-design/uc7-order-user-admin/dd-uc7-order-query-audit.md)) — song song được với `Wave 2b` | `Scoped Subagent` | `OrderAdminSpecifications.java`, `OrderAdminMapper.java`, `OrderAdminQueryService.java`, `OrderAdminController.java` (query/note), `UserOrderReadRepository.java`, `AdminUserDTO.java`, `UserOrderSummaryDTO.java`, `UserAdminService.java` | `Wave 0` | `OrderAdminQueryServiceTest` (`TC-UC7-01..06`) | `TODO` |
| `Wave 2a` | `7.8.2` Order Lifecycle FSM & ACID Cancel/Restore ([dd-uc7-order-lifecycle-cancel.md](../detail-design/uc7-order-user-admin/dd-uc7-order-lifecycle-cancel.md)) — song song được với `Wave 2b` | `Scoped Subagent` | `OrderStatusTransitionValidator.java`, `OrderAdminWorkflowService.java`, `OrderAdminController.java` (status/cancel), `OrderCheckoutService.java`, `UnpaidOrderExpirationScheduler.java`, `OrderMapper.java`, `OrderResponseDTO.java` | `Wave 1`, `UC4`, `UC9` | `OrderStatusTransitionValidatorTest`, `OrderAdminWorkflowServiceTest` (`TC-UC7-07..16`) | `TODO` |
| `Wave 2b` | `7.8.3` Async Order Status Notification Email ([dd-uc7-order-status-email.md](../detail-design/uc7-order-user-admin/dd-uc7-order-status-email.md)) — không trùng file với `Wave 1` & `Wave 2a` | `Scoped Subagent` | `OrderEmailService.java`, `OrderEmailEventListener.java` | `Wave 0`, `UC4` | `OrderStatusEmailServiceTest` (`TC-UC7-17..21`) | `TODO` |
| `Wave 3` | `7.8.4` Admin Orders Portal UI & User Cross-Link ([dd-uc7-admin-orders-ui.md](../detail-design/uc7-order-user-admin/dd-uc7-admin-orders-ui.md)) | `Scoped Subagent` | `orderAdminService.ts`, `features/admin/orders/**`, `UserTable.tsx`, `UserDetailModal.tsx`, `userService.ts`, `OrderConfirmationPage.tsx`, `AccountProfilePage.tsx` | `Wave 2a`, `Wave 2b` | `AdminOrderListPage.test.tsx`, `OrderCancelModal.test.tsx` (`TC-UC7-22..27`) | `TODO` |
| `Final Wave` | Integration: gắn route `/admin/orders` (`AdminRouteGuard`) & lối tắt `Quản lý đơn hàng` ở Tầng 3 Admin Submenu + user dropdown trong `App.tsx` (tuân thủ `AGENTS.md` §4), cập nhật `App.header.test.tsx` (`TC-UC7-28`) & verify toàn hệ thống | `Coordinator` | `App.tsx`, `App.header.test.tsx` | `Wave 3` | Toàn bộ `mvn test` + `npm --prefix frontend test` + `npm --prefix frontend run build` pass | `TODO` |

* Trạng thái: `TODO` / `IN_PROGRESS` / `DONE` / `BLOCKED`.
* `Wave 2b` chỉ ghi trên `OrderEmailService.java` & `OrderEmailEventListener.java`, nên có thể chạy song song an toàn với `Wave 1` hoặc `Wave 2a`.

---

## 3. Rủi ro & Câu hỏi Mở

1. **Chống hoàn kho 2 lần khi Hủy đơn (`UC4` ↔ `UC7`):** Đơn VNPAY chưa thanh toán có thể bị hủy bởi `UnpaidOrderExpirationScheduler` hoặc bởi Admin. Bắt buộc giữ khóa bi quan `orders FOR UPDATE` kết hợp cờ `orders.stock_restored` (backfill `true` ở `V19` cho các đơn `CANCELLED` sẵn có).
2. **Hoàn tiền VNPAY (`PAID -> REFUNDED`):** Ở phạm vi hiện tại, khi Admin hủy đơn đã thanh toán `PAID`, hệ thống chuyển nội bộ `payment_status = REFUNDED`, ghi `refunded_at` và gửi email thông báo hoàn tiền (chưa gọi API Refund server-to-server của VNPAY Sandbox). Nếu cần tích hợp VNPAY Refund API thực tế về sau, sẽ tách thêm 1 Sub-DD riêng và bổ sung dòng tham chiếu vào Master DD.
3. **Ngưỡng cảnh báo boom hàng (`UC7 - 7b`):** Mặc định cảnh báo rủi ro khi tài khoản có **`>= 3` đơn hủy** (`cancelled_order_count >= 3`); Admin vẫn chủ động quyết định bấm khóa tài khoản (`is_active = false`), không tự động khóa để tránh khóa nhầm khách hợp lệ.
4. **Ranh giới `UC8` (Dashboard & Thống kê):** Endpoint `GET /api/v1/admin/orders/stats` chỉ trả KPI đếm trạng thái nhanh cho thanh lọc của `/admin/orders`; biểu đồ doanh thu theo kỳ, top sản phẩm bán chạy, báo cáo Excel/PDF và thống kê Rule Engine giữ nguyên phạm vi cho `UC8` (`WBS 7.8.5`).
