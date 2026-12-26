# SUB-DD `7.9.2`: Hệ thống Điểm thưởng & Hạng Thành viên (Loyalty Points & Tiers)

> **Agent Context Card (Đọc nhanh phạm vi trước khi code)**
> * **Parent DD:** [dd-uc9-member-benefits-personalization.md](../dd-uc9-member-benefits-personalization.md) *(đọc Mục 2 Shared Contracts: `V15`, `MemberTier`, `LoyaltyTxType`, `ErrorCode.LOYALTY_REVERSAL_INVALID`)*
> * **WBS:** `7.9.2` — Tích điểm tự động theo số tiền chi tiêu (`1 điểm / 50.000₫`), xếp hạng thành viên (`SILVER`/`GOLD`/`PLATINUM`) & sổ cái lịch sử điểm
> * **Owned Files:** `backend/.../modules/loyalty/**` (`LoyaltyController`, `LoyaltyService`, `MemberTierCalculator`, DTOs), `UserProfileDTO.java`, `OrderMapper.java`, hook cộng/hoàn điểm tại `OrderCheckoutService.java`, `VNPayPaymentService.java`, `UnpaidOrderExpirationScheduler.java`, `frontend/src/features/personalization/components/LoyaltyPointsTab.tsx`, cập nhật badge điểm tại `OrderConfirmationPage.tsx`; **v1.1:** `V18__loyalty_rate_50k.sql`, `frontend/src/features/personalization/utils/loyaltyPoints.ts`, dòng điểm dự kiến tại `CheckoutSummaryCard.tsx`
> * **Shared / Read-only Dependencies:** `User`, `UserRepository.findByIdForUpdate`, `LoyaltyPointTransaction`, `LoyaltyPointTransactionRepository`, `Order` (`points_earned`, `points_awarded_at`) (`Wave 0`); `OrderCheckoutService` & `VNPayPaymentService` (sau `Wave 1`)
> * **Test Target:** `MemberTierCalculatorTest.java`, `LoyaltyServiceTest.java` (`TC-UC9-09` $\rightarrow$ `TC-UC9-16`), `loyaltyPoints.test.ts` (`TC-UC9-31`), kiểm tra migration trên MySQL (`TC-UC9-32`)
> * **Thay đổi v1.1 (2026-12-25):** Đổi tỷ lệ từ `1 điểm / 10.000₫` sang `1 điểm / 50.000₫`, giữ nguyên ngưỡng hạng, quy đổi lại điểm đã cộng (Mục 3.4 & 5.1)

---

## 1. Mục tiêu & Phạm vi (`WBS 7.9.2`)

Khuyến khích khách hàng đăng ký và mua sắm gắn với tài khoản SmartPC thông qua cơ chế tích điểm minh bạch theo tổng số tiền thực trả (`total_amount`):
1. **Quy tắc Tích điểm (v1.1 — Chỉ tích lũy, chưa trừ điểm đổi thưởng):**
   * Tỷ lệ cố định: **`1 điểm / 50.000₫`** thực trả (`points = Math.floorDiv(order.getTotalAmount(), 50_000L)`), phần lẻ dưới 50.000₫ của từng đơn không được cộng dồn.
   * Đơn Guest (`order.user_id == null`) hoặc đơn có `total_amount < 50.000₫` nhận `0 điểm`.
2. **Hệ thống Hạng Thành viên (`MemberTier` — tính theo tổng điểm hiện có):**
   * **`SILVER` (Bạc):** `0 – 499` điểm (tương đương chi tiêu `< 25.000.000₫`).
   * **`GOLD` (Vàng):** `500 – 1.999` điểm (tương đương `25.000.000₫ – 99.999.999₫`).
   * **`PLATINUM` (Bạch kim):** `≥ 2.000` điểm (tương đương `≥ 100.000.000₫`).
3. **Sổ cái Lịch sử Giao dịch Điểm (Idempotent Ledger):** Mọi lần cộng (`EARN_ORDER`) hoặc hoàn do hủy đơn (`REVERSAL_CANCEL`) đều ghi nhận vào `loyalty_point_transactions` kèm `balance_after` và hiển thị minh bạch trên tab **Điểm thưởng & Hạng thành viên** ở `/account`.

---

## 2. Sơ đồ Lớp & Tuần tự Cục bộ

