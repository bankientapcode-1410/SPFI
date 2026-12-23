# SUB-DD `7.7.2`: Kiểm tra Tương thích Chéo Giỏ hàng & Voucher Preview

> **Agent Context Card (Đọc nhanh phạm vi trước khi code)**
> * **Parent DD:** [dd-uc4-cart-checkout.md](../dd-uc4-cart-checkout.md) *(đọc Mục 2 Shared Contracts: bảng `vouchers`, `ErrorCode.VOUCHER_*`, giới hạn `UC6`)*
> * **WBS:** `7.7.2` — Kiểm tra tương thích chéo ẩn cho toàn bộ Giỏ hàng trước Checkout, Power Budget Telemetry & Hệ thống Mã giảm giá (Voucher)
> * **Owned Files:** `backend/.../cart/service/CartCompatibilityService.java`, `backend/.../cart/service/VoucherService.java`, `backend/.../cart/controller/VoucherController.java`, endpoint `POST /api/v1/cart/evaluate` trong `CartController.java`, `dto/request/{CartEvaluateRequest.java,VoucherPreviewRequest.java}`, `dto/response/{CartEvaluationResponseDTO.java,VoucherPreviewResponseDTO.java}`, `frontend/src/services/voucherService.ts`, `frontend/src/features/cart/components/CartCompatibilityBanner.tsx`, `frontend/src/features/cart/components/CartOrderSummary.tsx`, gắn banner & summary vào `CartPage.tsx` (theo Write Lock Master DD §3.1)
> * **Shared / Read-only Dependencies:** `CompatibilityService`, `AggregateCalculator`, `CompatibilityResult` (`UC6`); `CartRepository`, `CartItemRepository`, `Voucher`, `VoucherRepository`, `CurrentUserResolver`, `ErrorCode.VOUCHER_*` (`Wave 0`); `ProductRepository` (`UC5`); `useCartStore.ts` (`7.7.1`)
> * **Test Target:** `CartCompatibilityServiceTest.java`, `VoucherServiceTest.java` (`TC-UC4-07` $\rightarrow$ `TC-UC4-12`)

---

## 1. Mục tiêu & Phạm vi (`WBS 7.7.2`)

Người dùng có thể bỏ linh kiện lẻ trực tiếp từ trang chi tiết sản phẩm (`UC1a`) vào giỏ hàng mà không đi qua `PC Builder (UC2)`, dẫn đến nguy cơ mua nhầm cặp linh kiện xung đột (VD: CPU `LGA1700` + Mainboard `AM5`, hoặc RAM `DDR4` + Mainboard `DDR5`). Chức năng `7.7.2` cung cấp:
1. **Kiểm tra Tương thích Chéo Tự động cho Giỏ hàng (`POST /api/v1/cart/evaluate`):** Chỉ đánh giá trên tập sản phẩm đang được chọn (`is_selected = true`), tái sử dụng trực tiếp `CompatibilityService` và `AggregateCalculator` của `UC6` (Zero-Code, chạy trên Caffeine Cache $< 2\text{ms}$).
2. **Power Budget Telemetry (Đồng bộ Screen 5a):** Tính tổng công suất tiêu thụ (`estimated_tdp_w`), công suất nguồn khuyến nghị (`recommended_psu_w`), và công suất nguồn hiện có trong giỏ (`selected_psu_wattage_w`) để hiển thị thanh đo tải PSU trên sidebar giỏ hàng.
3. **Động cơ Mã giảm giá (`VoucherService` & `POST /api/v1/vouchers/preview`):** Xác thực mã giảm giá (tồn tại, kích hoạt, trong khung thời gian hiệu lực, còn lượt dùng, đạt giá trị đơn tối thiểu), tính số tiền giảm chính xác cho cả 2 loại `FIXED_AMOUNT` và `PERCENTAGE` (có trần `max_discount_amount`, không vượt `subtotal`). Logic tính giảm giá này được `OrderCheckoutService` (`7.7.4`) tái sử dụng trực tiếp để đảm bảo 100% nhất quán giữa Preview và Thanh toán thật.
4. **Giao diện Cảnh báo Giỏ hàng & Cột Tóm tắt (`CartCompatibilityBanner`, `CartOrderSummary` — Screen 5a):** Hiển thị banner đỏ (`ERROR`), vàng (`WARNING`), hoặc xanh (`COMPATIBLE`), highlight từng dòng hàng vi phạm trên `CartPage`, kèm lối tắt `"Tiếp tục chỉnh sửa cấu hình (PC Builder)"` (`/builder?items=...`) để người dùng sửa xung đột bằng Quick Fix (`UC2`).

---

