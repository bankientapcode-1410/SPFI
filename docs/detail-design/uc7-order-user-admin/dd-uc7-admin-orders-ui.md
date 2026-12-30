# SUB-DD `7.8.4`: Giao diện Portal Quản trị Đơn hàng (`/admin/orders`) & Liên kết Người dùng

> **Agent Context Card (Đọc nhanh phạm vi trước khi code)**
> * **Parent DD:** [dd-uc7-order-user-admin.md](../dd-uc7-order-user-admin.md) *(đọc Mục 2 Shared Contracts: `adminOrder.types.ts`, REST API §2.4, FSM §2.3; tuân thủ `AGENTS.md` §4, §6, §7, §8)*
> * **WBS:** `7.8.4` — Xây dựng màn hình Admin Quản lý Đơn hàng (`/admin/orders`), Drawer chi tiết, Modal chuyển trạng thái/hủy đơn, liên kết hai chiều với Quản lý Tài khoản (`UC7 - 7b`) và hiển thị vận đơn/lý do hủy cho khách hàng
> * **Owned Files:** `frontend/src/services/orderAdminService.ts`, `frontend/src/features/admin/orders/pages/AdminOrderListPage.tsx`, `frontend/src/features/admin/orders/components/{OrderFilterBar,OrderTable,OrderStatusBadge,OrderDetailDrawer,OrderTransitionModal,OrderCancelModal,LockCustomerModal,RefundModal}.tsx`, `frontend/src/features/admin/orders/utils/{orderValidation,shippingCarriers}.ts`, `frontend/src/utils/orderLabels.ts`, cập nhật `frontend/src/features/admin/users/components/{UserTable,UserDetailModal}.tsx`, `frontend/src/features/admin/users/pages/AdminUserListPage.tsx` *(nhận khách cần xem từ trang đơn hàng; khóa tài khoản qua `LockCustomerModal`)*, `frontend/src/services/userService.ts` *(thêm các bộ đếm đơn mới vào dữ liệu demo offline sẵn có)*, `frontend/src/features/checkout/pages/OrderConfirmationPage.tsx` *(hiển thị vận đơn/lý do hủy, trạng thái tiếng Việt)*, `frontend/src/features/checkout/pages/VNPayReturnPage.tsx` *(đơn đã hủy)*, `frontend/src/features/auth/pages/AccountProfilePage.tsx` *(hiển thị `order_code`, vận đơn/lý do hủy & link xem đơn)*
> * **Shared / Read-only Dependencies:** `adminOrder.types.ts`, `auth.types.ts`, `checkout.types.ts` (`Wave 0`), `apiClient.ts`, `useAuthStore.ts`, `useFieldErrors.ts`, `FieldError.tsx`, `LoadErrorNotice.tsx`, `BuilderDialog.tsx` *(khung hộp thoại dùng chung)*. **KHÔNG sửa `App.tsx`** (do Coordinator xử lý ở `Final Wave`).
> * **Test Target:** `AdminOrderListPage.test.tsx`, `OrderCancelModal.test.tsx`, `shippingCarriers.test.ts`, `UserDetailModal.test.tsx`, `OrderConfirmationPage.test.tsx`, `VNPayReturnPage.test.tsx`, `AccountProfilePage.test.tsx` (`TC-UC7-22` $\rightarrow$ `TC-UC7-27`, `TC-UC7-34`, `TC-UC7-38`, `TC-UC7-39`, `TC-UC7-53`, `TC-UC7-54`); `TC-UC7-28`, `TC-UC7-55` thuộc `Final Wave` (`App.header.test.tsx`)
> * **DD Check:** PASS (2026-12-27) — đã đối chiếu: Master DD, `dd-uc0`, `dd-uc4`, `dd-uc7-order-lifecycle-cancel`, `AGENTS.md` §4–§8, `.agents/rules/frontend-header-design.md`, code

---

## 1. Mục tiêu & Phạm vi (`WBS 7.8.4`)

