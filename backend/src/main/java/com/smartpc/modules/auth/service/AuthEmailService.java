package com.smartpc.modules.auth.service;

import com.smartpc.common.exception.BusinessException;
import com.smartpc.common.exception.ErrorCode;
import jakarta.annotation.Nullable;
import jakarta.mail.internet.MimeMessage;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.mail.javamail.MimeMessageHelper;
import org.springframework.scheduling.annotation.Async;
import org.springframework.stereotype.Service;
import org.springframework.web.util.HtmlUtils;

import java.nio.charset.StandardCharsets;

@Service
public class AuthEmailService {

    private static final Logger log = LoggerFactory.getLogger(AuthEmailService.class);

    private final JavaMailSender mailSender;
    private final String fromAddress;
    private final boolean mailEnabled;

    public AuthEmailService(
            @Nullable JavaMailSender mailSender,
            @Value("${smartpc.mail.from:no-reply@smartpc.vn}") String fromAddress,
            @Value("${smartpc.mail.enabled:true}") boolean mailEnabled
    ) {
        this.mailSender = mailSender;
        this.fromAddress = fromAddress;
        this.mailEnabled = mailEnabled;
    }

    public void sendRegistrationOtpEmail(String toEmail, String userName, String otpCode, int expiryMinutes) {
        sendOtp(toEmail, "[SmartPC] Mã xác thực đăng ký tài khoản",
                buildRegistrationOtpHtml(userName, otpCode, expiryMinutes), true);
    }

    /**
     * Gửi đồng bộ, khác các email còn lại: không có mã thì người dùng không thể đi tiếp,
     * nên lỗi gửi phải được báo lại ngay.
     */
    private void sendOtp(String toEmail, String subject, String body, boolean html) {
        if (!mailEnabled || mailSender == null) {
            log.warn("[AuthEmailService] Chức năng gửi mail đang tắt hoặc chưa cấu hình, không gửi được email '{}'", subject);
            throw new BusinessException(ErrorCode.AUTH_OTP_SEND_FAILED);
        }
        try {
            MimeMessage message = mailSender.createMimeMessage();
            MimeMessageHelper helper = new MimeMessageHelper(message, false, StandardCharsets.UTF_8.name());
            helper.setFrom(fromAddress);
            helper.setTo(toEmail);
            helper.setSubject(subject);
            helper.setText(body, html);
            mailSender.send(message);
        } catch (Exception ex) {
            log.warn("[AuthEmailService] Không gửi được email '{}' tới {}: {}", subject, toEmail, ex.getMessage());
            throw new BusinessException(ErrorCode.AUTH_OTP_SEND_FAILED);
        }
    }

    private String buildRegistrationOtpHtml(String userName, String otpCode, int expiryMinutes) {
        return """
                <!DOCTYPE html>
                <html lang="vi">
                <body style="margin:0;padding:24px;background:#f8fafc;font-family:Arial,sans-serif;color:#0f172a;">
                  <div style="max-width:480px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:16px;overflow:hidden;">
                    <div style="background:#1a2332;color:#ffffff;padding:20px 24px;font-size:20px;font-weight:bold;">SmartPC</div>
                    <div style="padding:24px;font-size:14px;line-height:1.6;">
                      <p style="margin:0 0 12px;">Xin chào <strong>%s</strong>,</p>
                      <p style="margin:0 0 16px;">Mã xác thực đăng ký tài khoản của bạn:</p>
                      <div style="background:#eff6ff;border:1px solid #bfdbfe;border-radius:12px;padding:16px;text-align:center;font-family:'Courier New',monospace;font-size:32px;font-weight:bold;letter-spacing:8px;color:#1a44d8;">%s</div>
                      <p style="margin:16px 0 0;">Mã có hiệu lực trong <strong>%d phút</strong>. Không chia sẻ mã này cho bất kỳ ai.</p>
                      <p style="margin:12px 0 0;color:#64748b;font-size:12px;">Nếu bạn không đăng ký tài khoản SmartPC, hãy bỏ qua email này.</p>
                    </div>
                  </div>
                </body>
                </html>
                """.formatted(HtmlUtils.htmlEscape(userName), otpCode, expiryMinutes);
    }

