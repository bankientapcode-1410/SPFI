# WAVE & COORDINATION PLAN
## Phân hệ: Quản lý Đơn hàng & Người dùng Admin (UC7 & WBS 7.8)

* **Mã kế hoạch:** `PLAN-UC7-ORDER-USER-ADMIN` (`v1.2`)
* **Master DD:** [dd-uc7-order-user-admin.md](../detail-design/dd-uc7-order-user-admin.md) — Feature Index §3 & Shared-File Ownership §3.1 (nguồn chuẩn về `Owned Files` / `Test Target`, plan này không lặp lại)
* **Use-Case & WBS:** `UC7` (`7.8.1` $\rightarrow$ `7.8.4`, `7.8.6`; liên kết với phần Quản lý Người dùng tại [dd-uc0-auth-security.md](../detail-design/dd-uc0-auth-security.md))
* **Trạng thái tổng:** `DONE` *(User xác nhận `v1.1` và `v1.2` ngày 2026-12-27; hoàn thành toàn bộ Wave ngày 2026-12-27)*

---

## 1. Sơ đồ Wave

```mermaid
flowchart LR
    W0["Wave 0 (Coordinator)<br/>V20 Migration, 5 ErrorCode,<br/>Entities/Repos, Event,<br/>Controller Skeleton & Types"]
    W1["Wave 1<br/>7.8.1 Order Query, Stats,<br/>Admin Note & User Risk Bridge"]
    W2a["Wave 2a<br/>7.8.2 FSM Lifecycle &<br/>ACID Cancel/Restore"]
    W2b["Wave 2b<br/>7.8.3 Async Status<br/>Change Email"]
    W2c["Wave 2c<br/>7.8.6 VNPAY Refund API<br/>& Recovery"]
    W3["Wave 3<br/>7.8.4 Admin Orders UI &<br/>User Management Cross-Link"]
    WF["Final Wave (Coordinator)<br/>App.tsx (/admin/orders + Header),<br/>Full Test & Build Gate"]

    W0 --> W1
    W1 --> W2a
    W0 --> W2b
    W2a --> W2c
    W2c --> W3
    W2b --> W3
    W3 --> WF
```

---

## 2. Bảng Điều phối Wave & Trạng thái

| Wave | Hạng mục (`WBS` / Scope) | Chế độ | Shared-File Write Lock | Depends on | Cổng kiểm chứng (Verify Gate) | Trạng thái |
|---|---|---|---|---|---|---|
| `Wave 0` | Shared Contracts & Schema: `V20__admin_order_management.sql` (sau `V19` của UC5), 5 mã `ErrorCode` (Master §2.2), mở rộng `Order.java` và các repository (Master §2.1.1), tạo `OrderStatusHistory`, `OrderActorType`, `OrderActor`, `OrderStatusHistoryRepository`, `OrderStatusChangedEvent`, skeleton `OrderAdminController.java`, types (`adminOrder.types.ts`, `auth.types.ts`, `checkout.types.ts`) | `Coordinator` | `V20__admin_order_management.sql`, `ErrorCode.java`, `Order.java`, `OrderRepository.java`, `OrderDetailRepository.java`, `PaymentTransactionRepository.java`, `OrderStatusHistory.java`, `OrderStatusChangedEvent.java`, `OrderAdminController.java`, `*.types.ts` | `UC0`, `UC4`, `UC9` | `mvn -q test-compile` & `npm --prefix frontend run build` pass; `OrderAdminMigrationIT` (`TC-UC7-37`) | `DONE` |
| `Wave 1` | `7.8.1` Order Query, KPI Stats, Admin Note & User Risk Bridge ([dd-uc7-order-query-audit.md](../detail-design/uc7-order-user-admin/dd-uc7-order-query-audit.md)) | `Coordinator` | `OrderAdminSpecifications.java`, `OrderAdminMapper.java`, `OrderAdminQueryService.java`, `OrderAdminController.java` (query/note), `UserOrderStats.java`, `UserOrderReadRepository.java`, `AdminUserDTO.java`, `UserOrderSummaryDTO.java`, `UserAdminService.java` | `Wave 0` | `OrderAdminQueryServiceTest` (`TC-UC7-01..06`, `51`), `OrderAdminControllerTest` (`TC-UC7-31`), `UserAdminServiceTest` (`TC-UC7-33`) | `DONE` |
| `Wave 2a` | `7.8.2` Order Lifecycle FSM & ACID Cancel/Restore ([dd-uc7-order-lifecycle-cancel.md](../detail-design/uc7-order-user-admin/dd-uc7-order-lifecycle-cancel.md)) | `Coordinator` | `OrderStatusTransitionValidator.java`, `OrderCancellationService.java`, `OrderAdminWorkflowService.java`, `OrderAdminController.java` (status/cancel), `OrderCheckoutService.java`, `UnpaidOrderExpirationScheduler.java`, `OrderMapper.java`, `OrderResponseDTO.java` | `Wave 1`, `UC4`, `UC9` | `OrderStatusTransitionValidatorTest`, `OrderAdminWorkflowServiceTest` (`TC-UC7-07..16`, `TC-UC7-35`), `OrderAdminControllerTest` (`TC-UC7-36`), `OrderCheckoutServiceTest` (`TC-UC7-29`), `UnpaidOrderExpirationSchedulerTest` (`TC-UC7-30`), `VNPayPaymentServiceTest` (`TC-UC7-52`), `CheckoutConcurrencyIT`, `OrderCancelConcurrencyIT` (`TC-UC7-32`) | `DONE` |
| `Wave 2b` | `7.8.3` Async Order Status Notification Email ([dd-uc7-order-status-email.md](../detail-design/uc7-order-user-admin/dd-uc7-order-status-email.md)) — không trùng file với `Wave 1` & `Wave 2a` | `Coordinator` | `OrderEmailService.java`, `OrderEmailEventListener.java` | `Wave 0`, `UC4` | `OrderStatusEmailServiceTest` (`TC-UC7-17..21`) | `DONE` |
| `Wave 2c` | `7.8.6` Hoàn tiền qua API VNPAY ([dd-uc7-vnpay-refund.md](../detail-design/uc7-order-user-admin/dd-uc7-vnpay-refund.md)) | `Coordinator` | `V21__payment_refunds.sql`, `ErrorCode.java` (3 mã `REFUND_*`), `PaymentTransaction.java`, `VNPayPaymentService.java`, `VNPayProperties.java`, `AsyncConfig.java`, `application.yml`, `docker-compose.yml`, `.env.example`, `OrderCancellationService.java`, `OrderAdminQueryService.java` và DTO liên quan | `Wave 2a`, `UC4` | `VNPayRefundClientTest`, `PaymentRefundServiceTest`, `PaymentRefundAdminControllerTest`, `VNPayPaymentServiceTest`, `OrderCancelConcurrencyIT` (`TC-UC7-40..50`) | `DONE` |
| `Wave 3` | `7.8.4` Admin Orders Portal UI & User Cross-Link ([dd-uc7-admin-orders-ui.md](../detail-design/uc7-order-user-admin/dd-uc7-admin-orders-ui.md)) | `Coordinator` | `orderAdminService.ts`, `orderLabels.ts`, `features/admin/orders/**`, `UserTable.tsx`, `UserDetailModal.tsx`, `AdminUserListPage.tsx`, `userService.ts`, `OrderConfirmationPage.tsx`, `VNPayReturnPage.tsx`, `AccountProfilePage.tsx` | `Wave 2a`, `Wave 2b`, `Wave 2c` | `AdminOrderListPage.test.tsx`, `OrderCancelModal.test.tsx`, `UserDetailModal.test.tsx`, `OrderConfirmationPage.test.tsx`, `VNPayReturnPage.test.tsx`, `AccountProfilePage.test.tsx` (`TC-UC7-22..27`, `34`, `38`, `39`, `53`) | `DONE` |
| `Final Wave` | Integration: gắn route `/admin/orders` (`AdminRouteGuard`) & lối tắt `Quản lý đơn hàng` ở Tầng 3 Admin Submenu + user dropdown trong `App.tsx` (tuân thủ `AGENTS.md` §4), cập nhật `App.header.test.tsx` (`TC-UC7-28`), quy chuẩn Header & verify toàn hệ thống | `Coordinator` | `App.tsx`, `App.header.test.tsx`, `AGENTS.md`, `frontend-header-design.md` | `Wave 3` | Toàn bộ `mvn test` + `npm --prefix frontend test` + `npm --prefix frontend run build` pass; chạy luồng thật trên MySQL + Mailhog | `DONE` |

