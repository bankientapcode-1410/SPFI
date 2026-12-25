# SUB-DD `7.8.4`: Giao diện Portal Quản trị Đơn hàng (`/admin/orders`) & Liên kết Người dùng

> **Agent Context Card (Đọc nhanh phạm vi trước khi code)**
> * **Parent DD:** [dd-uc7-order-user-admin.md](../dd-uc7-order-user-admin.md) *(đọc Mục 2 Shared Contracts: `adminOrder.types.ts`, REST API §2.4, FSM §2.3 & Header Rule `AGENTS.md` §4)*
> * **WBS:** `7.8.4` — Xây dựng màn hình Admin Quản lý Đơn hàng (`/admin/orders`), Drawer chi tiết, Modal chuyển trạng thái/hủy đơn, liên kết hai chiều với Quản lý Tài khoản (`UC7 - 7b`) và hiển thị vận đơn/lý do hủy cho khách hàng
> * **Owned Files:** `frontend/src/services/orderAdminService.ts`, `frontend/src/features/admin/orders/pages/AdminOrderListPage.tsx`, `frontend/src/features/admin/orders/components/{OrderFilterBar,OrderTable,OrderStatusBadge,OrderDetailDrawer,OrderTransitionModal,OrderCancelModal}.tsx`, cập nhật `frontend/src/features/admin/users/components/{UserTable,UserDetailModal}.tsx`, `frontend/src/services/userService.ts` *(mock enrichment)*, `frontend/src/features/checkout/pages/OrderConfirmationPage.tsx` *(hiển thị vận đơn/lý do hủy)*, `frontend/src/features/auth/pages/AccountProfilePage.tsx` *(hiển thị `order_code`, vận đơn/lý do hủy & link xem đơn)*
> * **Shared / Read-only Dependencies:** `adminOrder.types.ts`, `auth.types.ts`, `checkout.types.ts` (`Wave 0`), `apiClient.ts`, `userService.ts`, `useAuthStore.ts`. **KHÔNG sửa `App.tsx`** (do Coordinator xử lý ở `Final Wave`).
> * **Test Target:** `AdminOrderListPage.test.tsx`, `OrderCancelModal.test.tsx` (`TC-UC7-22` $\rightarrow$ `TC-UC7-28`)

---

## 1. Mục tiêu & Phạm vi (`WBS 7.8.4`)

Hoàn thiện giao diện Portal Quản trị Đơn hàng nhất quán với ngôn ngữ thiết kế sạch, nền trắng, viền mảnh (`border-slate-900/[0.08]`, `shadow-ink-xs`, số liệu `font-mono tabular-nums`) của `AdminUserListPage` và `AdminRuleListPage`:
1. **Trang Quản lý Đơn hàng (`/admin/orders` — `AdminOrderListPage.tsx`):**
   * 5 thẻ KPI nhấp để lọc nhanh: `Tổng đơn hàng`, `Chờ xác nhận`, `Đang xử lý & giao` (`CONFIRMED + SHIPPING`), `Giao thành công`, `Đã hủy`.
   * Thanh lọc đa tiêu chí (`OrderFilterBar.tsx`): Từ khóa (`Mã đơn, tên, SĐT, email`), Trạng thái đơn, Trạng thái thanh toán, Phương thức thanh toán, Khoảng ngày (`Từ ngày` / `Đến ngày`), Sắp xếp (`Mới nhất`, `Cũ nhất`, `Giá trị tăng dần`, `Giá trị giảm dần`), chip đang lọc theo `user_id` (khi điều hướng từ `/admin/users`), nút đặt lại.
   * Bảng đơn hàng (`OrderTable.tsx`) có phân trang server-side và nút hành động nhanh đúng theo máy trạng thái hiện tại.
2. **Ngăn kéo Chi tiết Đơn hàng (`OrderDetailDrawer.tsx`):**
   * Hiển thị toàn bộ thông tin đơn hàng, thanh hành động chuyển trạng thái/hủy đơn (tự vô hiệu hóa nút `Xác nhận` kèm lý do nếu đơn VNPAY đang `UNPAID`), bảng linh kiện, cảnh báo `compatibility_bypassed`, lịch sử giao dịch VNPAY, ghi chú nội bộ Admin có nút lưu độc lập, và Timeline `status_history`.
   * **Thẻ Đối soát Rủi ro Khách hàng (`UC7 - 7b`):** Hiện tổng số đơn, số đơn đã hủy, hạng thành viên; nếu `high_cancel_risk == true` hiện cảnh báo đỏ `"Khách có X đơn hủy"` kèm nút **Khóa tài khoản ngay** (gọi `userService.updateUserStatus(userId, false, reason)` có xác nhận) và lối tắt tới `/admin/users`.
