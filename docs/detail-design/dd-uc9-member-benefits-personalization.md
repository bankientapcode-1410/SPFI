# TÀI LIỆU THIẾT KẾ CHI TIẾT (MASTER DETAILED DESIGN)
## Phân hệ: Quyền lợi Thành viên, Ranh giới Xác thực Khách & Cá nhân hóa (UC9 & WBS 7.9)

* **Mã tài liệu:** `DD-UC9-MEMBER-BENEFITS`
* **Phiên bản:** `v1.1` *(2026-12-25: đổi tỷ lệ tích điểm sang `1 điểm / 50.000₫`, xem [Sub-DD 7.9.2](uc9-member-benefits/dd-uc9-loyalty-points.md))*; `v1.0` *(Thiết kế ranh giới Auth Guest-First cho `UC0`/`UC4`, Tích điểm thành viên `SILVER`/`GOLD`/`PLATINUM`, Bookmark, Lịch sử xem & Gợi ý cá nhân hóa)*
* **Kiến trúc áp dụng:** Master DD + Sub-DD (Hub-and-Spoke theo `AGENTS.md` §1 & §2.2)
* **Package Backend:** `com.smartpc.modules.loyalty`, `com.smartpc.modules.personalization` (kèm cập nhật ranh giới xác thực tại `com.smartpc.config.SecurityConfig`, `com.smartpc.modules.{cart,order,payment,auth,user}`)
* **Thư mục Frontend:** `frontend/src/features/personalization`, `frontend/src/stores/usePersonalizationStore.ts`, `frontend/src/services/personalizationService.ts` (kèm cập nhật tại `cart`, `checkout`, `auth`, `product-catalog`, `App.tsx`)
* **Use-Case liên quan:** `UC9` (Điểm thưởng, Bookmark, Lịch sử xem & Gợi ý cá nhân hóa); tinh chỉnh ranh giới xác thực của `UC0` (Auth) và `UC4` (Cart & Checkout Guest-First).
* **Liên kết WBS (`sdd.md` §7):** `7.9 Quyền lợi Thành viên & Cá nhân hóa (UC9)` (`7.9.1` $\rightarrow$ `7.9.4`).
* **Tuân thủ Quy chuẩn Giao diện:** Giữ nguyên **Bright Global Header 3 tầng** theo `AGENTS.md` §4 (không thêm `(AI)`/`PRO` vào `PC Builder`, không gắn mã `UCx`/`WBS` lên UI) và bộ **Sort 4 tùy chọn** chuẩn theo `AGENTS.md` §6.

---

## 1. Tổng quan Phân hệ & Kiến trúc Tổng thể

Nguyên tắc sản phẩm cốt lõi của SmartPC: **Xác thực (`Auth`) chỉ bắt buộc cho Quyền lợi Thành viên**, tuyệt đối không chặn luồng mua sắm tự do của khách vãng lai (`Guest`).
* **Khách vãng lai (Không cần đăng nhập):** Duyệt danh mục (`UC1a`), Tìm kiếm ngữ nghĩa & AI Chat (`UC1`), PC Builder & kiểm tra tương thích (`UC2`), quản lý giỏ hàng qua `localStorage`, kiểm tra tương thích giỏ hàng stateless, đặt hàng COD / VNPAY Sandbox (`UC4` Guest Checkout) và tra cứu/hủy đơn bằng `guest_access_token`.
* **Thành viên đã đăng nhập (`ROLE_USER` / `ROLE_ADMIN`):** (1) Áp dụng mã giảm giá (**Voucher**), (2) Tích lũy **Điểm thưởng SmartPC** & thăng hạng (**Silver / Gold / Platinum**), (3) Lưu **Lịch sử mua hàng** gắn tài khoản, (4) **Bookmark** sản phẩm yêu thích, (5) Lưu **Lịch sử sản phẩm đã xem**, (6) Nhận **Gợi ý cá nhân hóa ("Gợi ý cho bạn")** dựa trên hành vi mua + lưu + xem; cùng quyền truy cập `/admin/**` cho `ROLE_ADMIN`.

