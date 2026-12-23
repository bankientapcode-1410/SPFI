# SUB-DD `7.7.3`: Giao diện One-Page Checkout & Modal Chặn Xung đột

> **Agent Context Card (Đọc nhanh phạm vi trước khi code)**
> * **Parent DD:** [dd-uc4-cart-checkout.md](../dd-uc4-cart-checkout.md) *(đọc Mục 2 Shared Contracts: `PaymentMethod`, `ShippingMethod`, `ErrorCode.ORDER_COMPATIBILITY_CONFLICT` / `PROD_OUT_OF_STOCK`, Auth Boundary)*
> * **WBS:** `7.7.3` — Form điền địa chỉ, chọn phương thức vận chuyển & thanh toán (One-Page Checkout — Screen 5b) và xử lý luồng ngoại lệ (`4a` Hết hàng, `4b` Xung đột phần cứng)
> * **Owned Files:** `frontend/src/features/checkout/pages/CheckoutPage.tsx`, `frontend/src/features/checkout/components/{ShippingInfoForm.tsx,ShippingMethodSelector.tsx,PaymentMethodSelector.tsx,CompatibilityBlockerModal.tsx,CheckoutSummaryCard.tsx}`, `frontend/src/services/orderService.ts` (hàm `submitCheckout`)
> * **Shared / Read-only Dependencies:** `frontend/src/features/checkout/types/checkout.types.ts`, `CheckoutStepper.tsx` (`Wave 0`); `useCartStore.ts` (`7.7.1`); `voucherService.ts` (`7.7.2`); hợp đồng API `POST /api/v1/orders/checkout` (`7.7.4`); `frontend/src/utils/vietnamAddress.ts` & `frontend/src/components/DeliveryAddressFields.tsx` (dùng chung cho Register, Account Profile và Checkout)
> * **Test Target:** `CheckoutPage.test.tsx`, `CompatibilityBlockerModal.test.tsx` (`TC-UC4-13` $\rightarrow$ `TC-UC4-18`)

---

## 1. Mục tiêu & Phạm vi (`WBS 7.7.3`)

Chức năng `7.7.3` hiện thực hóa **Màn hình 6 — Thanh toán One-Page Checkout (`docs/screens/screen5b.png`, route `/checkout`)** tối ưu hóa chuyển đổi trong 1 trang duy nhất với bố cục 2 cột (Cột trái 8/12: 3 khối nhập liệu đánh số `1`–`3`; Cột phải 4/12: Tóm tắt giỏ hàng sticky + Voucher + CTA `"ĐẶT HÀNG NGAY"`):
1. **Khối 1 — Thông tin người nhận hàng (`ShippingInfoForm`):** Họ và tên người nhận, Số điện thoại Việt Nam, Email nhận hóa đơn/xác nhận đơn hàng, Tỉnh/Thành phố, Quận/Huyện, Địa chỉ chi tiết, Ghi chú giao hàng chuyên dụng (VD: yêu cầu test POST/bọc chống sốc).
2. **Khối 2 — Phương thức vận chuyển (`ShippingMethodSelector`):**
   * `SMARTSPEED_2H` — Giao siêu tốc 2 giờ nội thành Hà Nội & TP.HCM (Miễn phí).
   * `STANDARD_ESD` — Bọc chống sốc 8 lớp chuẩn ESD toàn quốc 1–2 ngày (Miễn phí).
