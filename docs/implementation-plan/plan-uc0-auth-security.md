# Káº¾ HOáº CH TRIá»‚N KHAI (IMPLEMENTATION PLAN)
## PhÃ¢n há»‡: Quáº£n lÃ½ TÃ i khoáº£n, XÃ¡c thá»±c & PhÃ¢n quyá»n (UC0, UC7 & WBS 7.1)

* **MÃ£ káº¿ hoáº¡ch:** `PLAN-UC0-AUTH-SECURITY`
* **TÃ i liá»‡u Thiáº¿t káº¿ Chi tiáº¿t (DD):** [docs/detail-design/dd-uc0-auth-security.md](../detail-design/dd-uc0-auth-security.md) (`DD-UC0-AUTH-SECURITY v1.0`)
* **Use-Case liÃªn quan:** `UC0` (ÄÄƒng kÃ½ / ÄÄƒng nháº­p / OAuth2 / JWT / QuÃªn máº­t kháº©u / KhÃ³a 5 láº§n sai) & `UC7` (Admin Quáº£n lÃ½ TÃ i khoáº£n NgÆ°á»i dÃ¹ng, báº£o vá»‡ `ROLE_ADMIN` cho toÃ n bá»™ `/api/v1/admin/**`)
* **Khung WBS:** `7.1 Quáº£n lÃ½ TÃ i khoáº£n & XÃ¡c thá»±c (UC0, UC7)` (`7.1.1` $\rightarrow$ `7.1.7`)
* **Tráº¡ng thÃ¡i tá»•ng thá»ƒ:** `DONE` (ÄÃ£ hoÃ n thÃ nh 100% cÃ¡c tÃ¡c vá»¥ WBS 7.1.1 $\rightarrow$ 7.1.7)

---

## 1. SÆ¡ Ä‘á»“ Phá»¥ thuá»™c Thá»±c thi (Dependency Flowchart)

```mermaid
flowchart LR
    subgraph M1["Milestone 1: Database, ErrorCode & JWT Security Core"]
        T7111["7.1.1.1 [DB]<br>Migration V12: Má»Ÿ rá»™ng users, refresh_tokens, password_reset_tokens & Seed"]
        T7112["7.1.1.2 [DOMAIN]<br>Bá»• sung ErrorCode AUTH_* & USER_*"]
        T7113["7.1.1.3 [ENTITY/REPO]<br>User, RefreshToken, PasswordResetToken & Repositories"]
        T7141["7.1.4.1 [SECURITY]<br>UserPrincipal, JwtTokenProvider, JwtAuthenticationFilter, UserDetailsServiceImpl"]
        T7142["7.1.4.2 [SECURITY]<br>SecurityConfig (ROLE_ADMIN /api/v1/admin/**, CORS, 401/403 JSON)"]
        T7111 --> T7113
        T7112 --> T7113
        T7113 --> T7141 --> T7142
    end

    subgraph M2["Milestone 2: Backend Auth & User Management APIs"]
        T7121["7.1.2.1 [SERVICE]<br>AuthEmailService & Auth DTOs"]
        T7122["7.1.2.2 [SERVICE]<br>AuthService (Register, Login, Lock 5 láº§n, Social, Refresh, OTP Reset)"]
        T7123["7.1.2.3 [API]<br>AuthController (/api/v1/auth/**)"]
        T7151["7.1.5.1 [SERVICE/API]<br>UserAdminService & UserAdminController (/api/v1/admin/users/**)"]
        T7171["7.1.7.1 [SERVICE/API]<br>UserProfileService & UserProfileController (/api/v1/users/me/**)"]
        T7142 --> T7121 --> T7122 --> T7123
        T7142 --> T7151
        T7142 --> T7171
    end

    subgraph M3["Milestone 3: Frontend Auth, Profile & Admin Users UI"]
        T7124["7.1.2.4 [FE]<br>auth.types.ts, useAuthStore, apiClient refresh interceptor"]
        T7125["7.1.2.5 [FE]<br>authService & userService (kÃ¨m Demo Local Fallback)"]
        T7126["7.1.2.6 [FE]<br>AuthPage (Screen 0: Login/Register/Social/ForgotPasswordModal)"]
        T7172["7.1.7.2 [FE]<br>AccountProfilePage (/account: Há»“ sÆ¡, Äá»•i máº­t kháº©u, Lá»‹ch sá»­ Ä‘Æ¡n)"]
        T7152["7.1.5.2 [FE]<br>AdminUserListPage (/admin/users), AdminRouteGuard & Bright Header update"]
        T7123 --> T7124 --> T7125 --> T7126
        T7171 --> T7125 --> T7172
        T7151 --> T7125 --> T7152
    end

    subgraph M4["Milestone 4: Automated Testing & Build Verification"]
        T7181["7.1.6.1 [TEST]<br>AuthServiceTest & JwtTokenProviderTest (TC-AUTH-01..08, 11)"]
        T7182["7.1.5.3 [TEST]<br>UserAdminServiceTest & UserProfileServiceTest (TC-AUTH-09..10)"]
        T7183["7.1.7.3 [VERIFY]<br>Maven full test suite & Frontend npm run build"]
        T7122 --> T7181
        T7151 --> T7182
        T7171 --> T7182
        T7181 --> T7183
        T7182 --> T7183
        T7152 --> T7183
    end
```

