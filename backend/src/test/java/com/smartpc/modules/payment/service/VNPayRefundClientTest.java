package com.smartpc.modules.payment.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.smartpc.modules.payment.config.VNPayProperties;
import com.smartpc.modules.payment.model.RefundStatus;
import com.smartpc.modules.payment.service.VNPayRefundClient.RefundCommand;
import com.smartpc.modules.payment.service.VNPayRefundClient.RefundResult;
import com.smartpc.modules.payment.util.VNPayCryptoUtil;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

import java.io.IOException;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.ServerSocket;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.Executors;
import java.util.concurrent.ExecutorService;
import java.util.stream.Collectors;

import static org.junit.jupiter.api.Assertions.*;

class VNPayRefundClientTest {

    private static final String SECRET = "TESTSECRETKEY1234567890ABCDEF";
    private static final RefundCommand COMMAND = new RefundCommand("r-1", "0123456789abcdef0123456789abcdef",
            "SPC2026122700000101ABCD", 15_480_000L, "14226112", "20261227093000", "admin-id-1", "SPC-20261227-000001");

    private final ObjectMapper json = new ObjectMapper();
    private final List<String> requests = new ArrayList<>();
    private ExecutorService serverThreads;
    private HttpServer server;
    private VNPayProperties properties;
    private int responseStatus = 200;
    private String responseBody = "{}";
    private long bodyDelayMs;