    @Async
    public void sendAccountTempLockedEmail(String toEmail, String userName, int lockMinutes) {
        String subject = "[SmartPC] Cảnh báo bảo mật: Tài khoản tạm thời bị khóa " + lockMinutes + " phút";
        String body = """
                Xin chào %s,

                Hệ thống phát hiện có 5 lần đăng nhập sai mật khẩu liên tiếp vào tài khoản SmartPC (%s).
                Để bảo vệ tài khoản của bạn, hệ thống đã tạm thời khóa đăng nhập trong %d phút.

                Nếu đây không phải là bạn, vui lòng sử dụng tính năng "Quên mật khẩu" để đặt lại mật khẩu mới ngay sau khi hết thời gian khóa.

                Trân trọng,
                Đội ngũ Bảo mật SmartPC
                """.formatted(userName, toEmail, lockMinutes);
        sendSafe(toEmail, subject, body);
    }

    public void sendForgotPasswordOtpEmail(String toEmail, String userName, String otpCode, int expiryMinutes) {
        String subject = "[SmartPC] Mã xác nhận (OTP) khôi phục mật khẩu";
        String body = """
                Xin chào %s,

                Mã xác nhận (OTP) để đặt lại mật khẩu tài khoản SmartPC của bạn là: %s

                Mã có hiệu lực trong %d phút. Tuyệt đối không chia sẻ mã này cho bất kỳ ai.

                Trân trọng,
                Đội ngũ SmartPC
                """.formatted(userName, otpCode, expiryMinutes);
        sendOtp(toEmail, subject, body, false);
    }

    @Async
    public void sendAccountStatusChangedEmail(String toEmail, String userName, boolean active, String reason) {
        String subject = active
                ? "[SmartPC] Tài khoản của bạn đã được mở khóa"
                : "[SmartPC] Thông báo khóa tài khoản SmartPC";
        String reasonLine = (reason != null && !reason.isBlank()) ? "Lý do: " + reason + "\n\n" : "";
        String body = active
                ? """
                  Xin chào %s,

                  Tài khoản SmartPC (%s) của bạn đã được Quản trị viên mở khóa trở lại. Bạn có thể đăng nhập và sử dụng dịch vụ bình thường.

                  Trân trọng,
                  Đội ngũ SmartPC
                  """.formatted(userName, toEmail)
                : """
                  Xin chào %s,

                  Tài khoản SmartPC (%s) của bạn đã bị Quản trị viên tạm ngừng hoạt động do vi phạm chính sách hệ thống.
                  %sVui lòng liên hệ tổng đài 1900 8899 nếu cần hỗ trợ khiếu nại.

                  Trân trọng,
                  Đội ngũ SmartPC
                  """.formatted(userName, toEmail, reasonLine);
        sendSafe(toEmail, subject, body);
    }

    private void sendSafe(String toEmail, String subject, String body) {
        if (mailSender == null) {
            log.info("[AuthEmailService] JavaMailSender chưa cấu hình. Bỏ qua gửi mail tới {}: {}", toEmail, subject);
            return;
        }
        try {
            SimpleMailMessage msg = new SimpleMailMessage();
            msg.setFrom(fromAddress);
            msg.setTo(toEmail);
            msg.setSubject(subject);
            msg.setText(body);
            mailSender.send(msg);
            log.info("[AuthEmailService] Đã gửi email '{}' tới {}", subject, toEmail);
        } catch (Exception ex) {
            log.warn("[AuthEmailService] Không thể gửi email '{}' tới {} ({}). Hệ thống tiếp tục hoạt động bình thường.",
                    subject, toEmail, ex.getMessage());
        }
    }
}