---

## 2. Báº£ng PhÃ¢n rÃ£ CÃ´ng viá»‡c Chi tiáº¿t (Task Breakdown)

| MÃ£ Task | Work Package WBS | Táº§ng | MÃ´ táº£ cÃ´ng viá»‡c | File / Class tÃ¡c Ä‘á»™ng | Tham chiáº¿u DD | Depends on | TiÃªu chÃ­ hoÃ n thÃ nh (DoD) | Tráº¡ng thÃ¡i |
| :--- | :--- | :---: | :--- | :--- | :--- | :--- | :--- | :---: |
| **`7.1.1.1`** | 7.1.1 Database User | `DB` | Táº¡o Flyway migration `V12__auth_and_user_management.sql`: bá»• sung cá»™t khÃ³a táº¡m, OAuth2, táº¡o báº£ng `refresh_tokens`, `password_reset_tokens` vÃ  seed tÃ i khoáº£n Admin/User máº«u | `V12__auth_and_user_management.sql` | DD Â§7 | â€” | Script chuáº©n MySQL 8.0, cÃ³ index & FK há»£p lá»‡ | `DONE` |
| **`7.1.1.2`** | 7.1.1 Error Codes | `DOMAIN` | Bá»• sung 13 mÃ£ lá»—i `AUTH_*` vÃ  `USER_*` vÃ o `ErrorCode.java` | `ErrorCode.java` | DD Â§4.1 | â€” | Äá»§ mÃ£ lá»—i kÃ¨m HttpStatus chuáº©n (400, 401, 403, 404, 409, 423) | `DONE` |
| **`7.1.1.3`** | 7.1.1 Entity & Repo | `ENTITY/REPO` | Táº¡o `User`, `UserRole`, `AuthProvider`, `RefreshToken`, `PasswordResetToken` vÃ  Repositories | `User.java`, `RefreshToken.java`, `PasswordResetToken.java`, `*Repository.java` | DD Â§1.2, Â§7 | `7.1.1.1`, `7.1.1.2` | Map chuáº©n Flyway schema, compile sáº¡ch | `DONE` |
| **`7.1.4.1`** | 7.1.4 JWT & Filter | `SECURITY` | XÃ¢y dá»±ng `UserPrincipal`, `JwtTokenProvider` (jjwt 0.12.6), `UserDetailsServiceImpl`, `JwtAuthenticationFilter`, `OAuth2SuccessHandler` | `com.smartpc.security.*` | DD Â§1.2, Â§4.2 | `7.1.1.3` | Parse/verify JWT chÃ­nh xÃ¡c, cháº·n token náº¿u `is_active = false` | `DONE` |
| **`7.1.4.2`** | 7.1.4 Security Config | `SECURITY` | Cáº­p nháº­t `SecurityConfig`: Stateless JWT, `BCryptPasswordEncoder`, CORS, `ROLE_ADMIN` cho `/api/v1/admin/**`, tráº£ 401/403 JSON `ApiResponse` | `SecurityConfig.java`, `application.yml`, `application-dev.yml` | DD Â§1.1, Â§4.2 | `7.1.4.1` | Báº£o vá»‡ toÃ n bá»™ `/api/v1/admin/**` (UC5, UC6, UC7) | `DONE` |
| **`7.1.2.1`** | 7.1.2 & 7.1.6 DTO & Mail | `SERVICE` | Táº¡o toÃ n bá»™ Auth Request/Response DTOs & `AuthEmailService` (`@Async` gá»­i Mailhog/SMTP an toÃ n) | `modules/auth/dto/**`, `AuthEmailService.java` | DD Â§1.2, Â§5 | `7.1.1.3` | DTO validate cháº·t cháº½ (`@Email`, `@Pattern`, `@Size`), mail khÃ´ng lÃ m crash khi offline | `DONE` |
| **`7.1.2.2`** | 7.1.2, 7.1.3, 7.1.6 Auth Logic | `SERVICE` | XÃ¢y dá»±ng `AuthService`: Ä‘Äƒng kÃ½, Ä‘Äƒng nháº­p, khÃ³a 5 láº§n sai 15 phÃºt + gá»­i email, Social Google/Facebook, Refresh Token Rotation, Logout, Forgot/Reset Password OTP | `AuthService.java` | DD Â§3.1, Â§4.2, Â§5 | `7.1.2.1`, `7.1.4.1` | Äáº§y Ä‘á»§ luá»“ng Happy Path & Exception 0a, 0b cá»§a `sdd.md` | `DONE` |
| **`7.1.2.3`** | 7.1.2 Auth Endpoints | `API` | XÃ¢y dá»±ng `AuthController` (8 endpoints `/api/v1/auth/**`) | `AuthController.java` | DD Â§5.1 | `7.1.2.2` | Tráº£ chuáº©n `ApiResponse`, HTTP status 200/201/400/401/403/409/423 | `DONE` |
| **`7.1.5.1`** | 7.1.5 Quáº£n trá»‹ User (UC7) | `SERVICE/API` | XÃ¢y dá»±ng `UserSpecifications`, `UserAdminService`, `UserAdminController` (`/api/v1/admin/users/**`) | `UserAdminService.java`, `UserAdminController.java`, `UserSpecifications.java` | DD Â§3.2, Â§5.1 | `7.1.4.2`, `7.1.2.1` | KhÃ³a/má»Ÿ khÃ³a thu há»“i session, cháº·n tá»± khÃ³a & Admin cuá»‘i cÃ¹ng | `DONE` |
| **`7.1.7.1`** | 7.1.7 Há»“ sÆ¡ & ÄÆ¡n hÃ ng | `SERVICE/API` | XÃ¢y dá»±ng `UserOrderReadRepository`, `UserProfileService`, `UserProfileController` (`/api/v1/users/me/**`) | `UserProfileService.java`, `UserProfileController.java`, `UserOrderReadRepository.java` | DD Â§1.2, Â§5.1 | `7.1.4.2`, `7.1.2.1` | Cáº­p nháº­t há»“ sÆ¡, Ä‘á»•i máº­t kháº©u, xem lá»‹ch sá»­ Ä‘Æ¡n hÃ ng user | `DONE` |
| **`7.1.2.4`** | 7.1.4 Frontend Auth State | `FE` | Táº¡o `auth.types.ts`, Zustand `useAuthStore.ts`, cáº­p nháº­t `apiClient.ts` interceptor refresh token 401 | `auth.types.ts`, `useAuthStore.ts`, `apiClient.ts` | DD Â§1.2 | `7.1.2.3` | Äá»“ng bá»™ state login/logout, lÆ°u token theo `rememberMe` | `DONE` |
| **`7.1.2.5`** | 7.1.2 Frontend Services | `FE` | Táº¡o `authService.ts` & `userService.ts` gá»i Backend API kÃ¨m Demo Local Fallback (ká»ƒ cáº£ khÃ³a 5 láº§n & khÃ³a Admin) | `authService.ts`, `userService.ts` | DD Â§1.2 | `7.1.2.4` | Hoáº¡t Ä‘á»™ng trÆ¡n tru cáº£ khi cháº¡y kÃ¨m Backend láº«n standalone UI | `DONE` |
| **`7.1.2.6`** | 7.1.2 & 7.1.3 Screen 0 UI | `FE` | XÃ¢y dá»±ng `AuthPage.tsx` (Screen 0 Split-screen theo `screen0.png`) & `ForgotPasswordModal.tsx` | `AuthPage.tsx`, `ForgotPasswordModal.tsx` | DD Â§6, `screen0.png` | `7.1.2.5` | Äá»§ tab ÄÄƒng nháº­p, ÄÄƒng kÃ½, Google/Facebook, Ghi nhá»› 30 ngÃ y, QuÃªn máº­t kháº©u | `DONE` |
| **`7.1.7.2`** | 7.1.7 Account UI | `FE` | XÃ¢y dá»±ng `AccountProfilePage.tsx` (`/account`: Há»“ sÆ¡ cÃ¡ nhÃ¢n, Äá»•i máº­t kháº©u & Báº£o máº­t, Lá»‹ch sá»­ Ä‘Æ¡n hÃ ng) | `AccountProfilePage.tsx` | DD Â§1.2 | `7.1.2.5` | User sá»­a thÃ´ng tin, Ä‘á»•i máº­t kháº©u vÃ  xem lá»‹ch sá»­ Ä‘Æ¡n hÃ ng mÆ°á»£t mÃ  | `DONE` |
| **`7.1.5.2`** | 7.1.5 Admin Users UI & Header | `FE` | XÃ¢y dá»±ng `AdminUserListPage.tsx`, `UserFilterBar.tsx`, `UserTable.tsx`, `UserStatusBadge.tsx`, `UserDetailModal.tsx`, `AdminRouteGuard.tsx` & cáº­p nháº­t `App.tsx` (giá»¯ Bright Header 3 táº§ng) | `features/admin/users/**`, `AdminRouteGuard.tsx`, `App.tsx` | DD Â§6, `AGENTS.md Â§4` | `7.1.2.5` | Báº£o vá»‡ `/admin/*` theo Role, thÃªm link UC7 trÃªn Táº§ng 3 Admin Bar | `DONE` |
| **`7.1.6.1`** | 7.1.6 Kiá»ƒm thá»­ Auth & JWT | `TEST` | Viáº¿t Unit Test `AuthServiceTest.java` & `JwtTokenProviderTest.java` (`TC-AUTH-01..08`, `TC-AUTH-11`) | `AuthServiceTest.java`, `JwtTokenProviderTest.java` | DD Â§8 | `7.1.2.2`, `7.1.4.1` | 100% test cases Auth & Security pass | `DONE` |
| **`7.1.5.3`** | 7.1.5 & 7.1.7 Kiá»ƒm thá»­ User | `TEST` | Viáº¿t Unit Test `UserAdminServiceTest.java` & `UserProfileServiceTest.java` (`TC-AUTH-09`, `TC-AUTH-10`) | `UserAdminServiceTest.java`, `UserProfileServiceTest.java` | DD Â§8 | `7.1.5.1`, `7.1.7.1` | 100% test cases Admin User & Profile pass | `DONE` |
| **`7.1.7.3`** | 7.1.7 Verify Full Build | `VERIFY` | Cháº¡y toÃ n bá»™ Backend `mvn test` vÃ  Frontend `npm run build`, cáº­p nháº­t `sdd.md` & Plan `DONE` | `sdd.md`, `plan-uc0-auth-security.md` | `AGENTS.md Â§3` | `7.1.6.1`, `7.1.5.3`, `7.1.5.2` | ToÃ n bá»™ backend test & frontend build pass 100% | `DONE` |