    @BeforeEach
    void startServer() throws IOException {
        serverThreads = Executors.newCachedThreadPool();
        server = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0);
        server.setExecutor(serverThreads);
        server.createContext("/refund", exchange -> {
            requests.add(new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8));
            byte[] body = responseBody.getBytes(StandardCharsets.UTF_8);
            exchange.sendResponseHeaders(responseStatus, body.length);
            try {
                Thread.sleep(bodyDelayMs);
                exchange.getResponseBody().write(body);
            } catch (InterruptedException | IOException ignored) {
                // Client đã bỏ kết nối
            }
            exchange.close();
        });
        server.start();

        properties = new VNPayProperties();
        properties.setTmnCode("TESTTMN1");
        properties.setHashSecret(SECRET);
        properties.setServerIp("203.0.113.7");
        properties.setApiUrl("http://127.0.0.1:" + server.getAddress().getPort() + "/refund");
    }

    @AfterEach
    void stopServer() {
        server.stop(0);
        serverThreads.shutdownNow();
    }

    @Test
    @DisplayName("TC-UC7-40a: Yêu cầu đủ 13 tham số, số tiền nhân 100, chữ ký đúng thứ tự, không lộ khóa")
    void sendsSignedRequest() throws Exception {
        responseBody = signed(Map.of());

        assertEquals(RefundStatus.ACCEPTED, client().refund(COMMAND).status());

        Map<String, String> sent = json.readValue(requests.get(0), new com.fasterxml.jackson.core.type.TypeReference<LinkedHashMap<String, String>>() {
        });
        List<String> signedNames = List.of("vnp_RequestId", "vnp_Version", "vnp_Command", "vnp_TmnCode", "vnp_TransactionType",
                "vnp_TxnRef", "vnp_Amount", "vnp_TransactionNo", "vnp_TransactionDate", "vnp_CreateBy", "vnp_CreateDate",
                "vnp_IpAddr", "vnp_OrderInfo");
        String hash = sent.remove("vnp_SecureHash");
        assertEquals(signedNames, List.copyOf(sent.keySet()));
        assertEquals(VNPayCryptoUtil.hmacSha512(SECRET, String.join("|", sent.values())), hash);
        assertTrue(sent.get("vnp_CreateDate").matches("\\d{14}"));
        sent.remove("vnp_CreateDate");
        assertEquals(List.of("0123456789abcdef0123456789abcdef", "2.1.0", "refund", "TESTTMN1", "02",
                "SPC2026122700000101ABCD", "1548000000", "14226112", "20261227093000", "admin-id-1",
                "203.0.113.7", "Hoan tien don hang SPC-20261227-000001"), List.copyOf(sent.values()));
        assertFalse(requests.get(0).contains(SECRET));
    }

    @ParameterizedTest
    @CsvSource({
            // api-url trống ở môi trường thật, địa chỉ không mã hóa, địa chỉ sai: không gọi mạng
            "https://pay.vnpay.vn/vpcpay.html, ''",
            "https://sandbox.vnpaytest.vn/paymentv2/vpcpay.html, http://example.com/refund",
            "https://sandbox.vnpaytest.vn/paymentv2/vpcpay.html, 'khong phai dia chi'",
            "'', ''"
    })
    @DisplayName("TC-UC7-40b: Địa chỉ API thiếu hoặc không an toàn thì báo chưa cấu hình")
    void refusesMissingOrUnsafeEndpoint(String payUrl, String apiUrl) {
        properties.setPayUrl(payUrl);
        properties.setApiUrl(apiUrl);

        assertOutcome(RefundStatus.FAILED, "Chưa cấu hình hoàn tiền qua VNPAY", client().refund(COMMAND));
    }

    @Test
    @DisplayName("TC-UC7-40c: api-url trống thì suy ra được từ máy chủ thử")
    void derivesSandboxEndpoint() {
        properties.setApiUrl("");
        properties.setPayUrl("https://sandbox.smartpc.invalid/paymentv2/vpcpay.html");

        // Tên miền .invalid không tồn tại: lỗi kết nối chứng tỏ đã qua bước kiểm tra cấu hình.
        assertOutcome(RefundStatus.FAILED, "Không kết nối được tới VNPAY", client().refund(COMMAND));
    }

    @ParameterizedTest
    @CsvSource({
            "00, 00, ACCEPTED, VNPAY đã nhận yêu cầu hoàn tiền",
            "00, 05, ACCEPTED, VNPAY đã nhận yêu cầu hoàn tiền",
            "00, 06, ACCEPTED, VNPAY đã nhận yêu cầu hoàn tiền",
            "00, 02, FAILED, VNPAY từ chối hoàn tiền",
            "00, 09, FAILED, VNPAY từ chối hoàn tiền",
            "00, 01, UNKNOWN, VNPAY trả về lỗi chưa xác định (mã 00)",
            "94, 00, UNKNOWN, VNPAY báo giao dịch này đã có yêu cầu hoàn tiền trước đó",
            "91, '', FAILED, VNPAY không tìm thấy giao dịch cần hoàn",
            "99, '', UNKNOWN, VNPAY trả về lỗi chưa xác định (mã 99)"
    })
    @DisplayName("TC-UC7-41a: Mã phản hồi có chữ ký đúng, kể cả thông báo có dấu")
    void mapsSignedResponse(String code, String transactionStatus, RefundStatus expected, String message) {
        responseBody = signed(Map.of("vnp_ResponseCode", code, "vnp_TransactionStatus", transactionStatus,
                "vnp_Message", "Hoàn tiền không thành công"));

        RefundResult result = client().refund(COMMAND);

        assertOutcome(expected, message, result);
        assertEquals(code, result.responseCode());
    }

    @Test
    @DisplayName("TC-UC7-41b: VNPAY từ chối rõ ràng thì chấp nhận phản hồi không có chữ ký")
    void trustsUnsignedRejection() {
        for (String code : List.of("02", "03", "91", "95", "97")) {
            responseBody = "{\"vnp_ResponseCode\":\"" + code + "\",\"vnp_Message\":\"Invalid\"}";
            RefundResult result = client().refund(COMMAND);
            assertEquals(RefundStatus.FAILED, result.status(), code);
            assertTrue(result.message().startsWith("VNPAY "), result.message());
        }
    }

    @Test
    @DisplayName("TC-UC7-41c: Sai chữ ký, sai mã giao dịch hoặc sai số tiền đều là chưa rõ kết quả")
    void rejectsUntrustedResponse() {
        String valid = signed(Map.of());
        List<String> untrusted = List.of(
                valid.replaceAll("\"vnp_SecureHash\":\"[0-9A-F]{8}", "\"vnp_SecureHash\":\"00000000"),
                "{\"vnp_ResponseCode\":\"00\",\"vnp_TransactionStatus\":\"00\"}",
                signed(Map.of("vnp_TxnRef", "GIAO-DICH-KHAC")),
                signed(Map.of("vnp_Amount", "15480000")));
        for (String body : untrusted) {
            assertNotEquals(valid, body);
            responseBody = body;
            assertOutcome(RefundStatus.UNKNOWN, "Phản hồi từ VNPAY không xác thực được", client().refund(COMMAND));
        }
    }

    @Test
    @DisplayName("TC-UC7-41d: HTTP khác 200, chuyển hướng, không phải JSON đều là chưa rõ kết quả")
    void treatsBrokenResponseAsUnknown() {
        String noResult = "Không nhận được kết quả từ VNPAY";
        for (int status : List.of(500, 302, 403)) {
            responseStatus = status;
            responseBody = signed(Map.of());
            assertOutcome(RefundStatus.UNKNOWN, noResult, client().refund(COMMAND));
        }
        responseStatus = 200;
        for (String body : List.of("<html>Bảo trì</html>", "", "[]", "\"00\"")) {
            responseBody = body;
            assertOutcome(RefundStatus.UNKNOWN, noResult, client().refund(COMMAND));
        }
    }

    @Test
    @DisplayName("TC-UC7-41e: Quá giờ chờ khi đang đọc phản hồi, hoặc luồng bị ngắt, đều là chưa rõ kết quả")
    void treatsTimeoutAndInterruptAsUnknown() {
        responseBody = signed(Map.of());
        bodyDelayMs = 3_000;
        long started = System.nanoTime();
        assertEquals(RefundStatus.UNKNOWN,
                new VNPayRefundClient(properties, json, Duration.ofMillis(300)).refund(COMMAND).status());
        assertTrue(Duration.ofNanos(System.nanoTime() - started).toMillis() < 2_500);

        Thread.currentThread().interrupt();
        RefundResult interrupted = client().refund(COMMAND);
        assertTrue(Thread.interrupted(), "Phải giữ lại cờ ngắt của luồng");
        assertEquals(RefundStatus.UNKNOWN, interrupted.status());
    }

    @Test
    @DisplayName("TC-UC7-41f: Cổng đóng là chắc chắn chưa hoàn; thiếu khóa thì không gọi mạng")
    void failsWhenNothingWasSent() throws IOException {
        try (ServerSocket unused = new ServerSocket(0, 1, InetAddress.getLoopbackAddress())) {
            properties.setApiUrl("http://127.0.0.1:" + unused.getLocalPort() + "/refund");
        }
        assertOutcome(RefundStatus.FAILED, "Không kết nối được tới VNPAY", client().refund(COMMAND));

        properties.setApiUrl("http://127.0.0.1:" + server.getAddress().getPort() + "/refund");
        properties.setHashSecret(" ");
        assertOutcome(RefundStatus.FAILED, "Chưa cấu hình hoàn tiền qua VNPAY", client().refund(COMMAND));
        assertTrue(requests.isEmpty());
    }

    private VNPayRefundClient client() {
        return new VNPayRefundClient(properties, json);
    }

    private static void assertOutcome(RefundStatus status, String message, RefundResult result) {
        assertEquals(status, result.status());
        assertEquals(message, result.message());
    }

    /** Phản hồi thành công đã ký, có thể thay từng trường trước khi ký. */
    private String signed(Map<String, String> overrides) {
        Map<String, String> fields = new LinkedHashMap<>();
        fields.put("vnp_ResponseId", "res-1");
        fields.put("vnp_Command", "refund");
        fields.put("vnp_ResponseCode", "00");
        fields.put("vnp_Message", "Refund success");
        fields.put("vnp_TmnCode", "TESTTMN1");
        fields.put("vnp_TxnRef", COMMAND.txnRef());
        fields.put("vnp_Amount", "1548000000");
        fields.put("vnp_BankCode", "NCB");
        fields.put("vnp_PayDate", "20261227100000");
        fields.put("vnp_TransactionNo", "14226999");
        fields.put("vnp_TransactionType", "02");
        fields.put("vnp_TransactionStatus", "00");
        fields.put("vnp_OrderInfo", "Hoan tien don hang SPC-20261227-000001");
        fields.putAll(overrides);
        String data = fields.values().stream().collect(Collectors.joining("|"));
        fields.put("vnp_SecureHash", VNPayCryptoUtil.hmacSha512Utf8(SECRET, data).toUpperCase());
        try {
            return json.writeValueAsString(fields);
        } catch (IOException e) {
            throw new IllegalStateException(e);
        }
    }
}
