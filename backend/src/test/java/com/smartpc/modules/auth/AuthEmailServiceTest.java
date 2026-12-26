package com.smartpc.modules.auth;

import com.smartpc.common.exception.BusinessException;
import com.smartpc.common.exception.ErrorCode;
import com.smartpc.modules.auth.service.AuthEmailService;
import jakarta.mail.Session;
import jakarta.mail.internet.MimeMessage;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.function.Executable;
import org.springframework.mail.MailSendException;
import org.springframework.mail.javamail.JavaMailSender;

import java.util.Properties;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

class AuthEmailServiceTest {

    private static final String FROM = "shop@smartpc.vn";

    private final JavaMailSender mailSender = mock(JavaMailSender.class);

    @Test
    @DisplayName("TC-AUTH-23, TC-MAIL-08: Email OTP đăng ký là HTML chuẩn SmartPC có mã, thời hạn và tên đã escape")
    void sendsRegistrationOtpHtml() throws Exception {
        MimeMessage message = new MimeMessage(Session.getInstance(new Properties()));
        when(mailSender.createMimeMessage()).thenReturn(message);

        service(mailSender, true).sendRegistrationOtpEmail("mock@gmail.com", "<b>An</b>", "042917", 5);

        verify(mailSender).send(message);
        message.saveChanges();
        String html = (String) message.getContent();
        assertTrue(message.getContentType().toLowerCase().startsWith("text/html"));
        assertTrue(html.contains("background:#1a2332"));
        assertTrue(html.contains("042917"));
        assertTrue(html.contains("5 phút"));
        assertTrue(html.contains("&lt;b&gt;An&lt;/b&gt;"));
        assertFalse(html.contains("<b>An</b>"));
        assertEquals(FROM, message.getFrom()[0].toString());
        assertFalse(message.getSubject().contains("042917"));
    }

    @Test
    @DisplayName("TC-AUTH-22, TC-AUTH-29: SMTP lỗi, thiếu JavaMailSender hoặc tắt mail đều báo AUTH_OTP_SEND_FAILED")
    void reportsOtpSendFailure() {
        when(mailSender.createMimeMessage()).thenReturn(new MimeMessage(Session.getInstance(new Properties())));
        doThrow(new MailSendException("down")).when(mailSender).send(any(MimeMessage.class));

        assertSendFails(service(mailSender, true));
        assertSendFails(service(null, true));
        assertSendFails(service(mailSender, false));
    }

    @Test
    @DisplayName("TC-AUTH-29, TC-MAIL-08: Email OTP quên mật khẩu là HTML chuẩn SmartPC có mã, thời hạn và escape tên")
    void sendsForgotPasswordOtpHtml() throws Exception {
        MimeMessage message = new MimeMessage(Session.getInstance(new Properties()));
        when(mailSender.createMimeMessage()).thenReturn(message);

        service(mailSender, true).sendForgotPasswordOtpEmail("mock@gmail.com", "<i>Nguyễn An</i>", "042917", 15);

        verify(mailSender).send(message);
        message.saveChanges();
        String html = (String) message.getContent();
        assertTrue(message.getContentType().toLowerCase().startsWith("text/html"));
        assertTrue(html.contains("background:#1a2332"));
        assertTrue(html.contains("Khôi phục mật khẩu"));
        assertTrue(html.contains("&lt;i&gt;Nguyễn An&lt;/i&gt;"));
        assertFalse(html.contains("<i>Nguyễn An</i>"));
        assertTrue(html.contains("042917"));
        assertTrue(html.contains("15 phút"));
        assertEquals(FROM, message.getFrom()[0].toString());
        assertFalse(message.getSubject().contains("042917"));
    }

    @Test
    @DisplayName("TC-MAIL-03: Admin khóa tài khoản gửi email HTML banner đỏ, escape lý do XSS và giữ xuống dòng")
    void sendsAccountLockedHtmlWithEscapedReason() throws Exception {
        MimeMessage message = new MimeMessage(Session.getInstance(new Properties()));
        when(mailSender.createMimeMessage()).thenReturn(message);

        service(mailSender, true).sendAccountStatusChangedEmail(
                "user@smartpc.vn",
                "<b>Nguyễn Văn An</b>",
                false,
                "<script>alert(1)</script> Boom hàng\nLần thứ 3"
        );

        verify(mailSender).send(message);
        message.saveChanges();
        String html = (String) message.getContent();
        assertTrue(message.getContentType().toLowerCase().startsWith("text/html"));
        assertEquals(FROM, message.getFrom()[0].toString());
        assertEquals("[SmartPC] Thông báo khóa tài khoản SmartPC", message.getSubject());
        assertTrue(html.contains("background:#1a2332"));
        assertTrue(html.contains("background:#fef2f2"));
        assertTrue(html.contains("&lt;b&gt;Nguyễn Văn An&lt;/b&gt;"));
        assertTrue(html.contains("user@smartpc.vn"));
        assertTrue(html.contains("Đã tạm ngừng hoạt động"));
        assertTrue(html.contains("Lý do"));
        assertTrue(html.contains("&lt;script&gt;alert(1)&lt;/script&gt; Boom hàng<br/>Lần thứ 3"));
        assertFalse(html.contains("<script>"));
        assertTrue(html.contains("1900 8899"));
    }

