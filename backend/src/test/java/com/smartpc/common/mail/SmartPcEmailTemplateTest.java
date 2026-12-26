package com.smartpc.common.mail;

import com.smartpc.common.mail.SmartPcEmailTemplate.CalloutTone;
import com.smartpc.common.mail.SmartPcEmailTemplate.DetailRow;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

class SmartPcEmailTemplateTest {

    @Test
    @DisplayName("TC-MAIL-01: Dựng khung HTML chuẩn SmartPC với header, callout, detailBox và footer")
    void rendersStandardHtmlDocument() {
        String body = SmartPcEmailTemplate.greeting("Nguyễn Văn An")
                + SmartPcEmailTemplate.calloutText(CalloutTone.DANGER, "Tài khoản bị khóa", "Vi phạm chính sách")
                + SmartPcEmailTemplate.detailBox(List.of(
                        DetailRow.text("Tài khoản", "an@smartpc.vn"),
                        DetailRow.text("Bị bỏ qua", "   ")
                ));

        String html = SmartPcEmailTemplate.renderDocument(
                "Thông báo tài khoản",
                body,
                "Ghi chú chân trang",
                SmartPcEmailTemplate.DEFAULT_MAX_WIDTH
        );

        assertTrue(html.startsWith("<!DOCTYPE html><html lang=\"vi\">"));
        assertTrue(html.contains("max-width:520px"));
        assertTrue(html.contains("background:#1a2332"));
        assertTrue(html.contains("SmartPC"));
        assertTrue(html.contains("Thông báo tài khoản"));
        assertTrue(html.contains("background:#fef2f2"));
        assertTrue(html.contains("an@smartpc.vn"));
        assertFalse(html.contains("Bị bỏ qua"));
        assertTrue(html.contains("Ghi chú chân trang"));
        assertTrue(html.contains("Đội ngũ SmartPC"));
        assertTrue(html.contains("1900 8899"));
    }

    @Test
    @DisplayName("TC-MAIL-02: Escape XSS, giữ xuống dòng trong multiline và fallback tên người nhận rỗng")
    void escapesXssAndHandlesNulls() {
        assertEquals("Xin chào <strong>Quý khách</strong>,", stripParagraph(SmartPcEmailTemplate.greeting(null)));
        assertEquals("Xin chào <strong>Quý khách</strong>,", stripParagraph(SmartPcEmailTemplate.greeting("   ")));

        String escaped = SmartPcEmailTemplate.escapeMultiline("<script>alert(1)</script>\r\nDòng 2\n<b>Dòng 3</b>");
        assertFalse(escaped.contains("<script>"));
        assertFalse(escaped.contains("<b>"));
        assertTrue(escaped.contains("&lt;script&gt;alert(1)&lt;/script&gt;<br/>Dòng 2<br/>&lt;b&gt;Dòng 3&lt;/b&gt;"));

        assertEquals("", SmartPcEmailTemplate.detailBox(List.of(DetailRow.text("Lý do", null), DetailRow.text("Ghi chú", " "))));
    }

    private static String stripParagraph(String html) {
        return html.replace("<p style=\"margin:0 0 14px;\">", "").replace("</p>", "");
    }
}
