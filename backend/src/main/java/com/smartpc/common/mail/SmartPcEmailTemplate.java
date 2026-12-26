package com.smartpc.common.mail;

import org.springframework.web.util.HtmlUtils;

import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Objects;

/**
 * Chuẩn khung HTML email dùng chung cho toàn hệ thống SmartPC.
 * Inline CSS thuần để tương thích ổn định với Gmail, Outlook, Mailtrap và Mailhog.
 */
public final class SmartPcEmailTemplate {

    public static final int DEFAULT_MAX_WIDTH = 520;
    public static final int WIDE_MAX_WIDTH = 640;
    public static final String SUPPORT_HOTLINE = "1900 8899";

    private SmartPcEmailTemplate() {
    }

    public enum CalloutTone {
        INFO("#eff6ff", "#bfdbfe", "#1a44d8", "#1e3a8a"),
        SUCCESS("#ecfdf5", "#a7f3d0", "#065f46", "#065f46"),
        WARNING("#fffbeb", "#fde68a", "#92400e", "#92400e"),
        DANGER("#fef2f2", "#fecaca", "#991b1b", "#991b1b");

        private final String bgColor;
        private final String borderColor;
        private final String accentColor;
        private final String textColor;

        CalloutTone(String bgColor, String borderColor, String accentColor, String textColor) {
            this.bgColor = bgColor;
            this.borderColor = borderColor;
            this.accentColor = accentColor;
            this.textColor = textColor;
        }

        public String bgColor() {
            return bgColor;
        }

        public String borderColor() {
            return borderColor;
        }

        public String accentColor() {
            return accentColor;
        }

        public String textColor() {
            return textColor;
        }
    }

    public record DetailRow(String label, String value, boolean multiline) {

        public static DetailRow text(String label, String value) {
            return new DetailRow(label, value, false);
        }

        public static DetailRow multiline(String label, String value) {
            return new DetailRow(label, value, true);
        }
    }

    public static String escape(String value) {
        return HtmlUtils.htmlEscape(value == null ? "" : value, StandardCharsets.UTF_8.name());
    }

    public static String escapeMultiline(String value) {
        if (value == null || value.isEmpty()) {
            return "";
        }
        String normalized = value.replace("\r\n", "\n").replace("\r", "\n");
        return HtmlUtils.htmlEscape(normalized, StandardCharsets.UTF_8.name()).replace("\n", "<br/>");
    }

    public static String greeting(String recipientName) {
        String displayName = (recipientName == null || recipientName.isBlank())
                ? "Quý khách"
                : recipientName.trim();
        return "<p style=\"margin:0 0 14px;\">Xin chào <strong>" + escape(displayName) + "</strong>,</p>";
    }

    public static String calloutText(CalloutTone tone, String title, String message) {
        return calloutHtml(tone, title, escapeMultiline(message));
    }

    public static String calloutHtml(CalloutTone tone, String title, String safeBodyHtml) {
        CalloutTone resolved = tone != null ? tone : CalloutTone.INFO;
        StringBuilder sb = new StringBuilder();
        sb.append("<div style=\"background:").append(resolved.bgColor())
                .append(";border:1px solid ").append(resolved.borderColor())
                .append(";border-radius:12px;padding:14px 16px;margin:16px 0;color:")
                .append(resolved.textColor()).append(";\">");
        if (title != null && !title.isBlank()) {
            sb.append("<div style=\"font-weight:bold;font-size:15px;color:")
                    .append(resolved.accentColor())
                    .append(";margin-bottom:6px;\">")
                    .append(escape(title))
                    .append("</div>");
        }
        if (safeBodyHtml != null && !safeBodyHtml.isBlank()) {
            sb.append("<div style=\"font-size:14px;line-height:1.6;\">")
                    .append(safeBodyHtml)
                    .append("</div>");
        }
        sb.append("</div>");
        return sb.toString();
    }

    public static String otpBox(String otpCode) {
        return "<div style=\"background:#eff6ff;border:1px solid #bfdbfe;border-radius:12px;"
                + "padding:16px;margin:16px 0;text-align:center;font-family:'Courier New',monospace;"
                + "font-size:32px;font-weight:bold;letter-spacing:8px;color:#1a44d8;\">"
                + escape(otpCode)
                + "</div>";
    }

