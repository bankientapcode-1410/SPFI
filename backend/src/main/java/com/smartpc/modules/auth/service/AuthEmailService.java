package com.smartpc.modules.auth.service;

import com.smartpc.common.exception.BusinessException;
import com.smartpc.common.exception.ErrorCode;
import com.smartpc.common.mail.SmartPcEmailTemplate;
import com.smartpc.common.mail.SmartPcEmailTemplate.CalloutTone;
import com.smartpc.common.mail.SmartPcEmailTemplate.DetailRow;
import jakarta.annotation.Nullable;
import jakarta.mail.MessagingException;
import jakarta.mail.internet.MimeMessage;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.mail.javamail.MimeMessageHelper;
import org.springframework.scheduling.annotation.Async;
import org.springframework.stereotype.Service;

import java.nio.charset.StandardCharsets;
import java.util.List;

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
        sendOtp(
                toEmail,
                "[SmartPC] Mã xác thực đăng ký tài khoản",
                buildRegistrationOtpHtml(userName, otpCode, expiryMinutes)
        );
    }

    public void sendForgotPasswordOtpEmail(String toEmail, String userName, String otpCode, int expiryMinutes) {
        sendOtp(
                toEmail,
                "[SmartPC] Mã xác nhận (OTP) khôi phục mật khẩu",
                buildForgotPasswordOtpHtml(userName, otpCode, expiryMinutes)
        );
    }

    @Async
    public void sendAccountTempLockedEmail(String toEmail, String userName, int lockMinutes) {
        String subject = "[SmartPC] Cảnh báo bảo mật: Tài khoản tạm thời bị khóa " + lockMinutes + " phút";
        String html = buildAccountTempLockedHtml(toEmail, userName, lockMinutes);
        sendSafeHtml(toEmail, subject, html);
    }

    @Async
    public void sendAccountStatusChangedEmail(String toEmail, String userName, boolean active, String reason) {
        String subject = active
                ? "[SmartPC] Tài khoản của bạn đã được mở khóa"
                : "[SmartPC] Thông báo khóa tài khoản SmartPC";
        String html = buildAccountStatusChangedHtml(toEmail, userName, active, reason);
        sendSafeHtml(toEmail, subject, html);
    }

    private String buildRegistrationOtpHtml(String userName, String otpCode, int expiryMinutes) {
        String body = SmartPcEmailTemplate.greeting(userName)
                + "<p style=\"margin:0 0 12px;\">Mã xác thực đăng ký tài khoản SmartPC của bạn:</p>"
                + SmartPcEmailTemplate.otpBox(otpCode)
                + "<p style=\"margin:16px 0 0;\">Mã có hiệu lực trong <strong>" + expiryMinutes
                + " phút</strong>. Không chia sẻ mã này cho bất kỳ ai.</p>";
        return SmartPcEmailTemplate.renderDocument(
                "Xác thực tài khoản",
                body,
                "Nếu bạn không đăng ký tài khoản SmartPC, hãy bỏ qua email này.",
                SmartPcEmailTemplate.DEFAULT_MAX_WIDTH
        );
    }

    private String buildForgotPasswordOtpHtml(String userName, String otpCode, int expiryMinutes) {
        String body = SmartPcEmailTemplate.greeting(userName)
                + "<p style=\"margin:0 0 12px;\">Mã xác nhận (OTP) để đặt lại mật khẩu tài khoản SmartPC của bạn:</p>"
                + SmartPcEmailTemplate.otpBox(otpCode)
                + "<p style=\"margin:16px 0 0;\">Mã có hiệu lực trong <strong>" + expiryMinutes
                + " phút</strong>. Tuyệt đối không chia sẻ mã này cho bất kỳ ai.</p>";
        return SmartPcEmailTemplate.renderDocument(
                "Khôi phục mật khẩu",
                body,
                "Nếu bạn không yêu cầu đặt lại mật khẩu, hãy bỏ qua email này và kiểm tra bảo mật tài khoản.",
                SmartPcEmailTemplate.DEFAULT_MAX_WIDTH
        );
    }

    private String buildAccountTempLockedHtml(String toEmail, String userName, int lockMinutes) {
        String calloutBody = "Hệ thống phát hiện có <strong>5 lần đăng nhập sai mật khẩu liên tiếp</strong> vào tài khoản của bạn. "
                + "Để bảo vệ tài khoản, chức năng đăng nhập đã được tạm khóa trong <strong>" + lockMinutes + " phút</strong>.";
        String body = SmartPcEmailTemplate.greeting(userName)
                + SmartPcEmailTemplate.calloutHtml(
                        CalloutTone.WARNING,
                        "Tài khoản tạm thời bị khóa " + lockMinutes + " phút",
                        calloutBody
                )
                + SmartPcEmailTemplate.detailBox(List.of(
                        DetailRow.text("Tài khoản", toEmail),
                        DetailRow.text("Thời gian khóa", lockMinutes + " phút")
                ))
                + "<p style=\"margin:14px 0 0;\">Nếu đây không phải là bạn, vui lòng sử dụng tính năng "
                + "<strong>Quên mật khẩu</strong> để đặt lại mật khẩu mới ngay sau khi hết thời gian khóa.</p>";
        return SmartPcEmailTemplate.renderDocument(
                "Cảnh báo bảo mật",
                body,
                null,
                SmartPcEmailTemplate.DEFAULT_MAX_WIDTH
        );
    }

    private String buildAccountStatusChangedHtml(String toEmail, String userName, boolean active, String reason) {
        StringBuilder body = new StringBuilder();
        body.append(SmartPcEmailTemplate.greeting(userName));
        if (active) {
            body.append(SmartPcEmailTemplate.calloutText(
                    CalloutTone.SUCCESS,
                    "Tài khoản đã được mở khóa trở lại",
                    "Tài khoản SmartPC của bạn đã được Quản trị viên kích hoạt lại. Bạn có thể đăng nhập và tiếp tục sử dụng dịch vụ bình thường."
            ));
            body.append(SmartPcEmailTemplate.detailBox(List.of(
                    DetailRow.text("Tài khoản", toEmail),
                    DetailRow.text("Trạng thái", "Đang hoạt động")
            )));
        } else {
            body.append(SmartPcEmailTemplate.calloutText(
                    CalloutTone.DANGER,
                    "Tài khoản đã bị tạm ngừng hoạt động",
                    "Tài khoản SmartPC của bạn đã bị Quản trị viên tạm ngừng hoạt động do vi phạm chính sách hệ thống."
            ));
            body.append(SmartPcEmailTemplate.detailBox(List.of(
                    DetailRow.text("Tài khoản", toEmail),
                    DetailRow.text("Trạng thái", "Đã tạm ngừng hoạt động"),
                    DetailRow.multiline("Lý do", reason)
            )));
            body.append("<p style=\"margin:14px 0 0;\">Mọi phiên đăng nhập hiện tại của bạn đã được đăng xuất. ")
                    .append("Nếu bạn cho rằng đây là nhầm lẫn hoặc cần hỗ trợ khiếu nại, vui lòng liên hệ tổng đài <strong>")
                    .append(SmartPcEmailTemplate.SUPPORT_HOTLINE)
                    .append("</strong>.</p>");
        }
        return SmartPcEmailTemplate.renderDocument(
                "Thông báo tài khoản",
                body.toString(),
                null,
                SmartPcEmailTemplate.DEFAULT_MAX_WIDTH
        );
    }

    /**
     * Gửi đồng bộ, khác các email thông báo còn lại: không có mã thì người dùng không thể đi tiếp,
     * nên lỗi gửi phải được báo lại ngay.
     */
    private void sendOtp(String toEmail, String subject, String htmlBody) {
        if (!mailEnabled || mailSender == null) {
            log.warn("[AuthEmailService] Chức năng gửi mail đang tắt hoặc chưa cấu hình, không gửi được email '{}'", subject);
            throw new BusinessException(ErrorCode.AUTH_OTP_SEND_FAILED);
        }
        try {
            sendMimeHtml(toEmail, subject, htmlBody);
        } catch (Exception ex) {
            log.warn("[AuthEmailService] Không gửi được email '{}' tới {}: {}", subject, toEmail, ex.getMessage());
            throw new BusinessException(ErrorCode.AUTH_OTP_SEND_FAILED);
        }
    }

    private void sendSafeHtml(String toEmail, String subject, String htmlBody) {
        if (!mailEnabled || mailSender == null) {
            log.info("[AuthEmailService] Chức năng gửi mail đang tắt hoặc JavaMailSender chưa cấu hình. Bỏ qua gửi mail tới {}: {}",
                    toEmail, subject);
            return;
        }
        try {
            sendMimeHtml(toEmail, subject, htmlBody);
            log.info("[AuthEmailService] Đã gửi email HTML '{}' tới {}", subject, toEmail);
        } catch (Exception ex) {
            log.warn("[AuthEmailService] Không thể gửi email '{}' tới {} ({}). Hệ thống tiếp tục hoạt động bình thường.",
                    subject, toEmail, ex.getMessage());
        }
    }

    private void sendMimeHtml(String toEmail, String subject, String htmlBody) throws MessagingException {
        MimeMessage message = mailSender.createMimeMessage();
        MimeMessageHelper helper = new MimeMessageHelper(message, false, StandardCharsets.UTF_8.name());
        helper.setFrom(fromAddress);
        helper.setTo(toEmail);
        helper.setSubject(subject);
        helper.setText(htmlBody, true);
        mailSender.send(message);
    }
}
