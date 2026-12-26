# Email Template Standard Rule

Mọi AI Agent khi tạo mới hoặc chỉnh sửa email gửi tới người dùng / khách hàng trong dự án **SmartPC** (tài khoản, bảo mật, OTP, đơn hàng, vận chuyển, thông báo...) **bắt buộc** tuân thủ chuẩn mẫu HTML dưới đây.

## 1. Bắt buộc HTML & Cấu hình gửi
1. **Không dùng văn bản thuần:** Mọi email hướng người dùng phải gửi bằng `MimeMessage` + `MimeMessageHelper(..., StandardCharsets.UTF_8.name())` với `setText(html, true)`. **Cấm** dùng `SimpleMailMessage` hay `setText(..., false)`.
2. **Người gửi chuẩn:** Luôn đọc địa chỉ `from` từ `smartpc.mail.from` (mặc định `no-reply@smartpc.vn`), không đọc `spring.mail.from` và không hardcode.
3. **Công tắc gửi & cô lập lỗi:** Luôn kiểm tra `!mailEnabled || mailSender == null` trước khi gửi.
   * Email chặn luồng bắt buộc (như OTP đăng ký, OTP quên mật khẩu): gửi đồng bộ, lỗi ném `BusinessException` (`AUTH_OTP_SEND_FAILED`).
   * Email thông báo (khóa/mở tài khoản, cảnh báo đăng nhập sai, xác nhận/trạng thái đơn hàng): gửi `@Async` (hoặc `AFTER_COMMIT`), lỗi chỉ ghi log / cập nhật trạng thái gửi, **không** làm hỏng hoặc rollback luồng chính.
4. **Tiêu đề (`Subject`):** Luôn bắt đầu bằng tiền tố `[SmartPC] `. **Cấm** đưa dữ liệu nhạy cảm (mã OTP, mật khẩu, token) vào tiêu đề.

## 2. Khung Giao diện Thống nhất (Inline CSS)
Tái sử dụng helper dùng chung `com.smartpc.common.mail.SmartPcEmailTemplate` (không lặp lại khung HTML rời rạc) để giữ giao diện đồng bộ và tương thích Gmail, Outlook, Mailtrap, Mailhog:
1. **Nền ngoài & Thẻ chính:**
   * `<body>`: `margin:0;padding:24px;background:#f8fafc;font-family:Arial,Helvetica,sans-serif;color:#0f172a;`
   * Card: `margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:16px;overflow:hidden;`
   * Độ rộng: `max-width:520px` (`DEFAULT_MAX_WIDTH`) cho email thông báo / tài khoản / OTP; `max-width:640px` (`WIDE_MAX_WIDTH`) cho email có bảng sản phẩm / đơn hàng.
2. **Header thương hiệu:** Nền Navy `#1a2332`, chữ trắng `#ffffff`, `padding:20px 24px`, gồm nhãn `SmartPC` (`20px`, đậm) và dòng ngữ cảnh nhỏ `#cbd5e1` (`13px`, VD: `Thông báo tài khoản`, `Cảnh báo bảo mật`, `Xác thực tài khoản`, `Xác nhận đơn hàng`).
3. **Lời chào & Nội dung:** `padding:24px;font-size:14px;line-height:1.6;color:#0f172a;`. Mở đầu bằng `Xin chào <strong>{tên}</strong>,` (tên rỗng/null fallback thành `Quý khách`).
4. **Banner ngữ nghĩa (`CalloutTone`):** bo góc `12px`, `padding:14px 16px`, `margin:16px 0`:
   * `INFO` (thông tin / xác nhận): nền `#eff6ff`, viền `#bfdbfe`, chữ nhấn `#1a44d8` / `#1e3a8a`.
   * `SUCCESS` (thành công / mở khóa / đã thanh toán): nền `#ecfdf5`, viền `#a7f3d0`, chữ `#065f46`.
   * `WARNING` (cảnh báo / khóa tạm thời): nền `#fffbeb`, viền `#fde68a`, chữ `#92400e`.
   * `DANGER` (nghiêm trọng / khóa tài khoản / hủy đơn): nền `#fef2f2`, viền `#fecaca`, chữ `#991b1b`.
5. **Khối mã OTP (`otpBox`) & Bảng chi tiết (`detailBox`):**
   * Mã OTP đặt trong hộp `#eff6ff`, viền `#bfdbfe`, bo góc `12px`, font monospace `32px`, `letter-spacing:8px`, màu `#1a44d8`.
   * Thông tin dạng `Nhãn : Giá trị` (tài khoản, trạng thái, lý do, mã vận đơn...) đặt trong `detailBox` nền `#f8fafc`, viền `#e2e8f0`, bố cục `<table>`; ẩn hoàn toàn dòng khi giá trị rỗng/null.
6. **Chân trang chuẩn (Footer):** Nền `#f8fafc`, `border-top:1px solid #e2e8f0`, `padding:16px 24px`, `font-size:12px`, `color:#64748b`; luôn có chữ ký `Đội ngũ SmartPC`, hotline `1900 8899` và ghi chú email gửi tự động.

## 3. Quy tắc An toàn & Nội dung
1. **Chống XSS 100%:** Mọi chuỗi động (tên người nhận, email, lý do, địa chỉ, ghi chú, tên sản phẩm, mã vận đơn...) phải đi qua `SmartPcEmailTemplate.escape(...)` (hoặc `escapeMultiline(...)` khi cần giữ xuống dòng `\n` $\rightarrow$ `<br/>`).
2. **Không lộ dữ liệu nội bộ:** Tuyệt đối không đưa ghi chú nội bộ (`admin_note`), mã lỗi nội bộ, stack trace, tên biến môi trường hay mật khẩu vào email.
3. **Inline CSS thuần:** Không dùng `<script>`, stylesheet ngoài hay ảnh trỏ tới `localhost`.

Thiết kế chi tiết: `docs/detail-design/dd-email-html-template-standard.md`.
