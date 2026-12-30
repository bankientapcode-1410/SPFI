# TÀI LIỆU THIẾT KẾ CHI TIẾT (DETAILED DESIGN)
## Phân hệ: Quản lý Tài khoản, Xác thực & Phân quyền (UC0, UC7 & WBS 7.1)

* **Mã tài liệu:** `DD-UC0-AUTH-SECURITY`
* **Phiên bản:** `v1.5` (bỏ đăng nhập mạng xã hội Google/Facebook, gỡ `/api/v1/auth/social` và `AUTH_OAUTH2_FAILED`, bỏ khóa JWT mặc định & bắt buộc `JWT_SECRET >= 32` byte ở mọi môi trường; `v1.4`: cách tạo tài khoản Admin cho DB mới, Mục 7.1; `v1.3`: đếm đúng số lần đăng nhập sai khi có yêu cầu song song; kiểm tra số điện thoại ở `/account`)
* **Phân hệ (Package):** `com.smartpc.security`, `com.smartpc.modules.auth`, `com.smartpc.modules.user` (Backend) & `src/features/auth`, `src/features/admin/users`, `src/stores/useAuthStore.ts` (Frontend)
* **Liên kết Use-Case:**
  * `UC0`: Đăng ký (xác thực OTP), Đăng nhập (Email/Password), JWT Token/Refresh Token, Quên mật khẩu & Khóa tạm thời 15 phút khi đăng nhập sai 5 lần liên tiếp. *(Đăng nhập mạng xã hội Google/Facebook — WBS `7.1.3` — đã loại bỏ khỏi phạm vi và chưa từng triển khai code.)*
  * `UC7` (Phần Quản lý Người dùng): Admin tra cứu danh sách người dùng, xem chi tiết, khóa/mở khóa trạng thái tài khoản (`is_active`), mở khóa tạm thời, phân quyền Role (`USER` / `ADMIN`).
  * Kích hoạt bảo vệ `ROLE_ADMIN` cho toàn bộ `/api/v1/admin/**` (bao gồm UC5 `/api/v1/admin/products/**`, `/api/v1/admin/categories/**`, UC6 `/api/v1/admin/rules/**`, và UC7 `/api/v1/admin/users/**`) theo đúng ghi chú tại [DD-UC6-RULE-ENGINE Mục 4.6](./dd-uc6-core-rule-engine.md#46-gia-cố-an-toàn--ổn-định-hardening-v12).
* **Liên kết WBS:** `7.1 Quản lý Tài khoản & Xác thực (UC0, UC7)` (`7.1.1` → `7.1.9`; `7.1.3` đã `DROPPED`).
* **Phụ thuộc dữ liệu:** `V1__init_schema.sql` (bảng `users`, `orders`, `order_details`). Các cột và bảng mở rộng cho xác thực, khóa tạm thời, Refresh Token và OTP đặt lại mật khẩu được bổ sung qua `V14__auth_and_user_management.sql` (Mục 7; cột `auth_provider` vẫn giữ giá trị `ENUM('LOCAL','GOOGLE','FACEBOOK')` để không sửa checksum `V14` và tương thích DB cũ).
* **DD Check:** PASS (2026-12-31, `v1.5`) — đã đối chiếu (có Reviewer độc lập): `sdd.md`, `plan-uc0-auth-security.md`, `dd-uc0-register-otp.md`, `dd-uc0-forgot-password-otp.md`, `dd-local-dev-automation.md`, `V13`, `V14`, `SecurityConfig`, `JwtTokenProvider`, `ErrorCode`, `AuthController`, `AuthService`, `UserAdminController`, `UserProfileController`, `apiClient.ts`, `seed-demo-users.sql`, 14 test files
* **Trạng thái Mục 7.1:** User đã xác nhận (2026-12-29): chỉ hướng dẫn trong README, không thêm migration hay code; đã triển khai, `TC-AUTH-36..38` đạt trên MySQL 8.0 trống

> [!NOTE]
> **Cập nhật Ranh giới Xác thực Guest-First (`UC9 v1.0`):** Xác thực chỉ bắt buộc đối với các quyền lợi thành viên (áp dụng Voucher, tích điểm thưởng, lưu lịch sử mua hàng, Bookmark, lịch sử xem, gợi ý cá nhân hóa) và Admin `/api/v1/admin/**`. Khách vãng lai vẫn có thể duyệt, Build PC và đặt hàng tự do — xem chi tiết tại [DD-UC9-MEMBER-BENEFITS](./dd-uc9-member-benefits-personalization.md) và [Sub-DD 7.9.1](./uc9-member-benefits/dd-uc9-guest-auth-boundary.md).

> [!IMPORTANT]
> **Xác thực OTP khi Đăng ký (WBS `7.1.8`, v1.1):** `POST /api/v1/auth/register` không còn tạo tài khoản và cấp token ngay. Tài khoản chỉ được tạo sau khi nhập đúng OTP gửi qua email. Mọi mô tả về `register` trong tài liệu này được thay bằng [Sub-DD 7.1.8](./uc0-auth-security/dd-uc0-register-otp.md).
>
> **Gửi OTP Quên mật khẩu (WBS `7.1.6`, v1.2):** khoảng chờ, cách báo lỗi gửi email và việc hiện mã khi dev được đặc tả tại [Sub-DD 7.1.6](./uc0-auth-security/dd-uc0-forgot-password-otp.md).

---

## 1. Tổng quan Phân hệ & Mục tiêu Kỹ thuật (Module Overview & Objectives)

Phân hệ **Quản lý Tài khoản & Xác thực** là lớp bảo mật trung tâm (Identity & Access Management) của nền tảng **MTPC**, đảm bảo xác thực người dùng phi trạng thái (Stateless JWT Authentication), phân quyền RBAC theo vai trò (`ROLE_USER`, `ROLE_ADMIN`), chống tấn công dò mật khẩu (Brute-force Lockout), và cung cấp công cụ quản trị người dùng cho Admin (`UC7`) cũng như trang quản lý hồ sơ/lịch sử đơn hàng cho khách hàng. *(Không hỗ trợ đăng nhập qua mạng xã hội Google/Facebook.)*

### 1.1. Mục tiêu Kỹ thuật & Nghiệp vụ
1. **Bảo mật Xác thực & Mật khẩu (WBS 7.1.1, 7.1.2):**
   * Mã hóa mật khẩu một chiều bằng `BCryptPasswordEncoder` (strength 10).
   * Yêu cầu mật khẩu tối thiểu 8 ký tự, bao gồm chữ hoa, chữ thường và chữ số.
   * Phân quyền rõ ràng giữa `USER` và `ADMIN` thông qua Spring Security (`@EnableMethodSecurity` + `SecurityFilterChain`).
2. **Chống Brute-force & Kiểm soát Trạng thái Tài khoản (UC0 Ngoại lệ 0a, 0b & WBS 7.1.6):**
   * Khi đăng nhập sai mật khẩu **5 lần liên tiếp**, hệ thống tự động khóa tạm thời tài khoản trong **15 phút** (`locked_until = NOW() + 15m`), trả mã lỗi `AUTH_ACCOUNT_TEMP_LOCKED` (HTTP `423 Locked`) và kích hoạt `@Async` gửi email cảnh báo bảo mật tới chủ tài khoản.
   * Nếu tài khoản bị Admin khóa vĩnh viễn (`is_active = false`), hệ thống chặn ngay ở bước xác thực (và cả ở tầng `JwtAuthenticationFilter`), trả mã lỗi `AUTH_ACCOUNT_BANNED` (HTTP `403 Forbidden`).
3. **Quản lý JWT Access Token & Refresh Token Rotation (WBS 7.1.4):**
   * `Access Token` (JWT ký HMAC-SHA256 qua `jjwt 0.12.6`, chứa claims `sub` = `user_id`, `email`, `role`, `name`, thời hạn cấu hình mặc định 60 phút). Khóa ký bắt buộc lấy từ biến môi trường `JWT_SECRET` (tối thiểu 32 byte UTF-8, **không có giá trị mặc định** ở mọi profile — xem Mục 4.3).
   * `Refresh Token` sinh ngẫu nhiên (UUID + SecureRandom), chỉ lưu **mã băm SHA-256 (`token_hash`)** vào bảng `refresh_tokens`; thời hạn **30 ngày** nếu chọn *"Ghi nhớ đăng nhập"* hoặc **1 ngày** nếu không chọn.
   * Hỗ trợ **Refresh Token Rotation**: mỗi lần làm mới token sẽ thu hồi token cũ và cấp cặp token mới; khi đăng xuất, đổi mật khẩu, đặt lại mật khẩu hoặc bị Admin khóa tài khoản, toàn bộ Refresh Token liên quan bị thu hồi ngay lập tức.
4. **Đăng nhập Mạng xã hội (WBS 7.1.3 — Đã loại bỏ):**
   * Đã loại bỏ khỏi phạm vi sản phẩm (chưa từng có endpoint, service hay nút UI). Đã gỡ `/api/v1/auth/social` khỏi `SecurityConfig` và `apiClient.ts`, gỡ `ErrorCode.AUTH_OAUTH2_FAILED`, và xóa 3 tài khoản demo `GOOGLE`/`FACEBOOK` khỏi `scripts/seed-demo-users.sql`. Giữ nguyên migration `V14` và enum `AuthProvider` (`LOCAL`, `GOOGLE`, `FACEBOOK`) để không lệch checksum Flyway và giữ tương thích với dữ liệu cũ nếu có.
5. **Quên mật khẩu bằng OTP qua Email (WBS 7.1.6):**
   * Sinh mã OTP 6 chữ số ngẫu nhiên (`SecureRandom`), lưu SHA-256 vào `password_reset_tokens` với thời hạn **15 phút** và giới hạn tối đa **5 lần nhập sai OTP**. Gửi email đồng bộ qua `JavaMailSender` (Mailtrap, hoặc Mailhog `localhost:1025` khi chưa cấu hình), cách nhau tối thiểu 60 giây ([Sub-DD 7.1.6](./uc0-auth-security/dd-uc0-forgot-password-otp.md)).
6. **Quản trị Người dùng Admin & Hồ sơ Cá nhân User (UC7 & WBS 7.1.5, 7.1.7):**
   * **Admin (`/admin/users`):** Tìm kiếm, lọc người dùng theo từ khóa/vai trò/trạng thái *(API hỗ trợ thêm `auth_provider`, UI `UserFilterBar.tsx` hiện lọc theo `search`, `role`, `is_active`)*; khóa/mở khóa tài khoản (`is_active`), gỡ khóa tạm thời 15 phút, cập nhật Role (có chặn tự khóa hoặc hạ quyền Admin cuối cùng).
   * **User (`/account`):** Xem/cập nhật thông tin cá nhân (`name`, `phone`, `address`), đổi mật khẩu, xem lịch sử đơn hàng cá nhân từ bảng `orders` & `order_details`.

### 1.2. Cấu trúc Package & Thư mục Chi tiết

#### A. Backend Layout (`com.smartpc.security`, `com.smartpc.modules.auth`, `com.smartpc.modules.user`)
```text
backend/src/main/java/com/smartpc/
├── config/
│   └── SecurityConfig.java                      # Cấu hình Stateless JWT FilterChain, BCrypt, CORS, 401/403 JSON handlers
├── security/
│   ├── UserPrincipal.java                       # Custom UserDetails mang userId, email, role, isActive, lockedUntil
│   ├── JwtTokenProvider.java                    # Sinh & xác thực JWT Access Token (jjwt 0.12.6), tính hash SHA-256
│   ├── JwtAuthenticationFilter.java             # OncePerRequestFilter đọc Bearer token & kiểm tra trạng thái active
│   └── UserDetailsServiceImpl.java              # Tải thông tin UserPrincipal từ UserRepository
└── modules/
    ├── auth/
    │   ├── controller/
    │   │   └── AuthController.java              # /api/v1/auth/** (register, login, refresh, logout, forgot/reset, me)
    │   ├── service/
    │   │   ├── AuthService.java                 # Nghiệp vụ đăng nhập, brute-force lock, refresh, logout, OTP reset
    │   │   ├── RegistrationService.java         # Nghiệp vụ đăng ký kèm xác thực OTP (Sub-DD 7.1.8)
    │   │   └── AuthEmailService.java            # Gửi mã OTP (đồng bộ); email cảnh báo khóa, thông báo khóa tài khoản (@Async)
    │   ├── entity/
    │   │   ├── User.java                        # JPA Entity ánh xạ bảng users
    │   │   ├── UserRole.java                    # Enum: USER, ADMIN
    │   │   ├── AuthProvider.java                # Enum: LOCAL, GOOGLE, FACEBOOK (giữ để tương thích V14/DB cũ; luồng mới chỉ tạo LOCAL)
    │   │   ├── RefreshToken.java                # JPA Entity ánh xạ bảng refresh_tokens
    │   │   └── PasswordResetToken.java          # JPA Entity ánh xạ bảng password_reset_tokens
    │   ├── repository/
    │   │   ├── UserRepository.java              # JpaRepository + JpaSpecificationExecutor cho bảng users
    │   │   ├── RefreshTokenRepository.java      # Quản lý lưu trữ & thu hồi refresh tokens
    │   │   └── PasswordResetTokenRepository.java # Quản lý mã OTP khôi phục mật khẩu
    │   └── dto/
    │       ├── request/
    │       │   ├── RegisterRequest.java
    │       │   ├── LoginRequest.java
    │       │   ├── RefreshTokenRequest.java
    │       │   ├── LogoutRequest.java
    │       │   ├── ForgotPasswordRequest.java
    │       │   └── ResetPasswordRequest.java
    │       └── response/
    │           ├── AuthResponse.java
    │           ├── UserProfileDTO.java
    │           └── ForgotPasswordResponse.java
    └── user/
        ├── controller/
        │   ├── UserProfileController.java       # /api/v1/users/me/** (hồ sơ, đổi mật khẩu, lịch sử đơn hàng)
        │   └── UserAdminController.java         # /api/v1/admin/users/** (UC7 quản trị tài khoản - ROLE_ADMIN)
        ├── service/
        │   ├── UserProfileService.java          # Cập nhật hồ sơ, đổi mật khẩu, truy vấn lịch sử đơn hàng cá nhân
        │   └── UserAdminService.java            # Lọc/phân trang user, khóa/mở tài khoản, gỡ khóa tạm, đổi role
        ├── repository/
        │   ├── UserSpecifications.java          # JPA Specification lọc danh sách người dùng cho Admin
        │   └── UserOrderReadRepository.java     # Truy vấn read-only lịch sử đơn hàng từ orders & order_details
        └── dto/
            ├── request/
            │   ├── UpdateProfileRequest.java
            │   ├── ChangePasswordRequest.java
            │   ├── UserFilterCriteria.java
            │   ├── UpdateUserStatusRequest.java
            │   └── UpdateUserRoleRequest.java
            └── response/
                ├── AdminUserDTO.java
                └── UserOrderSummaryDTO.java
```

#### B. Frontend Layout (`frontend/src/features/auth`, `frontend/src/features/admin/users`, `frontend/src/stores`)
```text
frontend/src/
├── App.tsx                                      # Giữ Bright Global Header 3 tầng; tích hợp Auth menu, route /login, /register, /account, /admin/users + AdminRouteGuard
├── stores/
│   └── useAuthStore.ts                          # Zustand Store lưu session (user, accessToken, refreshToken, rememberMe)
├── services/
│   ├── apiClient.ts                             # Gắn Bearer token & tự động refresh token khi gặp HTTP 401
│   ├── authService.ts                           # Axios client /api/v1/auth/** + Demo Local Fallback khi backend offline
│   └── userService.ts                           # Axios client /api/v1/users/me/** và /api/v1/admin/users/** + Mock Fallback
├── utils/
│   └── vietnamAddress.ts                        # Dữ liệu Tỉnh/TP & Quận/Huyện chuẩn hóa, format/parse/validate dùng chung với Checkout
├── components/
│   └── DeliveryAddressFields.tsx                # Cụm input địa chỉ giao hàng 3 trường (Tỉnh/TP -> Quận/Huyện -> Chi tiết) dùng chung Register, Profile, Checkout
└── features/
    ├── auth/
    │   ├── types/auth.types.ts                  # TypeScript interfaces khớp 100% Backend Auth/User DTOs
    │   ├── components/
    │   │   ├── ForgotPasswordModal.tsx          # Modal 2 bước: Gửi Email OTP -> Nhập OTP & Mật khẩu mới
    │   │   └── AdminRouteGuard.tsx              # Bảo vệ route /admin/* yêu cầu ROLE_ADMIN (hỗ trợ chuyển nhanh sang /login)
    │   └── pages/
    │       ├── AuthPage.tsx                     # Screen 0 Split-screen (Login, Register + OTP, Remember Me, Quên mật khẩu)
    │       └── AccountProfilePage.tsx           # Trang Tài khoản: Tab Hồ sơ cá nhân, Đổi mật khẩu & Bảo mật, Lịch sử đơn hàng
    └── admin/
        └── users/
            ├── pages/AdminUserListPage.tsx      # Trang UC7 Admin Quản lý Tài khoản Người dùng
            └── components/
                ├── UserFilterBar.tsx            # Bộ lọc theo từ khóa, Role, Trạng thái hoạt động
                ├── UserTable.tsx                # Bảng người dùng kèm thao tác Khóa/Mở, Gỡ khóa tạm, Đổi Role, Chi tiết
                ├── UserStatusBadge.tsx          # Badge trạng thái (Hoạt động, Đã khóa Admin, Khóa tạm 15p)
                └── UserDetailModal.tsx          # Modal xem chi tiết tài khoản & lịch sử trạng thái
```

---

## 2. Thiết kế Sơ đồ Lớp (Class Diagram)

```mermaid
classDiagram
    class SecurityConfig {
        -JwtAuthenticationFilter jwtFilter
        +securityFilterChain(HttpSecurity) SecurityFilterChain
        +passwordEncoder() PasswordEncoder
    }

    class JwtTokenProvider {
        -SecretKey signingKey
        -long accessExpirationMs
        +generateAccessToken(User) String
        +generateOpaqueRefreshToken() String
        +hashToken(String) String
        +validateToken(String) boolean
        +getUserIdFromToken(String) String
    }

    class JwtAuthenticationFilter {
        -JwtTokenProvider tokenProvider
        -UserDetailsServiceImpl userDetailsService
        #doFilterInternal(HttpServletRequest, HttpServletResponse, FilterChain)
    }

    class AuthController {
        -AuthService authService
        -RegistrationService registrationService
        +register(RegisterRequest) ResponseEntity~ApiResponse~RegistrationPendingResponse~~
        +verifyRegistration(VerifyRegistrationRequest) ResponseEntity~ApiResponse~AuthResponse~~
        +resendRegistrationOtp(ResendRegistrationOtpRequest) ResponseEntity~ApiResponse~RegistrationPendingResponse~~
        +login(LoginRequest) ResponseEntity~ApiResponse~AuthResponse~~
        +refresh(RefreshTokenRequest) ResponseEntity~ApiResponse~AuthResponse~~
        +logout(LogoutRequest, UserPrincipal) ResponseEntity~ApiResponse~Void~~
        +forgotPassword(ForgotPasswordRequest) ResponseEntity~ApiResponse~ForgotPasswordResponse~~
        +resetPassword(ResetPasswordRequest) ResponseEntity~ApiResponse~Void~~
        +getCurrentUser(UserPrincipal) ResponseEntity~ApiResponse~UserProfileDTO~~
    }

    class AuthService {
        -UserRepository userRepository
        -RefreshTokenRepository refreshTokenRepository
        -PasswordResetTokenRepository resetTokenRepository
        -PasswordEncoder passwordEncoder
        -JwtTokenProvider jwtTokenProvider
        -AuthEmailService authEmailService
        +login(LoginRequest) AuthResponse
        +refreshToken(RefreshTokenRequest) AuthResponse
        +logout(LogoutRequest, String) void
        +forgotPassword(ForgotPasswordRequest) ForgotPasswordResponse
        +resetPassword(ResetPasswordRequest) void
    }

    class UserAdminController {
        -UserAdminService userAdminService
        +getUsers(String, UserRole, Boolean, AuthProvider, Boolean, int, int) ApiResponse~PageResponse~AdminUserDTO~~
        +getUserDetail(String) ApiResponse~AdminUserDTO~
        +updateUserStatus(String, UpdateUserStatusRequest, UserPrincipal) ApiResponse~AdminUserDTO~
        +updateUserRole(String, UpdateUserRoleRequest, UserPrincipal) ApiResponse~AdminUserDTO~
        +unlockTempLock(String) ApiResponse~AdminUserDTO~
    }

    class UserProfileController {
        -UserProfileService userProfileService
        +getMyProfile(UserPrincipal) ApiResponse~UserProfileDTO~
        +updateMyProfile(UserPrincipal, UpdateProfileRequest) ApiResponse~UserProfileDTO~
        +changeMyPassword(UserPrincipal, ChangePasswordRequest) ApiResponse~Void~
        +getMyOrders(UserPrincipal, int, int) ApiResponse~PageResponse~UserOrderSummaryDTO~~
    }

    class User {
        +String userId
        +String name
        +String email
        +String passwordHash
        +UserRole role
        +AuthProvider authProvider
        +String providerId
        +Boolean isActive
        +Integer failedLoginAttempts
        +LocalDateTime lockedUntil
    }

    SecurityConfig --> JwtAuthenticationFilter
    JwtAuthenticationFilter --> JwtTokenProvider
    AuthController --> AuthService
    AuthService --> User
    AuthService --> JwtTokenProvider
    UserAdminController --> UserAdminService
    UserProfileController --> UserProfileService
```

---

## 3. Thiết kế Sơ đồ Tuần tự (Sequence Diagram)

### 3.1. Luồng Đăng nhập Email/Mật khẩu & Khóa tạm thời 5 lần (UC0)

```mermaid
sequenceDiagram
    actor Client as Người dùng / Admin
    participant UI as AuthPage (React)
    participant Ctrl as AuthController
    participant Svc as AuthService
    participant DB as MySQL (users, refresh_tokens)
    participant Mail as AuthEmailService

    Client->>UI: Nhập Email, Mật khẩu, chọn "Ghi nhớ 30 ngày"
    UI->>Ctrl: POST /api/v1/auth/login
    Ctrl->>Svc: login(LoginRequest)
    Svc->>DB: findByEmailIgnoreCase(email)
    alt Không tồn tại tài khoản
        Svc-->>UI: 401 AUTH_INVALID_CREDENTIALS
    else is_active == false (Admin đã khóa)
        Svc-->>UI: 403 AUTH_ACCOUNT_BANNED
    else locked_until > NOW() (Đang khóa tạm 15 phút)
        Svc-->>UI: 423 AUTH_ACCOUNT_TEMP_LOCKED
    else Kiểm tra BCrypt mật khẩu
        alt Sai mật khẩu
            Svc->>Svc: failedLoginAttempts++
            alt failedLoginAttempts >= 5
                Svc->>DB: Lưu locked_until = NOW() + 15 phút
                Svc->>Mail: @Async gửi email cảnh báo đăng nhập sai 5 lần
                Svc-->>UI: 423 AUTH_ACCOUNT_TEMP_LOCKED
            else < 5 lần
                Svc->>DB: Lưu failedLoginAttempts
                Svc-->>UI: 401 AUTH_INVALID_CREDENTIALS
            end
        else Đúng mật khẩu
            Svc->>DB: Reset failedLoginAttempts=0, lockedUntil=null, cập nhật lastLoginAt
            Svc->>DB: Lưu RefreshToken (hash SHA-256, 30d hoặc 1d)
            Svc-->>Ctrl: AuthResponse (access_token, refresh_token, user, redirect_to)
            Ctrl-->>UI: 200 OK
            UI-->>Client: Lưu Store & Điều hướng (ADMIN -> /admin/dashboard theo DD-UC8, USER -> trang trước)
        end
    end
```

### 3.2. Luồng Admin Khóa / Mở khóa Tài khoản User (UC7 - 7b)

```mermaid
sequenceDiagram
    actor Admin as Quản trị viên
    participant UI as AdminUserListPage
    participant Filter as JwtAuthenticationFilter
    participant Ctrl as UserAdminController
    participant Svc as UserAdminService
    participant DB as MySQL (users, refresh_tokens)
    participant Mail as AuthEmailService

    Admin->>UI: Bấm Khóa/Mở khóa User (is_active = false/true)
    UI->>Filter: PATCH /api/v1/admin/users/{id}/status (Bearer JWT)
    Filter->>Filter: Xác thực JWT & ROLE_ADMIN
    Filter->>Ctrl: Forward request kèm UserPrincipal
    Ctrl->>Svc: updateUserStatus(adminId, targetId, req)
    Svc->>Svc: Kiểm tra không tự khóa & không khóa Admin cuối cùng
    Svc->>DB: Cập nhật users.is_active
    opt Nếu khóa tài khoản (is_active = false)
        Svc->>DB: Thu hồi toàn bộ refresh_tokens của user
        Svc->>Mail: @Async gửi email thông báo khóa tài khoản
    end
    Svc-->>Ctrl: AdminUserDTO
    Ctrl-->>UI: 200 OK
```

---

## 4. Thiết kế Chi tiết Logic & Quy tắc Xác thực (Component Internal Design)

### 4.1. Bảng Quy tắc Validation & Mã Lỗi (`ErrorCode.java`)

| Mã lỗi (`ErrorCode`) | HTTP Status | Điều kiện kích hoạt | Thông báo mặc định |
| :--- | :---: | :--- | :--- |
| `AUTH_INVALID_CREDENTIALS` | `401` | Email chưa đăng ký hoặc mật khẩu không khớp | `"Email hoặc mật khẩu không chính xác"` |
| `AUTH_ACCOUNT_BANNED` | `403` | Tài khoản có `is_active = false` | `"Tài khoản của bạn đã bị khóa do vi phạm chính sách. Vui lòng liên hệ Admin"` |
| `AUTH_ACCOUNT_TEMP_LOCKED` | `423` | `locked_until > NOW()` hoặc vừa sai mật khẩu lần thứ 5 | `"Tài khoản tạm thời bị khóa 15 phút do đăng nhập sai quá 5 lần liên tiếp"` |
| `AUTH_EMAIL_ALREADY_EXISTS` | `409` | Email đăng ký đã tồn tại (không phân biệt hoa/thường) | `"Email đã được đăng ký sử dụng trong hệ thống"` |
| `AUTH_INVALID_TOKEN` | `401` | Access Token thiếu, sai chữ ký hoặc hết hạn | `"Phiên đăng nhập không hợp lệ hoặc đã hết hạn"` |
| `AUTH_REFRESH_TOKEN_REVOKED` | `401` | Refresh Token không tồn tại, đã `revoked=true` hoặc hết hạn | `"Refresh token đã bị thu hồi hoặc hết hạn. Vui lòng đăng nhập lại"` |
| `AUTH_PASSWORD_MISMATCH` | `400` | Mật khẩu hiện tại khi đổi mật khẩu không đúng | `"Mật khẩu hiện tại không chính xác"` |
| `AUTH_PASSWORD_CONFIRM_MISMATCH` | `400` | `password` và `confirm_password` không trùng khớp | `"Mật khẩu xác nhận không khớp"` |
| `AUTH_RESET_OTP_INVALID` | `400` | OTP đặt lại mật khẩu sai, hết hạn (>15p), đã dùng, hoặc sai quá 5 lần | `"Mã xác nhận (OTP) không chính xác hoặc đã hết hạn"` |
| `AUTH_REGISTER_OTP_INVALID` | `400` | OTP đăng ký sai ([Sub-DD 7.1.8](./uc0-auth-security/dd-uc0-register-otp.md)) | `"Mã OTP không chính xác"` |
| `AUTH_REGISTER_OTP_EXPIRED` | `400` | OTP đăng ký hết hạn (>5p) hoặc sai quá 5 lần | `"Mã OTP đã hết hạn hoặc nhập sai quá 5 lần. Vui lòng gửi lại mã mới"` |
| `AUTH_REGISTRATION_NOT_FOUND` | `404` | Không còn bản ghi đăng ký tạm | `"Yêu cầu đăng ký không còn hiệu lực. Vui lòng đăng ký lại"` |
| `AUTH_OTP_RESEND_TOO_SOON` | `429` | Xin lại OTP đăng ký/quên MK trong 60 giây | `"Vui lòng đợi trước khi yêu cầu mã mới"` |
| `AUTH_OTP_SEND_FAILED` | `500` | Gửi email OTP lỗi (không dùng 502–504) | `"Không gửi được email chứa mã OTP. Vui lòng thử lại sau"` |
| `USER_NOT_FOUND` | `404` | Không tìm thấy `user_id` hoặc email khi thao tác hồ sơ/admin | `"Không tìm thấy tài khoản người dùng"` |
| `USER_SELF_LOCK_FORBIDDEN` | `400` | Admin cố tình tự khóa hoặc tự hạ Role chính mình | `"Không thể tự khóa hoặc hạ quyền tài khoản Quản trị viên đang đăng nhập"` |
| `USER_LAST_ADMIN_FORBIDDEN` | `409` | Thao tác khóa/hạ quyền Admin đang hoạt động duy nhất | `"Hệ thống phải giữ lại ít nhất một tài khoản Quản trị viên đang hoạt động"` |

### 4.2. Thuật toán Khóa tạm thời & Xác thực
1. **Brute-force Lockout (UC0 - 0a):**
   * Hằng số: `MAX_FAILED_ATTEMPTS = 5`, `LOCK_DURATION_MINUTES = 15`.
   * Khi xác thực sai mật khẩu:
     * Nếu `locked_until` cũ đã hết hạn trước lần thử mới này, đặt lại `failed_login_attempts = 1` và `locked_until = null`.
     * Ngược lại tăng `failed_login_attempts += 1`.
     * Nếu `failed_login_attempts >= 5`: đặt `locked_until = now.plusMinutes(15)`, lưu DB và gửi email cảnh báo qua `AuthEmailService.sendAccountTempLockedEmail(...)`, ném `AUTH_ACCOUNT_TEMP_LOCKED`.
   * **Yêu cầu song song:** `login` khóa dòng tài khoản (`SELECT ... FOR UPDATE`) qua `AuthService.findByEmailForUpdate` trước khi đọc bộ đếm, nên các lần thử cùng tài khoản được xử lý lần lượt. Hàm này chỉ tra `user_id` theo email rồi mới nạp `User` bằng truy vấn khóa; nạp `User` trước khi khóa sẽ đọc phải bộ đếm cũ do Hibernate giữ bản đã nạp.
   * Khi đăng nhập thành công hoặc đặt lại mật khẩu thành công qua OTP: reset `failed_login_attempts = 0` và `locked_until = null`.
2. **Xác thực JWT trên mỗi Request (`JwtAuthenticationFilter`):**
   * Lấy header `Authorization: Bearer <token>`.
   * Nếu token hợp lệ chữ ký & thời hạn, đọc `userId` từ claim `sub` và nạp `UserDetails` từ `UserDetailsServiceImpl`.
   * Nếu `user.isEnabled()` (`is_active == true`) mới set `SecurityContextHolder`; nếu user đã bị Admin khóa (`is_active == false`), không xác thực context (request bị từ chối ở tầng Security với `401/403`).
3. **Phân quyền Endpoint (`SecurityConfig`):**
   * `PUBLIC`: `/api/v1/auth/register`, `/api/v1/auth/register/verify`, `/api/v1/auth/register/resend`, `/api/v1/auth/login`, `/api/v1/auth/refresh`, `/api/v1/auth/forgot-password`, `/api/v1/auth/reset-password`, `GET /api/v1/products/**`, `GET /api/v1/categories/**`, `/api/v1/compatibility/**`, `/api/v1/ai/**`, `/api/v1/pc-builder/**`, `POST /api/v1/cart/evaluate`, `POST /api/v1/orders/checkout`, `POST /api/v1/orders/*/cancel-unpaid`, `GET /api/v1/orders/*`, `GET /api/v1/payments/vnpay/ipn`, `GET /api/v1/payments/vnpay/return`, `POST /api/v1/payments/vnpay/retry/*`, `/swagger-ui/**`, `/swagger-ui.html`, `/v3/api-docs/**`, `/actuator/health`. *(Không còn permit `/api/v1/auth/social`.)*
   * `ROLE_ADMIN`: toàn bộ `/api/v1/admin/**` (`/api/v1/admin/products/**`, `/api/v1/admin/categories/**`, `/api/v1/admin/rules/**`, `/api/v1/admin/users/**`, `/api/v1/admin/orders/**`, `/api/v1/admin/dashboard/**`).
   * `AUTHENTICATED`: `/api/v1/auth/me`, `/api/v1/auth/logout`, `/api/v1/users/me/**`, `GET /api/v1/orders/my`, `POST /api/v1/vouchers/preview`, `/api/v1/cart`, `/api/v1/cart/**`, và các `/api/**` còn lại.

### 4.3. Chính sách Khóa JWT (`JwtTokenProvider` Fail-Fast)
1. **Không có khóa mặc định trong repo:** Xóa hoàn toàn giá trị mặc định trong `@Value("${smartpc.jwt.secret}")` của `JwtTokenProvider.java`, `application.yml` (`secret: ${JWT_SECRET}`), và `docker-compose.yml` (`${JWT_SECRET:?...}`). Gỡ bỏ fallback `"default-smartpc-secret"` trong `buildSigningKey`.
2. **Fail-fast khi khởi động:**
   * Thiếu hẳn biến `JWT_SECRET` trong Spring context → `@Value("${smartpc.jwt.secret}")` không phân giải được placeholder, Spring ném `BeanCreationException` / `PlaceholderResolutionException` và dừng khởi động.
   * Truyền `null`, chuỗi rỗng/khoảng trắng (`isBlank()`) hoặc ngắn hơn **32 byte UTF-8** (256 bit cho HMAC-SHA256) vào `JwtTokenProvider` → ném `IllegalStateException` và dừng khởi động ở **mọi profile** (kể cả `dev` và `prod`). Không âm thầm băm SHA-256 khóa ngắn.
3. **Quản lý khóa theo môi trường:**
   * Local & Production khai báo `JWT_SECRET` trong `.env` (gitignored) hoặc secret manager; tạo khóa bằng `openssl rand -hex 32` hoặc `$b=New-Object byte[] 32; [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b); [BitConverter]::ToString($b).Replace('-','').ToLower()` (64 ký tự hex = 64 byte UTF-8, ≥ 32 byte). Hướng dẫn chi tiết nằm trong `.env.example`.
   * **Kiểm thử (tuyệt đối không tạo `backend/src/test/resources/application.yml` trùng tên vì sẽ che mất `src/main/resources/application.yml`):**
     * **3 unit test** khởi tạo trực tiếp `JwtTokenProvider`: `AuthServiceTest`, `JwtTokenProviderTest`, `RegistrationServiceTest` → thay khóa công khai cũ bằng hằng số chỉ dùng cho test.
     * **7 `@WebMvcTest`** import `JwtTokenProvider.class`: `SecurityAuthorizationTest`, `DashboardControllerTest`, `GuestAuthBoundaryTest`, `OrderAdminControllerTest`, `PaymentControllerIpnTest`, `PaymentRefundAdminControllerTest`, `SavedBuildControllerTest` → gắn `@TestPropertySource(properties = "smartpc.jwt.secret=...")`. (Nhờ vậy `.github/workflows/backend-ci.yml` chạy `mvn clean test` không cần biến môi trường bí mật.)
     * **4 `@SpringBootTest` `*IT`**: `CheckoutConcurrencyIT`, `OrderCancelConcurrencyIT`, `DashboardAnalyticsIT`, `ProductKeywordSearchIT` → gắn `@ActiveProfiles("dev")` và `properties = "smartpc.jwt.secret=..."` để nạp đủ cấu hình `jpa`/`flyway`/`redis` khi chạy với Testcontainers MySQL.
4. **Xoay khóa khẩn cấp:** `.env` trên máy phát triển từng trùng khóa công khai cũ phải đổi sang khóa ngẫu nhiên mới. Khi đổi `JWT_SECRET`, mọi Access Token cũ mất hiệu lực ngay; Refresh Token vẫn dùng được theo DB (trừ khi chủ động thu hồi).

---

## 5. Đặc tả REST API Chi tiết (REST API Specification)

### 5.1. Bảng Tổng hợp Endpoints

| STT | Method & Endpoint | Phân quyền | Mô tả chức năng | HTTP Status |
| :---: | :--- | :---: | :--- | :--- |
| **1** | `POST /api/v1/auth/register` | `Public` | Nhận thông tin đăng ký & gửi OTP; kèm `/register/verify` và `/register/resend` ([Sub-DD 7.1.8](./uc0-auth-security/dd-uc0-register-otp.md#4-rest-api)) | `200`, `400`, `409`, `429`, `500` |
| **2** | `POST /api/v1/auth/login` | `Public` | Đăng nhập Email & Mật khẩu (kèm `remember_me`, khóa 5 lần sai) | `200`, `400`, `401`, `403`, `423` |
| **3** | `POST /api/v1/auth/refresh` | `Public` | Làm mới Access Token bằng Refresh Token (Token Rotation) | `200`, `401`, `403` |
| **4** | `POST /api/v1/auth/logout` | `Authenticated` | Thu hồi Refresh Token hiện tại (hoặc toàn bộ phiên) | `200` |
| **5** | `POST /api/v1/auth/forgot-password` | `Public` | Yêu cầu gửi mã OTP 6 số khôi phục mật khẩu qua Email ([Sub-DD 7.1.6](./uc0-auth-security/dd-uc0-forgot-password-otp.md#4-rest-api)) | `200`, `400`, `403`, `404`, `429`, `500` |
| **6** | `POST /api/v1/auth/reset-password` | `Public` | Xác thực OTP & đặt lại mật khẩu mới | `200`, `400`, `404` |
| **7** | `GET /api/v1/auth/me` | `Authenticated` | Lấy thông tin người dùng hiện tại từ JWT | `200`, `401` |
| **8** | `GET /api/v1/users/me` | `Authenticated` | Lấy hồ sơ chi tiết cá nhân | `200`, `401` |
| **9** | `PUT /api/v1/users/me` | `Authenticated` | Cập nhật họ tên, số điện thoại, địa chỉ | `200`, `400`, `401` |
| **10** | `PATCH /api/v1/users/me/password` | `Authenticated` | Đổi mật khẩu (kiểm tra mật khẩu hiện tại, thu hồi phiên cũ) | `200`, `400`, `401` |
| **11** | `GET /api/v1/users/me/orders` | `Authenticated` | Lấy lịch sử đơn hàng của người dùng (có phân trang) | `200`, `401` |
| **12** | `GET /api/v1/admin/users` | `ROLE_ADMIN` | Lọc & phân trang danh sách người dùng (`search`, `role`, `is_active`, `auth_provider`) | `200`, `401`, `403` |
| **13** | `GET /api/v1/admin/users/{userId}` | `ROLE_ADMIN` | Xem chi tiết tài khoản người dùng | `200`, `403`, `404` |
| **14** | `PATCH /api/v1/admin/users/{userId}/status` | `ROLE_ADMIN` | Khóa / Mở khóa tài khoản (`is_active`), thu hồi phiên nếu khóa | `200`, `400`, `403`, `404`, `409` |
| **15** | `PATCH /api/v1/admin/users/{userId}/role` | `ROLE_ADMIN` | Cập nhật vai trò `USER` / `ADMIN` | `200`, `400`, `403`, `404`, `409` |
| **16** | `POST /api/v1/admin/users/{userId}/unlock` | `ROLE_ADMIN` | Gỡ bỏ khóa tạm thời 15 phút (5 lần đăng nhập sai) | `200`, `403`, `404` |

*(Ghi chú: endpoint `POST /api/v1/auth/social` đã bị loại bỏ cùng WBS `7.1.3`.)*

### 5.2. Mẫu Payload Tiêu biểu

#### Đăng nhập (`POST /api/v1/auth/login`)
**Request:**
```json
{
  "email": "user@smartpc.vn",
  "password": "User@123",
  "remember_me": true
}
```
**Response (`200 OK`):**
```json
{
  "success": true,
  "status_code": 200,
  "message": "Đăng nhập thành công",
  "data": {
    "access_token": "eyJhbGciOiJIUzI1NiJ9...",
    "refresh_token": "9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d...",
    "token_type": "Bearer",
    "expires_in": 3600,
    "redirect_to": "/",
    "user": {
      "user_id": "u0000001-0000-0000-0000-000000000002",
      "name": "Nguyễn Văn An",
      "email": "user@smartpc.vn",
      "phone": "0901234567",
      "address": "45 Thái Hà, Đống Đa, Hà Nội",
      "role": "USER",
      "auth_provider": "LOCAL",
      "is_active": true
    }
  }
}
```

---

## 6. Quy chuẩn Giao diện Frontend (UI/UX & Header)

* **Screen 0 (`/login`, `/register`):** Thiết kế chia đôi 50/50 theo đúng `docs/screens/screen0.png` và `docs/stitch_prompts.md`: cột trái nền Navy đậm `#1A2332` chỉ gồm tiêu đề và dòng cam kết bảo hành / giao hàng (không giới thiệu tính năng, theo [DD-FRONTEND-UI-STANDARDS](./dd-frontend-ui-standards.md)); cột phải nền Trắng `#FFFFFF` gồm 2 tab `Đăng nhập` / `Đăng ký mới`, checkbox `Ghi nhớ đăng nhập (30 ngày)`, liên kết `Quên mật khẩu?`, và quick-fill demo cho kiểm thử nhanh. *(Không hiển thị nút đăng nhập Google/Facebook.)*
* **Đồng bộ Địa chỉ giao hàng trên `/register` & `/account`:** Form đăng ký (`AuthPage.tsx`) và form hồ sơ cá nhân (`AccountProfilePage.tsx`) sử dụng chung cụm trường địa chỉ chuẩn của Checkout (`DeliveryAddressFields.tsx` + `vietnamAddress.ts`): **Tỉnh / Thành phố** (`province`) $\rightarrow$ **Quận / Huyện** (`district`, lọc theo Tỉnh/TP) $\rightarrow$ **Địa chỉ nhận hàng chi tiết** (`street_address`). Giá trị gửi Backend ghép chuẩn hóa `${street_address}, ${district}, ${province}` (giữ nguyên hợp đồng `users.address`, `RegisterRequest.address`, `UpdateProfileRequest.address`). Địa chỉ là **tùy chọn theo cụm** trên `/register` và `/account`: để trống cả 3 trường vẫn hợp lệ (`address = undefined`), nhưng nếu nhập bất kỳ trường nào thì bắt buộc hoàn thành và kiểm tra cả 3 theo đúng quy tắc của Checkout (chọn Tỉnh/TP, Quận/Huyện, địa chỉ chi tiết `5–255` ký tự).
* **Tên đăng nhập tắt cho demo:** Ô email trên `/login` chấp nhận `admin` và gửi API thành `admin@demo.smartpc.vn` (tạo bởi `.\dev.cmd seed-users`). Hợp đồng `LoginRequest.email` không đổi.
* **Validation tức thời trên `/login` & `/register`:** Khi rời khỏi ô nhập (`onBlur`), nếu giá trị không hợp lệ thì ô hiện viền đỏ kèm lý do ngay bên dưới, không chờ bấm nút gửi; lỗi tự mất khi giá trị đã hợp lệ. Bấm gửi sẽ hiện mọi lỗi còn lại, focus ô sai đầu tiên và không gọi API. Quy tắc và thông báo trong `authValidation.ts` khớp với `LoginRequest` / `RegisterRequest`; số điện thoại (tùy chọn) dùng chung regex với Checkout. Form đăng nhập chỉ kiểm tra mật khẩu không trống, không kiểm tra độ mạnh. Cụm địa chỉ được kiểm tra khi rời khỏi cả cụm.
* **Số điện thoại trên `/account`:** dùng chung `validateOptionalPhone` với `/register`: để trống được, nếu nhập phải là số di động Việt Nam (`03`, `05`, `07`, `08`, `09` hoặc `+84`, đủ 10 số). Lỗi hiện dưới ô khi rời ô hoặc khi bấm lưu, và không gọi API. Backend kiểm tra cùng quy tắc ở `UpdateProfileRequest.phone`, trả `400 VALIDATION_ERROR`.
* **Bright Global Header 3 tầng (`App.tsx`):** Giữ nguyên toàn bộ 3 tầng sáng chuẩn `AGENTS.md §4`; nút `Đăng nhập` điều hướng tới `/login`; khi đã đăng nhập hiển thị tên người dùng + menu `Hồ sơ & Đơn hàng` (`/account`), `Portal Quản trị` (nếu `ADMIN`) và `Đăng xuất`; Tầng 3 Admin Submenu bổ sung mục `Quản lý tài khoản` (`/admin/users`).

---

## 7. Thiết kế Cơ sở Dữ liệu & Flyway Migration (`V14__auth_and_user_management.sql`)

> *Lưu ý tương thích ngược:* `V14` giữ nguyên không chỉnh sửa để tránh lệch checksum Flyway. Cột `auth_provider ENUM('LOCAL', 'GOOGLE', 'FACEBOOK')` và enum Java/TS `AuthProvider` giữ nguyên giá trị cũ để tương thích DB đã seed trước đó; mọi luồng đăng ký mới chỉ tạo `LOCAL`.

```sql
ALTER TABLE users
    MODIFY COLUMN password_hash VARCHAR(255) NULL,
    ADD COLUMN auth_provider ENUM('LOCAL', 'GOOGLE', 'FACEBOOK') NOT NULL DEFAULT 'LOCAL' AFTER role,
    ADD COLUMN provider_id VARCHAR(255) NULL AFTER auth_provider,
    ADD COLUMN avatar_url TEXT NULL AFTER provider_id,
    ADD COLUMN failed_login_attempts INT NOT NULL DEFAULT 0 AFTER is_active,
    ADD COLUMN locked_until TIMESTAMP NULL AFTER failed_login_attempts,
    ADD COLUMN last_login_at TIMESTAMP NULL AFTER locked_until,
    ADD COLUMN updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP AFTER created_at;

CREATE INDEX idx_users_role_active ON users (role, is_active);
CREATE INDEX idx_users_provider ON users (auth_provider, provider_id);

CREATE TABLE refresh_tokens (
    token_id VARCHAR(36) PRIMARY KEY DEFAULT (UUID()),
    user_id VARCHAR(36) NOT NULL,
    token_hash VARCHAR(64) UNIQUE NOT NULL,
    remember_me BOOLEAN NOT NULL DEFAULT false,
    expires_at TIMESTAMP NOT NULL,
    revoked BOOLEAN NOT NULL DEFAULT false,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_refresh_tokens_user FOREIGN KEY (user_id) REFERENCES users (user_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX idx_refresh_tokens_user ON refresh_tokens (user_id, revoked);

CREATE TABLE password_reset_tokens (
    reset_id VARCHAR(36) PRIMARY KEY DEFAULT (UUID()),
    user_id VARCHAR(36) NOT NULL,
    otp_code_hash VARCHAR(64) NOT NULL,
    expires_at TIMESTAMP NOT NULL,
    used BOOLEAN NOT NULL DEFAULT false,
    attempt_count INT NOT NULL DEFAULT 0,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_password_reset_user FOREIGN KEY (user_id) REFERENCES users (user_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX idx_password_reset_user ON password_reset_tokens (user_id, used, expires_at);
```

### 7.1. Tài khoản Admin cho cơ sở dữ liệu mới

**Hiện trạng:** Flyway **không** tạo tài khoản `ADMIN` nào trên DB mới. `V13` chèn `demo.customer@smartpc.vn` với `user_id = 'u0000001-0000-0000-0000-000000000001'`; `V14` dùng `INSERT IGNORE` chèn `admin@smartpc.vn` với cùng `user_id`, nên MySQL bỏ qua dòng này (chỉ có cảnh báo `1062 Duplicate entry`). Hai tài khoản `USER` còn lại trong `V14` vẫn được tạo.

**Quyết định:**
* Không sửa `V13` / `V14` (đổi checksum làm Flyway báo lỗi trên DB đang có).
* Không tạo Admin bằng migration: mật khẩu mặc định sẽ công khai trong repo, và migration chạy trên mọi môi trường, kể cả production và DB đang có.
* Tạo Admin là một bước thủ công sau khi Backend khởi động lần đầu, hướng dẫn ở `README.md` Mục 3.3:

| Môi trường | Cách tạo | Kết quả |
|---|---|---|
| Local / demo | `.\dev.cmd seed-users` (hoặc nạp `scripts/seed-demo-users.sql` qua `docker exec`) | `admin@demo.smartpc.vn` và `ha.le@demo.smartpc.vn` có role `ADMIN`; mật khẩu công khai |
| Production | Đăng ký tài khoản qua `/register` (xác thực OTP), rồi chạy `UPDATE users SET role = 'ADMIN' WHERE email = '<email>';` | Tài khoản đó thành `ADMIN` với mật khẩu do chủ tài khoản tự đặt |

`JwtAuthenticationFilter` đọc role từ DB ở mỗi request nên API có hiệu lực ngay; Frontend giữ role của lần đăng nhập trước, nên phải đăng xuất rồi đăng nhập lại. Các Admin tiếp theo được cấp quyền tại `/admin/users`.

---

## 8. Kịch bản Kiểm thử (Test Cases & Scenarios)

| Mã Test | Loại | Kịch bản kiểm thử | Đầu vào | Kết quả kỳ vọng |
| :--- | :---: | :--- | :--- | :--- |
| **`TC-AUTH-01`** | — | *(Đã thay bằng `TC-AUTH-14`, `17` trong [Sub-DD 7.1.8](./uc0-auth-security/dd-uc0-register-otp.md))* | — | Đăng ký qua OTP trước khi tạo `User` |
| **`TC-AUTH-02`** | — | *(Đã thay bằng `TC-AUTH-15` trong [Sub-DD 7.1.8](./uc0-auth-security/dd-uc0-register-otp.md))* | — | Đăng ký trùng Email trả `AUTH_EMAIL_ALREADY_EXISTS` (409) |
| **`TC-AUTH-03`** | Unit | Đăng nhập đúng thông tin (User & Admin) | Email + Password đúng, `is_active = true` | Trả về `AuthResponse`, reset `failedLoginAttempts = 0`, `redirect_to` = `/admin/dashboard` với Admin |
| **`TC-AUTH-04`** | Unit | Tài khoản bị Admin khóa (`is_active = false`) | Đăng nhập bằng tài khoản có `is_active = false` | Ném `BusinessException` mã `AUTH_ACCOUNT_BANNED` (403) |
| **`TC-AUTH-05`** | Unit | Đăng nhập sai mật khẩu 5 lần liên tiếp | 5 lần gọi `login` với sai password | 4 lần đầu báo `AUTH_INVALID_CREDENTIALS` (401); lần 5 đặt `locked_until` +15 phút, gửi email cảnh báo, báo `AUTH_ACCOUNT_TEMP_LOCKED` (423); lần 6 dù đúng mật khẩu vẫn chặn |
| **`TC-AUTH-06`** | — | *(Đã loại bỏ cùng WBS `7.1.3`)* | — | Không còn hỗ trợ đăng nhập mạng xã hội Google/Facebook |
| **`TC-AUTH-07`** | Unit | Refresh Token Rotation & Logout | `refresh()` với token hợp lệ và `logout()` | Token cũ bị `revoked = true`, trả cặp token mới; dùng lại token cũ bị từ chối `AUTH_REFRESH_TOKEN_REVOKED` (401) |
| **`TC-AUTH-08`** | Unit | Quên mật khẩu & Đặt lại mật khẩu bằng OTP | `forgotPassword()` rồi `resetPassword()` với OTP đúng / sai | OTP đúng đổi mật khẩu mới, mở khóa tạm thời, thu hồi refresh token; OTP sai tăng `attempt_count` và báo `AUTH_RESET_OTP_INVALID` |
| **`TC-AUTH-09`** | Unit | Admin khóa/mở khóa tài khoản (UC7) & chống tự khóa / khóa Admin cuối | `UserAdminService.updateUserStatus()` | Khóa user thu hồi refresh token & gửi email; tự khóa chính mình ném `USER_SELF_LOCK_FORBIDDEN`; khóa Admin cuối ném `USER_LAST_ADMIN_FORBIDDEN` |
| **`TC-AUTH-10`** | Unit | Cập nhật hồ sơ & Đổi mật khẩu User | `UserProfileService.updateMyProfile()` & `changeMyPassword()` | Cập nhật `name/phone/address`; đổi mật khẩu kiểm tra `current_password` và thu hồi refresh tokens |
| **`TC-AUTH-11`** | Security | Xác thực JWT & Phân quyền Role | `JwtTokenProvider` + `JwtAuthenticationFilter` | Token hợp lệ phân giải đúng `userId` & `ROLE_ADMIN`/`ROLE_USER`; user bị `is_active=false` không được cấp SecurityContext |
| **`TC-AUTH-12`** | Component | Địa chỉ giao hàng đồng bộ Checkout khi Đăng ký & Prefill | `AuthPage` chọn `TP. Hồ Chí Minh` -> `Quận 7` + `"123 Nguyễn Văn Linh"` rồi mở `/checkout`; thử để trống cả 3 trường hoặc nhập dở dang | Ghép đúng `"123 Nguyễn Văn Linh, Quận 7, TP. Hồ Chí Minh"` gửi `register()`; để trống gửi `address: undefined`; nhập dở dang bị chặn và báo lỗi inline; khi đã đăng nhập mở `/checkout` tự tách ngược đúng `province`, `district`, `street_address` |
| **`TC-AUTH-13`** | Component | Báo lỗi ngay khi rời ô nhập ở Đăng nhập / Đăng ký | Focus rồi blur ô trống hoặc sai định dạng; sửa lại; bấm gửi khi còn lỗi | Hiện `aria-invalid` + lý do dưới ô khi blur; lỗi mất khi sửa đúng; không gọi `login()` / `register()` khi còn lỗi |
| **`TC-AUTH-33`** | Thủ công (MySQL thật) | Đăng nhập sai song song | 40 yêu cầu sai mật khẩu cùng lúc cho một tài khoản | Đúng 4 yêu cầu `401`, còn lại `423`; `failed_login_attempts = 5`; chỉ gửi 1 email cảnh báo; mật khẩu đúng sau đó vẫn bị `423` |
| **`TC-AUTH-34`** | Component | Số điện thoại trên `/account` | Nhập `0123456789` rồi rời ô / bấm lưu; sửa thành `0901 234 567`; để trống | Sai: báo lỗi dưới ô, không gọi `updateProfile`. Đúng: gửi `0901234567`. Để trống: gửi `undefined` |
| **`TC-AUTH-35`** | Unit | `UpdateProfileRequest.phone` | `0123456789`, `0901234567`, `+84901234567`, chuỗi rỗng, `null` | Chỉ `0123456789` bị từ chối |
| **`TC-AUTH-36`** | Thủ công (MySQL trống) | DB mới sau Flyway | Chạy Backend trên DB trống | Mọi migration thành công, không có tài khoản `ADMIN` |
| **`TC-AUTH-37`** | Thủ công (MySQL trống) | Tạo Admin local / demo | Nạp `scripts/seed-demo-users.sql`, đăng nhập `admin@demo.smartpc.vn` / `admin123` | Đăng nhập có `role = ADMIN`; gọi `GET /api/v1/admin/users` trả `200` |
| **`TC-AUTH-38`** | Thủ công (MySQL trống) | Tạo Admin production | Đăng ký + OTP, gọi `GET /api/v1/admin/users`; chạy câu `UPDATE`, đăng nhập lại rồi gọi lại | Trước `UPDATE`: `403`. Sau `UPDATE`: `200` |
| **`TC-AUTH-39`** | Unit | `JwtTokenProvider` từ chối khóa rỗng / thiếu / quá ngắn | `null`, `""`, `"   "`, chuỗi 31 byte | Ném `IllegalStateException` ở mọi trường hợp; chuỗi >= 32 byte khởi tạo thành công |
| **`TC-AUTH-40`** | Security (`MockMvc`) | `/api/v1/auth/social` không còn `permitAll` | `POST /api/v1/auth/social` không kèm token | Trả `401 UNAUTHORIZED` |
| **`TC-AUTH-41`** | Security / Integration | Spring tests chạy không cần khóa mặc định trong `application.yml` | Chạy `mvn -f backend/pom.xml test` (và chạy riêng 4 `*IT` khi có Docker) với `@TestPropertySource` / `@ActiveProfiles("dev")` | Toàn bộ 7 `@WebMvcTest` và unit tests pass (CI `backend-ci.yml` không cần `JWT_SECRET`); 4 `*IT` (`CheckoutConcurrencyIT`, `OrderCancelConcurrencyIT`, `DashboardAnalyticsIT`, `ProductKeywordSearchIT`) có đủ cấu hình để chạy với Docker |