```mermaid
flowchart LR
    Guest(["Khách vãng lai<br/>(Chưa đăng nhập)"])
    Member(["Thành viên<br/>(JWT hợp lệ)"])

    subgraph PublicFlow ["Luồng Mua sắm Tự do (Public / Stateless)"]
        Catalog["Storefront & Chi tiết SP<br/>(UC1a / UC1 / UC2)"]
        GuestCart["Giỏ hàng localStorage<br/>+ POST /cart/evaluate (items)"]
        GuestCheckout["Guest Checkout<br/>(user_id=NULL, 0 điểm,<br/>guest_access_token)"]
    end

    subgraph MemberFlow ["Quyền lợi Thành viên (Authenticated Only)"]
        DbCart["Giỏ hàng DB + Voucher Gate<br/>(POST /vouchers/preview)"]
        Loyalty["Loyalty Points & Tiers<br/>(1 điểm / 50.000₫)"]
        Personal["Bookmarks & Watch History<br/>(Tối đa 100 SP đã xem)"]
        Reco["Gợi ý Cá nhân hóa<br/>(Weighted + Hardware Affinity)"]
    end

    Guest --> Catalog --> GuestCart --> GuestCheckout
    Member --> Catalog --> DbCart --> Loyalty
    Member --> Personal --> Reco
    Loyalty -.->|"Đơn đã mua (3.0x)"| Reco
    DbCart --> MySQL[("MySQL 8.0 InnoDB")]
    GuestCheckout --> MySQL
    Loyalty & Personal & Reco --> MySQL
```

### 1.1. Cấu trúc Package & Thư mục Phân hệ (`UC9`)

```text
backend/src/main/java/com/smartpc/modules/
├── loyalty/
│   ├── controller/LoyaltyController.java           # GET /api/v1/users/me/loyalty/**
│   ├── entity/LoyaltyPointTransaction.java
│   ├── model/{MemberTier.java,LoyaltyTxType.java}
│   ├── repository/LoyaltyPointTransactionRepository.java
│   ├── service/{LoyaltyService.java,MemberTierCalculator.java}
│   └── dto/response/{LoyaltySummaryDTO.java,LoyaltyTransactionDTO.java}
└── personalization/
    ├── controller/PersonalizationController.java   # /api/v1/users/me/{bookmarks,watch-history,recommendations}
    ├── entity/{UserBookmark.java,UserWatchHistory.java}
    ├── model/RecommendationReasonSource.java
    ├── repository/{UserBookmarkRepository.java,UserWatchHistoryRepository.java}
    ├── service/{BookmarkService.java,WatchHistoryService.java,RecommendationService.java}
    └── dto/response/{BookmarkedProductDTO.java,WatchHistoryItemDTO.java,RecommendedProductDTO.java,RecommendationsResponseDTO.java}

frontend/src/
├── features/personalization/
│   ├── types/personalization.types.ts
│   └── components/{LoyaltyPointsTab.tsx,BookmarksTab.tsx,WatchHistoryTab.tsx,ForYouRecommendationsTab.tsx,PersonalizedRecommendationsStrip.tsx}
├── stores/usePersonalizationStore.ts
└── services/personalizationService.ts
```

### 1.2. Mục tiêu Kỹ thuật & Phi chức năng (SLAs)
* **Zero 401 Console Spam cho Guest:** Khi chưa đăng nhập, Frontend không gọi API bảo vệ (`/api/v1/cart` GET/CRUD, `/vouchers/preview`, `/bookmarks`, `/watch-history`, `/recommendations`, `/loyalty`).
* **Idempotent Loyalty Ledger:** Mỗi đơn hàng tối đa 1 bản ghi `EARN_ORDER` và 1 bản ghi `REVERSAL_CANCEL` nhờ khóa bi quan trên `users` (`FOR UPDATE`) + `UNIQUE (order_id, tx_type)`.
* **Độ trễ Gợi ý & Cá nhân hóa:** Chấm điểm hoàn toàn trong bộ nhớ Java từ tập tín hiệu đã giới hạn (50 mua + 50 lưu + 50 xem), mục tiêu **P99 $< 50\text{ms}$**.
* **Không dùng điểm đổi thưởng ở v1.0:** Hệ thống tích điểm & thăng hạng (`SILVER` / `GOLD` / `PLATINUM`) + sổ cái lịch sử; **không** có luồng trừ điểm thanh toán.

