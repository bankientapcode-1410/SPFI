# SUB-DD `7.1.8`: Xác thực Email bằng OTP khi Đăng ký

> **Agent Context Card (Đọc nhanh phạm vi trước khi code)**
> * **Parent DD:** [dd-uc0-auth-security.md](../dd-uc0-auth-security.md) *(đọc Mục 4.1 `ErrorCode` và Mục 5 REST API khi cần)*
> * **WBS:** `7.1.8` — Xác thực email bằng OTP trước khi tạo tài khoản
> * **Owned Files (Backend):** `V17__pending_registrations.sql`, `auth/entity/PendingRegistration.java`, `auth/repository/PendingRegistrationRepository.java`, `auth/service/RegistrationService.java`, `auth/service/AuthService.java` (bỏ `register`, chuyển `issueTokens` thành `public`), `auth/service/AuthEmailService.java`, `auth/controller/AuthController.java`, DTO `VerifyRegistrationRequest`, `ResendRegistrationOtpRequest`, `RegistrationPendingResponse`
> * **Owned Files (Frontend):** `features/auth/components/RegisterOtpStep.tsx`, `features/auth/components/OtpCodeInput.tsx`, `features/auth/pages/AuthPage.tsx`, `features/auth/types/auth.types.ts`, `services/authService.ts` (kèm `authService.register.test.ts`), `stores/useAuthStore.ts`
> * **File dùng chung cần sửa:** `ErrorCode.java` (5 mã), `SecurityConfig.java` (2 đường dẫn public), `application.yml`, `application-dev.yml`, `docker-compose.override.yml`, `docker-compose.prod.yml`, `.env.example` *(trước `v1.7` của `DD-LOCAL-DEV-AUTOMATION` là `docker-compose.yml`)*
> * **Test Target:** `RegistrationServiceTest`, `AuthEmailServiceTest`, `OtpCodeInput.test.tsx`, `RegisterOtpStep.test.tsx`, `AuthPage.test.tsx`, `authService.register.test.ts` (`TC-AUTH-14` $\rightarrow$ `TC-AUTH-26`)

* **Mã tài liệu:** `DD-UC0-REGISTER-OTP` — **Phiên bản:** `v1.0`
* **Trạng thái:** Đã triển khai (User xác nhận 2026-12-25)

---

## 1. Mục tiêu & Phạm vi

Trước đây `POST /api/v1/auth/register` tạo tài khoản và cấp token ngay, không kiểm tra người đăng ký có sở hữu email hay không. Chức năng này thêm bước nhập mã OTP gửi qua email; chỉ khi mã đúng mới tạo tài khoản.

### 1.1. Quyết định đã chốt với User (2026-12-25)

| Chủ đề | Quyết định |
|---|---|
| Thời điểm tạo tài khoản | Sau khi OTP đúng. Trước đó thông tin nằm ở bảng tạm `pending_registrations` |
| Quy tắc OTP | 6 chữ số, hiệu lực **5 phút**, sai tối đa **5 lần**, gửi lại sau **60 giây**, mã cũ mất hiệu lực khi có mã mới |
| Sau khi xác thực | Tự đăng nhập, về trang đang xem dở (`?redirect=`) hoặc trang chủ |
| Vị trí UI | Thay form đăng ký tại chỗ ở cột phải, cột giới thiệu bên trái giữ nguyên |
| Ô nhập | 6 ô riêng, tự nhảy ô, dán được cả mã |
| Gửi mail khi test | **Mailtrap** (sandbox online), áp dụng cho **mọi email** của hệ thống; không cấu hình thì về Mailhog |
| Đăng ký lại email đã có tài khoản | Vẫn bị chặn `409`. Khi test dùng địa chỉ Gmail giả bất kỳ, sandbox nhận hết |
| Hiện OTP trên màn hình khi dev | **Không**. Popup Quên mật khẩu cũng tắt mặc định từ [Sub-DD 7.1.6](./dd-uc0-forgot-password-otp.md) |
| Mẫu email | HTML có thương hiệu MTPC |
| Demo offline (backend tắt) | Vẫn đủ các bước OTP, mã hiện trên màn hình kèm nhãn `Demo offline` |