3. **Modals Thao tác An toàn (`OrderTransitionModal.tsx` & `OrderCancelModal.tsx`):**
   * `OrderTransitionModal`: xác nhận bước kế tiếp; riêng khi chuyển `SHIPPING` cho phép nhập `Đơn vị vận chuyển` và `Mã vận đơn`.
   * `OrderCancelModal`: bắt buộc nhập `cancel_reason` (`5–500` ký tự), cung cấp chip gợi ý lý do nhanh (`Khách boom hàng / từ chối nhận`, `Hết hàng thực tế trong kho`, `Nghi ngờ gian lận`, `Khách yêu cầu hủy`), hiển thị bảng tóm tắt tác động tự động (Hoàn kho + Hoàn voucher + Hoàn tiền nếu `PAID` + Hoàn điểm nếu có + Gửi email xin lỗi).
4. **Liên kết ngược từ Quản lý Người dùng & Trang Khách hàng:**
   * Trên `UserTable.tsx` & `UserDetailModal.tsx`: hiển thị số đơn hủy / huy hiệu cảnh báo rủi ro boom hàng (`cancelled_order_count >= 3`), thêm nút `"Xem đơn hàng"` chuyển sang `/admin/orders?user_id=<id>`, và loại bỏ chuỗi mã nội bộ `(UC0 & UC7)` ở chân bảng (tuân thủ `AGENTS.md` §4).
   * Trên `OrderConfirmationPage.tsx` & `AccountProfilePage.tsx`: hiển thị `order_code`, đơn vị vận chuyển + mã vận đơn (khi `SHIPPING`/`DELIVERED`), lý do hủy (khi `CANCELLED`), và liên kết xem chi tiết từng đơn từ tab Lịch sử đơn hàng.

---

## 2. Sơ đồ Thành phần & Luồng Tương tác UI

```mermaid
flowchart TD
    Page["AdminOrderListPage (/admin/orders)"]
    Page --> Stats["KPI Cards (5 trạng thái - click to filter)"]
    Page --> Filter["OrderFilterBar (search, status, payment, date, sort, user_id chip)"]
    Page --> Table["OrderTable + Pagination"]
    Table -->|Bấm Chi tiết / Mã đơn| Drawer["OrderDetailDrawer"]
    Table -->|Bấm Xác nhận / Giao hàng / Hoàn tất| TransModal["OrderTransitionModal"]
    Table -->|Bấm Hủy đơn| CancelModal["OrderCancelModal"]
    Drawer --> TransModal
    Drawer --> CancelModal
    Drawer -->|Lưu admin_note| Service["orderAdminService"]
    Drawer -->|Khóa tài khoản boom hàng| UserSvc["userService.updateUserStatus"]
    TransModal --> Service
    CancelModal --> Service
    Service -->|Thành công| Refresh["Refresh list + stats + detail + Toast"]
```

---

## 3. Thiết kế Chi tiết Tương tác & Quy tắc UI

### 3.1. Ma trận Nút Hành động Nhanh theo Trạng thái (`OrderTable` & `OrderDetailDrawer`)

| Trạng thái đơn | Nút hành động chính | Nút phụ | Guard & Tooltip |
| :--- | :--- | :--- | :--- |
| `PENDING` | `Xác nhận đơn` $\rightarrow$ `CONFIRMED` | `Hủy đơn` | Disable `Xác nhận đơn` nếu `payment_gateway === 'VNPAY' && payment_status === 'UNPAID'` kèm tooltip `"Chờ khách hoàn tất thanh toán VNPAY"` |
| `CONFIRMED` | `Bàn giao vận chuyển` $\rightarrow$ `SHIPPING` | `Hủy đơn` | Mở `OrderTransitionModal` có ô `shipping_carrier` & `tracking_code` |
| `SHIPPING` | `Xác nhận giao thành công` $\rightarrow$ `DELIVERED` | `Hủy / Boom hàng` | Nhắc xác nhận tự động ghi nhận `Đã thanh toán` nếu là đơn COD/Trả góp |
| `DELIVERED` / `CANCELLED` | *(Không có nút đổi trạng thái)* | `Xem chi tiết` | Hiển thị nhãn chỉ đọc (`Giao thành công` / `Đã hủy`) |

### 3.2. Dịch vụ Client (`orderAdminService.ts`) & Offline Demo Fallback
* Gọi đầy đủ 6 endpoint `/api/v1/admin/orders/**` qua `apiClient` (tự đính kèm Bearer JWT).
* Giống `userService.ts`: chỉ fallback sang dữ liệu mẫu bộ nhớ (`localStorage` / in-memory demo list) khi gặp lỗi mạng `isBackendOfflineError(error)`; mọi lỗi nghiệp vụ HTTP (`400`, `403`, `404`, `409`) từ Backend phải throw nguyên vẹn để UI hiển thị chính xác thông báo lỗi cho Admin.

