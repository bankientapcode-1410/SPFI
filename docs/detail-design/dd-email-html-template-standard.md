# TÀI LIỆU THIẾT KẾ CHI TIẾT (DETAILED DESIGN)
## Chuẩn Mẫu Email HTML SmartPC & Chuyển đổi Thư Thông báo Khóa Tài khoản

* **Mã tài liệu:** `DD-EMAIL-HTML-TEMPLATE-STANDARD`
* **Phiên bản:** `v1.0`
* **Trạng thái:** Đã triển khai (User đã xác nhận 2026-12-26 — đồng bộ toàn bộ `AuthEmailService`, giữ nguyên `OrderEmailService`)
* **Package Backend:** `com.smartpc.common.mail`, `com.smartpc.modules.auth.service` *(và áp dụng làm chuẩn cho `com.smartpc.modules.order.service` cùng các module gửi email sau này)*
* **Thư mục Frontend:** Không thay đổi
* **Use-Case liên quan:** `UC0` (khóa tạm thời 15 phút khi sai mật khẩu 5 lần, OTP đăng ký, OTP quên mật khẩu), `UC7` (Admin khóa/mở khóa tài khoản `is_active`, email trạng thái đơn hàng `7.8.3`), `UC4` (email xác nhận đơn hàng `7.7.5`)
* **Liên kết WBS:** Cắt ngang `7.1`, `7.7`, `7.8`
* **Rule / Memory liên quan:** `.agents/rules/email-template-standard.md`, `AGENTS.md` Mục 9, `GEMINI.md` Mục 9, `.agents/rules/quality-gates.md` (Cổng 1B)
* **DD Check:** PASS (2026-12-26) — đã đối chiếu: `sdd.md`, `dd-uc0-auth-security.md`, `dd-uc0-register-otp.md`, `dd-uc0-forgot-password-otp.md`, `dd-uc4-order-confirmation-email.md`, `dd-uc7-order-status-email.md`, code (`AuthEmailService`, `OrderEmailService`, `UserAdminService`, `AuthService`, `AuthEmailServiceTest`)

---

## 1. Tổng quan & Mục tiêu Kỹ thuật

### 1.1. Hiện trạng & Vấn đề
Rà soát toàn bộ các luồng gửi email trong Backend (`AuthEmailService`, `OrderEmailService`) cho thấy sự không đồng nhất:

| Email | Class / Method hiện có | Định dạng hiện tại | Tham chiếu / Ghi chú |
|---|---|---|---|
| Xác thực OTP đăng ký | `AuthEmailService.sendRegistrationOtpEmail` | HTML (`MimeMessage`, header Navy `#1a2332`, card trắng bo `16px`, hộp OTP xanh `#eff6ff`) | `DD-UC0-REGISTER-OTP` |
| Xác nhận đơn hàng | `OrderEmailService.sendOrderConfirmationEmail` | HTML (`MimeMessage`, card trắng `640px`, banner trạng thái xanh/đỏ, bảng sản phẩm) | `DD-UC4` (`7.7.5`) |
| **Admin khóa / mở khóa tài khoản** | `AuthEmailService.sendAccountStatusChangedEmail` | **Văn bản thuần (`SimpleMailMessage`)** | Gọi từ `UserAdminService.updateUserStatus` (`UC7`) |
| **Khóa tạm thời 15 phút (sai 5 lần)** | `AuthEmailService.sendAccountTempLockedEmail` | **Văn bản thuần (`SimpleMailMessage`)** | Gọi từ `AuthService.login` (`UC0`) |
| OTP quên mật khẩu | `AuthEmailService.sendForgotPasswordOtpEmail` | **Văn bản thuần (`MimeMessage`, `html=false`)** | `DD-UC0-FORGOT-PASSWORD-OTP` (`7.1.6`) |

Ngoài ra, `AuthEmailService.sendSafe(...)` hiện chỉ kiểm tra `mailSender == null`, chưa kiểm tra `mailEnabled` (`smartpc.mail.enabled`) như `sendOtp(...)` và `OrderEmailService`.