Hoàn thiện giao diện Portal Quản trị Đơn hàng nhất quán với ngôn ngữ thiết kế sạch, nền trắng, viền mảnh (`border-slate-900/[0.08]`, `shadow-ink-xs`, số liệu `font-mono tabular-nums`) của `AdminUserListPage` và `AdminRuleListPage`:
1. **Trang Quản lý Đơn hàng (`/admin/orders` — `AdminOrderListPage.tsx`):**
   * 6 thẻ KPI nhấp để lọc nhanh, mỗi thẻ ứng với đúng một giá trị `status` của API: `Tổng đơn hàng` (bỏ lọc trạng thái), `Chờ xác nhận`, `Đã xác nhận`, `Đang giao hàng`, `Giao thành công`, `Đã hủy`.
   * Thanh lọc đa tiêu chí (`OrderFilterBar.tsx`): Từ khóa (`Mã đơn, tên, SĐT, email`), Trạng thái đơn, Trạng thái thanh toán, Phương thức thanh toán, Khoảng ngày (`Từ ngày` / `Đến ngày`), Sắp xếp theo `AGENTS.md` §6 (`Mới nhất`, `Cũ nhất`, `Giá tăng dần`, `Giá giảm dần`), chip đang lọc theo `user_id` (khi điều hướng từ `/admin/users`) ghi `Đơn của <tên khách>` với tên lấy từ `location.state.userName`, không có thì ghi `Đơn của một khách hàng`, nút đặt lại. Trang nhận `?status=`, `?from_date=`, `?to_date=` từ URL để lọc sẵn khi mở từ Dashboard ([DD-UC8](../dd-uc8-dashboard-analytics.md) §5.8, `TC-UC8-22`); giá trị sai thì bỏ qua.
   * Bảng đơn hàng (`OrderTable.tsx`) có phân trang server-side và nút hành động nhanh đúng theo máy trạng thái hiện tại.
2. **Ngăn kéo Chi tiết Đơn hàng (`OrderDetailDrawer.tsx`):**
   * Hiển thị toàn bộ thông tin đơn hàng, thanh hành động chuyển trạng thái/hủy đơn (tự vô hiệu hóa nút `Xác nhận` kèm lý do nếu đơn VNPAY đang `UNPAID`), bảng linh kiện, cảnh báo `compatibility_bypassed`, lịch sử giao dịch VNPAY, ghi chú nội bộ Admin có nút lưu độc lập, và Timeline `status_history`.
   * **Thẻ Đối soát Rủi ro Khách hàng (`UC7 - 7b`):** Hiện tổng số đơn, số đơn đã hủy, số đơn không nhận hàng, hạng thành viên; nếu `high_cancel_risk == true` hiện cảnh báo đỏ `"Khách không nhận hàng X lần"`. Khi tài khoản còn hoạt động có nút **Khóa tài khoản** mở `LockCustomerModal` (nhập lý do, gọi `orderAdminService.lockCustomer(userId, reason)`), và lối tắt `Xem tài khoản` tới `/admin/users` kèm `state: { search: <email> }` để trang đó lọc sẵn đúng khách (không đưa email lên URL). Khách vãng lai không có thẻ này, chỉ ghi `Khách vãng lai`.
   * **Hoàn tiền VNPAY (`7.8.6`):** mỗi giao dịch hiện trạng thái khoản hoàn: `PENDING` / `SENDING` (`Đang gửi yêu cầu`), `ACCEPTED` (`VNPAY đã nhận`), `FAILED` (`Hoàn tiền lỗi`), `UNKNOWN` (`Chưa rõ kết quả`), `MANUAL` (`Đã hoàn thủ công`), kèm `message` của Backend.
     * Giao dịch có `refundable = true`: chưa có khoản hoàn thì có nút `Hoàn tiền` và `Đã hoàn thủ công`, kèm câu `"Đơn đã hủy nhưng khách đã trả khoản này. Cần hoàn lại cho khách."`, hoặc `"Khách đã trả nhiều lần. Chọn 1 giao dịch để hoàn."` khi đơn chưa hủy; `FAILED` / `UNKNOWN` thì có nút `Gửi lại` và `Đã hoàn thủ công`; `ACCEPTED` chỉ có `Đã hoàn thủ công`.
     * `Hoàn tiền` và `Gửi lại` mở `RefundModal` ghi rõ số tiền; với `UNKNOWN` phải đánh dấu ô `Tôi đã kiểm tra trên trang quản trị VNPAY và khoản này chưa được hoàn` mới gửi được. `Đã hoàn thủ công` bắt buộc nhập mã giao dịch hoàn.
     * Còn khoản `PENDING` / `SENDING` thì tự tải lại chi tiết mỗi 3 giây, tối đa 15 lần.
   * Trang danh sách có `refund_attention_count > 0` thì hiện dải cảnh báo `"Có N đơn cần xử lý hoàn tiền"`, bấm vào để lọc `refund_attention=true`; dòng đơn có `refund_attention` hiện nhãn `Cần hoàn tiền`.
