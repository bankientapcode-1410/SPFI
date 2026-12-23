# WAVE & COORDINATION PLAN
## Phân hệ: Quản lý Giỏ hàng & Thanh toán ACID (UC4 & WBS 7.7)

* **Mã kế hoạch:** `PLAN-UC4-CART-CHECKOUT` (`v1.1` — bổ sung Wave tích hợp VNPAY Sandbox `7.7.6`)
* **Master DD:** [dd-uc4-cart-checkout.md](../detail-design/dd-uc4-cart-checkout.md) — Feature Index §3 & Shared-File Ownership §3.1 (nguồn chuẩn về `Owned Files` / `Test Target`, plan này không lặp lại)
* **Use-Case & WBS:** `UC4` — `7.7.1` $\rightarrow$ `7.7.6` (phụ thuộc `UC5` Catalog, `UC6` Rule Engine & `UC2` PC Builder đã `DONE`)
* **Trạng thái tổng:** `DONE`

---

## 1. Sơ đồ Wave

```mermaid
flowchart LR
    W0["Wave 0 (Coordinator)<br/>V13 Migration (+ payment_transactions),<br/>19 ErrorCode, Entities/Repos, VNPayProperties,<br/>OrderCreatedEvent, Skeletons & Types"]
    W1["Wave 1<br/>7.7.1 Cart Management &<br/>Storefront/Builder Sync"]
    W2["Wave 2<br/>7.7.2 Cart Compatibility<br/>& Voucher Engine"]
    W3a["Wave 3 (FE)<br/>7.7.3 One-Page Checkout UI<br/>(VNPAY QR/Card + Blocker Modal)"]
    W3b["Wave 3 (Payment)<br/>7.7.6 VNPAY Sandbox Gateway<br/>(Crypto, IPN/Return/Retry, Expiry, ReturnPage)"]
    W4["Wave 4 (BE)<br/>7.7.4 ACID Order Checkout<br/>& VNPAY Initiation"]
    W5["Wave 5<br/>7.7.5 Async Email &<br/>Order Confirmation"]
    WF["Final Wave (Coordinator)<br/>App.tsx routes (+ /payments/vnpay/return),<br/>Header check, mvn test + npm run build"]

    W0 --> W1 --> W2
    W0 --> W3b
    W2 --> W3a
    W2 --> W4
    W3b --> W4
    W3a --> W5
    W4 --> W5
    W5 --> WF
```

---

## 2. Bảng Điều phối Wave & Trạng thái

| Wave | Hạng mục (`WBS` / Scope) | Chế độ | Shared-File Write Lock | Depends on | Cổng kiểm chứng (Verify Gate) | Trạng thái |
|---|---|---|---|---|---|---|
| `Wave 0` | Shared Contracts & Schema: `V13__cart_checkout_and_vouchers.sql` (+ `payment_transactions` & `orders.payment_*` + `CARD`), 19 mã `ErrorCode` (Master §2.2), Entities/Enums/Repos (`cart`, `order`, `voucher`, `payment`), `ProductRepository.findAllActiveForUpdateOrderByIdAsc`, `OrderCreatedEvent`, `CurrentUserResolver`, `VNPayProperties` + `application*.yml`/`docker-compose.yml`/`.env.example`, Controller skeletons (`Cart`, `Order`, `Payment`), `cart.types.ts`, `checkout.types.ts`, `CheckoutStepper.tsx` | `Coordinator` | `V13__cart_checkout_and_vouchers.sql`, `ErrorCode.java`, `ProductRepository.java`, Entities/Repos, `application*.yml`, `docker-compose.yml`, Controllers skeletons, `cart.types.ts`, `checkout.types.ts`, `CheckoutStepper.tsx` | `UC5`, `UC6`, `UC2` | `mvn -q test-compile` & `npm --prefix frontend run build` pass | `DONE` |
| `Wave 1` | `7.7.1` Cart Management & Sync ([dd-uc4-cart-management.md](../detail-design/uc4-cart-checkout/dd-uc4-cart-management.md)) | `Scoped Subagent` | `CartController.java` (CRUD/merge), `PCBuilderCartService.java`, `useCartStore.ts`, `CartPage.tsx`, `ProductCard.tsx`, `ProductDetailPage.tsx` | `Wave 0` | `CartServiceTest`, `PCBuilderCartServiceTest` (`TC-UC2-27`), FE `useCartStore.test.ts` (`TC-UC4-01..06`) | `DONE` |
| `Wave 2` | `7.7.2` Cart Compatibility & Voucher ([dd-uc4-cart-compat-voucher.md](../detail-design/uc4-cart-checkout/dd-uc4-cart-compat-voucher.md)) | `Scoped Subagent` | `CartController.java` (`/evaluate`), `CartPage.tsx` (mount banner/summary), `cart.types.ts` | `Wave 1`, `UC6` | `CartCompatibilityServiceTest`, `VoucherServiceTest` + FE `CartPage` (`TC-UC4-07..12`) | `DONE` |
| `Wave 3` | `7.7.3` One-Page Checkout UI ([dd-uc4-checkout-ui.md](../detail-design/uc4-cart-checkout/dd-uc4-checkout-ui.md)) — song song với `7.7.6` | `Scoped Subagent` | `checkout.types.ts`, `orderService.ts` (`submitCheckout`), `CheckoutPage.tsx`, `ShippingInfoForm.tsx`, `ShippingMethodSelector.tsx`, `PaymentMethodSelector.tsx`, `CompatibilityBlockerModal.tsx`, `CheckoutSummaryCard.tsx` | `Wave 2` | FE `CheckoutPage.test.tsx`, `CompatibilityBlockerModal.test.tsx` (`TC-UC4-13..18`) + `npm run build` | `DONE` |
| `Wave 3` | `7.7.6` VNPAY Sandbox Gateway ([dd-uc4-vnpay-sandbox-payment.md](../detail-design/uc4-cart-checkout/dd-uc4-vnpay-sandbox-payment.md)) — song song với `7.7.3` | `Scoped Subagent` | `backend/.../payment/*` (`VNPayCryptoUtil`, `VNPayPaymentService`, `UnpaidOrderExpirationScheduler`, `PaymentController`), `paymentService.ts`, `VNPayReturnPage.tsx`, `VNPaySandboxGuideCard.tsx` | `Wave 0`, `UC5` | `VNPayCryptoUtilTest`, `VNPayPaymentServiceTest`, `UnpaidOrderExpirationSchedulerTest`, `VNPayReturnPage.test.tsx` (`TC-UC4-31..38`) | `DONE` |
| `Wave 4` | `7.7.4` ACID Order Checkout & VNPAY Initiation ([dd-uc4-acid-order-checkout.md](../detail-design/uc4-cart-checkout/dd-uc4-acid-order-checkout.md)) | `Scoped Subagent` | `OrderController.java` (`POST /checkout`, `/cancel-unpaid`), `backend/.../order/{service/OrderCheckoutService,validator,util,mapper,dto}/*` | `Wave 2`, `Wave 3 (7.7.6)`, `UC5`, `UC6` | `OrderCheckoutServiceTest` & `CheckoutConcurrencyIT` (`TC-UC4-19..25`) | `DONE` |
| `Wave 5` | `7.7.5` Async Email & Order Confirmation ([dd-uc4-order-confirmation-email.md](../detail-design/uc4-cart-checkout/dd-uc4-order-confirmation-email.md)) | `Scoped Subagent` | `AsyncConfig.java`, `OrderController.java` (`GET`), `orderService.ts` (`getOrderById`, `getMyOrders`, `cancelUnpaidOrder`), `OrderConfirmationPage.tsx`, `OrderPrintInvoiceModal.tsx` | `Wave 3`, `Wave 4` | `OrderEmailServiceTest`, `OrderQueryServiceTest`, `OrderConfirmationPage.test.tsx` (`TC-UC4-26..29`) | `DONE` |
| `Final Wave` | Integration: gắn routes `/cart`, `/checkout`, `/payments/vnpay/return`, `/orders/:orderId/confirmation` & đổi link icon Giỏ hàng thành `/cart` trong `App.tsx` (tuân thủ `AGENTS.md` §4), kiểm chứng toàn trình Cart $\rightarrow$ Compat Gate $\rightarrow$ ACID Checkout $\rightarrow$ VNPAY Sandbox $\rightarrow$ Mailhog | `Coordinator` | `App.tsx` | `Wave 5` | `TC-UC4-30` + toàn bộ `mvn test` + `npm --prefix frontend test` + `npm --prefix frontend run build` pass | `DONE` |