* Trạng thái: `TODO` / `IN_PROGRESS` / `DONE` / `BLOCKED`.
* `Wave 2b` chỉ ghi trên `OrderEmailService.java` & `OrderEmailEventListener.java`, nên có thể chạy song song an toàn với `Wave 1` hoặc `Wave 2a`.
* Coordinator tự làm mọi Wave: các Sub-DD phụ thuộc nối tiếp, chạm tiền và tồn kho, chia nhỏ không nhanh hơn.

---

## 3. Rủi ro & Câu hỏi Mở

1. **Chống hoàn kho 2 lần khi Hủy đơn (`UC4` ↔ `UC7`):** Đơn VNPAY chưa thanh toán có thể bị hủy bởi `UnpaidOrderExpirationScheduler` hoặc bởi Admin. Bắt buộc giữ khóa bi quan `orders FOR UPDATE` kết hợp cờ `orders.stock_restored` (backfill `true` ở `V20` cho các đơn `CANCELLED` sẵn có), và cả hai đều đi qua `OrderCancellationService`.
2. **Hoàn tiền VNPAY (`PAID -> REFUNDED`):** User chọn gọi API hoàn tiền (2026-12-27), đặc tả ở `7.8.6`. Chưa kiểm chứng được với VNPAY thật: máy phát triển không kết nối được máy chủ thử, chưa có `VNPAY_TMN_CODE` / `VNPAY_HASH_SECRET`, và VNPAY chỉ mở hàm hoàn tiền ở môi trường thử khi được yêu cầu. Test dùng máy chủ giả lập; trước khi dùng tiền thật phải hoàn thử 1 giao dịch.
3. **Ngưỡng cảnh báo boom hàng (`UC7 - 7b`):** Cảnh báo khi tài khoản có **`>= 3` đơn bị hủy sau khi đã giao cho vận chuyển** (`failed_delivery_count >= 3`), không tính đơn hủy do hết hàng, quá hạn thanh toán hay khách tự hủy trước khi giao; Admin vẫn chủ động quyết định bấm khóa tài khoản (`is_active = false`), không tự động khóa để tránh khóa nhầm khách hợp lệ.
4. **Ranh giới `UC8` (Dashboard & Thống kê):** Endpoint `GET /api/v1/admin/orders/stats` chỉ trả KPI đếm trạng thái nhanh cho thanh lọc của `/admin/orders`; biểu đồ doanh thu theo kỳ, top sản phẩm bán chạy, báo cáo Excel/PDF và thống kê Rule Engine giữ nguyên phạm vi cho `UC8` (`WBS 7.8.5`).