### 1.2. Ngoài phạm vi
* Tài khoản đã tồn tại không phải xác thực lại. Luồng Đăng nhập không đổi; Quên mật khẩu xem [Sub-DD 7.1.6](./dd-uc0-forgot-password-otp.md).
* Không gửi email ra Gmail thật. Muốn gửi thật sau này chỉ cần đổi biến `MAIL_*`, không sửa code.
* Chưa giới hạn tổng số mã mỗi giờ cho một email; hiện chỉ có khoảng chờ 60 giây giữa hai lần gửi.

---

## 2. Sơ đồ Lớp & Tuần tự

### 2.1. Class Diagram
```mermaid
classDiagram
    class AuthController {
        +register(RegisterRequest) ApiResponse~RegistrationPendingResponse~
        +verifyRegistration(VerifyRegistrationRequest) ApiResponse~AuthResponse~
        +resendRegistrationOtp(ResendRegistrationOtpRequest) ApiResponse~RegistrationPendingResponse~
    }
    class RegistrationService {
        +startRegistration(RegisterRequest) RegistrationPendingResponse
        +verify(VerifyRegistrationRequest) AuthResponse
        +resendOtp(ResendRegistrationOtpRequest) RegistrationPendingResponse
        +purgeStaleRegistrations() int
    }
    class PendingRegistrationRepository {
        +findByIdForUpdate(String) Optional~PendingRegistration~
        +findTopByEmailOrderByLastSentAtDesc(String) Optional~PendingRegistration~
        +deleteByEmail(String) int
        +deleteByLastSentAtBefore(LocalDateTime) int
    }
    class PendingRegistration {
        -String registrationId
        -String name
        -String email
        -String passwordHash
        -String phone
        -String address
        -String otpCodeHash
        -LocalDateTime otpExpiresAt
        -Integer attemptCount
        -LocalDateTime lastSentAt
        -LocalDateTime createdAt
    }
    class AuthEmailService {
        +sendRegistrationOtpEmail(String toEmail, String name, String otp, int expiryMinutes) void
    }
    class AuthService {
        +issueTokens(User, boolean rememberMe) AuthResponse
    }
    AuthController --> RegistrationService
    RegistrationService --> PendingRegistrationRepository
    RegistrationService --> UserRepository
    RegistrationService --> AuthEmailService
    RegistrationService --> AuthService : cấp token sau khi tạo User
    PendingRegistrationRepository --> PendingRegistration
```

### 2.2. Sequence Diagram
```mermaid
sequenceDiagram
    autonumber
    participant UI as AuthPage / RegisterOtpStep
    participant API as AuthController
    participant Svc as RegistrationService
    participant DB as MySQL
    participant Mail as Mailtrap / Mailhog

    UI->>API: POST /auth/register (thông tin đăng ký)
    API->>Svc: startRegistration
    Svc->>DB: Email đã có trong users?
    alt Đã có
        Svc-->>UI: 409 AUTH_EMAIL_ALREADY_EXISTS
    else Vừa gửi mã tới email này < 60 giây
        Svc-->>UI: 429 AUTH_OTP_RESEND_TOO_SOON
    else Hợp lệ
        Svc->>DB: INSERT pending_registrations (password BCrypt, OTP SHA-256)
        Svc->>Mail: Gửi email OTP (đồng bộ)
        alt Gửi lỗi
            Svc->>DB: ROLLBACK
            Svc-->>UI: 500 AUTH_OTP_SEND_FAILED, ở lại form
        else Gửi được
            Svc-->>UI: 200 registration_id
            UI->>UI: Thay form bằng bước nhập OTP
        end
    end

    UI->>API: POST /auth/register/verify (registration_id, otp_code)
    API->>Svc: verify
    Svc->>DB: SELECT ... FOR UPDATE theo registration_id
    alt Sai mã
        Svc->>DB: attempt_count + 1
        Svc-->>UI: 400 AUTH_REGISTER_OTP_INVALID (còn N lần)
    else Hết hạn hoặc đã sai 5 lần
        Svc-->>UI: 400 AUTH_REGISTER_OTP_EXPIRED
    else Đúng mã
        Svc->>DB: INSERT users, DELETE pending theo email
        Svc-->>UI: 201 AuthResponse
        UI->>UI: Lưu phiên, gộp giỏ hàng khách, chuyển trang
    end
```