### 2.1. Class Diagram (`com.smartpc.modules.loyalty`)
```mermaid
classDiagram
    class LoyaltyController {
        -LoyaltyService loyaltyService
        +getMyLoyaltySummary(Authentication) ApiResponse~LoyaltySummaryDTO~
        +getMyTransactions(Authentication, int page, int size) ApiResponse~PageResponse~LoyaltyTransactionDTO~~
    }
    class LoyaltyService {
        -UserRepository userRepository
        -OrderRepository orderRepository
        -LoyaltyPointTransactionRepository txRepository
        -MemberTierCalculator tierCalculator
        +awardPointsForOrder(Order order) long
        +reversePointsForOrder(Order order) long
        +getLoyaltySummary(String userId) LoyaltySummaryDTO
        +getTransactions(String userId, int page, int size) PageResponse~LoyaltyTransactionDTO~
    }
    class MemberTierCalculator {
        +POINTS_PER_VND_UNIT = 50000L
        +calculateEarnedPoints(long totalAmountVnd) long
        +resolveTier(long loyaltyPoints) MemberTier
        +resolveNextTier(MemberTier current) MemberTier
        +pointsToNextTier(long loyaltyPoints) long
    }
    LoyaltyController --> LoyaltyService
    LoyaltyService --> MemberTierCalculator
```

### 2.2. Sequence Diagram: Cộng điểm Idempotent (COD vs VNPAY Concurrent IPN + ReturnURL)
```mermaid
sequenceDiagram
    autonumber
    participant Flow as OrderCheckoutService / VNPayPaymentService
    participant Loyalty as LoyaltyService
    participant DB as MySQL (users, orders, loyalty_point_transactions)

    Flow->>Loyalty: awardPointsForOrder(savedOrder) [trong cùng ACID TX]
    alt order.user_id == null (Guest) hoặc order.points_awarded_at != null
        Loyalty-->>Flow: return 0L (No-op)
    else Thành viên hợp lệ
        Loyalty->>DB: SELECT ... FROM users WHERE user_id=? FOR UPDATE
        Loyalty->>DB: existsByOrderIdAndTxType(orderId, EARN_ORDER)?
        alt Đã cộng điểm trước đó (IPN/Return cạnh tranh)
            Loyalty-->>Flow: return order.points_earned (Idempotent)
        else Chưa cộng
            Loyalty->>Loyalty: points = totalAmount / 50_000L
            Loyalty->>DB: Cập nhật users (loyalty_points, lifetime_spent_vnd, member_tier)
            Loyalty->>DB: INSERT loyalty_point_transactions (EARN_ORDER, +points, balance_after)
            Loyalty->>DB: Cập nhật orders (points_earned=points, points_awarded_at=NOW())
            Loyalty-->>Flow: return points
        end
    end
```

---

## 3. Thiết kế Logic & Quy tắc Nghiệp vụ

### 3.1. Thời điểm Kích hoạt Cộng điểm & Hoàn điểm
| Trường hợp đơn hàng | Thời điểm gọi `awardPointsForOrder(order)` | Ghi chú |
| :--- | :--- | :--- |
| Đơn `COD` hoặc `INSTALLMENT` (thành viên) | Trong transaction tạo đơn của `OrderCheckoutService` | Tích điểm ngay khi ghi nhận đơn thành công |
| Đơn `VNPAY` (`TRANSFER`/`CARD`) `total_amount == 0₫` | Trong transaction tạo đơn (`PaymentStatus.PAID`) | Thường trả `0 điểm` do `0₫ / 50.000` |
| Đơn `VNPAY` (`TRANSFER`/`CARD`) `total_amount > 0₫` | Trong `VNPayPaymentService.applyVerifiedGatewayOutcome` khi chuyển `UNPAID -> PAID` | Không cộng điểm cho đơn VNPAY chưa thanh toán |
| Hủy đơn đã cộng điểm (`CANCELLED`) | Gọi `reversePointsForOrder(order)` khi `points_awarded_at != null` | Hủy đơn VNPAY chưa thanh toán chưa có điểm $\rightarrow$ no-op |
| Đơn Guest (`user_id == null`) | Không gọi (hoặc no-op trả `0L`) | Khách vãng lai không có tài khoản để tích điểm |