3. **Modals Thao tác An toàn (`OrderTransitionModal.tsx` & `OrderCancelModal.tsx`):**
   * `OrderTransitionModal`: xác nhận bước kế tiếp; riêng khi chuyển `SHIPPING` hiển thị danh sách chọn bắt buộc `Đơn vị vận chuyển` (`shipping_carrier`, 6 đơn vị cố định: `SmartSpeed 2H`, `Giao Hàng Nhanh (GHN)`, `Giao Hàng Tiết Kiệm (GHTK)`, `Viettel Post`, `J&T Express`, `VNPost`; tự chọn sẵn `SmartSpeed 2H` khi `order.shipping_method === 'SMARTSPEED_2H'`, và `Giao Hàng Nhanh (GHN)` với đơn thường) và ô `Mã vận đơn` (`tracking_code`) **chỉ đọc** tự động sinh theo định dạng `<PREFIX>-<YYYYMMDD>-<6 ký tự ngẫu nhiên>` (`ABCDEFGHJKLMNPQRSTUVWXYZ23456789`) kèm nút `Tạo mã mới`.
   * Tiền tố tương ứng trong `shippingCarriers.ts`: `SmartSpeed 2H` → `SS2H`, `Giao Hàng Nhanh (GHN)` → `GHN`, `Giao Hàng Tiết Kiệm (GHTK)` → `GHTK`, `Viettel Post` → `VTP`, `J&T Express` → `JT`, `VNPost` → `VNP`.
   * `OrderCancelModal`: bắt buộc nhập `cancel_reason` (`5–500` ký tự), nhãn ô là `Lý do hủy (gửi cho khách hàng)`. Lý do này khách đọc được, nên chip gợi ý dùng lời trung tính: `Khách hàng yêu cầu hủy`, `Không giao được hàng cho người nhận`, `Sản phẩm tạm hết hàng`, `Không xác minh được thông tin đặt hàng`. Nghi ngờ gian lận hay boom hàng thì Admin ghi ở ghi chú nội bộ.
   * Hiện hậu quả của việc hủy: hàng được cộng lại kho; mã giảm giá được trả lượt (nếu có); điểm thưởng bị trừ lại (nếu có). Đơn `PAID` có tổng tiền lớn hơn 0 hiện cảnh báo vàng: `"Đơn đã thanh toán <số tiền>. Khi hủy, MTPC sẽ gửi yêu cầu hoàn toàn bộ số tiền này cho khách qua VNPAY."`.