---

## 2. Shared Contracts (Hợp đồng Dùng chung Toàn Phân hệ)

### 2.1. Ma trận Ranh giới Xác thực (Guest vs Authenticated)

| Nhóm API / Chức năng | Khách vãng lai (`Guest`) | Thành viên (`Authenticated`) | Ghi chú bảo mật |
| :--- | :---: | :---: | :--- |
| `GET /products/**`, `/categories/**`, `/pc-builder/**`, `/ai/**` | Cho phép (`permitAll`) | Cho phép | Không đổi hành vi cũ |
| `POST /api/v1/cart/evaluate` | Cho phép (truyền `items`) | Cho phép (DB hoặc `items`) | Stateless khi `userId == null` |
| `GET/POST/PATCH/DELETE /api/v1/cart/**` (CRUD giỏ DB) | **Chặn `401`** (dùng `localStorage`) | Cho phép | Gộp giỏ qua `/items/merge` khi login |
| `POST /api/v1/vouchers/preview` | **Chặn `401`** (`AUTH_REQUIRED_FOR_VOUCHER`) | Cho phép | UI hiện thẻ mời đăng nhập |
| `POST /api/v1/orders/checkout` | Cho phép (`user_id=NULL`, cấm voucher) | Cho phép (tích điểm + voucher) | Guest nhận `guest_access_token` |
| `GET /orders/{id}`, `POST /orders/{id}/cancel-unpaid`, `POST /payments/vnpay/retry/{id}` | Cho phép kèm `X-Guest-Order-Token` | Cho phép (chủ đơn / Admin) | So khớp `MessageDigest.isEqual` |
| `GET /payments/vnpay/{ipn,return}` | Cho phép (HMAC-SHA512) | Cho phép (HMAC-SHA512) | IPN & Return không cần JWT |
| `GET /api/v1/orders/my`, `/api/v1/users/me/**` (Hồ sơ, Loyalty, Bookmarks, Watch History, Recommendations) | **Chặn `401`** | Cho phép | Dữ liệu riêng tư theo `user_id` |

### 2.2. Flyway Migration Dùng chung (`V15__member_benefits_and_personalization.sql`)

