package com.smartpc.modules.auth.service;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.scheduling.annotation.Async;
import org.springframework.stereotype.Service;

@Service
public class AuthEmailService {

    private static final Logger log = LoggerFactory.getLogger(AuthEmailService.class);

    private final JavaMailSender mailSender;

    @Value("${spring.mail.from:no-reply@smartpc.vn}")
    private String fromAddress;

    public AuthEmailService(@Autowired(required = false) JavaMailSender mailSender) {
        this.mailSender = mailSender;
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

    @Async
    public void sendForgotPasswordOtpEmail(String toEmail, String userName, String otpCode, int expiryMinutes) {
        String subject = "[SmartPC] Mã xác nhận (OTP) khôi phục mật khẩu";
        String body = """
                Xin chào %s,

                Mã xác nhận (OTP) để đặt lại mật khẩu tài khoản SmartPC của bạn là: %s

                Mã có hiệu lực trong %d phút. Tuyệt đối không chia sẻ mã này cho bất kỳ ai.

                Trân trọng,
                Đội ngũ SmartPC
                """.formatted(userName, otpCode, expiryMinutes);
        sendSafe(toEmail, subject, body);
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