---

## 3. Logic Nội bộ

### 3.1. `startRegistration` (`@Transactional`)
1. Chuẩn hóa email (`trim` + chữ thường), kiểm tra `password == confirm_password`.
2. Email đã có trong `users` $\rightarrow$ `AUTH_EMAIL_ALREADY_EXISTS`.
3. Bản ghi mới nhất của email có `last_sent_at` chưa quá 60 giây $\rightarrow$ `AUTH_OTP_RESEND_TOO_SOON`, thông báo kèm số giây còn lại.
4. Sinh OTP bằng `SecureRandom` (`%06d`), lưu bản ghi mới với `registration_id` ngẫu nhiên. Mật khẩu lưu BCrypt, OTP lưu SHA-256; không lưu và không ghi log giá trị gốc.
5. Gửi email đồng bộ. Lỗi gửi làm rollback, nên người dùng bấm lại được ngay, không vướng khoảng chờ.

**Vì sao mỗi lần đăng ký là một bản ghi riêng:** nếu ghi đè theo email, người khác có thể gửi `/register` với cùng email và mật khẩu của họ; chủ email nhập mã xong sẽ có tài khoản mang mật khẩu của người lạ. Vì mã gắn với `registration_id`, mã của lần đăng ký này không dùng được cho lần khác.

### 3.2. `verify` (`@Transactional(noRollbackFor = BusinessException.class)`)
Thứ tự kiểm tra trên bản ghi đã khóa `PESSIMISTIC_WRITE` (tránh gửi nhiều yêu cầu song song để vượt giới hạn 5 lần):
1. Không có bản ghi $\rightarrow$ `AUTH_REGISTRATION_NOT_FOUND`.
2. `attempt_count >= 5` hoặc `otp_expires_at` đã qua $\rightarrow$ `AUTH_REGISTER_OTP_EXPIRED`.
3. Sai mã $\rightarrow$ tăng `attempt_count`. Còn lượt thì `AUTH_REGISTER_OTP_INVALID` kèm số lần còn lại; vừa hết lượt thì `AUTH_REGISTER_OTP_EXPIRED`.
4. Đúng mã nhưng email vừa được tạo tài khoản ở nơi khác $\rightarrow$ `AUTH_EMAIL_ALREADY_EXISTS`. Vi phạm `UNIQUE(users.email)` khi lưu cũng quy về mã này.
5. Tạo `User` (`role = USER`, `auth_provider = LOCAL`, `is_active = true`, `last_login_at = now`), xóa mọi bản ghi tạm của email, trả `issueTokens(user, false)`.

### 3.3. `resendOtp` (`@Transactional`)
Khóa bản ghi, kiểm tra khoảng chờ 60 giây, sinh mã mới, đặt `attempt_count = 0`, `otp_expires_at = now + 5 phút`, `last_sent_at = now`, rồi gửi email. Gửi lỗi thì rollback: mã cũ còn hạn vẫn dùng được. Cho phép gửi lại cả khi mã cũ đã hết hạn.

### 3.4. Dọn dữ liệu tạm
`purgeStaleRegistrations()` chạy mỗi giờ (`@Scheduled`), xóa bản ghi có `last_sent_at` quá 24 giờ để không giữ thông tin cá nhân của người bỏ dở.

### 3.5. Mã lỗi mới (`ErrorCode.java`)

