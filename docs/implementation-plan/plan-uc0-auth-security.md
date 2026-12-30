# KẾ HOẠCH TRIỂN KHAI (IMPLEMENTATION PLAN)
## Phân hệ: Quản lý Tài khoản, Xác thực & Phân quyền (UC0, UC7 & WBS 7.1)

* **Mã kế hoạch:** `PLAN-UC0-AUTH-SECURITY`
* **Tài liệu Thiết kế Chi tiết (DD):** [docs/detail-design/dd-uc0-auth-security.md](../detail-design/dd-uc0-auth-security.md) (`DD-UC0-AUTH-SECURITY v1.5`) | [Sub-DD 7.1.6 OTP Quên mật khẩu](../detail-design/uc0-auth-security/dd-uc0-forgot-password-otp.md) | [Sub-DD 7.1.8 OTP Đăng ký](../detail-design/uc0-auth-security/dd-uc0-register-otp.md)
* **Use-Case liên quan:** `UC0` (Đăng ký có OTP / Đăng nhập Email & Mật khẩu / JWT / Quên mật khẩu / Khóa 5 lần sai) & `UC7` (Admin Quản lý Tài khoản Người dùng, bảo vệ `ROLE_ADMIN` cho toàn bộ `/api/v1/admin/**`)
* **Khung WBS:** `7.1 Quản lý Tài khoản & Xác thực (UC0, UC7)` (`7.1.1` → `7.1.8`, bổ sung gia cố `7.1.9`)
* **Trạng thái tổng thể:** `DONE` (đã loại bỏ `7.1.3` Social Login Google/Facebook khỏi phạm vi; hoàn tất gia cố `7.1.9` — gỡ vết sót & bắt buộc `JWT_SECRET >= 32` byte)

> [!NOTE]
> **Ghi chú hiệu chỉnh (2026-12-31):** Bản kế hoạch trước đây bị lỗi mã hóa UTF-8, ghi nhầm tên migration `V12` (thực tế là `V14__auth_and_user_management.sql`), và đánh dấu nhầm đăng nhập Google/Facebook (`7.1.3`, `OAuth2SuccessHandler`, `socialLogin`) là `DONE` dù repo và lịch sử git chưa từng có endpoint, service hay nút UI nào. File này đã được viết lại đúng UTF-8 và phản ánh đúng hiện trạng mã nguồn.

---

## 1. Sơ đồ Phụ thuộc Thực thi (Dependency Flowchart)

```mermaid
flowchart LR
    subgraph M1["Milestone 1: Database, ErrorCode & JWT Security Core"]
        T7111["7.1.1.1 [DB]<br>Migration V14: mở rộng users, refresh_tokens, password_reset_tokens"]
        T7112["7.1.1.2 [DOMAIN]<br>Bổ sung ErrorCode AUTH_* & USER_*"]
        T7113["7.1.1.3 [ENTITY/REPO]<br>User, RefreshToken, PasswordResetToken & Repositories"]
        T7141["7.1.4.1 [SECURITY]<br>UserPrincipal, JwtTokenProvider, JwtAuthenticationFilter, UserDetailsServiceImpl"]
        T7142["7.1.4.2 [SECURITY]<br>SecurityConfig (ROLE_ADMIN /api/v1/admin/**, CORS, 401/403 JSON)"]
        T7111 --> T7113
        T7112 --> T7113
        T7113 --> T7141 --> T7142
    end

    subgraph M2["Milestone 2: Backend Auth & User Management APIs"]
        T7121["7.1.2.1 [SERVICE]<br>AuthEmailService & Auth DTOs"]
        T7122["7.1.2.2 [SERVICE]<br>AuthService (Login, Lock 5 lần, Refresh, Logout, OTP Reset)"]
        T7123["7.1.2.3 [API]<br>AuthController (/api/v1/auth/**)"]
        T7151["7.1.5.1 [SERVICE/API]<br>UserAdminService & UserAdminController (/api/v1/admin/users/**)"]
        T7171["7.1.7.1 [SERVICE/API]<br>UserProfileService & UserProfileController (/api/v1/users/me/**)"]
        T718["7.1.8 [OTP]<br>RegistrationService & V17 pending_registrations"]
        T7142 --> T7121 --> T7122 --> T7123
        T7123 --> T718
        T7142 --> T7151
        T7142 --> T7171
    end

    subgraph M3["Milestone 3: Frontend Auth, Profile & Admin Users UI"]
        T7124["7.1.2.4 [FE]<br>auth.types.ts, useAuthStore, apiClient refresh interceptor"]
        T7125["7.1.2.5 [FE]<br>authService & userService"]
        T7126["7.1.2.6 [FE]<br>AuthPage (Login / Register OTP / ForgotPasswordModal)"]
        T7172["7.1.7.2 [FE]<br>AccountProfilePage (/account)"]
        T7152["7.1.5.2 [FE]<br>AdminUserListPage (/admin/users), AdminRouteGuard & Header"]
        T7123 --> T7124 --> T7125 --> T7126
        T718 --> T7126
        T7171 --> T7125 --> T7172
        T7151 --> T7125 --> T7152
    end

    subgraph M4["Milestone 4: Testing & Security Hardening"]
        T7181["7.1.6.1 [TEST]<br>AuthServiceTest, AuthEmailServiceTest, JwtTokenProviderTest, SecurityAuthorizationTest"]
        T7153["7.1.5.3 [TEST]<br>UserAdminServiceTest, UserProfileServiceTest, UpdateProfileRequestTest"]
        T719["7.1.9 [HARDENING v1.5]<br>Bỏ vết sót social login & khóa JWT mặc định fail-fast"]
        T7122 --> T7181
        T7151 --> T7153
        T7171 --> T7153
        T7181 --> T719
        T7153 --> T719
        T7126 --> T719
    end
```