### 1.2. Mục tiêu
1. **Chuẩn hóa mẫu Email HTML dùng chung (`SmartPcEmailTemplate`):** Hợp nhất ngôn ngữ thiết kế của email OTP đăng ký (header Navy `#1a2332`, card trắng bo `16px` trên nền `#f8fafc`, hộp mã OTP `#eff6ff`) và email xác nhận đơn hàng (banner ngữ nghĩa xanh/đỏ, bố cục thông tin rõ ràng, chống XSS bằng `HtmlUtils.htmlEscape`).
2. **Chuyển thư thông báo khóa/mở khóa tài khoản sang HTML:** Nâng cấp `sendAccountStatusChangedEmail` (Admin khóa & mở khóa) và `sendAccountTempLockedEmail` (khóa tạm 15 phút) sang HTML UTF-8 qua `MimeMessage`, tuân thủ kiểm tra `!mailEnabled || mailSender == null` nhưng vẫn giữ cơ chế `@Async` cô lập lỗi (không ném ngoại lệ ra luồng nghiệp vụ).
3. **Đồng bộ email OTP trong `AuthEmailService` (phương án đề xuất, chờ User chốt ở Bước 5):** Chuyển `sendForgotPasswordOtpEmail` sang HTML và tái sử dụng `SmartPcEmailTemplate` cho `sendRegistrationOtpEmail` để 100% email trong hệ thống thống nhất một chuẩn.
4. **Đưa chuẩn chung vào Memory / Rules dự án:** Lưu quy chuẩn dài hạn vào `.agents/rules/email-template-standard.md`, tóm tắt vào `AGENTS.md` Mục 9 & `GEMINI.md` Mục 9, và gắn vào bảng đối chiếu Cổng 1B trong `.agents/rules/quality-gates.md`.

**Ngoài phạm vi:** Không thay đổi REST API, Request/Response DTO, CSDL/Flyway, `ErrorCode`, phân quyền hay giao diện Frontend.

### 1.3. Cấu trúc File & Package

```text
backend/src/main/java/com/smartpc/
├── common/mail/
│   └── SmartPcEmailTemplate.java           # MỚI: Helper dựng khung HTML chuẩn SmartPC, callout, detailBox, otpBox, escape
└── modules/auth/service/
    └── AuthEmailService.java               # CẬP NHẬT: Chuyển sendSafe -> MimeMessage HTML; dựng HTML cho khóa/mở tài khoản (+ OTP)

backend/src/test/java/com/smartpc/
├── common/mail/
│   └── SmartPcEmailTemplateTest.java       # MỚI: Unit test khung HTML, escape XSS, multiline, null-safety
└── modules/auth/
    └── AuthEmailServiceTest.java           # CẬP NHẬT: Kiểm tra HTML, UTF-8, escape XSS, mailEnabled=false cho tất cả email auth

.agents/rules/
├── email-template-standard.md              # MỚI: Quy chuẩn Email HTML SmartPC (memory chuẩn của dự án)
└── quality-gates.md                        # CẬP NHẬT: Tham chiếu thêm AGENTS.md Mục 9 ở Cổng 1B
AGENTS.md                                   # CẬP NHẬT: Thêm Mục 9 Quy chuẩn Mẫu Email HTML
GEMINI.md                                   # CẬP NHẬT: Đồng bộ byte-for-byte với AGENTS.md
docs/detail-design/uc0-auth-security/
└── dd-uc0-forgot-password-otp.md           # CẬP NHẬT (nếu đồng bộ OTP quên mật khẩu sang HTML): bỏ ghi chú văn bản thuần ở §1.1
```

---

## 2. Thiết kế Sơ đồ Lớp (Class Diagram)

```mermaid
classDiagram
    class CalloutTone {
        <<enumeration>>
        INFO
        SUCCESS
        WARNING
        DANGER
        +bgColor() String
        +borderColor() String
        +accentColor() String
        +textColor() String
    }

    class DetailRow {
        <<record>>
        +String label
        +String value
        +boolean multiline
    }

    class SmartPcEmailTemplate {
        <<utility>>
        +int DEFAULT_MAX_WIDTH = 520
        +int WIDE_MAX_WIDTH = 640
        +String SUPPORT_HOTLINE = "1900 8899"
        +escape(String value) String
        +escapeMultiline(String value) String
        +greeting(String recipientName) String
        +calloutText(CalloutTone tone, String title, String message) String
        +calloutHtml(CalloutTone tone, String title, String safeBodyHtml) String
        +otpBox(String otpCode) String
        +detailBox(List~DetailRow~ rows) String
        +renderDocument(String headerSubtitle, String bodyHtml, String footerNote, int maxWidth) String
    }

    class AuthEmailService {
        -JavaMailSender mailSender
        -String fromAddress
        -boolean mailEnabled
        +sendRegistrationOtpEmail(String toEmail, String userName, String otpCode, int expiryMinutes) void
        +sendForgotPasswordOtpEmail(String toEmail, String userName, String otpCode, int expiryMinutes) void
        +sendAccountTempLockedEmail(String toEmail, String userName, int lockMinutes) void
        +sendAccountStatusChangedEmail(String toEmail, String userName, boolean active, String reason) void
        -sendOtp(String toEmail, String subject, String htmlBody) void
        -sendSafeHtml(String toEmail, String subject, String htmlBody) void
    }

    class UserAdminService {
        +updateUserStatus(String adminUserId, String targetUserId, UpdateUserStatusRequest request) AdminUserDTO
    }

    class AuthService {
        +login(LoginRequest request) AuthResponse
        +forgotPassword(ForgotPasswordRequest request) ForgotPasswordResponse
    }

    SmartPcEmailTemplate --> CalloutTone
    SmartPcEmailTemplate --> DetailRow
    AuthEmailService --> SmartPcEmailTemplate : uses
    UserAdminService --> AuthEmailService : sendAccountStatusChangedEmail
    AuthService --> AuthEmailService : sendAccountTempLockedEmail / sendForgotPasswordOtpEmail
```

