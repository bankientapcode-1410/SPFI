# SUB-DD `7.1.6`: OTP Quên mật khẩu an toàn & Cấu hình Mailtrap

> **Agent Context Card (Đọc nhanh phạm vi trước khi code)**
> * **Parent DD:** [dd-uc0-auth-security.md](../dd-uc0-auth-security.md) *(đọc Mục 4.1 `ErrorCode` và Mục 5 REST API khi cần)*
> * **WBS:** `7.1.6` — phần gửi và kiểm tra OTP của Quên mật khẩu
> * **Owned Files (Backend):** `auth/service/AuthService.java` (`forgotPassword`, `resetPassword`), `auth/service/AuthEmailService.java`, `auth/service/RegistrationService.java` (chỉ dùng chung hàm kiểm tra khoảng chờ), `auth/repository/PasswordResetTokenRepository.java`
> * **Owned Files (Frontend):** `features/auth/components/ForgotPasswordModal.tsx`
> * **File dùng chung cần sửa:** `application.yml`, `application-dev.yml`, `docker-compose.override.yml`, `docker-compose.prod.yml`, `.env.example`, `README.md` *(trước `v1.7` của `DD-LOCAL-DEV-AUTOMATION` là `docker-compose.yml`)*
> * **Test Target:** `AuthServiceTest`, `AuthEmailServiceTest`, `ForgotPasswordModal.test.tsx` (`TC-AUTH-27` $\rightarrow$ `TC-AUTH-32`)

* **Mã tài liệu:** `DD-UC0-FORGOT-PASSWORD-OTP` — **Phiên bản:** `v1.1` (xử lý lần lượt các yêu cầu song song)
* **Trạng thái:** Đã triển khai (User xác nhận 2026-12-25)

---

## 1. Mục tiêu & Phạm vi

Đưa việc gửi và kiểm tra OTP Quên mật khẩu về cùng mức an toàn với OTP đăng ký ([Sub-DD 7.1.8](./dd-uc0-register-otp.md)).

| Vấn đề trước đây | Cách xử lý |
|---|---|
| Không có khoảng chờ giữa hai lần gửi. Gọi liên tục làm Mailtrap từ chối (`550 Too many emails per second`), và mỗi mã mới lại cho thêm 5 lần đoán | Chờ **60 giây** giữa hai lần gửi cho cùng tài khoản |
| Email gửi `@Async`, lỗi chỉ ghi log. Người dùng thấy "đã gửi" trong khi mã cũ đã bị hủy | Gửi đồng bộ; lỗi thì báo `AUTH_OTP_SEND_FAILED` và rollback, mã cũ vẫn dùng được |
| Profile `dev` bật cứng `expose-dev-otp: true`, API trả luôn mã OTP. Docker cũng chạy profile `dev`, nên ai biết email đều đổi được mật khẩu | Mặc định **tắt**; bật khi cần bằng `EXPOSE_DEV_OTP=true` |
| `resetPassword` đọc mã không khóa. Nhiều yêu cầu song song cùng đọc một giá trị `attempt_count`, nên số lần đoán vượt giới hạn 5 | Khóa dòng tài khoản ở đầu cả `forgotPassword` và `resetPassword`, các yêu cầu cùng tài khoản được xử lý lần lượt (Mục 3.2) |

**Thay đổi quyết định cũ:** Sub-DD 7.1.8 Mục 1.1 ghi popup Quên mật khẩu giữ nguyên, tức vẫn hiện mã khi dev. Từ 2026-12-25 mã chỉ hiện khi bật `EXPOSE_DEV_OTP` hoặc ở chế độ demo offline.

### 1.1. Ngoài phạm vi
* Quy tắc mã không đổi: 6 chữ số, hiệu lực 15 phút, sai tối đa 5 lần. Hợp đồng request/response không đổi.
* Demo offline (backend tắt) giữ nguyên, vẫn hiện mã trên màn hình vì không có nơi gửi email.
* Email Quên mật khẩu gửi dạng HTML theo chuẩn chung [dd-email-html-template-standard.md](../dd-email-html-template-standard.md) (cập nhật 2026-12-26).

---

## 2. Sơ đồ Tuần tự