    @Test
    @DisplayName("TC-MAIL-04: Admin khóa tài khoản không nhập lý do thì ẩn dòng Lý do")
    void sendsAccountLockedHtmlWithoutBlankReason() throws Exception {
        MimeMessage message = new MimeMessage(Session.getInstance(new Properties()));
        when(mailSender.createMimeMessage()).thenReturn(message);

        service(mailSender, true).sendAccountStatusChangedEmail("user@smartpc.vn", "Nguyễn An", false, "   ");

        verify(mailSender).send(message);
        message.saveChanges();
        String html = (String) message.getContent();
        assertTrue(message.getContentType().toLowerCase().startsWith("text/html"));
        assertFalse(html.contains(">Lý do<"));
    }

    @Test
    @DisplayName("TC-MAIL-05: Admin mở khóa tài khoản gửi email HTML banner xanh lá")
    void sendsAccountUnlockedHtml() throws Exception {
        MimeMessage message = new MimeMessage(Session.getInstance(new Properties()));
        when(mailSender.createMimeMessage()).thenReturn(message);

        service(mailSender, true).sendAccountStatusChangedEmail("user@smartpc.vn", "Nguyễn An", true, null);

        verify(mailSender).send(message);
        message.saveChanges();
        String html = (String) message.getContent();
        assertTrue(message.getContentType().toLowerCase().startsWith("text/html"));
        assertEquals(FROM, message.getFrom()[0].toString());
        assertEquals("[SmartPC] Tài khoản của bạn đã được mở khóa", message.getSubject());
        assertTrue(html.contains("background:#ecfdf5"));
        assertTrue(html.contains("Đang hoạt động"));
        assertTrue(html.contains("user@smartpc.vn"));
    }

    @Test
    @DisplayName("TC-MAIL-06, TC-AUTH-23: Khóa tạm thời 5 lần sai gửi email HTML banner vàng, escape tên và dùng smartpc.mail.from")
    void sendsAccountTempLockedHtml() throws Exception {
        MimeMessage message = new MimeMessage(Session.getInstance(new Properties()));
        when(mailSender.createMimeMessage()).thenReturn(message);

        service(mailSender, true).sendAccountTempLockedEmail("mock@gmail.com", "<b>An</b>", 15);

        verify(mailSender).send(message);
        message.saveChanges();
        String html = (String) message.getContent();
        assertTrue(message.getContentType().toLowerCase().startsWith("text/html"));
        assertEquals(FROM, message.getFrom()[0].toString());
        assertTrue(message.getSubject().contains("15 phút"));
        assertTrue(html.contains("background:#1a2332"));
        assertTrue(html.contains("background:#fffbeb"));
        assertTrue(html.contains("&lt;b&gt;An&lt;/b&gt;"));
        assertFalse(html.contains("<b>An</b>"));
        assertTrue(html.contains("15 phút"));
        assertTrue(html.contains("Quên mật khẩu"));
    }

    @Test
    @DisplayName("TC-MAIL-07: Email thông báo khóa tài khoản cô lập lỗi SMTP và tôn trọng mailEnabled=false")
    void isolatesErrorsAndRespectsMailEnabledFlag() {
        assertDoesNotThrow(() -> service(mailSender, false).sendAccountStatusChangedEmail("a@b.com", "An", false, "Vi phạm"));
        assertDoesNotThrow(() -> service(null, true).sendAccountTempLockedEmail("a@b.com", "An", 15));
        verify(mailSender, never()).send(any(MimeMessage.class));

        when(mailSender.createMimeMessage()).thenReturn(new MimeMessage(Session.getInstance(new Properties())));
        doThrow(new MailSendException("SMTP down")).when(mailSender).send(any(MimeMessage.class));
        assertDoesNotThrow(() -> service(mailSender, true).sendAccountStatusChangedEmail("a@b.com", "An", false, "Vi phạm"));
    }

    private static AuthEmailService service(JavaMailSender sender, boolean enabled) {
        return new AuthEmailService(sender, FROM, enabled);
    }

    private static void assertSendFails(AuthEmailService service) {
        assertSendFails(() -> service.sendRegistrationOtpEmail("mock@gmail.com", "An", "123456", 5));
        assertSendFails(() -> service.sendForgotPasswordOtpEmail("mock@gmail.com", "An", "123456", 15));
    }

    private static void assertSendFails(Executable send) {
        BusinessException ex = assertThrows(BusinessException.class, send);
        assertEquals(ErrorCode.AUTH_OTP_SEND_FAILED.getCode(), ex.getErrorCode());
    }
}
