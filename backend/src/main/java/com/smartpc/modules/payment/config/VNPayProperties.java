package com.smartpc.modules.payment.config;

import lombok.Getter;
import lombok.Setter;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.stereotype.Component;

@Getter
@Setter
@Component
@ConfigurationProperties(prefix = "smartpc.vnpay")
public class VNPayProperties {

    private String payUrl = "https://sandbox.vnpaytest.vn/paymentv2/vpcpay.html";
    private String tmnCode = "";
    private String hashSecret = "";
    private String returnUrl = "http://localhost:3000/payments/vnpay/return";
    private String ipnUrl = "";
    private String version = "2.1.0";
    private String command = "pay";
    private String orderType = "other";
    private int expireMinutes = 15;
    private boolean allowReturnUrlConfirmation = false;
    private boolean expirationSchedulerEnabled = true;
    private long expirationScanMs = 60000L;
    /** Thời gian chờ thêm sau hạn thanh toán trước khi hủy đơn, vì IPN có thể về trễ hoặc được VNPAY gọi lại sau 5 phút. */
    private int expirationGraceMinutes = 10;
    /** API hoàn tiền; để trống thì chỉ suy ra được từ {@code payUrl} của máy chủ thử. */
    private String apiUrl = "";
    private String serverIp = "127.0.0.1";
    private boolean refundRecoveryEnabled = true;
    private long refundRecoveryMs = 60000L;

    public boolean isConfigured() {
        return tmnCode != null && !tmnCode.isBlank()
                && hashSecret != null && !hashSecret.isBlank()
                && payUrl != null && !payUrl.isBlank()
                && returnUrl != null && !returnUrl.isBlank();
    }
}