### 3.2. Thuật toán An toàn Đồng thời & Tính toán (`LoyaltyService` & `MemberTierCalculator`)
1. **Tính điểm & hạng (`MemberTierCalculator`):**
   * `calculateEarnedPoints(long totalAmountVnd)`: nếu `totalAmountVnd <= 0` trả `0L`, ngược lại trả `totalAmountVnd / 50_000L` (sử dụng `total_amount` sau khi đã trừ voucher và cộng phí vận chuyển nếu có).
   * `resolveTier(long loyaltyPoints)`: `>= 2_000` $\rightarrow$ `PLATINUM`; `>= 500` $\rightarrow$ `GOLD`; còn lại $\rightarrow$ `SILVER`.
   * `progressPercent`: tỷ lệ phần trăm tiến độ trong bậc hiện tại (`SILVER`: `pts / 500`, `GOLD`: `(pts - 500) / 1500`, `PLATINUM`: `100`).
2. **Chống cộng trùng (`awardPointsForOrder`):**
   * Khóa dòng `User` bằng `userRepository.findByIdForUpdate(order.getUserId())` để tuần tự hóa 2 callback VNPAY IPN & ReturnURL chạy đồng thời hoặc 2 đơn cùng user.
   * Kiểm tra `txRepository.existsByOrderIdAndTxType(order.getOrderId(), EARN_ORDER)`.
   * Nếu `points > 0`: tăng `loyalty_points += points`, `lifetime_spent_vnd += totalAmount`, tính lại `member_tier`, ghi dòng `EARN_ORDER`.
   * Kể cả `points == 0` (đơn `< 50.000₫`), vẫn cập nhật `lifetime_spent_vnd` và đặt `points_awarded_at = NOW()` để đánh dấu đã xét điểm (tránh tạo dòng transaction `0` rác nếu `points == 0`).
3. **Hoàn điểm khi hủy (`reversePointsForOrder`):**
   * Chỉ thực thi khi `order.getUserId() != null && order.getPointsAwardedAt() != null && order.getPointsEarned() > 0`.
   * Nếu đã tồn tại `REVERSAL_CANCEL` cho `order_id` $\rightarrow$ idempotent no-op.
   * Nếu `order.getStatus() == OrderStatus.DELIVERED` $\rightarrow$ ném `ErrorCode.LOYALTY_REVERSAL_INVALID` (`409`).
   * Khóa dòng `User`, kẹp an toàn `newPoints = Math.max(0L, currentPoints - earned)`, `newSpent = Math.max(0L, currentSpent - totalAmount)`, tính lại `member_tier`, ghi `REVERSAL_CANCEL` với `points_delta = -earned`.

### 3.3. Thiết kế Giao diện Frontend (`LoyaltyPointsTab.tsx` & `OrderConfirmationPage.tsx`)
* **Tab `Điểm thưởng` trong `AccountProfilePage.tsx`:**
  * Thẻ hạng hiện tại (Silver: slate, Gold: amber, Platinum: indigo/cobalt) hiển thị số dư điểm (`font-mono tabular-nums`), tổng chi tiêu tích lũy, thanh tiến trình tới hạng tiếp theo (hoặc trạng thái `"Hạng cao nhất"` khi `PLATINUM`).
  * Hộp giải thích ngắn: `"Tích 1 điểm cho mỗi 50.000₫ giá trị đơn hàng · Silver (0–499) · Gold (500–1.999) · Platinum (2.000+)"`. Số tiền lấy từ `summary.earn_rate_vnd_per_point` của API, không viết cứng trong component.
  * Bảng sổ cái giao dịch phân trang: Ngày giờ, Loại (`EARN_ORDER` $\rightarrow$ `Tích điểm`, `REVERSAL_CANCEL` $\rightarrow$ `Hoàn hủy`, `ADJUSTMENT` $\rightarrow$ `Điều chỉnh`; phân loại theo `tx_type`, không theo dấu của `points_delta`), Mã đơn liên quan, Giá trị đơn, Biến động điểm, Số dư sau giao dịch.
* **`OrderConfirmationPage.tsx`:** Khi `order.points_earned > 0`, hiển thị badge xanh `"+X điểm SmartPC đã được cộng vào tài khoản"` (kèm link `/account?tab=loyalty`). Nếu là đơn VNPAY `UNPAID` của thành viên, hiển thị dự kiến `"Bạn sẽ nhận +X điểm sau khi thanh toán thành công"`.
* **Điểm dự kiến (`loyaltyPoints.ts`):** `LOYALTY_VND_PER_POINT = 50_000` và `calculateLoyaltyPoints(amount)` (trả `0` khi `amount <= 0`) là nguồn duy nhất ở FE; `CheckoutSummaryCard.tsx` và `OrderConfirmationPage.tsx` gọi hàm này thay cho phép chia `/ 10000` viết cứng.