3. **Khối 3 — Phương thức thanh toán (`PaymentMethodSelector`):** Tích hợp **VNPAY Sandbox (`7.7.6`)** cho cả QR Code và Thẻ, song song với phương thức truyền thống:
   * `TRANSFER` — **Quét mã QR qua VNPAY-QR (Sandbox):** Chuyển hướng tới cổng VNPAY Sandbox với `payment_channel = VNPAYQR` (hoặc tùy chọn `ALL` để chọn linh hoạt phương thức ngay trên giao diện VNPAY). Hiển thị ghi chú chuyển hướng VNPAY Sandbox & giới hạn thanh toán 15 phút.
   * `CARD` — **Thẻ ATM Nội địa / Thẻ Quốc tế Visa, MasterCard, JCB (VNPAY Sandbox):** Cho phép chọn kênh con: `VNBANK` (Thẻ ATM nội địa — test trực tiếp bằng thẻ NCB Sandbox), `INTCARD` (Thẻ quốc tế Visa/MasterCard/JCB), hoặc `ALL` (chọn trực tiếp trên cổng VNPAY). Khi chạy `dev` (`import.meta.env.DEV`), hiển thị thêm khung gợi ý thu gọn thông tin thẻ test VNPAY Sandbox (`VNPaySandboxGuideCard` từ `7.7.6` hoặc inline tip NCB `9704198526191432198` / OTP `123456`).
   * `COD` — **Thanh toán khi nhận hàng (COD):** Đồng kiểm ngoại quan seal linh kiện, tạo đơn `PENDING` và điều hướng thẳng tới trang Xác nhận Đơn hàng.
   * `INSTALLMENT` — **Trả góp 0% qua thẻ tín dụng / BNPL:** Xử lý xác nhận hồ sơ sau đặt hàng (không chuyển hướng VNPAY). *(Enum `EWALLET` giữ trong schema DB để tương thích `V1`.)*
   * **Nhãn CTA động trên `CheckoutSummaryCard`:** Hiển thị `"THANH TOÁN QUA VNPAY"` khi chọn `TRANSFER` / `CARD`, và `"ĐẶT HÀNG NGAY"` khi chọn `COD` / `INSTALLMENT`.
4. **Cổng Xử lý 2 Luồng Ngoại lệ UC4 (`sdd.md` §1.1):**
   * **Luồng 4b (`409 ORDER_COMPATIBILITY_CONFLICT`):** Mở `CompatibilityBlockerModal` hiển thị rõ từng vi phạm `ERROR` trả về từ server, yêu cầu người dùng tích checkbox `"Tôi hiểu các linh kiện này không tương thích và xác nhận mua lẻ"` mới mở khóa nút `"Xác nhận mua lẻ"` (gửi lại request kèm `force_bypass = true` và `idempotency_key` mới).
   * **Luồng 4a (`409 PROD_OUT_OF_STOCK`):** Bôi đỏ trực tiếp các sản phẩm thiếu/hết hàng trong `CheckoutSummaryCard` kèm số lượng còn lại thực tế và nút `"Quay lại Giỏ hàng để điều chỉnh"` (`/cart`).

---

## 2. Sơ đồ Lớp & Tuần tự Cục bộ

### 2.1. Component Tree & Data Flow (`Frontend Checkout`)
```mermaid
classDiagram
    class CheckoutPage {
        -CheckoutFormState formState
        -string idempotencyKey
        -boolean isSubmitting
        -CompatibilityConflictState compatConflict
        -Record~string, StockShortage~ stockErrors
        +handleSubmitOrder(boolean forceBypass) Promise~void~
        +handleConfirmBypass() Promise~void~
    }

    class ShippingInfoForm {
        +CheckoutFormState values
        +Record~string, string~ fieldErrors
        +onChange(field, value) void
    }

    class ShippingMethodSelector {
        +ShippingMethod selected
        +onSelect(ShippingMethod) void
    }

    class PaymentMethodSelector {
        +PaymentMethod selected
        +PaymentChannel paymentChannel
        +onSelect(PaymentMethod, PaymentChannel) void
    }

    class CheckoutSummaryCard {
        +CartItemDTO[] selectedItems
        +string appliedVoucherCode
        +number discountAmount
        +Record~string, StockShortage~ stockErrors
        +onApplyVoucher(code) Promise~void~
        +onSubmit() void
    }

    class CompatibilityBlockerModal {
        +boolean isOpen
        +ViolationDetail[] errors
        +boolean ackChecked
        +onBackToCart() void
        +onConfirmBuySeparately() void
    }

    CheckoutPage --> ShippingInfoForm
    CheckoutPage --> ShippingMethodSelector
    CheckoutPage --> PaymentMethodSelector
    CheckoutPage --> CheckoutSummaryCard
    CheckoutPage --> CompatibilityBlockerModal
    CheckoutPage ..> orderService : POST /api/v1/orders/checkout
```

