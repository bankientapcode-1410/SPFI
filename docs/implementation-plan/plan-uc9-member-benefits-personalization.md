# WAVE & COORDINATION PLAN
## Phân hệ: Quyền lợi Thành viên, Ranh giới Xác thực Khách & Cá nhân hóa (UC9 & WBS 7.9)

* **Mã kế hoạch:** `PLAN-UC9-MEMBER-BENEFITS` (`v1.0`)
* **Master DD:** [dd-uc9-member-benefits-personalization.md](../detail-design/dd-uc9-member-benefits-personalization.md) — Feature Index §3 & Shared-File Ownership §3.1 (nguồn chuẩn về `Owned Files` / `Test Target`, plan này không lặp lại)
* **Use-Case & WBS:** `UC9` (`7.9.1` $\rightarrow$ `7.9.4`) & tinh chỉnh ranh giới Auth Guest-First của `UC0` / `UC4`
* **Trạng thái tổng:** `DONE` *(Đã hoàn tất Wave 0 → Wave 3 & Final Wave)*

---

## 1. Sơ đồ Wave

```mermaid
flowchart LR
    W0["Wave 0 (Coordinator)<br/>V15 Migration, 4 ErrorCode,<br/>Entities/Repos, Skeletons & Types"]
    W1["Wave 1<br/>7.9.1 Guest Auth Boundary,<br/>Voucher Gate & Guest Token"]
    W2a["Wave 2a<br/>7.9.2 Loyalty Points & Tiers<br/>(Silver/Gold/Platinum)"]
    W2b["Wave 2b<br/>7.9.3 Bookmarks &<br/>Watch History"]
    W3["Wave 3<br/>7.9.4 Personalized<br/>Recommendations"]
    WF["Final Wave (Coordinator)<br/>AccountProfilePage 4 tabs,<br/>App.tsx user menu & Verify"]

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
| `Wave 0` | Shared Contracts & Schema: `V15__member_benefits_and_personalization.sql`, 4 mã `ErrorCode` (Master §2.3), cập nhật `User.java`, `Order.java`, `UserRepository.java` (`findByIdForUpdate`), `OrderRepository.java`, tạo Entities/Enums/Repos (`loyalty`, `personalization`), skeleton `PersonalizationController.java`, types (`personalization.types.ts`, `auth.types.ts`, `checkout.types.ts`) | `Coordinator` | `V15__member_benefits_and_personalization.sql`, `ErrorCode.java`, `User.java`, `Order.java`, `UserRepository.java`, `OrderRepository.java`, `PersonalizationController.java`, `*.types.ts` | `UC0`, `UC4`, `UC5` | `mvn -q test-compile` & `npm --prefix frontend run build` pass | `DONE` |
| `Wave 1` | `7.9.1` Guest Auth Boundary & Voucher Gate ([dd-uc9-guest-auth-boundary.md](../detail-design/uc9-member-benefits/dd-uc9-guest-auth-boundary.md)) | `Scoped Subagent` | `SecurityConfig.java`, `CurrentUserResolver.java`, `CartController.java`, `CartCompatibilityService.java`, `OrderController.java`, `OrderCheckoutService.java`, `OrderQueryService.java`, `VNPayPaymentService.java`, `useCartStore.ts`, `useAuthStore.ts`, `CartPage.tsx`, `CartOrderSummary.tsx`, `CheckoutPage.tsx`, `CheckoutSummaryCard.tsx`, `OrderConfirmationPage.tsx`, `VNPayReturnPage.tsx`, `orderService.ts` | `Wave 0` | `GuestAuthBoundaryTest`, `OrderCheckoutServiceTest`, `useCartStore.test.ts` (`TC-UC9-01..08`) | `DONE` |
| `Wave 2a` | `7.9.2` Loyalty Points & Tiers ([dd-uc9-loyalty-points.md](../detail-design/uc9-member-benefits/dd-uc9-loyalty-points.md)) — song song với `Wave 2b` | `Scoped Subagent` | `modules/loyalty/**`, `UserProfileDTO.java`, `OrderMapper.java`, `OrderCheckoutService.java`, `VNPayPaymentService.java`, `UnpaidOrderExpirationScheduler.java`, `OrderConfirmationPage.tsx`, `LoyaltyPointsTab.tsx` | `Wave 1` | `MemberTierCalculatorTest`, `LoyaltyServiceTest` (`TC-UC9-09..16`) | `DONE` |
| `Wave 2b` | `7.9.3` Bookmarks & Watch History ([dd-uc9-bookmarks-watch-history.md](../detail-design/uc9-member-benefits/dd-uc9-bookmarks-watch-history.md)) — song song với `Wave 2a` | `Scoped Subagent` | `BookmarkService.java`, `WatchHistoryService.java`, `PersonalizationController.java` (bookmarks & watch), `personalizationService.ts`, `usePersonalizationStore.ts`, `ProductCard.tsx`, `ProductDetailPage.tsx`, `BookmarksTab.tsx`, `WatchHistoryTab.tsx` | `Wave 0`, `UC5` | `BookmarkServiceTest`, `WatchHistoryServiceTest` (`TC-UC9-17..24`) | `DONE` |
| `Wave 3` | `7.9.4` Personalized Recommendations ([dd-uc9-personalized-recommendations.md](../detail-design/uc9-member-benefits/dd-uc9-personalized-recommendations.md)) | `Scoped Subagent` | `RecommendationService.java`, `PersonalizationController.java` (`/recommendations`), `personalizationService.ts`, `PersonalizedRecommendationsStrip.tsx`, `CategoryBrowsePage.tsx`, `ForYouRecommendationsTab.tsx` | `Wave 2a`, `Wave 2b` | `RecommendationServiceTest`, `PersonalizedRecommendationsStrip.test.tsx` (`TC-UC9-25..30`) | `DONE` |
| `Final Wave` | Integration: gắn 4 tab mới (`loyalty`, `bookmarks`, `watch-history`, `for-you`) + hỗ trợ `?tab=` vào `AccountProfilePage.tsx`, hiển thị chip điểm/hạng trong user dropdown của `App.tsx` (tuân thủ `AGENTS.md` §4), kiểm chứng Guest vs Member end-to-end | `Coordinator` | `AccountProfilePage.tsx`, `App.tsx` | `Wave 3` | Toàn bộ `mvn test` + `npm --prefix frontend test` + `npm --prefix frontend run build` pass | `DONE` |

* Trạng thái: `TODO` / `IN_PROGRESS` / `DONE` / `BLOCKED`.
* `Wave 2a` và `Wave 2b` không chạm chung bất kỳ file nào nên chạy song song an toàn.

---

## 3. Rủi ro & Lưu ý Kỹ thuật

1. **Bẫy `UNIQUE(user_id, idempotency_key)` với `NULL` trên MySQL InnoDB:** MySQL cho phép nhiều dòng `(NULL, 'same-key')`. `V15` bắt buộc đổi thành `UNIQUE(idempotency_key)` để đảm bảo chống trùng đơn cho Guest.
2. **Xung đột Seed `V13` / `V14` (`u0000001-0000-0000-0000-000000000001`):** Không sửa file migration cũ (giữ nguyên Flyway checksum). Từ `Wave 1`, `CurrentUserResolver` ngừng fallback sang `DEMO_USER_ID` nên đơn Guest luôn tách biệt với `user_id = NULL`.
3. **Không trừ điểm đổi thưởng ở v1.0:** Chỉ tích điểm (`1 điểm / 50.000₫` từ v1.1), xếp hạng `SILVER` / `GOLD` / `PLATINUM` và lưu sổ cái lịch sử. Nếu mở rộng đổi điểm ở tương lai, tạo Sub-DD mới (`dd-uc9-point-redemption.md`) và bổ sung dòng tham chiếu vào Master DD.
4. **Bảo toàn Zero-401 cho Guest:** Mọi gọi API cần JWT ở FE (`cart` CRUD, `vouchers/preview`, `bookmarks`, `watch-history`, `recommendations`, `loyalty`) phải có guard `if (!isAuthenticated) return` trước khi gửi request.
