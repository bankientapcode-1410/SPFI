package com.smartpc.modules.order.service;

import com.smartpc.common.mail.SmartPcEmailTemplate;
import com.smartpc.common.mail.SmartPcEmailTemplate.CalloutTone;
import com.smartpc.common.mail.SmartPcEmailTemplate.DetailRow;
import com.smartpc.modules.order.entity.Order;
import com.smartpc.modules.order.entity.OrderDetail;
import com.smartpc.modules.order.event.OrderStatusChangedEvent;
import com.smartpc.modules.order.model.EmailDeliveryStatus;
import com.smartpc.modules.order.model.OrderStatus;
import com.smartpc.modules.order.model.PaymentMethod;
import com.smartpc.modules.order.model.PaymentStatus;
import com.smartpc.modules.order.repository.OrderRepository;
import com.smartpc.modules.payment.entity.PaymentTransaction;
import com.smartpc.modules.payment.model.PaymentTransactionStatus;
import com.smartpc.modules.payment.repository.PaymentTransactionRepository;
import jakarta.mail.internet.MimeMessage;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.lang.Nullable;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.mail.javamail.MimeMessageHelper;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.util.HtmlUtils;

import java.nio.charset.StandardCharsets;
import java.text.NumberFormat;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Locale;

@Slf4j
@Service
public class OrderEmailService {

    private final JavaMailSender mailSender;
    private final OrderRepository orderRepository;
    private final PaymentTransactionRepository transactionRepository;
    private final TransactionTemplate requiresNewTxTemplate;
    private final String senderAddress;
    private final boolean mailEnabled;

    @Autowired
    public OrderEmailService(
            @Nullable JavaMailSender mailSender,
            OrderRepository orderRepository,
            @Nullable PaymentTransactionRepository transactionRepository,
            PlatformTransactionManager transactionManager,
            @Value("${smartpc.mail.from:no-reply@smartpc.vn}") String senderAddress,
            @Value("${smartpc.mail.enabled:true}") boolean mailEnabled
    ) {
        this.mailSender = mailSender;
        this.orderRepository = orderRepository;
        this.transactionRepository = transactionRepository;
        this.senderAddress = senderAddress;
        this.mailEnabled = mailEnabled;
        this.requiresNewTxTemplate = new TransactionTemplate(transactionManager);
        this.requiresNewTxTemplate.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
    }

    public void sendOrderConfirmationEmail(String orderId) {
        if (orderId == null || orderId.isBlank()) {
            return;
        }
        Order order = orderRepository.findWithDetailsByOrderId(orderId).orElse(null);
        if (order == null) {
            log.warn("Order not found for confirmation email orderId={}", orderId);
            return;
        }

        if (!mailEnabled || mailSender == null) {
            log.info("Mail sending disabled or JavaMailSender missing; skipping email for orderCode={}", order.getOrderCode());
            updateEmailStatusIsolated(orderId, EmailDeliveryStatus.FAILED);
            return;
        }

        try {
            String vnpTxnNo = null;
            if (transactionRepository != null && order.getPaymentStatus() == PaymentStatus.PAID) {
                vnpTxnNo = transactionRepository
                        .findFirstByOrder_OrderIdAndStatusOrderByCreatedAtDesc(orderId, PaymentTransactionStatus.SUCCESS)
                        .map(PaymentTransaction::getVnpTransactionNo)
                        .orElse(null);
            }

            String htmlBody = buildOrderConfirmationHtml(order, vnpTxnNo);
            MimeMessage message = mailSender.createMimeMessage();
            MimeMessageHelper helper = new MimeMessageHelper(message, true, StandardCharsets.UTF_8.name());
            helper.setFrom(senderAddress);
            helper.setTo(order.getRecipientEmail());
            helper.setSubject("[SmartPC] Xác nhận đơn hàng #" + order.getOrderCode());
            helper.setText(htmlBody, true);

            mailSender.send(message);
            updateEmailStatusIsolated(orderId, EmailDeliveryStatus.SENT);
            log.info("Sent confirmation email for orderCode={} to {}", order.getOrderCode(), order.getRecipientEmail());
        } catch (Exception ex) {
            log.warn("Failed to send confirmation email for orderCode={}: {}", order.getOrderCode(), ex.getMessage());
            updateEmailStatusIsolated(orderId, EmailDeliveryStatus.FAILED);
        }
    }

    public String buildOrderConfirmationHtml(Order order) {
        return buildOrderConfirmationHtml(order, null);
    }