---

## 3. Thiết kế Sơ đồ Tuần tự (Sequence Diagram)

```mermaid
sequenceDiagram
    autonumber
    participant Caller as UserAdminService / AuthService
    participant MailSvc as AuthEmailService (@Async)
    participant Tpl as SmartPcEmailTemplate
    participant SMTP as JavaMailSender (Mailtrap / Mailhog)

    Caller->>MailSvc: sendAccountStatusChangedEmail(email, name, active, reason)<br/>hoặc sendAccountTempLockedEmail(email, name, lockMinutes)
    MailSvc->>Tpl: Dựng HTML (greeting + callout + detailBox + renderDocument)<br/>Escape toàn bộ dữ liệu động (chống XSS)
    Tpl-->>MailSvc: Chuỗi HTML UTF-8 hoàn chỉnh
    alt !mailEnabled || mailSender == null
        MailSvc->>MailSvc: Log info & bỏ qua an toàn (không ném exception)
    else Có cấu hình SMTP
        MailSvc->>SMTP: createMimeMessage() + MimeMessageHelper(UTF-8, html=true)<br/>setFrom(smartpc.mail.from), send(message)
        alt SMTP thành công
            SMTP-->>MailSvc: 250 OK
            MailSvc->>MailSvc: Log info gửi thành công
        else SMTP lỗi
            SMTP-->>MailSvc: MailException
            MailSvc->>MailSvc: Log warn & bỏ qua (cô lập lỗi, không làm hỏng luồng chính)
        end
    end
```

---

## 4. Thiết kế Chi tiết Chuẩn Chung & Logic Nội bộ

### 4.1. Chuẩn Chung Mẫu Email HTML SmartPC (sẽ lưu vào Memory / Rules)

| Thành phần | Quy chuẩn bắt buộc |
|---|---|
| **Định dạng gửi** | Bắt buộc `MimeMessage` + `MimeMessageHelper(..., StandardCharsets.UTF_8.name())` với `setText(html, true)`. Cấm dùng `SimpleMailMessage` hay văn bản thuần cho email gửi tới người dùng. |
| **Người gửi & Công tắc** | `from` lấy từ `smartpc.mail.from` (mặc định `no-reply@smartpc.vn`); kiểm tra `!mailEnabled \|\| mailSender == null` trước khi gửi. |
| **Tiêu đề (`Subject`)** | Luôn có tiền tố `[SmartPC] `; **cấm** đưa dữ liệu nhạy cảm (mã OTP, mật khẩu, token) vào tiêu đề. |
| **Khung giao diện (Inline CSS)** | Nền ngoài `#f8fafc` (`padding:24px;font-family:Arial,Helvetica,sans-serif;color:#0f172a;`). Card giữa `#ffffff`, `border:1px solid #e2e8f0`, `border-radius:16px`, `overflow:hidden`. Độ rộng: `520px` cho email tài khoản/OTP/thông báo; `640px` cho email có bảng dữ liệu (đơn hàng). |
| **Header thương hiệu** | Nền Navy `#1a2332`, chữ trắng `#ffffff`, `padding:20px 24px`, gồm tiêu đề `SmartPC` (`20px`, đậm) và nhãn ngữ cảnh nhỏ màu `#cbd5e1` (`13px`, VD: `Thông báo tài khoản`, `Cảnh báo bảo mật`, `Xác thực tài khoản`). |
| **Banner ngữ nghĩa (Callout)** | Bo góc `12px`, `padding:14px 16px`, `margin:16px 0`: **INFO** (`#eff6ff` / `#bfdbfe` / `#1a44d8`), **SUCCESS** (`#ecfdf5` / `#a7f3d0` / `#065f46`), **WARNING** (`#fffbeb` / `#fde68a` / `#92400e`), **DANGER** (`#fef2f2` / `#fecaca` / `#991b1b`). |
| **Khối thông tin chi tiết** | `detailBox` nền `#f8fafc`, viền `1px solid #e2e8f0`, bo góc `10px`, dùng `<table>` để hiển thị thẳng hàng các cặp `Nhãn : Giá trị` trên Gmail/Outlook. |
| **Chân trang chuẩn (Footer)** | Nền `#f8fafc`, `border-top:1px solid #e2e8f0`, `padding:16px 24px`, `font-size:12px`, `color:#64748b`: ghi chú ngữ cảnh (nếu có), chữ ký `Đội ngũ SmartPC`, hotline `1900 8899`, và dòng thông báo email gửi tự động. |
| **An toàn & Null-safety** | 100% giá trị động đi qua `SmartPcEmailTemplate.escape(...)` (hoặc `escapeMultiline(...)` cho lý do nhiều dòng). Tên người nhận rỗng/null fallback thành `"Quý khách"`. Cấm `<script>`, stylesheet ngoài, ảnh phụ thuộc `localhost`, và cấm đưa dữ liệu nội bộ (`admin_note`, stack trace, mã lỗi nội bộ) vào email. |