```mermaid
sequenceDiagram
    autonumber
    participant UI as ForgotPasswordModal
    participant Svc as AuthService
    participant DB as MySQL
    participant Mail as Mailtrap / Mailhog

    UI->>Svc: POST /auth/forgot-password (email)
    Svc->>DB: Tìm tài khoản, lấy mã gần nhất
    alt Không có tài khoản / bị khóa
        Svc-->>UI: 404 USER_NOT_FOUND / 403 AUTH_ACCOUNT_BANNED
    else Vừa gửi mã < 60 giây
        Svc-->>UI: 429 AUTH_OTP_RESEND_TOO_SOON
        UI->>UI: Sang bước nhập mã, kèm thông báo số giây còn lại
    else Hợp lệ
        Svc->>DB: Hủy mã cũ, lưu mã mới (SHA-256)
        Svc->>Mail: Gửi email OTP (đồng bộ)
        alt Gửi lỗi
            Svc->>DB: ROLLBACK (mã cũ còn hiệu lực)
            Svc-->>UI: 500 AUTH_OTP_SEND_FAILED, ở lại bước nhập email
        else Gửi được
            Svc-->>UI: 200, sang bước nhập mã
        end
    end
```

---

## 3. Logic Nội bộ

### 3.1. `AuthService.forgotPassword` (`@Transactional`)
1. Tìm tài khoản theo email, kiểm tra `is_active` (không đổi).
2. Lấy mã **gần nhất** của tài khoản qua `findTopByUser_UserIdOrderByCreatedAtDesc`, **kể cả mã đã dùng hoặc đã bị hủy**. Nếu chỉ xét mã còn hiệu lực thì nhập sai 5 lần sẽ được xin mã mới ngay, khoảng chờ mất tác dụng.
3. `created_at` của mã đó chưa quá 60 giây $\rightarrow$ `AUTH_OTP_RESEND_TOO_SOON`, thông báo kèm số giây còn lại.
4. Hủy mã cũ, lưu mã mới bằng `saveAndFlush` với `created_at = now` cắt tới giây (MySQL làm tròn `TIMESTAMP`), rồi gửi email.

Hàm kiểm tra khoảng chờ `AuthService.assertOtpCooldownPassed(...)` dùng chung cho cả `RegistrationService`.

### 3.2. Xử lý yêu cầu song song (`forgotPassword` và `resetPassword`)
Cả hai hàm bắt đầu bằng `findByEmailForUpdate(email)`, dùng chung với `login`: tra `user_id` theo email rồi nạp và khóa dòng tài khoản bằng `UserRepository.findByIdForUpdate` (`SELECT ... FOR UPDATE`). Các yêu cầu cùng tài khoản vì vậy được xử lý lần lượt:
* Sau 5 lần sai, mã bị đánh dấu `used`, mọi yêu cầu đang chờ nhận `AUTH_RESET_OTP_INVALID`.
* Một mã đúng gửi song song nhiều lần chỉ đổi mật khẩu được một lần.
* Xin mã song song nhiều lần chỉ gửi một email, các yêu cầu còn lại nhận `AUTH_OTP_RESEND_TOO_SOON`.

Hai hàm chạy ở `Isolation.READ_COMMITTED`. Ở mức mặc định `REPEATABLE READ`, yêu cầu chờ khóa xong vẫn đọc dữ liệu cũ, và gap lock trên `password_reset_tokens` gây deadlock. **Không** khóa bản ghi mã trước tài khoản: ngược thứ tự giữa hai hàm cũng gây deadlock.

Khóa được giữ đến khi gửi email xong, nên đăng nhập của riêng tài khoản đó phải chờ trong lúc gửi (vài giây với Mailtrap).

### 3.3. `AuthEmailService`
* `sendForgotPasswordOtpEmail` bỏ `@Async`, dùng chung hàm gửi `sendOtp(...)` với `sendRegistrationOtpEmail`: ném `AUTH_OTP_SEND_FAILED` khi SMTP lỗi, thiếu `JavaMailSender` hoặc `smartpc.mail.enabled = false`.
* Email cảnh báo khóa tạm và thông báo khóa/mở tài khoản vẫn `@Async`, lỗi chỉ ghi log.