    public String buildOrderConfirmationHtml(Order order, String vnpTransactionNo) {
        NumberFormat vnd = NumberFormat.getInstance(Locale.forLanguageTag("vi-VN"));
        String safeCode = HtmlUtils.htmlEscape(nullToEmpty(order.getOrderCode()));
        String safeRecipient = HtmlUtils.htmlEscape(nullToEmpty(order.getRecipientName()));
        String safePhone = HtmlUtils.htmlEscape(nullToEmpty(order.getPhone()));
        String safeAddress = HtmlUtils.htmlEscape(nullToEmpty(order.getShippingAddress()));
        String safeNote = HtmlUtils.htmlEscape(nullToEmpty(order.getNote()));
        String safeVoucher = HtmlUtils.htmlEscape(nullToEmpty(order.getVoucherCode()));

        StringBuilder rows = new StringBuilder();
        List<OrderDetail> details = order.getOrderDetails() != null ? order.getOrderDetails() : Collections.emptyList();
        for (OrderDetail detail : details) {
            if (detail == null) {
                continue;
            }
            String safeName = HtmlUtils.htmlEscape(nullToEmpty(detail.getProductNameSnapshot()));
            String safeCat = HtmlUtils.htmlEscape(nullToEmpty(detail.getCategoryCodeSnapshot()));
            long unitPrice = detail.getUnitPrice() != null ? detail.getUnitPrice() : 0L;
            long lineTotal = detail.getLineTotal() != null ? detail.getLineTotal() : 0L;
            int qty = detail.getQuantity() != null ? detail.getQuantity() : 1;

            rows.append("<tr>")
                .append("<td style='padding:8px;border-bottom:1px solid #e2e8f0;'>")
                .append("<strong>").append(safeName).append("</strong><br/>")
                .append("<span style='color:#64748b;font-size:12px;'>").append(safeCat).append("</span>")
                .append("</td>")
                .append("<td style='padding:8px;border-bottom:1px solid #e2e8f0;text-align:center;'>").append(qty).append("</td>")
                .append("<td style='padding:8px;border-bottom:1px solid #e2e8f0;text-align:right;'>").append(vnd.format(unitPrice)).append("đ</td>")
                .append("<td style='padding:8px;border-bottom:1px solid #e2e8f0;text-align:right;font-weight:bold;'>").append(vnd.format(lineTotal)).append("đ</td>")
                .append("</tr>");
        }

        StringBuilder html = new StringBuilder();
        html.append("<!DOCTYPE html><html lang='vi'><body style='font-family:Arial,sans-serif;background:#f8fafc;padding:24px;color:#0f172a;'>")
            .append("<div style='max-width:640px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:16px;padding:24px;'>")
            .append("<h2 style='color:#0052CC;margin-top:0;'>SmartPC - Xác nhận đơn hàng #").append(safeCode).append("</h2>")
            .append("<p>Xin chào <strong>").append(safeRecipient).append("</strong>,</p>")
            .append("<p>Cảm ơn bạn đã đặt hàng tại SmartPC. Thông tin đơn hàng của bạn:</p>");

        if (order.getPaymentStatus() == PaymentStatus.PAID) {
            html.append("<div style='background:#ecfdf5;border:1px solid #a7f3d0;color:#065f46;padding:12px;border-radius:10px;margin-bottom:16px;'>")
                .append("<strong>Đã thanh toán thành công qua VNPAY</strong>");
            if (vnpTransactionNo != null && !vnpTransactionNo.isBlank()) {
                html.append(" • Mã giao dịch VNPAY: <strong>")
                    .append(HtmlUtils.htmlEscape(vnpTransactionNo))
                    .append("</strong>");
            }
            html.append("</div>");
        }

        if (Boolean.TRUE.equals(order.getCompatibilityBypassed())) {
            html.append("<div style='background:#fef2f2;border:1px solid #fecaca;color:#991b1b;padding:12px;border-radius:10px;margin-bottom:16px;'>")
                .append("<strong>Lưu ý kỹ thuật:</strong> Bạn đã xác nhận mua lẻ cấu hình có linh kiện không tương thích theo kiểm tra tự động của SmartPC.")
                .append("</div>");
        }

        html.append("<table style='width:100%;border-collapse:collapse;margin-bottom:16px;'>")
            .append("<thead><tr style='background:#f1f5f9;'>")
            .append("<th style='padding:8px;text-align:left;'>Linh kiện</th>")
            .append("<th style='padding:8px;text-align:center;'>SL</th>")
            .append("<th style='padding:8px;text-align:right;'>Đơn giá</th>")
            .append("<th style='padding:8px;text-align:right;'>Thành tiền</th>")
            .append("</tr></thead><tbody>")
            .append(rows)
            .append("</tbody></table>");

        long subtotal = order.getSubtotalAmount() != null ? order.getSubtotalAmount() : 0L;
        long discount = order.getDiscountAmount() != null ? order.getDiscountAmount() : 0L;
        long total = order.getTotalAmount() != null ? order.getTotalAmount() : 0L;

        html.append("<div style='text-align:right;font-size:14px;line-height:1.7;'>")
            .append("<div>Tạm tính: <strong>").append(vnd.format(subtotal)).append("đ</strong></div>");
        if (discount > 0) {
            html.append("<div style='color:#059669;'>Giảm giá (").append(safeVoucher).append("): -")
                .append(vnd.format(discount)).append("đ</div>");
        }
        html.append("<div style='font-size:18px;color:#E31837;'>Tổng thanh toán: <strong>")
            .append(vnd.format(total)).append("đ</strong></div></div>");

        html.append("<hr style='border:none;border-top:1px solid #e2e8f0;margin:16px 0;'/>")
            .append("<div style='font-size:13px;color:#475569;'>")
            .append("<div><strong>Người nhận:</strong> ").append(safeRecipient).append(" — ").append(safePhone).append("</div>")
            .append("<div><strong>Địa chỉ:</strong> ").append(safeAddress).append("</div>");
        if (!safeNote.isEmpty()) {
            html.append("<div><strong>Ghi chú:</strong> ").append(safeNote).append("</div>");
        }
        html.append("</div></div></body></html>");
        return html.toString();
    }