### 3.4. Quy đổi Điểm đã cộng theo Tỷ lệ mới (v1.1)
Hạng được tính từ `users.loyalty_points`, nên chỉ đổi hằng số thì điểm và hạng đã cộng theo tỷ lệ cũ vẫn giữ nguyên. `V18` quy đổi một lần:
1. **Điểm mới của mỗi user** = tổng theo sổ cái, làm tròn xuống từng đơn: `EARN_ORDER` cộng `order_amount_vnd DIV 50000`, `REVERSAL_CANCEL` trừ `order_amount_vnd DIV 50000`, kẹp sàn `>= 0`.
2. **Sổ cái giữ nguyên lịch sử:** không sửa dòng cũ; thêm 1 dòng `ADJUSTMENT` cho mỗi user có điểm thay đổi (`points_delta = điểm mới - điểm cũ`, `balance_after = điểm mới`).
3. **Hạng** tính lại từ điểm mới; `lifetime_spent_vnd` không đổi.
4. **`orders.points_earned`** của đơn đã xét điểm cũng quy đổi, để hủy đơn sau này trừ đúng số điểm theo tỷ lệ mới.

Ví dụ: user đã mua một đơn 26.000.000₫ có `2.600` điểm (`PLATINUM`) $\rightarrow$ ghi `ADJUSTMENT -2.080`, còn `520` điểm (`GOLD`).

---

## 4. Đặc tả REST API (Bắt buộc Authenticated)

### 4.1. `GET /api/v1/users/me/loyalty`
```json
{
  "success": true,
  "status_code": 200,
  "data": {
    "loyalty_points": 1250,
    "lifetime_spent_vnd": 62500000,
    "member_tier": "GOLD",
    "next_tier": "PLATINUM",
    "points_to_next_tier": 750,
    "progress_percent": 50,
    "earn_rate_vnd_per_point": 50000,
    "tiers": [
      { "tier": "SILVER", "min_points": 0, "max_points": 499 },
      { "tier": "GOLD", "min_points": 500, "max_points": 1999 },
      { "tier": "PLATINUM", "min_points": 2000, "max_points": null }
    ]
  }
}
```

### 4.2. `GET /api/v1/users/me/loyalty/transactions?page=0&size=20`
```json
{
  "success": true,
  "status_code": 200,
  "data": {
    "content": [
      {
        "tx_id": "ltx-001",
        "order_id": "ord-123",
        "tx_type": "EARN_ORDER",
        "points_delta": 1250,
        "balance_after": 1250,
        "order_amount_vnd": 62500000,
        "description": "Tích điểm đơn hàng SPC20261223-ABCD",
        "created_at": "2026-12-23T18:10:00"
      }
    ],
    "page": 0,
    "size": 20,
    "total_elements": 1,
    "total_pages": 1
  }
}
```

---

## 5. Delta DDL & Chỉ mục (`V15__member_benefits_and_personalization.sql`)

Đã khai báo tập trung tại Master DD §2.2:
* Cột trên `users`: `loyalty_points BIGINT DEFAULT 0`, `lifetime_spent_vnd BIGINT DEFAULT 0`, `member_tier ENUM('SILVER','GOLD','PLATINUM') DEFAULT 'SILVER'`.
* Cột trên `orders`: `points_earned BIGINT DEFAULT 0`, `points_awarded_at TIMESTAMP NULL`.
* Bảng mới `loyalty_point_transactions` với `UNIQUE (order_id, tx_type)` và `INDEX (user_id, created_at DESC)`.

### 5.1. Quy đổi dữ liệu (`V18__loyalty_rate_50k.sql`)

Chỉ gồm DML nên Flyway chạy trọn trong 1 transaction. Thứ tự bắt buộc: ghi `ADJUSTMENT` (cần điểm cũ) $\rightarrow$ cập nhật `users` $\rightarrow$ cập nhật `orders`.