```sql
-- 1. Mở rộng users cho điểm thưởng & hạng thành viên
ALTER TABLE users
    ADD COLUMN loyalty_points BIGINT NOT NULL DEFAULT 0 AFTER failed_login_attempts,
    ADD COLUMN lifetime_spent_vnd BIGINT NOT NULL DEFAULT 0 AFTER loyalty_points,
    ADD COLUMN member_tier ENUM('SILVER', 'GOLD', 'PLATINUM') NOT NULL DEFAULT 'SILVER' AFTER lifetime_spent_vnd;

-- 2. Hỗ trợ Guest Checkout & khóa chống trùng lặp an toàn với NULL
-- (Tách 2 lệnh ALTER TABLE để tránh lỗi MySQL 8.0 Error 1826 khi tái sử dụng tên fk_orders_user)
ALTER TABLE orders
    DROP FOREIGN KEY fk_orders_user,
    DROP INDEX uq_orders_user_idempotency;

ALTER TABLE orders
    MODIFY COLUMN user_id VARCHAR(36) NULL,
    ADD COLUMN guest_access_token_hash VARCHAR(64) NULL AFTER idempotency_key,
    ADD COLUMN points_earned BIGINT NOT NULL DEFAULT 0 AFTER guest_access_token_hash,
    ADD COLUMN points_awarded_at TIMESTAMP NULL AFTER points_earned,
    ADD CONSTRAINT fk_orders_user FOREIGN KEY (user_id) REFERENCES users (user_id) ON DELETE SET NULL,
    ADD CONSTRAINT uq_orders_idempotency_key UNIQUE (idempotency_key);

-- 3. Sổ cái lịch sử điểm thưởng (idempotent theo order_id + tx_type)
CREATE TABLE loyalty_point_transactions (
    tx_id VARCHAR(36) PRIMARY KEY DEFAULT (UUID()),
    user_id VARCHAR(36) NOT NULL,
    order_id VARCHAR(36) NULL,
    tx_type ENUM('EARN_ORDER', 'REVERSAL_CANCEL', 'ADJUSTMENT') NOT NULL,
    points_delta BIGINT NOT NULL,
    balance_after BIGINT NOT NULL,
    order_amount_vnd BIGINT NOT NULL DEFAULT 0,
    description VARCHAR(255) NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_loyalty_tx_user FOREIGN KEY (user_id) REFERENCES users (user_id) ON DELETE CASCADE,
    CONSTRAINT fk_loyalty_tx_order FOREIGN KEY (order_id) REFERENCES orders (order_id) ON DELETE SET NULL,
    CONSTRAINT uq_loyalty_tx_order_type UNIQUE (order_id, tx_type)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX idx_loyalty_tx_user_created ON loyalty_point_transactions (user_id, created_at DESC);

-- 4. Sản phẩm đã lưu (Bookmarks) & Lịch sử xem (Watch History)
CREATE TABLE user_bookmarks (
    bookmark_id VARCHAR(36) PRIMARY KEY DEFAULT (UUID()),
    user_id VARCHAR(36) NOT NULL,
    product_id VARCHAR(36) NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_user_bookmarks_pair UNIQUE (user_id, product_id),
    CONSTRAINT fk_user_bookmarks_user FOREIGN KEY (user_id) REFERENCES users (user_id) ON DELETE CASCADE,
    CONSTRAINT fk_user_bookmarks_product FOREIGN KEY (product_id) REFERENCES products (product_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX idx_user_bookmarks_user_created ON user_bookmarks (user_id, created_at DESC);

CREATE TABLE user_watch_history (
    watch_id VARCHAR(36) PRIMARY KEY DEFAULT (UUID()),
    user_id VARCHAR(36) NOT NULL,
    product_id VARCHAR(36) NOT NULL,
    view_count INT NOT NULL DEFAULT 1,
    last_viewed_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_user_watch_pair UNIQUE (user_id, product_id),
    CONSTRAINT fk_user_watch_user FOREIGN KEY (user_id) REFERENCES users (user_id) ON DELETE CASCADE,
    CONSTRAINT fk_user_watch_product FOREIGN KEY (product_id) REFERENCES products (product_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX idx_user_watch_user_last_viewed ON user_watch_history (user_id, last_viewed_at DESC);
```

> *Lưu ý seed `V13` / `V14`:* Hai migration cũ dùng `INSERT IGNORE` cùng `user_id = 'u0000001-0000-0000-0000-000000000001'` (`demo.customer@smartpc.vn` ở `V13` và `admin@smartpc.vn` ở `V14`). Từ `UC9` trở đi **ngừng fallback sang Demo User** (`CurrentUserResolver.resolveOptionalUserId()` trả `Optional.empty()` cho khách); không sửa lại checksum của `V13`/`V14`.

### 2.3. Hợp đồng `ErrorCode` Bổ sung (`com.smartpc.common.exception.ErrorCode`)

| Mã lỗi (`ErrorCode`) | HTTP | Thông điệp mặc định | Nơi kích hoạt |
| :--- | :---: | :--- | :--- |
| `AUTH_REQUIRED_FOR_VOUCHER` | `401` | `"Vui lòng đăng nhập để áp dụng mã giảm giá (Voucher)"` | `OrderCheckoutService`, `SecurityConfig` (`7.9.1`) |
| `GUEST_ORDER_TOKEN_INVALID` | `403` | `"Mã truy cập đơn hàng khách không hợp lệ hoặc bị thiếu"` | `OrderQueryService`, `OrderCheckoutService`, `VNPayPaymentService` (`7.9.1`) |
| `BOOKMARK_PRODUCT_UNAVAILABLE` | `404` | `"Sản phẩm không tồn tại hoặc đã ngừng kinh doanh, không thể lưu"` | `BookmarkService` (`7.9.3`) |
| `LOYALTY_REVERSAL_INVALID` | `409` | `"Không thể hoàn điểm thưởng cho đơn hàng ở trạng thái hiện tại"` | `LoyaltyService` (`7.9.2`) |