### 3.4. Mã lỗi
Dùng lại `AUTH_OTP_RESEND_TOO_SOON` (`429`) và `AUTH_OTP_SEND_FAILED` (`500`) của Sub-DD 7.1.8, không thêm mã mới.

### 3.5. Giao diện (`ForgotPasswordModal.tsx`)
Khi nhận `AUTH_OTP_RESEND_TOO_SOON`, chuyển sang bước nhập mã và hiện thông báo. Mã vừa gửi vẫn dùng được, nên người dùng bấm `Quay lại` hoặc đóng popup rồi mở lại không bị kẹt ở bước nhập email. Các lỗi khác vẫn ở lại bước nhập email.

---

## 4. REST API

| Method & Endpoint | Quyền | Thay đổi | HTTP |
|---|:---:|---|---|
| `POST /api/v1/auth/forgot-password` | `Public` | Thêm `429`, `500`. `dev_otp_preview` chỉ có khi `EXPOSE_DEV_OTP=true` | `200`, `400`, `403`, `404`, `429`, `500` |

---

## 5. Cấu hình

```yaml
# application.yml
smartpc:
  auth:
    otp-resend-cooldown-seconds: 60
    expose-dev-otp: ${EXPOSE_DEV_OTP:false}
```

* `application-dev.yml`: bỏ `smartpc.auth.expose-dev-otp: true`, vì giá trị cứng này che mất biến môi trường.
* `docker-compose.override.yml` / `docker-compose.prod.yml`, `.env.example`: thêm `EXPOSE_DEV_OTP` (mặc định `false`; ép `"false"` ở `prod`).
* **Không** đặt `mail.smtp.auth: true` và **không** bỏ giá trị mặc định rỗng của `MAIL_USERNAME`/`MAIL_PASSWORD`: khi chưa điền Mailtrap, hệ thống phải gửi được qua Mailhog vốn không cần đăng nhập. JavaMail tự đăng nhập khi có username và password.
* `README.md`: thêm mục hướng dẫn Mailtrap (lấy thông tin SMTP, nơi `.env` được nạp, bảng lỗi thường gặp, chuyển sang Gmail thật).

Không thay đổi cơ sở dữ liệu. `idx_password_reset_user (user_id, ...)` đã đủ cho truy vấn mã gần nhất của một tài khoản.

---

## 6. Kịch bản Kiểm thử

| Mã Test | Loại | Kịch bản | Kết quả kỳ vọng |
|---|:---:|---|---|
| `TC-AUTH-27` | Unit | Xin mã lại trong 60 giây, kể cả khi mã trước đã bị hủy; xin lại sau 60 giây | Trong 60 giây: `AUTH_OTP_RESEND_TOO_SOON` kèm số giây, không hủy mã cũ, không gửi email. Sau 60 giây: gửi mã mới |
| `TC-AUTH-28` | Unit | Gửi email lỗi khi quên mật khẩu | `AuthService` để lỗi `AUTH_OTP_SEND_FAILED` thoát ra ngoài (transaction rollback) |
| `TC-AUTH-29` | Unit | SMTP lỗi, thiếu `JavaMailSender` hoặc tắt mail | `sendForgotPasswordOtpEmail` ném `AUTH_OTP_SEND_FAILED` |
| `TC-AUTH-30` | Unit | Cấu hình mặc định | `dev_otp_preview` là `null` |
| `TC-AUTH-31` | Component | `ForgotPasswordModal` nhận `429` / `500` | `429`: sang bước nhập mã kèm thông báo. `500`: ở lại bước nhập email kèm lỗi |
| `TC-AUTH-32` | Thủ công (MySQL thật) | Gửi song song 40 yêu cầu đặt lại mật khẩu với mã sai, rồi gửi mã đúng; gửi song song 10 yêu cầu cùng mã đúng; gửi song song 6 yêu cầu xin mã | Dừng ở `attempt_count = 5`, mã bị hủy, mã đúng sau đó bị từ chối. Mã đúng song song: đúng 1 yêu cầu thành công. Xin mã song song: đúng 1 yêu cầu `200`, còn lại `429`. Không có deadlock |

**Build gate:** `mvn test`, `npm --prefix frontend run test`, `npm --prefix frontend run build`.