### 4.2. Thiết kế Chi tiết Từng Mẫu Email trong `AuthEmailService`

| Email | Tiêu đề (`Subject`) | Header Subtitle | Callout Tone & Trọng tâm | Khối chi tiết (`detailBox`) | Chế độ gửi |
|---|---|---|---|---|---|
| **Admin khóa tài khoản** (`active = false`) | `[SmartPC] Thông báo khóa tài khoản SmartPC` | `Thông báo tài khoản` | `DANGER`: Tài khoản đã bị Quản trị viên tạm ngừng hoạt động do vi phạm chính sách hệ thống. | `Tài khoản`: email; `Trạng thái`: `Đã tạm ngừng hoạt động`; `Lý do`: hiện khi `reason` không rỗng (escape + giữ xuống dòng). Kèm hướng dẫn liên hệ `1900 8899`. | `@Async`, `sendSafeHtml` (cô lập lỗi) |
| **Admin mở khóa tài khoản** (`active = true`) | `[SmartPC] Tài khoản của bạn đã được mở khóa` | `Thông báo tài khoản` | `SUCCESS`: Tài khoản đã được Quản trị viên mở khóa trở lại, có thể đăng nhập bình thường. | `Tài khoản`: email; `Trạng thái`: `Đang hoạt động`. | `@Async`, `sendSafeHtml` (cô lập lỗi) |
| **Khóa tạm thời 5 lần sai** | `[SmartPC] Cảnh báo bảo mật: Tài khoản tạm thời bị khóa {N} phút` | `Cảnh báo bảo mật` | `WARNING`: Phát hiện 5 lần đăng nhập sai mật khẩu liên tiếp; khóa tạm thời `{N} phút`. | `Tài khoản`: email; `Thời gian khóa`: `{N} phút`. Kèm khuyến nghị dùng *"Quên mật khẩu"* nếu không phải chủ tài khoản. | `@Async`, `sendSafeHtml` (cô lập lỗi) |
| **OTP đăng ký** | `[SmartPC] Mã xác thực đăng ký tài khoản` | `Xác thực tài khoản` | `otpBox(otpCode)` (khối xanh `#eff6ff`, mã 6 số cỡ `32px`), hiệu lực `{N} phút`, nhắc không chia sẻ mã. | — | Đồng bộ `sendOtp` (lỗi ném `AUTH_OTP_SEND_FAILED`) |
| **OTP quên mật khẩu** *(đề xuất đồng bộ)* | `[SmartPC] Mã xác nhận (OTP) khôi phục mật khẩu` | `Khôi phục mật khẩu` | `otpBox(otpCode)`, hiệu lực `{N} phút`, nhắc tuyệt đối không chia sẻ mã. | — | Đồng bộ `sendOtp` (lỗi ném `AUTH_OTP_SEND_FAILED`) |

### 4.3. Chính sách Xử lý Lỗi & Null-safety
* `sendSafeHtml(...)`: nếu `!mailEnabled || mailSender == null` $\rightarrow$ ghi log info và kết thúc an toàn (không ném exception, không gọi `mailSender.send(...)`). Nếu `mailSender.send(...)` ném lỗi $\rightarrow$ ghi log warn và kết thúc an toàn.
* `sendOtp(...)`: giữ nguyên cơ chế đồng bộ — nếu `!mailEnabled || mailSender == null` hoặc SMTP lỗi $\rightarrow$ ném `BusinessException(ErrorCode.AUTH_OTP_SEND_FAILED)`.
* `userName` null hoặc trắng $\rightarrow$ fallback `"Quý khách"`. `reason` null hoặc chỉ gồm khoảng trắng $\rightarrow$ ẩn hoàn toàn dòng `Lý do` trong `detailBox`.