### 2.4. Hợp đồng Enum & DTO Mở rộng (`snake_case`, bọc trong `ApiResponse<T>`)
* **`MemberTier`:** `SILVER` (`0–499` điểm) | `GOLD` (`500–1.999` điểm) | `PLATINUM` (`>= 2.000` điểm); tỷ lệ `1 điểm / 50.000₫`.
* **`LoyaltyTxType`:** `EARN_ORDER` | `REVERSAL_CANCEL` | `ADJUSTMENT`.
* **`RecommendationReasonSource`:** `PURCHASED` | `BOOKMARKED` | `WATCHED` | `COMPATIBLE_UPGRADE`.
* **`UserProfileDTO` bổ sung:** `loyalty_points: long`, `lifetime_spent_vnd: long`, `member_tier: MemberTier`.
* **`OrderResponseDTO` bổ sung:** `points_earned: long`, `guest_access_token: string | null` *(chỉ trả 1 lần duy nhất ở response tạo đơn Guest `201 Created`)*.

### 2.5. Tổng hợp REST API Toàn Phân hệ (`UC9`)

| Method | Endpoint | Phân quyền | Sub-DD | Mục đích chính |
| :--- | :--- | :--- | :---: | :--- |
| `POST` | `/api/v1/cart/evaluate` | Public / User | `7.9.1` | Hỗ trợ stateless `items` cho Guest |
| `POST` | `/api/v1/orders/checkout` | Public / User | `7.9.1` | Cho phép Guest checkout (cấm voucher, trả `guest_access_token`) |
| `GET` | `/api/v1/orders/{orderId}` | Owner / Guest Token | `7.9.1` | Tra cứu đơn qua JWT hoặc `X-Guest-Order-Token` |
| `POST` | `/api/v1/orders/{orderId}/cancel-unpaid` | Owner / Guest Token | `7.9.1` | Hủy đơn VNPAY chưa thanh toán |
| `POST` | `/api/v1/payments/vnpay/retry/{orderId}` | Owner / Guest Token | `7.9.1` | Thanh toán lại đơn VNPAY chưa thanh toán |
| `GET` | `/api/v1/users/me/loyalty` | Authenticated | `7.9.2` | Tổng quan điểm, hạng, tiến trình lên hạng |
| `GET` | `/api/v1/users/me/loyalty/transactions` | Authenticated | `7.9.2` | Lịch sử giao dịch điểm phân trang |
| `GET` | `/api/v1/users/me/bookmarks/ids` | Authenticated | `7.9.3` | Danh sách `product_id` đã lưu (hydrate icon tim/bookmark) |
| `GET/POST/DELETE` | `/api/v1/users/me/bookmarks[/{productId}]` | Authenticated | `7.9.3` | Danh sách phân trang, lưu & bỏ lưu sản phẩm |
| `GET/POST/DELETE` | `/api/v1/users/me/watch-history[/{productId}]` | Authenticated | `7.9.3` | Ghi nhận lượt xem, xem lịch sử, xóa 1 hoặc toàn bộ |
| `GET` | `/api/v1/users/me/recommendations` | Authenticated | `7.9.4` | Gợi ý cá nhân hóa kèm lý do (`limit` 1..20, mặc định 8) |

---

## 3. Bảng Điều phối Chức năng (Feature Index & Refer Table)

> Mỗi Scoped Subagent chỉ đọc **Sub-DD** được giao + Mục **2. Shared Contracts** ở trên và tuân thủ `Shared-File Write Lock` tại [plan-uc9-member-benefits-personalization.md](../implementation-plan/plan-uc9-member-benefits-personalization.md).

