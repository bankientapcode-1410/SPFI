package com.smartpc.modules.payment.service;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.smartpc.modules.payment.config.VNPayProperties;
import com.smartpc.modules.payment.model.RefundStatus;
import com.smartpc.modules.payment.util.VNPayCryptoUtil;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;

import java.net.ConnectException;
import java.net.URI;
import java.net.UnknownHostException;
import java.net.http.HttpClient;
import java.net.http.HttpConnectTimeoutException;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Duration;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.TimeUnit;
import java.util.stream.Collectors;

/**
 * Gọi API hoàn tiền toàn phần của VNPAY (UC7 / 7.8.6). Chỉ trả {@code FAILED} khi chắc chắn VNPAY chưa hoàn tiền;
 * mọi trường hợp không chắc đều là {@code UNKNOWN} để không ai gửi lại nhầm.
 */
@Slf4j
@Component
public class VNPayRefundClient {

    /** @param transactionDate {@code vnp_CreateDate} đã gửi lúc thanh toán */
    public record RefundCommand(String refundId, String requestId, String txnRef, long amountVnd,
                                String transactionNo, String transactionDate, String createdBy, String orderCode) {
    }

    public record RefundResult(RefundStatus status, String responseCode, String transactionStatus,
                               String refundTransactionNo, String message) {
    }

    static final String NOT_CONFIGURED = "Chưa cấu hình hoàn tiền qua VNPAY";
    static final String CANNOT_CONNECT = "Không kết nối được tới VNPAY";
    public static final String NO_RESULT = "Không nhận được kết quả từ VNPAY";
    static final String UNVERIFIED = "Phản hồi từ VNPAY không xác thực được";

    private static final Map<String, String> REJECTIONS = Map.of(
            "02", "VNPAY từ chối: mã website (TMN Code) đã cấu hình không đúng",
            "03", "VNPAY từ chối: dữ liệu gửi đi sai định dạng",
            "91", "VNPAY không tìm thấy giao dịch cần hoàn",
            "95", "VNPAY từ chối: giao dịch gốc không thành công",
            "97", "VNPAY từ chối: chữ ký không hợp lệ, cần kiểm tra lại khóa bí mật đã cấu hình"
    );
    private static final Set<String> ACCEPTED_STATUSES = Set.of("00", "05", "06");
    private static final Set<String> REJECTED_STATUSES = Set.of("02", "09");
    private static final List<String> SIGNED_RESPONSE_FIELDS = List.of(
            "vnp_ResponseId", "vnp_Command", "vnp_ResponseCode", "vnp_Message", "vnp_TmnCode", "vnp_TxnRef",
            "vnp_Amount", "vnp_BankCode", "vnp_PayDate", "vnp_TransactionNo", "vnp_TransactionType",
            "vnp_TransactionStatus", "vnp_OrderInfo"
    );