4. **Liên kết ngược từ Quản lý Người dùng & Trang Khách hàng:**
   * Trên `UserTable.tsx` & `UserDetailModal.tsx`: hiển thị số đơn hủy, huy hiệu `Hay không nhận hàng` khi `high_cancel_risk == true` (không tự tính ngưỡng ở Frontend), thêm nút `"Xem đơn hàng"` chuyển sang `/admin/orders?user_id=<id>`; `UserDetailModal` thêm hạng thành viên và điểm. *(Chuỗi `(UC0 & UC7)` ở chân bảng đã được gỡ ở `DD-FRONTEND-UI-STANDARDS`.)*
   * Trên `AdminUserListPage.tsx`: thay `window.prompt` khi khóa tài khoản bằng `LockCustomerModal`. Hộp thoại cũ điền sẵn `Vi phạm chính sách đặt hàng / boom hàng`, và câu này được gửi thẳng cho khách trong email khóa tài khoản (`AuthEmailService`).
   * Trên `OrderConfirmationPage.tsx` & `AccountProfilePage.tsx`: hiển thị `order_code`, đơn vị vận chuyển + mã vận đơn (khi `SHIPPING`/`DELIVERED`), lý do hủy (khi `CANCELLED`), và liên kết xem chi tiết từng đơn từ tab Lịch sử đơn hàng.
   * `OrderPrintInvoiceModal.tsx` giữ nguyên dòng `CARD (PAID)` vì `TC-UC4-30` đang kiểm tra.
   * `OrderConfirmationPage.tsx` nay được mở lại sau khi đặt hàng, nên: trạng thái hiện bằng tiếng Việt (`orderLabels.ts`) thay cho mã `PENDING • UNPAID`; tiêu đề `Đặt hàng thành công!` và dòng `Email xác nhận sẽ được gửi tới` chỉ hiện khi đơn `PENDING`, các trạng thái khác hiện tên trạng thái; không hiện `+N điểm đã được cộng` khi đơn `CANCELLED` (điểm đã bị trừ lại).
5. **Khung giao diện Portal Quản Trị cho tài khoản Admin (`App.tsx`):**
   * Khi `isAuthenticated && user?.role === 'ADMIN'`:
     * **Header:** Chỉ hiển thị **Header Portal Quản Trị** gồm Tầng trên (Logo `MTPC` dẫn về `/admin/dashboard`, nhãn `Portal Quản Trị`, nút tài khoản Admin với dropdown chỉ gồm Tên, Email, vai trò `Quản trị viên` và `Đăng xuất`) và Thanh điều hướng quản trị (`<nav aria-label="Điều hướng quản trị">`) gồm 6 mục: `Dashboard & Thống kê` (`/admin/dashboard`, theo [DD-UC8](../dd-uc8-dashboard-analytics.md)), `Linh kiện & Vector Specs` (`/admin/products`), `Cây danh mục` (`/admin/categories`), `Tập Luật Tương Thích` (`/admin/rules`), `Quản lý đơn hàng` (`/admin/orders`), `Quản lý tài khoản` (`/admin/users`).
     * **Ẩn thành phần Storefront:** Ẩn thanh tìm kiếm toàn cục & công tắc `AI | Thường`, hotline `1900 8899`, chọn ngôn ngữ `VN`, nút giỏ hàng, thanh điều hướng Tầng 2 Storefront, thanh `Phổ biến:`, huy hiệu điểm thưởng/hạng thành viên và các mục `Hồ sơ & Đơn hàng`, `Điểm thưởng thành viên`, `Sản phẩm đã lưu`, `Gợi ý cho bạn` trong menu tài khoản. Không gọi `hydrateBookmarks()` cho tài khoản Admin.
     * **Footer & Floating Widgets:** Ẩn `Footer` Storefront (`return null`), ẩn `AIChatWidget` và ẩn `AddToCartSuccessModal`.
     * **Đường dẫn (Routes):** Không ép redirect Admin khỏi các URL trang khách; Admin vẫn có thể gõ URL xem trang khách khi cần, trong khi khung Header/Footer/AI Chat vẫn giữ chế độ Portal Quản Trị.
   * Khi không phải Admin (Khách vãng lai / `USER`): giữ nguyên Bright Global Header 3 tầng (Tầng 3 luôn hiển thị thanh `Phổ biến:`, không hiển thị Admin Submenu cho tài khoản thường/khách), Footer Storefront, `AIChatWidget` và `AddToCartSuccessModal`.