    public void sendOrderStatusChangedEmail(OrderStatusChangedEvent event) {
        if (event == null || event.orderId() == null || event.toStatus() == null
                || event.toStatus() == OrderStatus.PENDING) {
            return;
        }
        if (event.recipientEmail() == null || event.recipientEmail().isBlank()) {
            log.warn("No recipient for status email orderCode={}", event.orderCode());
            return;
        }
        if (!mailEnabled || mailSender == null) {
            log.info("Mail sending disabled or JavaMailSender missing; skipping status email for orderCode={}", event.orderCode());
            updateEmailStatusIsolated(event.orderId(), EmailDeliveryStatus.FAILED);
            return;
        }

        try {
            Order order = orderRepository.findById(event.orderId()).orElse(null);
            if (order == null) {
                log.warn("Order not found for status email orderId={}", event.orderId());
                return;
            }
            MimeMessage message = mailSender.createMimeMessage();
            MimeMessageHelper helper = new MimeMessageHelper(message, true, StandardCharsets.UTF_8.name());
            helper.setFrom(senderAddress);
            helper.setTo(event.recipientEmail());
            helper.setSubject(buildOrderStatusChangedSubject(event));
            helper.setText(buildOrderStatusChangedHtml(order, event), true);

            mailSender.send(message);
            updateEmailStatusIsolated(event.orderId(), EmailDeliveryStatus.SENT);
            log.info("Sent {} status email for orderCode={}", event.toStatus(), event.orderCode());
        } catch (Exception ex) {
            log.warn("Failed to send {} status email for orderCode={}: {}", event.toStatus(), event.orderCode(), ex.getMessage());
            updateEmailStatusIsolated(event.orderId(), EmailDeliveryStatus.FAILED);
        }
    }

    public String buildOrderStatusChangedSubject(OrderStatusChangedEvent event) {
        String code = event.orderCode();
        return switch (event.toStatus()) {
            case CONFIRMED -> "[SmartPC] Đơn hàng #" + code + " đã được xác nhận";
            case SHIPPING -> "[SmartPC] Đơn hàng #" + code + " đang được giao đến bạn";
            case DELIVERED -> "[SmartPC] Giao hàng thành công đơn #" + code;
            case CANCELLED -> "[SmartPC] Thông báo hủy đơn hàng #" + code;
            case PENDING -> throw new IllegalArgumentException("PENDING has no status email");
        };
    }