### 2.2. Sequence Diagram: Xử lý Submit Checkout, Double-Click Guard & Modal Mua lẻ (`4b`)
```mermaid
sequenceDiagram
    autonumber
    actor User
    participant Page as CheckoutPage
    participant Modal as CompatibilityBlockerModal
    participant API as orderService (POST /api/v1/orders/checkout)
    participant Store as useCartStore

    User->>Page: Dien thong tin & bam "DAT HANG NGAY"
    Page->>Page: Validate client form + khoa nut (isSubmitting=true)
    Page->>API: POST /orders/checkout (Idempotency-Key=K1, force_bypass=false)

    alt 409 ORDER_COMPATIBILITY_CONFLICT (Luong 4b)
        API-->>Page: 409 + danh sach ViolationDetail (ERROR)
        Page->>Modal: Mo Modal chan xung dot (ackChecked=false)
        alt User chon "Quay lai Gio hang"
            User->>Modal: Click "Quay lai Gio hang"
            Modal-->>Page: navigate('/cart')
        else User xac nhan "Mua le"
            User->>Modal: Tick checkbox rui ro -> Click "Xac nhan mua le"
            Page->>Page: Sinh Idempotency-Key=K2 (retry hop le sau 409)
            Page->>API: POST /orders/checkout (Idempotency-Key=K2, force_bypass=true)
            API-->>Page: 201 Created OrderResponseDTO
            Page->>Store: fetchCart() (xoa cac mon da dat)
            alt order.payment_url != null (VNPAY QR / Card)
                Page-->>User: window.location.assign(order.payment_url)
            else COD / Installment
                Page-->>User: navigate('/orders/' + order_id + '/confirmation')
            end
        end
    else 409 PROD_OUT_OF_STOCK (Luong 4a)
        API-->>Page: 409 + errors[{ field: productId, message }]
        Page->>Page: Boi do tung dong SP het hang trong CheckoutSummaryCard
        Page-->>User: Hien thi thong bao & nut quay lai /cart
    else 201 Created (Happy Path)
        API-->>Page: 201 Created OrderResponseDTO
        Page->>Store: fetchCart()
        alt order.payment_url != null (VNPAY QR / Card)
            Page-->>User: window.location.assign(order.payment_url)
        else COD / Installment
            Page-->>User: navigate('/orders/' + order_id + '/confirmation')
        end
    end
```

---

## 3. Thiết kế Logic & Validation Client-Side

### 3.1. Bảng Quy tắc Kiểm tra Form (`ShippingInfoForm`)

| Trường (`field`) | Ràng buộc Client (trùng khớp `@Valid` Backend `7.7.4`) | Thông báo lỗi hiển thị |
| :--- | :--- | :--- |
| `recipient_name` | Bắt buộc, `2..100` ký tự sau khi `trim()` | `"Vui lòng nhập họ và tên người nhận (2–100 ký tự)"` |
| `phone` | Bắt buộc, regex SĐT VN `/^(0|\+84)(3|5|7|8|9)\d{8}$/` (sau khi bỏ khoảng trắng) | `"Số điện thoại không hợp lệ (VD: 0988123456)"` |
| `recipient_email` | Bắt buộc, định dạng email hợp lệ (`/^[^\s@]+@[^\s@]+\.[^\s@]+$/`) | `"Vui lòng nhập email hợp lệ để nhận xác nhận đơn hàng"` |
| `province` & `district` | Bắt buộc chọn từ danh sách chuẩn (hỗ trợ danh sách Tỉnh/TP & Quận/Huyện phổ biến VN) | `"Vui lòng chọn Tỉnh/Thành phố và Quận/Huyện"` |
| `street_address` | Bắt buộc, `5..255` ký tự | `"Vui lòng nhập số nhà, tên đường chi tiết"` |
| `note` | Tùy chọn, tối đa `500` ký tự | `"Ghi chú tối đa 500 ký tự"` |