---

## 2. Sơ đồ Thành phần & Luồng Tương tác UI

```mermaid
flowchart TD
    Page["AdminOrderListPage (/admin/orders)"]
    Page --> Stats["KPI Cards (tổng + 5 trạng thái - click to filter)"]
    Page --> Filter["OrderFilterBar (search, status, payment, date, sort, user_id chip)"]
    Page --> Table["OrderTable + Pagination"]
    Table -->|Bấm Chi tiết / Mã đơn| Drawer["OrderDetailDrawer"]
    Table -->|Bấm Xác nhận / Giao hàng / Hoàn tất| TransModal["OrderTransitionModal"]
    Table -->|Bấm Hủy đơn| CancelModal["OrderCancelModal"]
    Drawer --> TransModal
    Drawer --> CancelModal
    Drawer -->|Lưu admin_note| Service["orderAdminService"]
    Drawer -->|Khóa tài khoản boom hàng| LockModal["LockCustomerModal"] --> Service
    TransModal --> Service
    CancelModal --> Service
    Service -->|Thành công| Refresh["Refresh list + stats + detail + Toast"]
    Service -->|"409 (người khác vừa đổi)"| Refresh
```

---

## 3. Thiết kế Chi tiết Tương tác & Quy tắc UI

### 3.1. Ma trận Nút Hành động Nhanh theo Trạng thái (`OrderTable` & `OrderDetailDrawer`)

| Trạng thái đơn | Nút hành động chính | Nút phụ | Guard & Tooltip |
| :--- | :--- | :--- | :--- |
| `PENDING` | `Xác nhận đơn` $\rightarrow$ `CONFIRMED` | `Hủy đơn` | Disable `Xác nhận đơn` nếu `payment_gateway === 'VNPAY' && payment_status === 'UNPAID'` kèm tooltip `"Chờ khách hoàn tất thanh toán VNPAY"` |
| `CONFIRMED` | `Bàn giao vận chuyển` $\rightarrow$ `SHIPPING` | `Hủy đơn` | Mở `OrderTransitionModal` với `<select>` bắt buộc chọn `shipping_carrier` (6 đơn vị, tự chọn theo `shipping_method`) & ô `tracking_code` chỉ đọc tự sinh mã ngẫu nhiên kèm nút `Tạo mã mới` |
| `SHIPPING` | `Xác nhận giao thành công` $\rightarrow$ `DELIVERED` | `Hủy đơn` | Nếu đơn còn `UNPAID`, hộp thoại nhắc đơn sẽ được ghi nhận `Đã thanh toán` |
| `DELIVERED` / `CANCELLED` | *(Không có nút đổi trạng thái)* | `Xem chi tiết` | Hiển thị nhãn chỉ đọc (`Giao thành công` / `Đã hủy`) |

### 3.2. Dịch vụ Client (`orderAdminService.ts`) & Xử lý lỗi
* Gọi đầy đủ 8 endpoint `/api/v1/admin/orders/**` qua `apiClient` (tự đính kèm Bearer JWT).
* **Không có dữ liệu mẫu khi mất kết nối** (giống `orderService.ts` của `UC4`): mất mạng giữa lúc hủy đơn mà màn hình báo "đã hủy, đã hoàn tiền" theo dữ liệu mẫu sẽ làm Admin tưởng đã xử lý xong. Vì vậy khóa tài khoản từ trang này dùng `orderAdminService.lockCustomer`, không dùng `userService.updateUserStatus` (hàm này báo khóa thành công trên dữ liệu mẫu khi mất kết nối).
* Tải danh sách lỗi: `LoadErrorNotice` kèm nút thử lại, không hiện bảng rỗng. Tải thống kê lỗi: các thẻ KPI hiện `—`.
* Lỗi nghiệp vụ (`400`, `403`, `404`, `409`) hiện nguyên thông báo của Backend qua `extractErrorMessage`. Gặp `409` thì tải lại danh sách và chi tiết để Admin thấy trạng thái mới.
* Đổi bộ lọc liên tiếp: ô tìm kiếm chờ 300 ms mới gọi API; kết quả của lần gọi cũ về trễ bị bỏ qua.