---

## 2. Bảng Phân rã Công việc Chi tiết (Task Breakdown)

| Mã Task | Work Package WBS | Tầng | Mô tả công việc | File / Class tác động | Tham chiếu DD | Depends on | Tiêu chí hoàn thành (DoD) | Trạng thái |
| :--- | :--- | :---: | :--- | :--- | :--- | :--- | :--- | :---: |
| **`7.1.1.1`** | 7.1.1 Database User | `DB` | Migration `V14__auth_and_user_management.sql`: bổ sung cột khóa tạm, tạo bảng `refresh_tokens`, `password_reset_tokens` (giữ `auth_provider ENUM` để tương thích DB) | `V14__auth_and_user_management.sql` | DD §7 | — | Script chuẩn MySQL 8.0, có index & FK hợp lệ | `DONE` |
| **`7.1.1.2`** | 7.1.1 Error Codes | `DOMAIN` | Bổ sung các mã lỗi `AUTH_*` và `USER_*` vào `ErrorCode.java` | `ErrorCode.java` | DD §4.1 | — | Đủ mã lỗi kèm HttpStatus chuẩn (`400/401/403/404/409/423`) | `DONE` |
| **`7.1.1.3`** | 7.1.1 Entity & Repo | `ENTITY/REPO` | Tạo `User`, `UserRole`, `AuthProvider`, `RefreshToken`, `PasswordResetToken` và Repositories | `User.java`, `RefreshToken.java`, `PasswordResetToken.java`, `*Repository.java` | DD §1.2, §7 | `7.1.1.1`, `7.1.1.2` | Map chuẩn Flyway schema, compile sạch | `DONE` |
| **`7.1.3`** | 7.1.3 Social Login (Google/Facebook) | `—` | Đăng nhập qua Google / Facebook (OAuth2) | Không triển khai | DD §1.1.4 | — | Đã loại bỏ khỏi phạm vi (chưa từng có endpoint, service, nút UI hay `OAuth2SuccessHandler` trong lịch sử git) | `DROPPED` |
| **`7.1.4.1`** | 7.1.4 JWT & Filter | `SECURITY` | Xây dựng `UserPrincipal`, `JwtTokenProvider` (jjwt 0.12.6), `UserDetailsServiceImpl`, `JwtAuthenticationFilter` | `com.smartpc.security.*` | DD §1.2, §4.2 | `7.1.1.3` | Parse/verify JWT chính xác, chặn token nếu `is_active = false` | `DONE` |
| **`7.1.4.2`** | 7.1.4 Security Config | `SECURITY` | Cập nhật `SecurityConfig`: Stateless JWT, `BCryptPasswordEncoder`, CORS, `ROLE_ADMIN` cho `/api/v1/admin/**`, trả 401/403 JSON `ApiResponse` | `SecurityConfig.java`, `application.yml`, `application-dev.yml` | DD §1.1, §4.2 | `7.1.4.1` | Bảo vệ toàn bộ `/api/v1/admin/**` (UC5, UC6, UC7) | `DONE` |
| **`7.1.2.1`** | 7.1.2 & 7.1.6 DTO & Mail | `SERVICE` | Tạo Auth Request/Response DTOs & `AuthEmailService` (HTML template MTPC, OTP đồng bộ, cảnh báo khóa `@Async`) | `modules/auth/dto/**`, `AuthEmailService.java` | DD §1.2, §5 | `7.1.1.3` | DTO validate chặt chẽ; gửi OTP lỗi ném `AUTH_OTP_SEND_FAILED` | `DONE` |
| **`7.1.2.2`** | 7.1.2 & 7.1.6 Auth Logic | `SERVICE` | Xây dựng `AuthService`: đăng nhập, khóa 5 lần sai 15 phút (`SELECT ... FOR UPDATE`) + email cảnh báo, Refresh Token Rotation, Logout, Forgot/Reset Password OTP | `AuthService.java` | DD §3.1, §4.2, §5 | `7.1.2.1`, `7.1.4.1` | Đầy đủ luồng Happy Path & Exception 0a, 0b của `sdd.md` | `DONE` |
| **`7.1.2.3`** | 7.1.2 Auth Endpoints | `API` | Xây dựng `AuthController` (`/api/v1/auth/**`: `register`, `register/verify`, `register/resend`, `login`, `refresh`, `logout`, `forgot-password`, `reset-password`, `me`) | `AuthController.java` | DD §5.1 | `7.1.2.2` | Trả chuẩn `ApiResponse`, HTTP status khớp DD | `DONE` |
| **`7.1.5.1`** | 7.1.5 Quản trị User (UC7) | `SERVICE/API` | Xây dựng `UserSpecifications`, `UserAdminService`, `UserAdminController` (`/api/v1/admin/users/**`) | `UserAdminService.java`, `UserAdminController.java`, `UserSpecifications.java` | DD §3.2, §5.1 | `7.1.4.2`, `7.1.2.1` | Khóa/mở khóa thu hồi session, chặn tự khóa & Admin cuối cùng | `DONE` |
| **`7.1.7.1`** | 7.1.7 Hồ sơ & Đơn hàng | `SERVICE/API` | Xây dựng `UserOrderReadRepository`, `UserProfileService`, `UserProfileController` (`/api/v1/users/me/**`) | `UserProfileService.java`, `UserProfileController.java`, `UserOrderReadRepository.java` | DD §1.2, §5.1 | `7.1.4.2`, `7.1.2.1` | Cập nhật hồ sơ (kèm kiểm tra SĐT), đổi mật khẩu, xem lịch sử đơn | `DONE` |
| **`7.1.8`** | 7.1.8 OTP khi Đăng ký | `DB/SERVICE/FE` | Lưu tạm đăng ký ở `V17__pending_registrations.sql`, chỉ tạo `User` sau khi xác thực OTP | `RegistrationService.java`, `RegisterOtpStep.tsx`, `V17` | [Sub-DD 7.1.8](../detail-design/uc0-auth-security/dd-uc0-register-otp.md) | `7.1.2.3`, `7.1.2.6` | `RegistrationServiceTest` & `AuthPage.test.tsx` (`TC-AUTH-14..26`) pass | `DONE` |
| **`7.1.6`** | 7.1.6 OTP Quên mật khẩu | `SERVICE/FE` | Cooldown 60s, báo lỗi gửi email rõ ràng, ẩn OTP mặc định (`EXPOSE_DEV_OTP=false`) | `AuthService.java`, `ForgotPasswordModal.tsx` | [Sub-DD 7.1.6](../detail-design/uc0-auth-security/dd-uc0-forgot-password-otp.md) | `7.1.2.2` | `TC-AUTH-27..31` pass | `DONE` |
| **`7.1.2.4`** | 7.1.4 Frontend Auth State | `FE` | Tạo `auth.types.ts`, Zustand `useAuthStore.ts`, cập nhật `apiClient.ts` interceptor refresh token 401 | `auth.types.ts`, `useAuthStore.ts`, `apiClient.ts` | DD §1.2 | `7.1.2.3` | Đồng bộ state login/logout, lưu token theo `rememberMe` | `DONE` |
| **`7.1.2.5`** | 7.1.2 Frontend Services | `FE` | Tạo `authService.ts` & `userService.ts` gọi Backend API kèm Demo Local Fallback khi offline | `authService.ts`, `userService.ts` | DD §1.2 | `7.1.2.4` | Hoạt động đúng với Backend và chế độ demo offline | `DONE` |
| **`7.1.2.6`** | 7.1.2 Screen 0 UI | `FE` | Xây dựng `AuthPage.tsx` (Split-screen: Đăng nhập, Đăng ký OTP, Ghi nhớ 30 ngày, Quên mật khẩu) & `ForgotPasswordModal.tsx` | `AuthPage.tsx`, `ForgotPasswordModal.tsx` | DD §6 | `7.1.2.5` | Không còn nút Social; validation inline khi `onBlur` | `DONE` |
| **`7.1.7.2`** | 7.1.7 Account UI | `FE` | Xây dựng `AccountProfilePage.tsx` (`/account`: Hồ sơ, Đổi mật khẩu, Lịch sử đơn hàng) | `AccountProfilePage.tsx` | DD §1.2, §6 | `7.1.2.5` | Kiểm tra SĐT (`TC-AUTH-34`), sửa hồ sơ, đổi mật khẩu | `DONE` |
| **`7.1.5.2`** | 7.1.5 Admin Users UI & Header | `FE` | Xây dựng `AdminUserListPage.tsx`, `UserFilterBar.tsx`, `UserTable.tsx`, `UserStatusBadge.tsx`, `UserDetailModal.tsx`, `AdminRouteGuard.tsx` & tích hợp `App.tsx` | `features/admin/users/**`, `AdminRouteGuard.tsx`, `App.tsx` | DD §6, `AGENTS.md §4` | `7.1.2.5` | Bảo vệ `/admin/*` theo Role, link UC7 trên Admin Bar | `DONE` |
| **`7.1.6.1`** | 7.1.6 Kiểm thử Auth & JWT | `TEST` | Unit/Security tests `AuthServiceTest`, `AuthEmailServiceTest`, `JwtTokenProviderTest`, `SecurityAuthorizationTest` | `backend/src/test/java/com/smartpc/modules/auth/*` | DD §8 | `7.1.2.2`, `7.1.4.1` | Pass toàn bộ `TC-AUTH-*` hiện có | `DONE` |
| **`7.1.5.3`** | 7.1.5 & 7.1.7 Kiểm thử User | `TEST` | Unit tests `UserAdminServiceTest`, `UserProfileServiceTest`, `UpdateProfileRequestTest` | `backend/src/test/java/com/smartpc/modules/user/*` | DD §8 | `7.1.5.1`, `7.1.7.1` | Pass `TC-AUTH-09`, `10`, `35` | `DONE` |
| **`7.1.9`** | Hardening `v1.5` (Social cleanup, JWT fail-fast & Compose split) | `SECURITY/DOCS` | Gỡ `/api/v1/auth/social` (`SecurityConfig`, `apiClient.ts`), gỡ `AUTH_OAUTH2_FAILED`, xóa 3 user OAuth demo (`seed-demo-users.sql`), bỏ khóa JWT mặc định và bắt buộc `>= 32` byte ở mọi profile, cập nhật `.env.example`, 3 unit test (`AuthServiceTest`, `JwtTokenProviderTest`, `RegistrationServiceTest`), 7 `@WebMvcTest` (`SecurityAuthorizationTest`, `DashboardControllerTest`, `GuestAuthBoundaryTest`, `OrderAdminControllerTest`, `PaymentControllerIpnTest`, `PaymentRefundAdminControllerTest`, `SavedBuildControllerTest`), 4 `@SpringBootTest` `*IT` (`CheckoutConcurrencyIT`, `OrderCancelConcurrencyIT`, `DashboardAnalyticsIT`, `ProductKeywordSearchIT`), phối hợp tách Docker Compose / `application-prod.yml` / `scripts/dev.ps1` theo [DD-LOCAL-DEV-AUTOMATION Mục 5.6](../detail-design/dd-local-dev-automation.md) | `SecurityConfig.java`, `JwtTokenProvider.java`, `ErrorCode.java`, `application*.yml`, `docker-compose*.yml`, `scripts/dev.ps1`, `apiClient.ts`, `seed-demo-users.sql`, `.env.example`, 14 test files, tài liệu | DD §1.1.4, §4.3, §8 | `7.1.6.1`, `7.1.5.3` | `TC-AUTH-39..41`, `DEV-TC-21..25` và toàn bộ suite BE/FE pass | `DONE` |

---

## 3. Thứ tự Thực thi & Mốc Bàn giao (Milestones)

* **M1 — Nền tảng Database & Security Core (`7.1.1.1` → `7.1.4.2`):** Migration `V14`, Entity/Repository, `JwtTokenProvider`, `JwtAuthenticationFilter` và bảo vệ `/api/v1/admin/**` (`ROLE_ADMIN`).
* **M2 — Auth & User Management REST APIs (`7.1.2.1` → `7.1.8`):** Endpoint `/api/v1/auth/**` (gồm OTP đăng ký & OTP quên mật khẩu), `/api/v1/users/me/**`, `/api/v1/admin/users/**`.
* **M3 — Frontend Auth, Account & Admin User Portal (`7.1.2.4` → `7.1.5.2`):** Screen 0 Đăng nhập / Đăng ký OTP, Quên mật khẩu OTP, Hồ sơ & Lịch sử đơn, Quản lý tài khoản (`/admin/users`).
* **M4 — Automated Tests & Security Hardening (`7.1.6.1` → `7.1.9`):** Kiểm thử toàn bộ BE/FE, loại bỏ vết sót Social Login (`7.1.3` = `DROPPED`), loại bỏ khóa JWT mặc định (`fail-fast >= 32` byte).