    public static String detailBox(List<DetailRow> rows) {
        if (rows == null || rows.isEmpty()) {
            return "";
        }
        List<DetailRow> visibleRows = rows.stream()
                .filter(Objects::nonNull)
                .filter(r -> r.value() != null && !r.value().isBlank())
                .toList();
        if (visibleRows.isEmpty()) {
            return "";
        }

        StringBuilder sb = new StringBuilder();
        sb.append("<div style=\"background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;")
                .append("padding:12px 16px;margin:16px 0;\">")
                .append("<table role=\"presentation\" style=\"width:100%;border-collapse:collapse;font-size:13px;line-height:1.6;\">");
        for (int i = 0; i < visibleRows.size(); i++) {
            DetailRow row = visibleRows.get(i);
            String borderStyle = i < visibleRows.size() - 1 ? "border-bottom:1px solid #e2e8f0;" : "";
            String renderedValue = row.multiline()
                    ? escapeMultiline(row.value().trim())
                    : escape(row.value().trim());
            sb.append("<tr>")
                    .append("<td style=\"padding:6px 12px 6px 0;color:#475569;font-weight:bold;white-space:nowrap;vertical-align:top;")
                    .append(borderStyle).append("\">")
                    .append(escape(row.label()))
                    .append("</td>")
                    .append("<td style=\"padding:6px 0;color:#0f172a;vertical-align:top;word-break:break-word;")
                    .append(borderStyle).append("\">")
                    .append(renderedValue)
                    .append("</td>")
                    .append("</tr>");
        }
        sb.append("</table></div>");
        return sb.toString();
    }

    public static String renderDocument(String headerSubtitle, String bodyHtml, String footerNote, int maxWidth) {
        int resolvedWidth = maxWidth > 0 ? maxWidth : DEFAULT_MAX_WIDTH;
        StringBuilder html = new StringBuilder();
        html.append("<!DOCTYPE html>")
                .append("<html lang=\"vi\">")
                .append("<head><meta charset=\"UTF-8\"/></head>")
                .append("<body style=\"margin:0;padding:24px;background:#f8fafc;font-family:Arial,Helvetica,sans-serif;color:#0f172a;\">")
                .append("<div style=\"max-width:").append(resolvedWidth)
                .append("px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:16px;overflow:hidden;\">")
                .append("<div style=\"background:#1a2332;color:#ffffff;padding:20px 24px;\">")
                .append("<div style=\"font-size:20px;font-weight:bold;letter-spacing:0.2px;\">SmartPC</div>");
        if (headerSubtitle != null && !headerSubtitle.isBlank()) {
            html.append("<div style=\"margin-top:4px;font-size:13px;color:#cbd5e1;\">")
                    .append(escape(headerSubtitle.trim()))
                    .append("</div>");
        }
        html.append("</div>")
                .append("<div style=\"padding:24px;font-size:14px;line-height:1.6;color:#0f172a;\">")
                .append(bodyHtml != null ? bodyHtml : "")
                .append("</div>")
                .append("<div style=\"border-top:1px solid #e2e8f0;background:#f8fafc;padding:16px 24px;font-size:12px;line-height:1.5;color:#64748b;\">");
        if (footerNote != null && !footerNote.isBlank()) {
            html.append("<p style=\"margin:0 0 10px;\">").append(escape(footerNote.trim())).append("</p>");
        }
        html.append("<p style=\"margin:0 0 6px;\">Trân trọng,<br/>")
                .append("<strong style=\"color:#0f172a;\">Đội ngũ SmartPC</strong> • Tổng đài hỗ trợ: <strong>")
                .append(SUPPORT_HOTLINE)
                .append("</strong></p>")
                .append("<p style=\"margin:0;color:#94a3b8;\">Email này được gửi tự động từ hệ thống SmartPC, vui lòng không trả lời trực tiếp.</p>")
                .append("</div>")
                .append("</div>")
                .append("</body>")
                .append("</html>");
        return html.toString();
    }
}