### 3.3. Ràng buộc Ô nhập (`AGENTS.md` §7)

Mọi form dùng `useFieldErrors`, `FieldError`, `noValidate`, `onMouseDown={keepFocus}`; bấm nộp khi còn lỗi thì hiện hết lỗi, focus ô sai đầu tiên và không gọi API. Quy tắc nằm ở `orderValidation.ts`:

| Form | Ô | Quy tắc | Câu báo lỗi (khớp Backend) |
| :--- | :--- | :--- | :--- |
| `OrderCancelModal` | `cancel_reason` | Bắt buộc, 5–500 ký tự sau khi trim | `Vui lòng nhập lý do hủy đơn hàng (từ 5 đến 500 ký tự)` |
| `OrderTransitionModal` (`SHIPPING`) | `shipping_carrier` | `<select>` bắt buộc chọn 1 trong 6 đơn vị cố định (`SmartSpeed 2H`, `Giao Hàng Nhanh (GHN)`, `Giao Hàng Tiết Kiệm (GHTK)`, `Viettel Post`, `J&T Express`, `VNPost`); mặc định theo `shipping_method` | `Vui lòng chọn đơn vị vận chuyển hợp lệ` |
| `OrderTransitionModal` (`SHIPPING`) | `tracking_code` | Chỉ đọc (`readOnly`), tự sinh `<PREFIX>-<YYYYMMDD>-<6 ký tự ngẫu nhiên>` khi mở modal hoặc đổi đơn vị; nút `Tạo mã mới` sinh lại mã (disable khi chưa chọn đơn vị hoặc đang gửi); tối đa 100 ký tự | `Vui lòng chọn đơn vị vận chuyển để tạo mã vận đơn` / `Mã vận đơn tối đa 100 ký tự` |
| `OrderTransitionModal` | `note` | Tùy chọn, tối đa 500 ký tự | `Ghi chú tối đa 500 ký tự` |
| `OrderDetailDrawer` | `admin_note` | Tùy chọn, tối đa 1000 ký tự | `Ghi chú nội bộ tối đa 1000 ký tự` |
| `LockCustomerModal` | `reason` | Tùy chọn, tối đa 500 ký tự; nhãn ô `Lý do khóa (gửi cho khách hàng)`, để trống sẵn | `Lý do tối đa 500 ký tự` |
| `RefundModal` (hoàn thủ công) | `reference` | Bắt buộc, 3–100 ký tự sau khi trim | `Vui lòng nhập mã giao dịch hoàn tiền (từ 3 đến 100 ký tự)` |

Bấm chip lý do nhanh được tính là vừa nhập xong ô `cancel_reason`.

### 3.4. Quy chuẩn Nhãn Giao diện (Tuân thủ `AGENTS.md` §4, §8)
* Tuyệt đối **không** hiển thị mã nội bộ (`UC0`, `UC4`, `UC7`, `WBS 7.8`...) ở tiêu đề, submenu, chân bảng hay mô tả UI.
* Nhãn và màu trạng thái dùng chung cho Admin & Storefront, khai báo một nơi ở `utils/orderLabels.ts` (`AccountProfilePage` bỏ bảng `ORDER_STATUS_BADGE` riêng):
  * `PENDING`: `Chờ xác nhận` (Amber)
  * `CONFIRMED`: `Đã xác nhận` (Blue)
  * `SHIPPING`: `Đang giao hàng` (Indigo)
  * `DELIVERED`: `Giao thành công` (Emerald)
  * `CANCELLED`: `Đã hủy` (Red)
