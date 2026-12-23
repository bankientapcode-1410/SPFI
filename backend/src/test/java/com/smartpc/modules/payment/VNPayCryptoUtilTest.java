package com.smartpc.modules.payment;

import com.smartpc.modules.payment.util.VNPayCryptoUtil;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;

import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.util.LinkedHashMap;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;

class VNPayCryptoUtilTest {

    private static final String TEST_SECRET = "TESTSECRETKEY1234567890ABCDEF";

    @Test
    @DisplayName("TC-UC4-31: Ký HMAC-SHA512 sắp xếp alphabet US_ASCII, chuẩn hóa IP ::1 và Asia/Ho_Chi_Minh")
    void testBuildAndVerifySignatureWithTamperDetection() {
        Map<String, String> params = new LinkedHashMap<>();
        params.put("vnp_Version", "2.1.0");
        params.put("vnp_Command", "pay");
        params.put("vnp_TmnCode", "TESTTMN1");
        params.put("vnp_Amount", "1579000000");
        params.put("vnp_CurrCode", "VND");
        params.put("vnp_TxnRef", "SPC2026112988241901ABCD");
        params.put("vnp_OrderInfo", VNPayCryptoUtil.toAsciiOrderInfo("SPC-20261129-882419"));
        params.put("vnp_OrderType", "other");
        params.put("vnp_Locale", "vn");
        params.put("vnp_ReturnUrl", "http://localhost:3000/payments/vnpay/return");
        params.put("vnp_IpAddr", VNPayCryptoUtil.normalizeIpString("::1"));
        params.put("vnp_CreateDate", VNPayCryptoUtil.formatCreateDate(ZonedDateTime.now(ZoneId.of("Asia/Ho_Chi_Minh"))));
        params.put("vnp_BankCode", "VNPAYQR");

        String query = VNPayCryptoUtil.buildSignedQueryString(params, TEST_SECRET);
        assertTrue(query.contains("vnp_SecureHash="));
        assertTrue(query.indexOf("vnp_Amount=") < query.indexOf("vnp_BankCode="));
        assertTrue(query.contains("vnp_IpAddr=127.0.0.1"));

        Map<String, String> parsed = parseQueryString(query);
        assertTrue(VNPayCryptoUtil.verifySignature(parsed, TEST_SECRET));

        // Tamper 1 character -> signature MUST fail
        parsed.put("vnp_Amount", "100");
        assertFalse(VNPayCryptoUtil.verifySignature(parsed, TEST_SECRET));

        // IPv6 loopback from HttpServletRequest
        MockHttpServletRequest req = new MockHttpServletRequest();
        req.setRemoteAddr("0:0:0:0:0:0:0:1");
        assertEquals("127.0.0.1", VNPayCryptoUtil.normalizeClientIp(req));
    }

    private Map<String, String> parseQueryString(String query) {
        Map<String, String> map = new LinkedHashMap<>();
        for (String pair : query.split("&")) {
            int idx = pair.indexOf('=');
            if (idx > 0) {
                String k = URLDecoder.decode(pair.substring(0, idx), StandardCharsets.US_ASCII);
                String v = URLDecoder.decode(pair.substring(idx + 1), StandardCharsets.US_ASCII);
                map.put(k, v);
            }
        }
        return map;
    }
}