---

## 3. Thá»© tá»± Thá»±c thi & Má»‘c BÃ n giao (Milestones)

* **M1 â€” Ná»n táº£ng Database & Security Core (`7.1.1.1` $\rightarrow$ `7.1.4.2`):** Migration V12, Entity/Repository, `JwtTokenProvider`, `JwtAuthenticationFilter` vÃ  kÃ­ch hoáº¡t báº£o vá»‡ `/api/v1/admin/**` (`ROLE_ADMIN`).
* **M2 â€” Auth & User Management REST APIs (`7.1.2.1` $\rightarrow$ `7.1.7.1`):** ToÃ n bá»™ endpoint `/api/v1/auth/**`, `/api/v1/users/me/**`, `/api/v1/admin/users/**`.
* **M3 â€” Frontend Auth, Account & Admin User Portal (`7.1.2.4` $\rightarrow$ `7.1.5.2`):** Screen 0 Split-screen Login/Register, Forgot Password OTP, Account & Order History, Admin User Management (`/admin/users`) vÃ  Bright Header integration.
* **M4 â€” Automated Unit Tests & Full Build Verification (`7.1.6.1` $\rightarrow$ `7.1.7.3`):** Cháº¡y trá»n bá»™ unit tests Backend vÃ  production build Frontend.