* **Ghép & Tách `shipping_address` chuẩn hóa:** Dùng chung `vietnamAddress.ts` và `DeliveryAddressFields.tsx` để ghép `${street_address}, ${district}, ${province}` gửi lên Backend. Khi người dùng đã đăng nhập mở `/checkout`, `CheckoutPage` tách `user.address` qua `parseDeliveryAddress()` thành `{ province, district, street_address }` (hỗ trợ cả định dạng chuẩn lẫn địa chỉ seed cũ như `TP.HCM` / `Quận Đống Đa`) thay vì dồn toàn bộ chuỗi vào ô `street_address`.
* **Route Guard:** Khi `/checkout` mount mà `selectedItems.length === 0` (chưa có sản phẩm được tick chọn), tự động hiển thị trạng thái trống an toàn với nút quay về `/cart` (không cho submit đơn rỗng).

### 3.2. Quản lý `Idempotency-Key` & Chống Double-Submit phía Frontend
* Khi `CheckoutPage` mount, sinh sẵn `idempotencyKey = crypto.randomUUID()` (fallback UUIDv4 nếu trình duyệt test jsdom không có `randomUUID`).
* Giữ nguyên **cùng một `idempotencyKey`** nếu yêu cầu gặp lỗi mạng/timeout và người dùng bấm thử lại, đảm bảo Backend không tạo 2 đơn hàng trùng.
* **Sinh mới `idempotencyKey`** chỉ khi người dùng thay đổi nội dung đơn hàng (đổi voucher, đổi phương thức thanh toán, hoặc chuyển từ `force_bypass = false` sang `force_bypass = true` sau khi nhận `409`).
* Trong suốt thời gian `isSubmitting === true`, vô hiệu hóa nút `"ĐẶT HÀNG NGAY"` kèm spinner `"Đang xử lý đơn hàng..."`.

### 3.3. Chuyển tiếp Mã Voucher từ `/cart` sang `/checkout`
* `CartPage` (`7.7.2`) lưu mã voucher đang áp dụng vào `useCartStore.appliedVoucherCode` (hoặc router `location.state`), giúp `/checkout` kế thừa ngay mức giảm mà khách không phải nhập lại; đồng thời vẫn cho phép đổi/gỡ voucher ngay trên `CheckoutSummaryCard`.

---

## 4. Hợp đồng Gọi API (`orderService.ts`)

```typescript
// POST /api/v1/orders/checkout
// Headers: { 'Idempotency-Key': payload.idempotency_key }
export interface CheckoutRequestPayload {
  recipient_name: string;
  phone: string;
  recipient_email: string;
  shipping_address: string;
  shipping_method: 'SMARTSPEED_2H' | 'STANDARD_ESD';
  payment_method: 'COD' | 'TRANSFER' | 'CARD' | 'EWALLET' | 'INSTALLMENT';
  payment_channel?: 'VNPAYQR' | 'VNBANK' | 'INTCARD' | 'ALL' | null;
  voucher_code?: string | null;
  note?: string | null;
  force_bypass: boolean;
  idempotency_key: string;
}
```
* **Chuẩn hóa bắt lỗi Axios:** Phân loại chính xác mã lỗi từ `err.response.data.error_code`:
  * `ORDER_COMPATIBILITY_CONFLICT` $\rightarrow$ trích xuất danh sách xung đột từ `data.errors` / `data.compatibility` để mở `CompatibilityBlockerModal`.
  * `PROD_OUT_OF_STOCK` $\rightarrow$ ánh xạ `errors[]` (`field = productId`, `message`) vào `stockErrors` để bôi đỏ từng sản phẩm trong `CheckoutSummaryCard`.
  * `VOUCHER_*` $\rightarrow$ hiển thị thông báo lỗi ngay tại ô Voucher và tự động gỡ voucher hết hạn/hết lượt để khách có thể đặt lại.
  * `PAYMENT_GATEWAY_NOT_CONFIGURED` / `PAYMENT_AMOUNT_OUT_OF_RANGE` $\rightarrow$ hiển thị banner cảnh báo ngay khối Phương thức Thanh toán (gợi ý kiểm tra cấu hình `VNPAY_TMN_CODE`/`VNPAY_HASH_SECRET` hoặc chọn `COD`).