---

## 5. Đặc tả REST API

Không tạo mới và không thay đổi hợp đồng REST API, DTO hay `ErrorCode`. Các endpoint hiện có kích hoạt email tương ứng:

| Endpoint | Quyền | Kích hoạt Email |
|---|:---:|---|
| `PATCH /api/v1/admin/users/{userId}/status` | `ROLE_ADMIN` | `AuthEmailService.sendAccountStatusChangedEmail(...)` |
| `POST /api/v1/auth/login` (sai lần thứ 5) | `Public` | `AuthEmailService.sendAccountTempLockedEmail(...)` |
| `POST /api/v1/auth/register` & `/register/resend` | `Public` | `AuthEmailService.sendRegistrationOtpEmail(...)` |
| `POST /api/v1/auth/forgot-password` | `Public` | `AuthEmailService.sendForgotPasswordOtpEmail(...)` |

---

## 6. Thiết kế Cơ sở Dữ liệu & Indexing

Không phát sinh thay đổi bảng, cột, chỉ mục hay Flyway migration.

---

## 7. Kịch bản Kiểm thử (Test Cases)

| Mã Test | Lớp Test | Kịch bản | Kết quả kỳ vọng |
|---|---|---|---|
| **`TC-MAIL-01`** | `SmartPcEmailTemplateTest` | Dựng khung chuẩn với header subtitle, callout, `detailBox`, footer note | HTML có `<!DOCTYPE html>`, `lang="vi"`, header `#1a2332` SmartPC, footer `1900 8899`, đúng tone màu, `max-width` theo tham số |
| **`TC-MAIL-02`** | `SmartPcEmailTemplateTest` | Chống XSS & `escapeMultiline` + null-safety tên người nhận | `<script>`, `<b>`, `"` bị escape thành `&lt;...&gt;`; `\n` trong lý do thành `<br/>`; tên `null`/rỗng hiển thị `Quý khách` |
| **`TC-MAIL-03`** | `AuthEmailServiceTest` | `sendAccountStatusChangedEmail(..., active=false, reason="<script>Boom</script>\nLần 3")` | Gửi `MimeMessage` `text/html; charset=UTF-8`, `from` theo cấu hình, banner `DANGER` (`#fef2f2`), chứa email, chứa lý do đã escape và `<br/>`, chứa hotline `1900 8899` |
| **`TC-MAIL-04`** | `AuthEmailServiceTest` | `sendAccountStatusChangedEmail(..., active=false, reason="   ")` (không có lý do) | Gửi HTML hợp lệ, **không** hiển thị nhãn `Lý do` rỗng |
| **`TC-MAIL-05`** | `AuthEmailServiceTest` | `sendAccountStatusChangedEmail(..., active=true, reason=null)` (mở khóa) | Gửi `MimeMessage` `text/html`, tiêu đề mở khóa, banner `SUCCESS` (`#ecfdf5`), hiển thị trạng thái `Đang hoạt động` |
| **`TC-MAIL-06`** | `AuthEmailServiceTest` | `sendAccountTempLockedEmail("mock@gmail.com", "<b>An</b>", 15)` | Gửi `MimeMessage` `text/html`, `from` theo cấu hình, banner `WARNING` (`#fffbeb`), chứa `15 phút`, escape tên `&lt;b&gt;An&lt;/b&gt;`, khuyến nghị Quên mật khẩu |
| **`TC-MAIL-07`** | `AuthEmailServiceTest` | Cô lập lỗi & công tắc `mailEnabled=false` cho `sendSafeHtml` | Khi `mailEnabled=false`, `mailSender=null` hoặc `mailSender.send` ném `MailSendException`: không ném exception ra ngoài, không gọi SMTP khi tắt mail |
| **`TC-MAIL-08`** | `AuthEmailServiceTest` | Cập nhật `TC-AUTH-23` & `TC-AUTH-29` cho OTP đăng ký & OTP quên mật khẩu | Cả hai gửi `MimeMessage` `text/html` UTF-8 có hộp OTP `#eff6ff`, escape tên, `Subject` không chứa mã OTP, SMTP lỗi vẫn ném `AUTH_OTP_SEND_FAILED` |
