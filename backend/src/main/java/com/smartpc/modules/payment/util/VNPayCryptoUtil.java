package com.smartpc.modules.payment.util;

import jakarta.servlet.http.HttpServletRequest;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.net.URLEncoder;
import java.nio.charset.Charset;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.text.Normalizer;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.time.format.DateTimeFormatter;
import java.util.Iterator;
import java.util.Locale;
import java.util.Map;
import java.util.TreeMap;

public final class VNPayCryptoUtil {

    public static final ZoneId VN_ZONE = ZoneId.of("Asia/Ho_Chi_Minh");
    public static final DateTimeFormatter VNP_TIME_FORMATTER = DateTimeFormatter.ofPattern("yyyyMMddHHmmss");

    private VNPayCryptoUtil() {
    }

    public static String hmacSha512(String secretKey, String data) {
        return hmacSha512(secretKey, data, StandardCharsets.US_ASCII);
    }

    /** Dùng cho API hoàn tiền, vì {@code vnp_Message} trong phản hồi có thể có dấu tiếng Việt. */
    public static String hmacSha512Utf8(String secretKey, String data) {
        return hmacSha512(secretKey, data, StandardCharsets.UTF_8);
    }

    private static String hmacSha512(String secretKey, String data, Charset charset) {
        if (secretKey == null || data == null) {
            throw new IllegalArgumentException("secretKey and data must not be null");
        }
        try {
            Mac hmac512 = Mac.getInstance("HmacSHA512");
            SecretKeySpec secretKeySpec = new SecretKeySpec(secretKey.getBytes(StandardCharsets.UTF_8), "HmacSHA512");
            hmac512.init(secretKeySpec);
            byte[] bytes = hmac512.doFinal(data.getBytes(charset));
            StringBuilder sb = new StringBuilder(bytes.length * 2);
            for (byte b : bytes) {
                sb.append(String.format("%02x", b & 0xff));
            }
            return sb.toString();
        } catch (Exception ex) {
            throw new IllegalStateException("Failed to compute HMAC-SHA512", ex);
        }
    }

    public static String buildHashData(Map<String, String> params) {
        if (params == null || params.isEmpty()) {
            return "";
        }
        TreeMap<String, String> sorted = new TreeMap<>();
        for (Map.Entry<String, String> entry : params.entrySet()) {
            String key = entry.getKey();
            String val = entry.getValue();
            if (key == null || key.isBlank() || val == null || val.isBlank()) {
                continue;
            }
            if ("vnp_SecureHash".equals(key) || "vnp_SecureHashType".equals(key)) {
                continue;
            }
            sorted.put(key, val);
        }

        StringBuilder sb = new StringBuilder();
        Iterator<Map.Entry<String, String>> it = sorted.entrySet().iterator();
        while (it.hasNext()) {
            Map.Entry<String, String> entry = it.next();
            sb.append(URLEncoder.encode(entry.getKey(), StandardCharsets.US_ASCII))
              .append('=')
              .append(URLEncoder.encode(entry.getValue(), StandardCharsets.US_ASCII));
            if (it.hasNext()) {
                sb.append('&');
            }
        }
        return sb.toString();
    }

    public static String buildSignedQueryString(Map<String, String> params, String secretKey) {
        String encodedParams = buildHashData(params);
        String secureHash = hmacSha512(secretKey, encodedParams);
        if (encodedParams.isEmpty()) {
            return "vnp_SecureHash=" + secureHash;
        }
        return encodedParams + "&vnp_SecureHash=" + secureHash;
    }

    public static boolean verifySignature(Map<String, String> rawParams, String secretKey) {
        if (rawParams == null || rawParams.isEmpty() || secretKey == null || secretKey.isBlank()) {
            return false;
        }
        String providedHash = rawParams.get("vnp_SecureHash");
        if (providedHash == null || providedHash.isBlank()) {
            return false;
        }

        TreeMap<String, String> vnpFields = new TreeMap<>();
        for (Map.Entry<String, String> entry : rawParams.entrySet()) {
            String key = entry.getKey();
            String val = entry.getValue();
            if (key == null || !key.startsWith("vnp_") || val == null || val.isBlank()) {
                continue;
            }
            if ("vnp_SecureHash".equals(key) || "vnp_SecureHashType".equals(key)) {
                continue;
            }
            vnpFields.put(key, val);
        }

        String hashData = buildHashData(vnpFields);
        String expectedHash = hmacSha512(secretKey, hashData);

        byte[] expectedBytes = expectedHash.getBytes(StandardCharsets.UTF_8);
        byte[] providedBytes = providedHash.trim().toLowerCase(Locale.ROOT).getBytes(StandardCharsets.UTF_8);
        return MessageDigest.isEqual(expectedBytes, providedBytes);
    }

    public static String formatCreateDate(ZonedDateTime vnTime) {
        ZonedDateTime target = vnTime != null ? vnTime.withZoneSameInstant(VN_ZONE) : ZonedDateTime.now(VN_ZONE);
        return VNP_TIME_FORMATTER.format(target);
    }

    public static LocalDateTime nowVietnamLocal() {
        return ZonedDateTime.now(VN_ZONE).toLocalDateTime();
    }

    public static String normalizeClientIp(HttpServletRequest request) {
        if (request == null) {
            return "127.0.0.1";
        }
        String ip = request.getHeader("X-Forwarded-For");
        if (ip != null && !ip.isBlank()) {
            int comma = ip.indexOf(',');
            ip = (comma >= 0 ? ip.substring(0, comma) : ip).trim();
        }
        if (ip == null || ip.isBlank()) {
            ip = request.getRemoteAddr();
        }
        return normalizeIpString(ip);
    }

    public static String normalizeIpString(String ip) {
        if (ip == null || ip.isBlank()) {
            return "127.0.0.1";
        }
        String trimmed = ip.trim();
        if ("::1".equals(trimmed) || "0:0:0:0:0:0:0:1".equals(trimmed) || trimmed.contains(":")) {
            return "127.0.0.1";
        }
        return trimmed;
    }

    public static String toAsciiOrderInfo(String orderCode) {
        String safeCode = orderCode != null ? orderCode.trim() : "";
        String normalized = Normalizer.normalize(safeCode, Normalizer.Form.NFD)
                .replaceAll("\\p{M}", "")
                .replaceAll("[^A-Za-z0-9\\- ]", "");
        return "Thanh toan don hang " + normalized;
    }
}