### 3.3. Quy chuẩn Nhãn Giao diện (Tuân thủ `AGENTS.md` §4)
* Tuyệt đối **không** hiển thị mã nội bộ (`UC0`, `UC4`, `UC7`, `WBS 7.8`...) ở tiêu đề, submenu, chân bảng hay mô tả UI.
* Badge trạng thái thống nhất tiếng Việt across toàn bộ Admin & Storefront:
  * `PENDING`: `Chờ xác nhận` (Amber)
  * `CONFIRMED`: `Đã xác nhận` (Blue)
  * `SHIPPING`: `Đang giao hàng` (Indigo)
  * `DELIVERED`: `Giao thành công` (Emerald)
  * `CANCELLED`: `Đã hủy` (Red)
* Badge thanh toán: `UNPAID` (`Chưa thanh toán`), `PAID` (`Đã thanh toán`), `REFUNDED` (`Đã hoàn tiền`).

---

## 4. Hợp đồng Gọi API từ Frontend

| Phương thức `orderAdminService` | HTTP Endpoint | Trả về |
| :--- | :--- | :--- |
| `getOrders(criteria)` | `GET /api/v1/admin/orders` | `ApiResponse<PageResponse<AdminOrderSummary>>` |
| `getOrderStats()` | `GET /api/v1/admin/orders/stats` | `ApiResponse<AdminOrderStats>` |
| `getOrderDetail(orderId)` | `GET /api/v1/admin/orders/{orderId}` | `ApiResponse<AdminOrderDetail>` |
| `updateOrderStatus(orderId, payload)` | `PATCH /api/v1/admin/orders/{orderId}/status` | `ApiResponse<AdminOrderDetail>` |
| `cancelOrder(orderId, payload)` | `POST /api/v1/admin/orders/{orderId}/cancel` | `ApiResponse<AdminOrderDetail>` |
| `updateAdminNote(orderId, adminNote)` | `PATCH /api/v1/admin/orders/{orderId}/note` | `ApiResponse<AdminOrderDetail>` |

---

## 5. Delta DDL & Chỉ mục

Không phát sinh DDL mới (thuần Frontend + gọi API `7.8.1` / `7.8.2`).

---

## 6. Kịch bản Kiểm thử (`AdminOrderListPage.test.tsx`, `OrderCancelModal.test.tsx`, `App.header.test.tsx`)

| Mã Test Case | Phạm vi | Đầu vào / Thao tác | Kết quả kỳ vọng |
| :--- | :--- | :--- | :--- |
| `TC-UC7-22` | Render trang & KPI Stat Cards | Tải `AdminOrderListPage` với dữ liệu stats & danh sách đơn | Hiển thị đủ 5 thẻ KPI đúng số liệu, bảng đơn hàng, không chứa mã `UC7`/`WBS` |
| `TC-UC7-23` | Lọc theo trạng thái & URL `?user_id=` | Click thẻ KPI `Chờ xác nhận` hoặc mở `/admin/orders?user_id=u-2` | Gọi `getOrders` với đúng `status=PENDING` / `user_id=u-2`, hiển thị chip lọc người dùng |
| `TC-UC7-24` | Guard đơn VNPAY `UNPAID` & Chuyển `SHIPPING` | Đơn VNPAY `UNPAID` và đơn `CONFIRMED` chuyển sang `SHIPPING` nhập `GHN` + `GHN999` | Nút `Xác nhận` của đơn VNPAY `UNPAID` bị disable; đơn `CONFIRMED` gọi `updateOrderStatus` kèm `shipping_carrier` & `tracking_code` và refresh bảng |
| `TC-UC7-25` | `OrderCancelModal` validation & submit | Nhập lý do `< 5` ký tự $\rightarrow$ chọn chip lý do nhanh $\rightarrow$ xác nhận hủy | Chặn submit khi lý do ngắn; khi hợp lệ gọi `cancelOrder` với `cancel_reason`, hiển thị cảnh báo hoàn tiền khi đơn `PAID` |
| `TC-UC7-26` | `OrderDetailDrawer` ghi chú nội bộ & khóa khách rủi ro | Mở chi tiết đơn của user `high_cancel_risk = true`, lưu `admin_note`, bấm `Khóa tài khoản` | Gọi `updateAdminNote`, hiển thị cảnh báo rủi ro boom hàng và gọi `userService.updateUserStatus(userId, false, ...)` |
| `TC-UC7-27` | Liên kết ngược từ `UserDetailModal` & sạch nhãn | Mở `UserDetailModal` của user có `cancelled_order_count = 3` | Hiện cảnh báo boom hàng, nút `"Xem đơn hàng"` trỏ `/admin/orders?user_id=...`, `UserTable` không còn chuỗi `(UC0 & UC7)` |
| `TC-UC7-28` | Bright Global Header 3 tầng Admin Submenu (`Final Wave`) | Admin đăng nhập truy cập `/admin/orders` | Tầng 3 Admin Submenu hiển thị mục **`Quản lý đơn hàng`** active, Tầng 2 giữ đúng 4 mục chuẩn (`PC Builder` không có `(AI)`/`PRO`), không chứa `UC\d` |