| WBS | Chức năng | Sub-DD | Owned Files (Phạm vi code chính) | Depends on | Test Targets |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `7.9.1` | Ranh giới Auth Guest-First, Voucher Gate & Guest Order Token | [dd-uc9-guest-auth-boundary.md](uc9-member-benefits/dd-uc9-guest-auth-boundary.md) | `SecurityConfig.java`, `CurrentUserResolver.java`, `CartController.java`, `CartCompatibilityService.java`, `OrderController.java`, `OrderCheckoutService.java`, `OrderQueryService.java`, `VNPayPaymentService.java`, `useCartStore.ts`, `useAuthStore.ts`, `CartPage.tsx`, `CartOrderSummary.tsx`, `CheckoutPage.tsx`, `CheckoutSummaryCard.tsx`, `OrderConfirmationPage.tsx`, `VNPayReturnPage.tsx`, `orderService.ts` | `Wave 0`, `UC0`, `UC4` | `GuestAuthBoundaryTest`, `OrderCheckoutServiceTest`, `useCartStore.test.ts` (`TC-UC9-01..08`) |
| `7.9.2` | Hệ thống Điểm thưởng & Hạng Thành viên (Silver/Gold/Platinum) | [dd-uc9-loyalty-points.md](uc9-member-benefits/dd-uc9-loyalty-points.md) | `modules/loyalty/**`, `UserProfileDTO.java`, `OrderMapper.java`, `OrderCheckoutService.java` (hook cộng điểm), `VNPayPaymentService.java` (hook cộng điểm khi PAID), `UnpaidOrderExpirationScheduler.java`, `OrderConfirmationPage.tsx`, `LoyaltyPointsTab.tsx`, `V18__loyalty_rate_50k.sql`, `loyaltyPoints.ts`, `CheckoutSummaryCard.tsx` (điểm dự kiến) | `7.9.1` | `MemberTierCalculatorTest`, `LoyaltyServiceTest`, `loyaltyPoints.test.ts` (`TC-UC9-09..16`, `31..32`) |
| `7.9.3` | Bookmark Sản phẩm & Lịch sử Xem | [dd-uc9-bookmarks-watch-history.md](uc9-member-benefits/dd-uc9-bookmarks-watch-history.md) | `BookmarkService.java`, `WatchHistoryService.java`, `PersonalizationController.java` (bookmarks & watch), `personalizationService.ts`, `usePersonalizationStore.ts`, `ProductCard.tsx`, `ProductDetailPage.tsx`, `BookmarksTab.tsx`, `WatchHistoryTab.tsx` | `Wave 0`, `UC5` | `BookmarkServiceTest`, `WatchHistoryServiceTest` (`TC-UC9-17..24`) |
| `7.9.4` | Gợi ý Sản phẩm Cá nhân hóa ("Gợi ý cho bạn") | [dd-uc9-personalized-recommendations.md](uc9-member-benefits/dd-uc9-personalized-recommendations.md) | `RecommendationService.java`, `PersonalizationController.java` (`/recommendations`), `personalizationService.ts`, `PersonalizedRecommendationsStrip.tsx`, `CategoryBrowsePage.tsx`, `ForYouRecommendationsTab.tsx` | `7.9.2`, `7.9.3` | `RecommendationServiceTest`, `PersonalizedRecommendationsStrip.test.tsx` (`TC-UC9-25..30`) |

### 3.1. Phân quyền Ghi File Dùng chung (Shared-File Ownership)

| File dùng chung | Người tạo (Wave) | Sub-DD mở rộng theo thứ tự | Ghi chú |
| :--- | :--- | :--- | :--- |
| `V15__member_benefits_and_personalization.sql`, `ErrorCode.java` | Coordinator (`Wave 0`) | — | Chốt DDL & 4 mã lỗi 1 lần duy nhất |
| `V18__loyalty_rate_50k.sql` | `7.9.2` (v1.1) | — | Quy đổi điểm đã cộng theo tỷ lệ mới; merge trước `V19` của UC7 |
| `User.java`, `Order.java`, `UserRepository.java` (`findByIdForUpdate`), `OrderRepository.java`, Entities/Repos `loyalty` & `personalization`, `personalization.types.ts`, `auth.types.ts`, `checkout.types.ts` | Coordinator (`Wave 0`) | — | Chuẩn bị contract chung trước khi chạy Wave 1–3 |
| `OrderCheckoutService.java`, `VNPayPaymentService.java`, `OrderConfirmationPage.tsx` | `7.9.1` (`Wave 1`) | `7.9.2` (`Wave 2a`) | Tuần tự hóa, không chạy song song |
| `PersonalizationController.java`, `personalizationService.ts` | Coordinator (`Wave 0`: skeleton) | `7.9.3` (`Wave 2b`) $\rightarrow$ `7.9.4` (`Wave 3`) | Append-only theo Wave |
| `AccountProfilePage.tsx`, `App.tsx` | Coordinator (`Final Wave`) | — | Gắn 4 tab mới & chip hạng/điểm trong user menu (giữ nguyên `AGENTS.md` §4) |