* Trạng thái: `TODO` / `IN_PROGRESS` / `DONE` / `BLOCKED`.
* `Wave 3` chạy song song an toàn: `7.7.3` (CheckoutPage & PaymentMethodSelector) và `7.7.6` (`modules/payment/*` + `paymentService.ts` + `VNPayReturnPage.tsx`) không ghi chung bất kỳ file nào.

---

## 3. Rủi ro & Câu hỏi mở

1. **Ranh giới `UC0` (Auth/JWT chưa triển khai):** Dùng `CurrentUserResolver` + 1 Demo Customer User seed trong `V13` (`u0000001-0000-0000-0000-000000000001`, chỉ bật qua `smartpc.checkout.allow-demo-user-fallback=true` ở `dev`, mặc định `false` ở `prod`) để luồng Cart $\rightarrow$ ACID Checkout $\rightarrow$ VNPAY $\rightarrow$ Email hoạt động đầy đủ ngay trên Local Dev.
2. **Mở rộng DDL `V13__cart_checkout_and_vouchers.sql`:** Nâng `orders.total_amount`, `orders.discount_amount`, `order_details.unit_price` lên `BIGINT`, mở rộng `orders.payment_method` thêm `CARD`, bổ sung bảng `vouchers`, bảng `payment_transactions` và các cột `payment_gateway`, `payment_channel`, `paid_at`, `payment_expires_at`, `is_selected`, `idempotency_key`, `compatibility_bypassed`, `compatibility_snapshot`, `email_status`.
3. **Kiểm thử Thực tế VNPAY Sandbox (`VNPAY_TMN_CODE` & `VNPAY_HASH_SECRET`):**
   * User cần cung cấp (hoặc tự điền vào `.env` sau khi đăng ký miễn phí tại `https://sandbox.vnpayment.vn/devreg/`) 2 biến `VNPAY_TMN_CODE` và `VNPAY_HASH_SECRET` — **tuyệt đối không commit lên git**.
   * Trên Localhost (`http://localhost:3000`), `VNPAY_ALLOW_RETURN_CONFIRM=true` cho phép xác thực HMAC-SHA512 và xác nhận `PAID` ngay qua ReturnURL mà không cần ngrok; endpoint IPN (`/api/v1/payments/vnpay/ipn`) vẫn được triển khai đầy đủ chuẩn VNPAY (`RspCode` 00/01/02/04/97/99) để test qua ngrok hoặc Staging/Prod.
   * **Lưu ý QR Sandbox:** App ngân hàng thật không quét được mã QR Sandbox; chọn `VNPAY-QR` kiểm chứng được trang QR VNPAY Sandbox thực tế, và chọn `Thẻ ATM Nội địa (VNBANK)` (NCB `9704198526191432198`, OTP `123456`) hoặc `Thẻ Quốc tế (INTCARD)` (Visa Sandbox) cho phép hoàn tất giao dịch thực sự về `payment_status = PAID`.