    /** Trạng thái lấy từ {@code event} (đúng thời điểm chuyển); địa chỉ, số tiền và điểm lấy từ {@code order}. */
    public String buildOrderStatusChangedHtml(Order order, OrderStatusChangedEvent event) {
        long total = order.getTotalAmount() != null ? order.getTotalAmount() : 0L;
        String totalText = formatVnd(total);
        List<DetailRow> rows = new ArrayList<>(List.of(
                DetailRow.text("Mã đơn hàng", event.orderCode()),
                DetailRow.multiline("Địa chỉ giao hàng", order.getShippingAddress()),
                DetailRow.text("Tổng thanh toán", totalText),
                DetailRow.text("Thanh toán", paymentStatusLabel(event.toPaymentStatus()))
        ));

        StringBuilder body = new StringBuilder(SmartPcEmailTemplate.greeting(event.recipientName()));
        String subtitle = switch (event.toStatus()) {
            case CONFIRMED -> {
                body.append(SmartPcEmailTemplate.calloutText(CalloutTone.INFO, "Đơn hàng đã được xác nhận",
                        "SmartPC đang đóng gói linh kiện và sẽ sớm bàn giao cho đơn vị vận chuyển."));
                yield "Xác nhận đơn hàng";
            }
            case SHIPPING -> {
                String message = "Đơn hàng của bạn đã được bàn giao cho đơn vị vận chuyển.";
                if (order.getPaymentMethod() == PaymentMethod.COD
                        && event.toPaymentStatus() == PaymentStatus.UNPAID && total > 0L) {
                    message += "\nVui lòng chuẩn bị " + totalText + " để thanh toán khi nhận hàng.";
                }
                body.append(SmartPcEmailTemplate.calloutText(CalloutTone.INFO, "Đơn hàng đang được giao", message));
                rows.add(DetailRow.text("Đơn vị vận chuyển", event.shippingCarrier()));
                rows.add(DetailRow.text("Mã vận đơn", event.trackingCode()));
                yield "Đang giao hàng";
            }
            case DELIVERED -> {
                body.append(SmartPcEmailTemplate.calloutText(CalloutTone.SUCCESS, "Giao hàng thành công",
                        "Cảm ơn bạn đã mua hàng tại SmartPC. Sản phẩm được bảo hành 36 tháng, 1 đổi 1."));
                yield "Giao hàng thành công";
            }
            case CANCELLED -> {
                body.append(SmartPcEmailTemplate.calloutText(CalloutTone.DANGER, "Đơn hàng đã bị hủy",
                        "SmartPC rất tiếc phải thông báo đơn hàng của bạn đã bị hủy. Thành thật xin lỗi vì sự bất tiện này."));
                rows.add(DetailRow.multiline("Lý do hủy", event.reason()));
                if (order.getPointsAwardedAt() != null && order.getPointsEarned() != null && order.getPointsEarned() > 0L) {
                    rows.add(DetailRow.text("Điểm thưởng đã trừ lại", formatNumber(order.getPointsEarned()) + " điểm"));
                }
                yield "Hủy đơn hàng";
            }
            case PENDING -> throw new IllegalArgumentException("PENDING has no status email");
        };
        body.append(SmartPcEmailTemplate.detailBox(rows));

        boolean refunded = event.toStatus() == OrderStatus.CANCELLED
                && event.fromPaymentStatus() == PaymentStatus.PAID
                && event.toPaymentStatus() == PaymentStatus.REFUNDED;
        if (refunded && total > 0L) {
            body.append(SmartPcEmailTemplate.calloutText(CalloutTone.INFO, "Hoàn tiền",
                    "SmartPC đang gửi yêu cầu hoàn " + totalText + " về phương thức thanh toán ban đầu. "
                            + "Ngân hàng thường cần 3–5 ngày làm việc để xử lý."));
        }
        return SmartPcEmailTemplate.renderDocument(subtitle, body.toString(), null, SmartPcEmailTemplate.DEFAULT_MAX_WIDTH);
    }

    private static String paymentStatusLabel(PaymentStatus status) {
        if (status == null) {
            return null;
        }
        return switch (status) {
            case PAID -> "Đã thanh toán";
            case UNPAID -> "Chưa thanh toán";
            case REFUNDED -> "Hoàn tiền";
        };
    }

    private static String formatVnd(long amount) {
        return formatNumber(amount) + "đ";
    }

    private static String formatNumber(long value) {
        return NumberFormat.getInstance(Locale.forLanguageTag("vi-VN")).format(value);
    }

    private void updateEmailStatusIsolated(String orderId, EmailDeliveryStatus status) {
        try {
            requiresNewTxTemplate.executeWithoutResult(tx -> orderRepository.updateEmailStatus(orderId, status));
        } catch (Exception ex) {
            log.warn("Could not update email_status={} for orderId={}: {}", status, orderId, ex.getMessage());
        }
    }

    private String nullToEmpty(String s) {
        return s != null ? s : "";
    }
}