## 2. Sơ đồ Lớp & Tuần tự Cục bộ

### 2.1. Class Diagram (`Cart Compatibility & Voucher Engine`)
```mermaid
classDiagram
    class CartController {
        -CartCompatibilityService cartCompatibilityService
        +evaluateCart(CartEvaluateRequest, HttpServletRequest, Authentication) ApiResponse~CartEvaluationResponseDTO~
    }

    class VoucherController {
        -VoucherService voucherService
        +previewVoucher(VoucherPreviewRequest) ApiResponse~VoucherPreviewResponseDTO~
    }

    class CartCompatibilityService {
        -CartRepository cartRepository
        -CartItemRepository cartItemRepository
        -ProductRepository productRepository
        -CompatibilityService compatibilityService
        -AggregateCalculator aggregateCalculator
        +evaluateSelectedCartItems(String userId, List~String~ productIdsOverride) CartEvaluationResponseDTO
        +evaluateProductQuantities(Map~String, Integer~ qtyMap) CartEvaluationResponseDTO
    }

    class VoucherService {
        -VoucherRepository voucherRepository
        +previewVoucher(String code, long subtotalAmount) VoucherPreviewResponseDTO
        +validateAndCalculateDiscount(String code, long subtotalAmount) VoucherEvaluationResult
        +consumeVoucherAtomically(String voucherId) void
    }

    CartController --> CartCompatibilityService
    VoucherController --> VoucherService
    CartCompatibilityService --> CompatibilityService : UC6 Rule Engine
    CartCompatibilityService --> AggregateCalculator : UC6 TDP & Aggregates
```

### 2.2. Sequence Diagram: Đánh giá Giỏ hàng & Áp dụng Voucher
```mermaid
sequenceDiagram
    autonumber
    actor User
    participant CartUI as CartPage (FE)
    participant CartCtrl as CartController
    participant CompatSvc as CartCompatibilityService
    participant RuleEng as CompatibilityService (UC6)
    participant VoucherCtrl as VoucherController
    participant VoucherSvc as VoucherService
    participant DB as MySQL

    CartUI->>CartCtrl: POST /api/v1/cart/evaluate {}
    CartCtrl->>CompatSvc: evaluateSelectedCartItems(userId, null)
    CompatSvc->>DB: Load selected cart_items + active products
    CompatSvc->>RuleEng: evaluateContexts(contexts, unresolvedIds)
    RuleEng-->>CompatSvc: CompatibilityResult (errors, warnings, info)
    CompatSvc->>CompatSvc: Calculate Power Budget Telemetry + violating_product_ids
    CompatSvc-->>CartCtrl: CartEvaluationResponseDTO
    CartCtrl-->>CartUI: 200 OK (Banner + Telemetry + Highlight items)

    User->>CartUI: Nhap ma "SMARTAI500" -> Bam "Ap dung"
    CartUI->>VoucherCtrl: POST /api/v1/vouchers/preview { voucher_code, subtotal_amount }
    VoucherCtrl->>VoucherSvc: previewVoucher("SMARTAI500", 16290000)
    VoucherSvc->>DB: findByCodeIgnoreCase("SMARTAI500")
    alt Ma khong ton tai / het han / chua du min_order / het luot
        VoucherSvc-->>VoucherCtrl: Throw VOUCHER_* (400/404/409)
    else Hop le
        VoucherSvc-->>VoucherCtrl: VoucherPreviewResponseDTO (discount=500000, final=15790000)
        VoucherCtrl-->>CartUI: 200 OK -> Cap nhat Tong thanh toan
    end
```

---

## 3. Thiết kế Logic & Thuật toán Nội bộ

### 3.1. Thuật toán Đánh giá Tương thích & Telemetry Giỏ hàng (`CartCompatibilityService`)
1. **Tập sản phẩm đầu vào:**
   * Lấy các `cart_items` có `is_selected = true` của user (hoặc dùng `qtyMap` truyền nội bộ từ `OrderCheckoutService` ở `7.7.4` để đảm bảo đánh giá đúng danh sách đang checkout).
   * Nếu tập rỗng $\rightarrow$ trả về `is_compatible = true`, `has_hardware_items = false`, `estimated_tdp_w = 0`, `recommended_psu_w = 0`, `violating_product_ids = []`.
2. **Gọi Rule Engine `UC6`:**
   * Chuyển đổi danh sách `Product` sang `List<ProductItemContext>` (defensive copy của `specs`), gọi `CompatibilityService.evaluateContexts(contexts, unresolvedIds)`.
   * Tích hợp **tập `violating_product_ids`** (tập hợp `source_product.id` và `target_product.id` từ các vi phạm mức `ERROR` & `WARNING`) để `CartItemRow` tô viền đỏ/vàng đúng món gây xung đột như mockup Screen 5a.