---

## 5. Thiết kế Lưu trữ Cục bộ & Giao diện
* **Thay đổi DDL / SQL:** Không có (Sub-DD thuần Frontend).
* **Tuân thủ Design System:** Tông sáng SmartPC (`bg-smart-bg`, card `bg-white rounded-2xl border-slate-200`), nút CTA chính màu đỏ nổi bật `bg-smart-red hover:bg-red-700` đồng bộ Screen 5b, bước 2 active trên `CheckoutStepper`.

---

## 6. Kịch bản Kiểm thử (`Test Cases & Scenarios`)

| Mã Test Case | Phạm vi kiểm thử | Đầu vào / Thao tác | Kết quả kỳ vọng |
| :--- | :--- | :--- | :--- |
| `TC-UC4-13` | Validation Form Checkout | Bấm `"ĐẶT HÀNG NGAY"` khi để trống Họ tên, nhập SĐT `"12345"` và Email `"abc"` | Chặn gọi API, hiển thị thông báo lỗi màu đỏ dưới từng trường tương ứng |
| `TC-UC4-14` | Chuyển đổi Phương thức Thanh toán (`VNPAY-QR` & `CARD` vs `COD`) | Chọn lần lượt `TRANSFER` (VNPAY-QR), `CARD` (`VNBANK` / `INTCARD`), `COD`, `INSTALLMENT`; bấm thanh toán khi API trả `payment_url` | Khi chọn `TRANSFER`/`CARD` hiển thị tùy chọn kênh VNPAY Sandbox & đổi CTA thành `"THANH TOÁN QUA VNPAY"`, submit nhận `payment_url` gọi redirect sang VNPAY Sandbox; khi chọn `COD` ẩn khung VNPAY và điều hướng `/orders/:id/confirmation` |
| `TC-UC4-15` | Double-Submit Protection | Điền form hợp lệ và click `"ĐẶT HÀNG NGAY"` 2 lần liên tiếp khi Promise đang pending | `orderService.submitCheckout` chỉ được gọi đúng **1 lần**, nút ở trạng thái `disabled` |
| `TC-UC4-16` | Luồng Ngoại lệ `4b` — Modal Chặn Xung đột & Mua lẻ | API lần 1 trả `409 ORDER_COMPATIBILITY_CONFLICT` | Mở `CompatibilityBlockerModal` liệt kê lỗi; nút `"Xác nhận mua lẻ"` bị khóa cho tới khi tick checkbox; khi xác nhận gửi lại với `force_bypass: true` và điều hướng `/orders/:id/confirmation` |
| `TC-UC4-17` | Luồng Ngoại lệ `4a` — Hết hàng tại Checkout | API trả `409 PROD_OUT_OF_STOCK` cho `productId = p-gpu-1` | Dòng `p-gpu-1` trong `CheckoutSummaryCard` được bôi đỏ kèm thông báo hết hàng và nút quay lại `/cart` |
| `TC-UC4-18` | Chặn truy cập Checkout khi giỏ trống | Truy cập `/checkout` khi không có item nào được chọn | Hiển thị màn hình thông báo giỏ trống + nút quay lại `/cart`, không render form submit |