* Badge thanh toán: `UNPAID` (`Chưa thanh toán`), `PAID` (`Đã thanh toán`), `REFUNDED` (`Hoàn tiền`, xem Master §2.3).
* Phương thức thanh toán: `COD` (`Thanh toán khi nhận hàng`), `TRANSFER` (`Chuyển khoản VNPAY-QR`), `CARD` (`Thẻ ngân hàng`), `EWALLET` (`Ví điện tử`), `INSTALLMENT` (`Trả góp`); giá trị lạ hiện `Khác`.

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
| `requestRefund(orderId, transactionId, acknowledgeUnknown)` | `POST /api/v1/admin/orders/{orderId}/payment-transactions/{transactionId}/refund` | `ApiResponse<AdminOrderDetail>` |
| `markRefundManual(orderId, transactionId, reference)` | `POST /api/v1/admin/orders/{orderId}/payment-transactions/{transactionId}/refund/manual` | `ApiResponse<AdminOrderDetail>` |
| `lockCustomer(userId, reason)` | `PATCH /api/v1/admin/users/{userId}/status` (`is_active = false`, có sẵn từ `UC0`) | `ApiResponse<AdminUser>` |

---

## 5. Delta DDL & Chỉ mục

Không phát sinh DDL mới (thuần Frontend + gọi API `7.8.1` / `7.8.2`).

---

## 6. Kịch bản Kiểm thử (`AdminOrderListPage.test.tsx`, `OrderCancelModal.test.tsx`, `App.header.test.tsx`)