    private final VNPayProperties properties;
    private final ObjectMapper objectMapper;
    private final Duration callTimeout;
    private final HttpClient httpClient = HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(5))
            .followRedirects(HttpClient.Redirect.NEVER)
            .build();

    @Autowired
    public VNPayRefundClient(VNPayProperties properties, ObjectMapper objectMapper) {
        this(properties, objectMapper, Duration.ofSeconds(30));
    }

    VNPayRefundClient(VNPayProperties properties, ObjectMapper objectMapper, Duration callTimeout) {
        this.properties = properties;
        this.objectMapper = objectMapper;
        this.callTimeout = callTimeout;
    }

    public RefundResult refund(RefundCommand command) {
        URI endpoint = resolveEndpoint();
        if (endpoint == null || isBlank(properties.getTmnCode()) || isBlank(properties.getHashSecret())) {
            return result(RefundStatus.FAILED, NOT_CONFIGURED);
        }
        RefundResult result = send(endpoint, command);
        log.info("VNPAY refund refundId={} txnRef={} status={} responseCode={} transactionStatus={}",
                command.refundId(), command.txnRef(), result.status(), result.responseCode(), result.transactionStatus());
        return result;
    }

    private RefundResult send(URI endpoint, RefundCommand command) {
        HttpRequest request = HttpRequest.newBuilder(endpoint)
                .header("Content-Type", "application/json")
                .POST(HttpRequest.BodyPublishers.ofString(buildBody(command)))
                .build();

        // HttpRequest.timeout không tính lúc đọc nội dung phản hồi, nên giới hạn thời gian cho cả lần gọi ở đây.
        CompletableFuture<HttpResponse<String>> pending = httpClient.sendAsync(
                request, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
        HttpResponse<String> response;
        try {
            response = pending.get(callTimeout.toMillis(), TimeUnit.MILLISECONDS);
        } catch (InterruptedException e) {
            pending.cancel(true);
            Thread.currentThread().interrupt();
            return result(RefundStatus.UNKNOWN, NO_RESULT);
        } catch (ExecutionException e) {
            log.warn("VNPAY refund call failed refundId={}: {}", command.refundId(), String.valueOf(e.getCause()));
            return neverConnected(e.getCause())
                    ? result(RefundStatus.FAILED, CANNOT_CONNECT)
                    : result(RefundStatus.UNKNOWN, NO_RESULT);
        } catch (Exception e) {
            pending.cancel(true);
            return result(RefundStatus.UNKNOWN, NO_RESULT);
        }

        if (response.statusCode() != 200) {
            log.warn("VNPAY refund refundId={} returned HTTP {}", command.refundId(), response.statusCode());
            return result(RefundStatus.UNKNOWN, NO_RESULT);
        }
        try {
            JsonNode body = objectMapper.readTree(response.body());
            return body != null && body.isObject() ? interpret(command, body) : result(RefundStatus.UNKNOWN, NO_RESULT);
        } catch (JsonProcessingException e) {
            return result(RefundStatus.UNKNOWN, NO_RESULT);
        }
    }

    private RefundResult interpret(RefundCommand command, JsonNode body) {
        String code = text(body, "vnp_ResponseCode");
        String transactionStatus = text(body, "vnp_TransactionStatus");
        RefundStatus status;
        String message;
        if (REJECTIONS.containsKey(code)) {
            status = RefundStatus.FAILED;
            message = REJECTIONS.get(code);
        } else if (!isAuthentic(command, body)) {
            status = RefundStatus.UNKNOWN;
            message = UNVERIFIED;
        } else if ("94".equals(code)) {
            // Yêu cầu trước đó có thể đã bị từ chối hoặc chỉ hoàn một phần, nên không coi là thành công.
            status = RefundStatus.UNKNOWN;
            message = "VNPAY báo giao dịch này đã có yêu cầu hoàn tiền trước đó";
        } else if ("00".equals(code) && ACCEPTED_STATUSES.contains(transactionStatus)) {
            status = RefundStatus.ACCEPTED;
            message = "VNPAY đã nhận yêu cầu hoàn tiền";
        } else if ("00".equals(code) && REJECTED_STATUSES.contains(transactionStatus)) {
            status = RefundStatus.FAILED;
            message = "VNPAY từ chối hoàn tiền";
        } else {
            status = RefundStatus.UNKNOWN;
            message = "VNPAY trả về lỗi chưa xác định (mã " + limit(code, 16) + ")";
        }
        return new RefundResult(status, limit(code, 16), limit(transactionStatus, 16),
                limit(text(body, "vnp_TransactionNo"), 64), message);
    }

    private boolean isAuthentic(RefundCommand command, JsonNode body) {
        String signedData = SIGNED_RESPONSE_FIELDS.stream().map(field -> text(body, field)).collect(Collectors.joining("|"));
        String expected = VNPayCryptoUtil.hmacSha512Utf8(properties.getHashSecret(), signedData);
        String provided = text(body, "vnp_SecureHash").trim().toLowerCase(Locale.ROOT);
        return MessageDigest.isEqual(expected.getBytes(StandardCharsets.UTF_8), provided.getBytes(StandardCharsets.UTF_8))
                && command.txnRef().equals(text(body, "vnp_TxnRef"))
                && String.valueOf(command.amountVnd() * 100L).equals(text(body, "vnp_Amount"));
    }

    private String buildBody(RefundCommand command) {
        // Thứ tự này cũng là thứ tự ký.
        Map<String, String> params = new LinkedHashMap<>();
        params.put("vnp_RequestId", command.requestId());
        params.put("vnp_Version", properties.getVersion());
        params.put("vnp_Command", "refund");
        params.put("vnp_TmnCode", properties.getTmnCode());
        params.put("vnp_TransactionType", "02");
        params.put("vnp_TxnRef", command.txnRef());
        params.put("vnp_Amount", String.valueOf(command.amountVnd() * 100L));
        params.put("vnp_TransactionNo", isBlank(command.transactionNo()) ? "0" : command.transactionNo());
        params.put("vnp_TransactionDate", command.transactionDate());
        params.put("vnp_CreateBy", command.createdBy());
        params.put("vnp_CreateDate", VNPayCryptoUtil.formatCreateDate(null));
        params.put("vnp_IpAddr", properties.getServerIp());
        params.put("vnp_OrderInfo", "Hoan tien don hang " + command.orderCode());
        params.put("vnp_SecureHash", VNPayCryptoUtil.hmacSha512Utf8(
                properties.getHashSecret(), String.join("|", params.values())));
        try {
            return objectMapper.writeValueAsString(params);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("Cannot serialize VNPAY refund request", e);
        }
    }

    /** Địa chỉ hoàn tiền ở môi trường thật có thể khác máy chủ thanh toán, nên chỉ suy ra được với máy chủ thử. */
    private URI resolveEndpoint() {
        try {
            if (isBlank(properties.getApiUrl())) {
                String payHost = URI.create(properties.getPayUrl()).getHost();
                return payHost != null && payHost.startsWith("sandbox.")
                        ? URI.create("https://" + payHost + "/merchant_webapi/api/transaction")
                        : null;
            }
            URI uri = URI.create(properties.getApiUrl().trim());
            boolean local = "localhost".equals(uri.getHost()) || "127.0.0.1".equals(uri.getHost());
            boolean allowed = "https".equalsIgnoreCase(uri.getScheme())
                    || (local && "http".equalsIgnoreCase(uri.getScheme()));
            return uri.getHost() != null && allowed ? uri : null;
        } catch (IllegalArgumentException | NullPointerException e) {
            return null;
        }
    }

    private static boolean neverConnected(Throwable error) {
        return error instanceof ConnectException
                || error instanceof HttpConnectTimeoutException
                || error instanceof UnknownHostException;
    }

    private static RefundResult result(RefundStatus status, String message) {
        return new RefundResult(status, null, null, null, message);
    }

    private static String text(JsonNode body, String field) {
        return body.hasNonNull(field) ? body.get(field).asText() : "";
    }

    private static String limit(String value, int maxLength) {
        return value.length() > maxLength ? value.substring(0, maxLength) : value;
    }

    private static boolean isBlank(String value) {
        return value == null || value.isBlank();
    }
}