| Mã lỗi | HTTP | Thông báo mặc định |
|---|:---:|---|
| `AUTH_REGISTER_OTP_INVALID` | `400` | `"Mã OTP không chính xác"` (kèm số lần còn lại) |
| `AUTH_REGISTER_OTP_EXPIRED` | `400` | `"Mã OTP đã hết hạn hoặc nhập sai quá 5 lần. Vui lòng gửi lại mã mới"` |
| `AUTH_REGISTRATION_NOT_FOUND` | `404` | `"Yêu cầu đăng ký không còn hiệu lực. Vui lòng đăng ký lại"` |
| `AUTH_OTP_RESEND_TOO_SOON` | `429` | `"Vui lòng đợi trước khi yêu cầu mã mới"` (kèm số giây) |
| `AUTH_OTP_SEND_FAILED` | `500` | `"Không gửi được email chứa mã OTP. Vui lòng thử lại sau"` |

> [!IMPORTANT]
> `AUTH_OTP_SEND_FAILED` phải là `500` với body JSON, **không dùng `502`/`503`/`504`**. `isBackendOfflineError()` ở frontend coi 502–504 không có `error_code` là backend tắt và chuyển sang demo offline ([chi tiết](../uc5-product-catalog/dd-uc5-admin-api-errors.md#31-isbackendofflineerror)), khi đó người dùng sẽ thấy mã trên màn hình và tạo ra tài khoản giả trong trình duyệt.

### 3.6. Email
* `sendRegistrationOtpEmail` **không** `@Async`, ném `AUTH_OTP_SEND_FAILED` khi SMTP lỗi, khi thiếu `JavaMailSender` hoặc khi `smartpc.mail.enabled = false`. OTP Quên mật khẩu gửi cùng cách ([Sub-DD 7.1.6](./dd-uc0-forgot-password-otp.md)); các email khác giữ cách gửi hiện tại.
* `MimeMessage` UTF-8, tiêu đề `[MTPC] Mã xác thực đăng ký tài khoản`. Nội dung: tên người nhận (escape HTML), mã 6 số cỡ lớn, thời hạn 5 phút, lời nhắc không chia sẻ mã và bỏ qua nếu không phải mình đăng ký.
* **Sửa lỗi có sẵn:** `AuthEmailService` đọc `spring.mail.from` (không tồn tại) nên `MAIL_FROM` không có tác dụng; đổi sang `smartpc.mail.from` như `OrderEmailService`.

### 3.7. Cấu hình

```yaml
# application.yml
smartpc:
  auth:
    register-otp:
      expiration-minutes: 5
      resend-cooldown-seconds: 60
      retention-hours: 24

# application-dev.yml
spring:
  mail:
    host: ${MAIL_HOST:localhost}
    port: ${MAIL_PORT:1025}
    username: ${MAIL_USERNAME:}
    password: ${MAIL_PASSWORD:}
    properties:
      mail.smtp.starttls.enable: true   # chỉ dùng khi máy chủ hỗ trợ, Mailhog bỏ qua
```

* `docker-compose.override.yml`: đặt `MAIL_HOST: ${MAIL_HOST:-mailhog}`, `MAIL_PORT: ${MAIL_PORT:-1025}`; `docker-compose.yml` / `docker-compose.prod.yml` cấu hình `MAIL_USERNAME`, `MAIL_PASSWORD`, `MAIL_FROM` (bắt buộc ở `prod`).
* `.env.example`: thêm nhóm `MAIL_*` để trống kèm hướng dẫn lấy thông tin SMTP trong Mailtrap (Sandbox $\rightarrow$ SMTP Settings). User tự điền vào `.env`; file này đã nằm trong `.gitignore`.
* **Giới hạn của Mailtrap miễn phí:** hai email gửi cách nhau vài giây có thể bị từ chối (`550 Too many emails per second`), khi đó API trả `AUTH_OTP_SEND_FAILED`; chờ khoảng 10 giây rồi thử lại. Mỗi lần gửi mất khoảng 4 giây.

---

## 4. REST API

| Method & Endpoint | Quyền | Mô tả | HTTP |
|---|:---:|---|---|
| `POST /api/v1/auth/register` | `Public` | **Đổi hợp đồng:** gửi OTP, chưa tạo tài khoản, không trả token | `200`, `400`, `409`, `429`, `500` |
| `POST /api/v1/auth/register/verify` | `Public` | Kiểm tra OTP, tạo tài khoản và đăng nhập | `201`, `400`, `404`, `409` |
| `POST /api/v1/auth/register/resend` | `Public` | Gửi mã mới | `200`, `404`, `429`, `500` |

`RegisterRequest` không đổi. Response của `register` và `resend`:
```json
{
  "success": true,
  "status_code": 200,
  "message": "Mã xác thực đã được gửi tới email của bạn",
  "data": {
    "registration_id": "5b0c6c1e-6f0e-4c55-9d53-0a7f6f0f9b11",
    "email": "mock.user@gmail.com",
    "expires_in_seconds": 300,
    "resend_after_seconds": 60
  }
}
```

Request của `verify` (`otp_code` khớp `^\d{6}$`); `resend` chỉ gồm `registration_id`. `verify` trả `AuthResponse` như đăng nhập.
```json
{ "registration_id": "5b0c6c1e-6f0e-4c55-9d53-0a7f6f0f9b11", "otp_code": "482917" }
```

---

## 5. Giao diện (`AuthPage.tsx`, cột phải)

```text
+---------------------------------+
| <- Quay lại sửa thông tin       |
|                                 |
| Xác thực email                  |
| Mã 6 số đã gửi tới              |
| mo***@gmail.com                 |
|                                 |
| [4] [8] [2] [_] [ ] [ ]         |
| Mã có hiệu lực trong 5 phút     |
|                                 |
| Gửi lại mã (58s)                |
| [          Xác nhận           ] |
+---------------------------------+
```

* Trong bước OTP, hai tab `Đăng nhập` / `Đăng ký mới` được ẩn. `Quay lại sửa thông tin` trở về form với dữ liệu còn nguyên.
* **`OtpCodeInput`:** chỉ nhận số; gõ xong nhảy ô kế; `Backspace` ở ô trống lùi về ô trước; `←` `→` di chuyển; dán chuỗi có 6 số thì điền đủ 6 ô. Ô đầu có `autocomplete="one-time-code"`, mọi ô có `inputMode="numeric"` và `aria-label="Chữ số thứ n"`.
* **`Xác nhận`** chỉ bật khi đủ 6 số, `Enter` cũng gửi. Không tự gửi khi vừa gõ xong số thứ 6.
* **Sai mã:** viền đỏ, hiện lý do, xóa 6 ô, focus ô đầu. `AUTH_REGISTRATION_NOT_FOUND` và `AUTH_EMAIL_ALREADY_EXISTS` đưa về form kèm thông báo.
* **`Gửi lại mã`** khóa và đếm ngược 60 giây; gửi xong xóa 6 ô và đếm lại. Bộ đếm tính theo mốc thời gian nên không lệch khi đổi tab trình duyệt.
* Không hiện mã khi có backend, kể cả môi trường dev.
* Tải lại trang giữa chừng thì phải điền lại form (theo quyết định ở Mục 1.1).

**State:** `useAuthStore.register()` trả `RegistrationPending` và không đặt phiên; thêm `verifyRegistration()` (đặt phiên, gộp giỏ hàng khách) và `resendRegistrationOtp()`.

**Demo offline:** `authService` giữ đăng ký tạm trong bộ nhớ với `registration_id` tiền tố `mock-reg-`, cùng quy tắc 5 phút / 5 lần / 60 giây; response có thêm `offline_otp` để UI hiện mã kèm nhãn `Demo offline`. Mã đăng ký do backend thật cấp thì không xử lý bằng dữ liệu giả: mất kết nối giữa chừng chỉ báo lỗi kết nối.

---

## 6. Cơ sở Dữ liệu (`V17__pending_registrations.sql`)

```sql
CREATE TABLE pending_registrations (
    registration_id VARCHAR(36) PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    email VARCHAR(255) NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    phone VARCHAR(20) NULL,
    address TEXT NULL,
    otp_code_hash VARCHAR(64) NOT NULL,
    otp_expires_at TIMESTAMP NOT NULL,
    attempt_count INT NOT NULL DEFAULT 0,
    last_sent_at TIMESTAMP NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX idx_pending_registrations_email ON pending_registrations (email, last_sent_at);
CREATE INDEX idx_pending_registrations_last_sent ON pending_registrations (last_sent_at);
```

> **Số migration:** chức năng này dùng `V17`; `V18` thuộc UC9 (`V18__loyalty_rate_50k.sql`), UC7 dùng `V20__admin_order_management.sql` (`V19` là `V19__reset_mock_embeddings_pending.sql`). Flyway từ chối file có số nhỏ hơn bản đã áp dụng, nên phải merge theo thứ tự `V17` → `V18` → `V19` → `V20`.

---

## 7. Kịch bản Kiểm thử

| Mã Test | Loại | Kịch bản | Kết quả kỳ vọng |
|---|:---:|---|---|
| `TC-AUTH-14` | Unit | Đăng ký hợp lệ | Lưu bản ghi tạm (mật khẩu, OTP đã băm), gửi 1 email, **không** tạo `User`, không trả token |
| `TC-AUTH-15` | Unit | Email đã có tài khoản | `AUTH_EMAIL_ALREADY_EXISTS`, không gửi email |
| `TC-AUTH-16` | Unit | Đăng ký lại cùng email trong 60 giây | `AUTH_OTP_RESEND_TOO_SOON` |
| `TC-AUTH-17` | Unit | OTP đúng | Tạo `User`, xóa bản ghi tạm, trả `AuthResponse` |
| `TC-AUTH-18` | Unit | Sai 5 lần rồi nhập đúng | 4 lần đầu `INVALID` kèm số lần còn lại, lần 5 `EXPIRED`, nhập đúng sau đó vẫn bị từ chối |
| `TC-AUTH-19` | Unit | OTP quá 5 phút | `AUTH_REGISTER_OTP_EXPIRED` |
| `TC-AUTH-20` | Unit | Gửi lại mã | Mã cũ mất hiệu lực, `attempt_count = 0`; gọi lại trong 60 giây bị `429` |
| `TC-AUTH-21` | Unit | Hai lần đăng ký cùng email, dùng mã của lần này cho lần kia | `AUTH_REGISTER_OTP_INVALID` |
| `TC-AUTH-22` | Unit | SMTP lỗi, thiếu `JavaMailSender` hoặc tắt mail | `AUTH_OTP_SEND_FAILED` với HTTP `500` |
| `TC-AUTH-23` | Unit | Nội dung email | HTML có mã, thời hạn; tên chứa thẻ HTML được escape; người gửi lấy từ `smartpc.mail.from` |
| `TC-AUTH-24` | Component | `OtpCodeInput` | Nhảy ô, `Backspace`, dán 6 số, bỏ ký tự không phải số |
| `TC-AUTH-25` | Component | Luồng trên `AuthPage` | Form $\rightarrow$ OTP $\rightarrow$ đăng nhập và chuyển trang; `Quay lại` giữ dữ liệu; đếm ngược khóa nút gửi lại; mã không hiện khi có backend |
| `TC-AUTH-26` | Component | Demo offline | Hiện mã kèm nhãn `Demo offline`, nhập đúng thì tạo tài khoản demo |

`TC-AUTH-01`, `TC-AUTH-02` trong `AuthServiceTest` được thay bằng `TC-AUTH-14`, `TC-AUTH-15`, `TC-AUTH-17`.

**Kiểm tra thủ công:** điền `MAIL_*` của Mailtrap, đăng ký bằng một địa chỉ Gmail giả, lấy mã trong hộp thư Mailtrap, nhập mã và xác nhận đã đăng nhập.

**Build gate:** `mvn test`, `npm --prefix frontend run test`, `npm --prefix frontend run build`.
