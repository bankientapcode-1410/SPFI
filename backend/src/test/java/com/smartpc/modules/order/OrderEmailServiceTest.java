package com.smartpc.modules.order;

import com.smartpc.modules.order.entity.Order;
import com.smartpc.modules.order.entity.OrderDetail;
import com.smartpc.modules.order.model.EmailDeliveryStatus;
import com.smartpc.modules.order.model.OrderStatus;
import com.smartpc.modules.order.model.PaymentMethod;
import com.smartpc.modules.order.model.PaymentStatus;
import com.smartpc.modules.order.repository.OrderRepository;
import com.smartpc.modules.order.service.OrderEmailService;
import com.smartpc.modules.payment.repository.PaymentTransactionRepository;
import jakarta.mail.Session;
import jakarta.mail.internet.MimeMessage;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.mail.MailSendException;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.SimpleTransactionStatus;

import java.util.Optional;
import java.util.Properties;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class OrderEmailServiceTest {

    @Mock
    private JavaMailSender mailSender;

    @Mock
    private OrderRepository orderRepository;

    @Mock
    private PaymentTransactionRepository transactionRepository;

    @Mock
    private PlatformTransactionManager transactionManager;

    private OrderEmailService emailService;

    @BeforeEach
    void setUp() {
        when(transactionManager.getTransaction(any(TransactionDefinition.class)))
                .thenReturn(new SimpleTransactionStatus());
        emailService = new OrderEmailService(
                mailSender,
                orderRepository,
                transactionRepository,
                transactionManager,
                "no-reply@smartpc.vn",
                true
        );
    }

    @Test
    @DisplayName("TC-UC4-26: Gửi Email HTML thành công và cập nhật email_status = SENT")
    void testSendsHtmlEmailAndMarksSent() {
        Order order = Order.builder()
                .orderId("o-1")
                .orderCode("SPC-20261129-111111")
                .recipientName("Nguyễn Thành Long")
                .recipientEmail("long@example.com")
                .phone("0988123456")
                .shippingAddress("Hà Nội")
                .paymentMethod(PaymentMethod.COD)
                .paymentStatus(PaymentStatus.UNPAID)
                .status(OrderStatus.PENDING)
                .subtotalAmount(5_250_000L)
                .totalAmount(5_250_000L)
                .build();
        order.addOrderDetail(OrderDetail.builder()
                .productId("p-1")
                .productNameSnapshot("Intel Core i5-13400F")
                .categoryCodeSnapshot("CPU")
                .quantity(1)
                .unitPrice(5_250_000L)
                .lineTotal(5_250_000L)
                .build());

        when(orderRepository.findWithDetailsByOrderId("o-1")).thenReturn(Optional.of(order));
        when(mailSender.createMimeMessage()).thenReturn(new MimeMessage(Session.getInstance(new Properties())));

        emailService.sendOrderConfirmationEmail("o-1");

        verify(mailSender, times(1)).send(any(MimeMessage.class));
        verify(orderRepository).updateEmailStatus("o-1", EmailDeliveryStatus.SENT);
    }

    @Test
    @DisplayName("TC-UC4-27: Cô lập lỗi SMTP -> FAILED không ném exception và escape HTML chống XSS")
    void testIsolatesSmtpErrorAndEscapesHtml() {
        Order xssOrder = Order.builder()
                .orderId("o-2")
                .orderCode("SPC-20261129-222222")
                .recipientName("<script>alert(1)</script>")
                .recipientEmail("xss@example.com")
                .phone("0988123456")
                .shippingAddress("<b>Hà Nội</b>")
                .note("<img src=x onerror=alert(2)>")
                .paymentStatus(PaymentStatus.PAID)
                .subtotalAmount(1_000_000L)
                .totalAmount(1_000_000L)
                .build();

        String html = emailService.buildOrderConfirmationHtml(xssOrder, "14592031");
        assertFalse(html.contains("<script>"));
        assertTrue(html.contains("&lt;script&gt;alert(1)&lt;/script&gt;"));
        assertTrue(html.contains("14592031"));

        when(orderRepository.findWithDetailsByOrderId("o-2")).thenReturn(Optional.of(xssOrder));
        when(mailSender.createMimeMessage()).thenReturn(new MimeMessage(Session.getInstance(new Properties())));
        doThrow(new MailSendException("SMTP down")).when(mailSender).send(any(MimeMessage.class));

        assertDoesNotThrow(() -> emailService.sendOrderConfirmationEmail("o-2"));
        verify(orderRepository).updateEmailStatus("o-2", EmailDeliveryStatus.FAILED);
    }
}