3. **Tính Power Budget Telemetry (Đồng bộ công thức `UC2`):**
   * Gọi `AggregateCalculator.calculateAggregates(contexts)` lấy `_total_tdp_w` (đã loại trừ `CPU_COOLER.tdp_w` theo chuẩn `UC6`!).
   * `recommended_psu_w = estimated_tdp_w > 0 ? ceilTo50(estimated_tdp_w * 1.35 + 50) : 0` (làm tròn bội số `50W`, tối thiểu `450W` nếu có ít nhất 1 linh kiện nội bộ tiêu thụ điện).
   * Xác định `selected_psu_wattage_w` từ sản phẩm thuộc danh mục `PSU` có trong giỏ (nếu có nhiều PSU lấy mức lớn nhất).
   * Xác định `power_status`: `NO_PSU` (chưa có nguồn trong giỏ), `SAFE` (tải $\le 75\%$), `TIGHT` ($75\% < \text{tải} \le 90\%$), `OVERLOAD` ($> 90\%$).
4. **Nút chuyển nhanh sang PC Builder (`builder_fix_url`):** *(Thay đổi từ `7.5.7`: nút chỉ mở `/builder`, không mang món trong giỏ sang và không ghi đè bản nháp; Frontend không dùng `builder_fix_url` nữa. Xem [dd-uc2-saved-builds.md](../uc2-pc-builder/dd-uc2-saved-builds.md) §3.8.)*
   * Sinh chuỗi `/builder?items=<id1>:<qty1>,<id2>:<qty2>` từ các linh kiện phần cứng đang chọn để khách có thể bấm 1 nút chuyển sang PC Builder sửa xung đột bằng Quick Fix.

### 3.2. Thuật toán Xác thực & Tính Giảm giá Voucher (`VoucherService`)
1. Chuẩn hóa `normalizedCode = code.trim().toUpperCase(Locale.ROOT)`.
2. Truy vấn `voucherRepository.findByCode(normalizedCode)` $\rightarrow$ không có ném `VOUCHER_NOT_FOUND` (`404`).
3. Kiểm tra thời hạn & kích hoạt: `!voucher.isActive || now.isBefore(startsAt) || now.isAfter(expiresAt)` $\rightarrow$ ném `VOUCHER_EXPIRED_OR_INACTIVE` (`400`).
4. Kiểm tra giới hạn lượt dùng: `usageLimit != null && usedCount >= usageLimit` $\rightarrow$ ném `VOUCHER_USAGE_LIMIT_REACHED` (`409`).
5. Kiểm tra đơn tối thiểu: `subtotalAmount < minOrderAmount` $\rightarrow$ ném `VOUCHER_MIN_ORDER_NOT_MET` (`400`, kèm thông điệp số tiền tối thiểu cần đạt).
6. Tính `discountAmount`:
   * `FIXED_AMOUNT`: `raw = voucher.discountValue`.
   * `PERCENTAGE`: `raw = (subtotalAmount * voucher.discountValue) / 100L`; nếu `maxDiscountAmount != null` thì `raw = Math.min(raw, maxDiscountAmount)`.
   * Chốt chặn an toàn: `discountAmount = Math.max(0L, Math.min(raw, subtotalAmount))` (tuyệt đối không để `total_amount` âm).
7. Phương thức `consumeVoucherAtomically(String voucherId)` (dùng riêng cho `7.7.4` trong ACID transaction): gọi query `@Modifying`:
   ```sql
   UPDATE vouchers SET used_count = used_count + 1, version = version + 1
   WHERE voucher_id = :id AND is_active = true
     AND (usage_limit IS NULL OR used_count < usage_limit)
   ```
   Nếu số dòng bị ảnh hưởng `== 0` $\rightarrow$ ném `VOUCHER_USAGE_LIMIT_REACHED` (`409`) kích hoạt rollback toàn bộ giao dịch đặt hàng.

---

## 4. Đặc tả REST API