| Mã Test Case | Phạm vi | Đầu vào / Thao tác | Kết quả kỳ vọng |
| :--- | :--- | :--- | :--- |
| `TC-UC7-22` | Render trang & KPI Stat Cards | Tải `AdminOrderListPage` với dữ liệu stats & danh sách đơn | Hiển thị đủ 6 thẻ KPI đúng số liệu, bảng đơn hàng, không chứa mã `UC7`/`WBS`; API danh sách lỗi thì hiện thông báo kèm nút thử lại |
| `TC-UC7-23` | Lọc theo trạng thái & URL `?user_id=` | Click thẻ KPI `Chờ xác nhận` hoặc mở `/admin/orders?user_id=u-2` | Gọi `getOrders` với đúng `status=PENDING` / `user_id=u-2`, hiển thị chip lọc người dùng |
| `TC-UC7-24` | Guard đơn VNPAY `UNPAID` & Chuyển `SHIPPING` | Đơn VNPAY `UNPAID`; đơn `CONFIRMED` (`SMARTSPEED_2H` và `STANDARD_ESD`) mở modal `SHIPPING`, đổi đơn vị vận chuyển, bấm `Tạo mã mới`, xác nhận | Nút `Xác nhận đơn` của đơn VNPAY `UNPAID` bị disable; đơn `SMARTSPEED_2H` mặc định `SmartSpeed 2H` (`SS2H-...`), đơn thường mặc định `Giao Hàng Nhanh (GHN)` (`GHN-...`); đổi đơn vị tự đổi mã đúng tiền tố, ô chỉ đọc, bấm `Tạo mã mới` sinh mã khác; nộp gửi đúng `shipping_carrier` và `tracking_code` đã sinh |
| `TC-UC7-25` | `OrderCancelModal` validation & submit | Nhập lý do `< 5` ký tự rồi rời ô $\rightarrow$ bấm nộp $\rightarrow$ chọn chip lý do nhanh $\rightarrow$ xác nhận hủy | Rời ô thì hiện lỗi dưới ô; nộp khi còn lỗi không gọi API; chọn chip thì hết lỗi và gọi `cancelOrder` với `cancel_reason`; đơn `PAID` có báo số tiền sẽ được hoàn qua VNPAY |
| `TC-UC7-26` | `OrderDetailDrawer` ghi chú nội bộ & khóa khách rủi ro | Mở chi tiết đơn của user `high_cancel_risk = true`, lưu `admin_note`, bấm `Khóa tài khoản` | Gọi `updateAdminNote`, hiển thị cảnh báo không nhận hàng, xác nhận trong `LockCustomerModal` thì gọi `lockCustomer(userId, reason)`; mất kết nối thì báo lỗi, không báo đã khóa |
| `TC-UC7-27` | Liên kết ngược từ `UserDetailModal` | Mở `UserDetailModal` của user có `high_cancel_risk = true` | Hiện huy hiệu `Hay không nhận hàng`, nút `"Xem đơn hàng"` trỏ `/admin/orders?user_id=...` |
| `TC-UC7-28` | Header Portal Quản Trị cho Admin (`Final Wave`, `App.header.test.tsx`) | Admin đăng nhập truy cập `/admin/orders` | Chỉ hiện Header Portal Quản Trị với 6 mục quản trị (`Quản lý đơn hàng` active), dropdown tài khoản chỉ có `Quản trị viên` và `Đăng xuất` (không có loyalty/link khách); ẩn tìm kiếm, giỏ hàng, hotline, ngôn ngữ, thanh điều hướng Tầng 2 Storefront, thanh `Phổ biến:`, Footer Storefront và AI Chat; không chứa `UC\d` |
| `TC-UC7-34` | Trang đơn hàng của khách sau khi Admin xử lý | Mở đơn `SHIPPING` có vận đơn; mở đơn `CANCELLED` có `cancel_reason` và `points_earned > 0` | Hiện đơn vị vận chuyển, mã vận đơn, nhãn tiếng Việt; đơn hủy hiện lý do, không hiện `điểm đã được cộng`; đơn `REFUNDED` hiện `Hoàn tiền`, không hiện `Đã hoàn tiền` |
| `TC-UC7-38` | Hoàn tiền & xung đột thao tác | Khoản hoàn `FAILED`, `UNKNOWN`, `ACCEPTED`; giao dịch thu thừa; `refund_attention_count = 2`; đổi trạng thái nhận `409` | `FAILED` có `Gửi lại` và `Đã hoàn thủ công`; `UNKNOWN` phải đánh dấu xác nhận mới gửi; `ACCEPTED` không có `Gửi lại`; giao dịch thu thừa có nút `Hoàn tiền`; dải cảnh báo lọc đúng `refund_attention=true`; gặp `409` hiện thông báo của Backend và tải lại danh sách |
| `TC-UC7-39` | Lịch sử đơn hàng ở trang tài khoản (`AccountProfilePage.test.tsx`) | Có đơn `SHIPPING` và đơn `CANCELLED` | Hiện `order_code`, nhãn tiếng Việt, vận đơn, lý do hủy và link tới trang chi tiết đơn |
| `TC-UC7-53` | Trang kết quả VNPAY của đơn đã hủy (`VNPayReturnPage.test.tsx`) | `payment_succeeded = false`, `order_status = CANCELLED` | Tiêu đề `Đơn hàng đã bị hủy` và câu trả về từ Backend; không có `Thanh toán VNPAY chưa hoàn tất` hay `vẫn giữ hàng cho bạn` |
| `TC-UC7-54` | Danh sách hãng vận chuyển, sinh mã & validation (`shippingCarriers.test.ts`, `AdminOrderListPage.test.tsx`) | Kiểm tra 6 đơn vị & tiền tố, mặc định theo `shipping_method`, định dạng `<PREFIX>-<YYYYMMDD>-<6 ký tự>`; trong modal chọn lại option rỗng `""` rồi bấm nộp | Đúng 6 đơn vị và tiền tố; `isValidShippingCarrier` chấp nhận đúng danh sách; chọn rỗng hiện lỗi ngay dưới ô, disable nút `Tạo mã mới`, bấm nộp không gọi `updateOrderStatus` |
| `TC-UC7-55` | Admin mở URL trang khách (`App.header.test.tsx`) | Admin đăng nhập và truy cập `/products` | Vẫn hiển thị nội dung trang khách (không ép redirect), nhưng Header, Footer và AI Chat vẫn ở chế độ Portal Quản Trị (ẩn toàn bộ giao diện khách) |
