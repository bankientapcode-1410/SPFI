package com.smartpc.modules.auth;

import com.smartpc.common.exception.BusinessException;
import com.smartpc.common.exception.ErrorCode;
import com.smartpc.modules.auth.service.AuthEmailService;
import jakarta.mail.Session;
import jakarta.mail.internet.MimeMessage;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.function.Executable;
import org.mockito.ArgumentCaptor;
import org.springframework.mail.MailSendException;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSender;

import java.util.Properties;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

class AuthEmailServiceTest {

    private static final String FROM = "shop@smartpc.vn";

    private final JavaMailSender mailSender = mock(JavaMailSender.class);

    @Test
    @DisplayName("TC-AUTH-23: Email OTP là HTML có mã, thời hạn, người gửi theo cấu hình và tên đã escape")
    void sendsBrandedHtml() throws Exception {
        MimeMessage message = new MimeMessage(Session.getInstance(new Properties()));
        when(mailSender.createMimeMessage()).thenReturn(message);

        service(mailSender, true).sendRegistrationOtpEmail("mock@gmail.com", "<b>An</b>", "042917", 5);

        verify(mailSender).send(message);
        message.saveChanges();
        String html = (String) message.getContent();
        assertTrue(message.getContentType().toLowerCase().startsWith("text/html"));
        assertTrue(html.contains("042917"));
        assertTrue(html.contains("5 phút"));
        assertTrue(html.contains("&lt;b&gt;An&lt;/b&gt;"));
        assertFalse(html.contains("<b>An</b>"));
        assertEquals(FROM, message.getFrom()[0].toString());
        assertFalse(message.getSubject().contains("042917"));
    }

    @Test
    @DisplayName("TC-AUTH-22, TC-AUTH-29: SMTP lỗi, thiếu JavaMailSender hoặc tắt mail đều báo AUTH_OTP_SEND_FAILED")
    void reportsSendFailure() {
        when(mailSender.createMimeMessage()).thenReturn(new MimeMessage(Session.getInstance(new Properties())));
        doThrow(new MailSendException("down")).when(mailSender).send(any(MimeMessage.class));

        assertSendFails(service(mailSender, true));
        assertSendFails(service(null, true));
        assertSendFails(service(mailSender, false));
    }

    @Test
    @DisplayName("TC-AUTH-29: Email OTP quên mật khẩu là văn bản thuần có mã, thời hạn và người gửi theo cấu hình")
    void sendsForgotPasswordOtp() throws Exception {
        MimeMessage message = new MimeMessage(Session.getInstance(new Properties()));
        when(mailSender.createMimeMessage()).thenReturn(message);

        service(mailSender, true).sendForgotPasswordOtpEmail("mock@gmail.com", "Nguyễn An", "042917", 15);

        verify(mailSender).send(message);
        message.saveChanges();
        String text = (String) message.getContent();
        assertTrue(message.getContentType().toLowerCase().startsWith("text/plain"));
        assertTrue(text.contains("Nguyễn An"));
        assertTrue(text.contains("042917"));
        assertTrue(text.contains("15 phút"));
        assertEquals(FROM, message.getFrom()[0].toString());
    }

    @Test
    @DisplayName("TC-AUTH-23: Các email tài khoản khác cũng dùng người gửi từ smartpc.mail.from")
    void otherEmailsUseConfiguredSender() {
        service(mailSender, true).sendAccountTempLockedEmail("mock@gmail.com", "An", 15);

        ArgumentCaptor<SimpleMailMessage> sent = ArgumentCaptor.forClass(SimpleMailMessage.class);
        verify(mailSender).send(sent.capture());
        assertEquals(FROM, sent.getValue().getFrom());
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