### 4.1. `POST /api/v1/cart/evaluate`
```json
// Response 200 OK ApiResponse<CartEvaluationResponseDTO>
{
  "success": true,
  "status_code": 200,
  "data": {
    "compatibility": {
      "is_compatible": false,
      "errors": [
        {
          "rule_id": "r-socket-01",
          "rule_name": "CPU-Motherboard Socket Match",
          "severity": "ERROR",
          "message": "CPU socket LGA1700 không tương thích với Mainboard (hỗ trợ: AM5)",
          "source_product": { "id": "p-cpu-1", "name": "Intel Core i5-13400F" },
          "target_product": { "id": "p-mb-1", "name": "ASUS ROG X670E" }
        }
      ],
      "warnings": [],
      "info": []
    },
    "violating_product_ids": ["p-cpu-1", "p-mb-1"],
    "requires_bypass_on_checkout": true,
    "power_telemetry": {
      "estimated_tdp_w": 280,
      "recommended_psu_w": 550,
      "selected_psu_wattage_w": 650,
      "psu_load_percent": 43,
      "power_status": "SAFE"
    },
    "builder_fix_url": "/builder?items=p-cpu-1:1,p-mb-1:1"
  }
}
```

### 4.2. `POST /api/v1/vouchers/preview`
```json
// Request
{ "voucher_code": "SMARTAI500", "subtotal_amount": 16290000 }

// Response 200 OK ApiResponse<VoucherPreviewResponseDTO>
{
  "success": true,
  "status_code": 200,
  "data": {
    "voucher_code": "SMARTAI500",
    "description": "Giảm trực tiếp 500.000đ cho đơn linh kiện từ 5.000.000đ",
    "discount_type": "FIXED_AMOUNT",
    "discount_amount": 500000,
    "subtotal_amount": 16290000,
    "final_amount": 15790000
  }
}
```

---

## 5. Delta DDL & Seed Data (`V13__cart_checkout_and_vouchers.sql`)

```sql
CREATE TABLE vouchers (
    voucher_id VARCHAR(36) PRIMARY KEY DEFAULT (UUID()),
    code VARCHAR(50) UNIQUE NOT NULL,
    description VARCHAR(255) NOT NULL,
    discount_type ENUM('FIXED_AMOUNT', 'PERCENTAGE') NOT NULL,
    discount_value BIGINT NOT NULL CHECK (discount_value > 0),
    max_discount_amount BIGINT NULL,
    min_order_amount BIGINT NOT NULL DEFAULT 0 CHECK (min_order_amount >= 0),
    usage_limit INT NULL,
    used_count INT NOT NULL DEFAULT 0 CHECK (used_count >= 0),
    starts_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    expires_at TIMESTAMP NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT true,
    version BIGINT NOT NULL DEFAULT 0,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX idx_vouchers_active_code ON vouchers (code, is_active, expires_at);
```

---

## 6. Kịch bản Kiểm thử (`Test Cases & Scenarios`)

| Mã Test Case | Phạm vi kiểm thử | Đầu vào / Thao tác | Kết quả kỳ vọng |
| :--- | :--- | :--- | :--- |
| `TC-UC4-07` | Kiểm tra tương thích chỉ tính món được chọn | Giỏ có CPU LGA1700 (selected), Main AM5 (unselected), Main LGA1700 (selected) | `evaluate` trả `is_compatible = true`, `requires_bypass_on_checkout = false` (bỏ qua Main AM5 không chọn) |
| `TC-UC4-08` | Phát hiện xung đột chéo trong giỏ | Giỏ có CPU LGA1700 + Mainboard AM5 đều đang chọn | Trả `is_compatible = false`, `requires_bypass_on_checkout = true`, `violating_product_ids` chứa đúng 2 ID |
| `TC-UC4-09` | Tính Power Budget Telemetry | Giỏ gồm CPU 65W + GPU 115W + CPU_COOLER 180W (tản nhiệt) + PSU 650W | `estimated_tdp_w = 180` (không cộng tản nhiệt), `recommended_psu_w >= 450`, `power_status = SAFE` |
| `TC-UC4-10` | Voucher `FIXED_AMOUNT` & `PERCENTAGE` có trần | Áp `SMARTAI500` cho đơn 16.290.000đ; áp `SMARTPC10` (10%, max 1tr) cho đơn 25.000.000đ | Lần lượt giảm `500000` và `1000000` (kẹp trần max) |
| `TC-UC4-11` | Chặn Voucher không hợp lệ | Mã không tồn tại; mã hết hạn; đơn dưới `min_order_amount`; mã đã đủ `usage_limit` | Lần lượt ném `404 VOUCHER_NOT_FOUND`, `400 VOUCHER_EXPIRED_OR_INACTIVE`, `400 VOUCHER_MIN_ORDER_NOT_MET`, `409 VOUCHER_USAGE_LIMIT_REACHED` |
| `TC-UC4-12` | UI Cart Banner & Builder Fix Link | Render `CartPage` với kết quả `ERROR` từ `/evaluate` | Hiển thị `CartCompatibilityBanner` màu đỏ, viền đỏ trên các `CartItemRow` vi phạm, nút `"Chỉnh sửa trong PC Builder"` trỏ đúng `/builder?items=...` |
