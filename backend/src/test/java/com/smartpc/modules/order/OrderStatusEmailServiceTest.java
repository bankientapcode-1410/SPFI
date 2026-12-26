package com.smartpc.modules.order;

import com.smartpc.modules.order.entity.Order;
import com.smartpc.modules.order.event.OrderStatusChangedEvent;
import com.smartpc.modules.order.model.EmailDeliveryStatus;
import com.smartpc.modules.order.model.OrderStatus;
import com.smartpc.modules.order.model.PaymentMethod;
import com.smartpc.modules.order.model.PaymentStatus;
import com.smartpc.modules.order.repository.OrderRepository;
import com.smartpc.modules.order.service.OrderEmailService;
import jakarta.mail.BodyPart;
import jakarta.mail.Multipart;
import jakarta.mail.Session;
import jakarta.mail.internet.MimeMessage;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.mail.MailSendException;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.SimpleTransactionStatus;

import java.time.LocalDateTime;
import java.util.Optional;
import java.util.Properties;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class OrderStatusEmailServiceTest {

    @Mock
    private JavaMailSender mailSender;
    @Mock
    private OrderRepository orderRepository;
    @Mock
    private PlatformTransactionManager transactionManager;

    private OrderEmailService emailService;
    private Order order;

    @BeforeEach
    void setUp() {
        lenient().when(transactionManager.getTransaction(any(TransactionDefinition.class)))
                .thenAnswer(inv -> new SimpleTransactionStatus());
        lenient().when(mailSender.createMimeMessage())
                .thenAnswer(inv -> new MimeMessage(Session.getInstance(new Properties())));
        emailService = service(true);
        order = Order.builder()
                .orderId("o-1")
                .orderCode("SPC-20261227-000001")
                .shippingAddress("Cầu Giấy, Hà Nội")
                .paymentMethod(PaymentMethod.COD)
                .totalAmount(12_500_000L)
                .pointsEarned(0L)
                .build();
        lenient().when(orderRepository.findById("o-1")).thenReturn(Optional.of(order));
    }

    @Test
    @DisplayName("TC-UC7-17: Email xác nhận đơn gửi đúng người nhận và ghi SENT")
    void sendsConfirmedEmail() throws Exception {
        MimeMessage sent = send(event(OrderStatus.CONFIRMED, PaymentStatus.UNPAID, PaymentStatus.UNPAID, null));

        assertEquals("[SmartPC] Đơn hàng #SPC-20261227-000001 đã được xác nhận", sent.getSubject());
        assertEquals("long@example.com", sent.getAllRecipients()[0].toString());
        assertTrue(htmlOf(sent).contains("SPC-20261227-000001"));
        verify(orderRepository).updateEmailStatus("o-1", EmailDeliveryStatus.SENT);
    }

    @Test
    @DisplayName("TC-UC7-18: Email giao hàng có đơn vị vận chuyển, mã vận đơn và số tiền cần trả khi nhận")
    void sendsShippingEmail() throws Exception {
        String html = htmlOf(send(event(OrderStatus.SHIPPING, PaymentStatus.UNPAID, PaymentStatus.UNPAID, null)));

        assertTrue(html.contains("GHN12345"));
        assertTrue(html.contains(">GHN<"));
        assertTrue(html.contains("chuẩn bị 12.500.000đ"));
        verify(orderRepository).updateEmailStatus("o-1", EmailDeliveryStatus.SENT);

        String paid = emailService.buildOrderStatusChangedHtml(order,
                event(OrderStatus.SHIPPING, PaymentStatus.PAID, PaymentStatus.PAID, null));
        assertFalse(paid.contains("chuẩn bị"));
        order.setPaymentMethod(PaymentMethod.INSTALLMENT);
        String installment = emailService.buildOrderStatusChangedHtml(order,
                event(OrderStatus.SHIPPING, PaymentStatus.UNPAID, PaymentStatus.UNPAID, null));
        assertFalse(installment.contains("chuẩn bị"));
    }

    @Test
    @DisplayName("TC-UC7-19: Email giao thành công cảm ơn khách và nhắc bảo hành 36 tháng")
    void sendsDeliveredEmail() throws Exception {
        MimeMessage sent = send(event(OrderStatus.DELIVERED, PaymentStatus.UNPAID, PaymentStatus.PAID, null));

        assertEquals("[SmartPC] Giao hàng thành công đơn #SPC-20261227-000001", sent.getSubject());
        String html = htmlOf(sent);
        assertTrue(html.contains("Cảm ơn bạn"));
        assertTrue(html.contains("36 tháng"));
        assertTrue(html.contains("Đã thanh toán"));
        verify(orderRepository).updateEmailStatus("o-1", EmailDeliveryStatus.SENT);
    }

    @Test
    @DisplayName("TC-UC7-20: Email hủy đơn escape lý do, có khối hoàn tiền, không lộ ghi chú nội bộ")
    void rendersCancelledEmail() {
        order.setAdminNote("INTERNAL_SECRET");
        order.setPointsEarned(250L);
        order.setPointsAwardedAt(LocalDateTime.now());
        OrderStatusChangedEvent refunded = event(
                OrderStatus.CANCELLED, PaymentStatus.PAID, PaymentStatus.REFUNDED, "<script>alert(1)</script> Hết hàng");

        String html = emailService.buildOrderStatusChangedHtml(order, refunded);

        assertEquals("[SmartPC] Thông báo hủy đơn hàng #SPC-20261227-000001",
                emailService.buildOrderStatusChangedSubject(refunded));
        assertTrue(html.contains("&lt;script&gt;alert(1)&lt;/script&gt; Hết hàng"));
        assertFalse(html.contains("<script>"));
        assertTrue(html.contains("đang gửi yêu cầu hoàn 12.500.000đ"));
        assertFalse(html.contains("Đã hoàn tiền"));
        assertTrue(html.contains("250 điểm"));
        assertTrue(html.contains("Đội ngũ SmartPC"));
        assertTrue(html.contains("1900 8899"));
        assertFalse(html.contains("INTERNAL_SECRET"));

        assertFalse(emailService.buildOrderStatusChangedHtml(order, event(
                OrderStatus.CANCELLED, PaymentStatus.UNPAID, PaymentStatus.UNPAID, "Hết hàng")).contains("yêu cầu hoàn"));
        order.setTotalAmount(0L);
        assertFalse(emailService.buildOrderStatusChangedHtml(order, refunded).contains("yêu cầu hoàn"));
    }

    @Test
    @DisplayName("TC-UC7-21: Lỗi SMTP hoặc tắt email chỉ ghi FAILED; sự kiện không hợp lệ không gửi gì")
    void isolatesFailures() {
        OrderStatusChangedEvent confirmed = event(OrderStatus.CONFIRMED, PaymentStatus.UNPAID, PaymentStatus.UNPAID, null);
        doThrow(new MailSendException("SMTP down")).when(mailSender).send(any(MimeMessage.class));

        assertDoesNotThrow(() -> emailService.sendOrderStatusChangedEmail(confirmed));
        assertDoesNotThrow(() -> service(false).sendOrderStatusChangedEmail(confirmed));
        verify(orderRepository, times(2)).updateEmailStatus("o-1", EmailDeliveryStatus.FAILED);
        verify(transactionManager, times(2)).getTransaction(argThat(definition ->
                definition.getPropagationBehavior() == TransactionDefinition.PROPAGATION_REQUIRES_NEW));
        verify(mailSender, times(1)).send(any(MimeMessage.class));

        clearInvocations(mailSender, orderRepository);
        emailService.sendOrderStatusChangedEmail(null);
        emailService.sendOrderStatusChangedEmail(event(OrderStatus.PENDING, null, null, null));
        emailService.sendOrderStatusChangedEmail(event(null, null, null, null));
        verifyNoInteractions(mailSender, orderRepository);
    }

    private OrderEmailService service(boolean enabled) {
        return new OrderEmailService(mailSender, orderRepository, null, transactionManager, "no-reply@smartpc.vn", enabled);
    }

    private MimeMessage send(OrderStatusChangedEvent event) {
        emailService.sendOrderStatusChangedEmail(event);
        ArgumentCaptor<MimeMessage> sent = ArgumentCaptor.forClass(MimeMessage.class);
        verify(mailSender).send(sent.capture());
        return sent.getValue();
    }

    private static OrderStatusChangedEvent event(OrderStatus to, PaymentStatus fromPayment, PaymentStatus toPayment, String reason) {
        boolean shipping = to == OrderStatus.SHIPPING;
        return new OrderStatusChangedEvent("o-1", "SPC-20261227-000001", OrderStatus.PENDING, to, fromPayment, toPayment,
                "long@example.com", "Nguyễn Thành Long", reason, shipping ? "GHN" : null, shipping ? "GHN12345" : null);
    }

    private static String htmlOf(MimeMessage message) throws Exception {
        message.saveChanges();
        return htmlOf(message.getContent());
    }

    private static String htmlOf(Object content) throws Exception {
        if (content instanceof Multipart multipart) {
            StringBuilder html = new StringBuilder();
            for (int i = 0; i < multipart.getCount(); i++) {
                BodyPart part = multipart.getBodyPart(i);
                html.append(htmlOf(part.getContent()));
            }
            return html.toString();
        }
        return String.valueOf(content);
    }
}