```sql
INSERT INTO loyalty_point_transactions
    (tx_id, user_id, order_id, tx_type, points_delta, balance_after, order_amount_vnd, description)
SELECT UUID(), u.user_id, NULL, 'ADJUSTMENT',
       r.new_points - u.loyalty_points, r.new_points, 0,
       'Quy đổi điểm theo tỷ lệ mới 1 điểm / 50.000₫'
FROM users u
JOIN (
    SELECT user_id,
           GREATEST(0, SUM(CASE tx_type
               WHEN 'EARN_ORDER' THEN order_amount_vnd DIV 50000
               WHEN 'REVERSAL_CANCEL' THEN -(order_amount_vnd DIV 50000)
               ELSE 0 END)) AS new_points
    FROM loyalty_point_transactions
    GROUP BY user_id
) r ON r.user_id = u.user_id
WHERE r.new_points <> u.loyalty_points;

-- Trước V18 chưa có luồng nào ghi ADJUSTMENT nên mỗi user chỉ có tối đa 1 dòng
UPDATE users u
JOIN loyalty_point_transactions t ON t.user_id = u.user_id AND t.tx_type = 'ADJUSTMENT'
SET u.loyalty_points = t.balance_after,
    u.member_tier = CASE
        WHEN t.balance_after >= 2000 THEN 'PLATINUM'
        WHEN t.balance_after >= 500 THEN 'GOLD'
        ELSE 'SILVER' END;

UPDATE orders
SET points_earned = total_amount DIV 50000
WHERE points_awarded_at IS NOT NULL AND points_earned > 0;
```

> **Số migration:** UC7 đã nhường `V18`, rồi nhường `V19` cho UC5, và dùng `V20__admin_order_management.sql` ([DD-UC7](../dd-uc7-order-user-admin.md)). Flyway từ chối file có số nhỏ hơn bản đã áp dụng, nên phải merge theo thứ tự `V17` $\rightarrow$ `V18` $\rightarrow$ `V19` $\rightarrow$ `V20`.

---

## 6. Kịch bản Kiểm thử (`Test Cases & Scenarios`)

| Mã Test Case | Phạm vi | Đầu vào / Thao tác | Kết quả kỳ vọng |
| :--- | :--- | :--- | :--- |
| `TC-UC9-09` | `MemberTierCalculator` biên điểm | `49.999₫`, `50.000₫`, `25.000.000₫`, `99.999.999₫`, `100.000.000₫` | Điểm lần lượt `0`, `1`, `500` (`GOLD`), `1999` (`GOLD`), `2000` (`PLATINUM`) |
| `TC-UC9-10` | Cộng điểm đơn COD thành viên | `OrderCheckoutService` tạo đơn `COD` 62.750.000₫ cho User | Cộng `+1255` điểm, tạo `EARN_ORDER`, `member_tier = GOLD`, `points_earned = 1255` |
| `TC-UC9-11` | Đơn VNPAY chưa thanh toán | Tạo đơn `TRANSFER` 75.000.000₫ (`UNPAID`) | Chưa cộng điểm (`points_earned = 0`, `points_awarded_at = null`) |
| `TC-UC9-12` | Cộng điểm khi VNPAY `PAID` (Idempotent) | Gọi IPN & ReturnURL `00/00` cho cùng đơn VNPAY | Chỉ cộng 1 lần duy nhất (`+1500`), chỉ 1 dòng `EARN_ORDER` |
| `TC-UC9-13` | Đơn Guest không cộng điểm | `awardPointsForOrder` với `order.user_id = null` | Trả `0L`, không ghi sổ cái |
| `TC-UC9-14` | Hoàn điểm khi hủy đơn | `reversePointsForOrder` trên đơn đã cộng `600` điểm | Tạo `REVERSAL_CANCEL` (`-600`), hạ từ `GOLD` về `SILVER`, clamp `>= 0` |
| `TC-UC9-15` | API Bảo mật Loyalty | Guest gọi `GET /api/v1/users/me/loyalty` | Trả `401 UNAUTHORIZED` |
| `TC-UC9-16` | UI `LoyaltyPointsTab` & `OrderConfirmationPage` | Render user `GOLD` (1.250 pts) và đơn `+1250` pts | Hiển thị đúng tiến trình `50%`, bảng sổ cái & badge `+1.250 điểm SmartPC` |
| `TC-UC9-31` | FE `calculateLoyaltyPoints` | `-1`, `0`, `49.999`, `50.000`, `26.000.000` | `0`, `0`, `0`, `1`, `520` |
| `TC-UC9-32` | Quy đổi dữ liệu `V18` trên MySQL | (a) User có 1 đơn 26.000.000₫ (`2.600` điểm, `PLATINUM`); (b) User có đơn đã cộng rồi hủy; (c) User chưa có giao dịch | (a) `520` điểm, `GOLD`, 1 dòng `ADJUSTMENT -2.080`, `orders.points_earned = 520`; (b) & (c) vẫn `0` điểm, không thêm dòng `ADJUSTMENT` |
