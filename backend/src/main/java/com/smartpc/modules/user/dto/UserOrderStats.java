package com.smartpc.modules.user.dto;

/**
 * Số đơn của một tài khoản.
 *
 * @param failedDeliveries đơn bị hủy sau khi đã giao cho vận chuyển, tức khách không nhận hàng
 */
public record UserOrderStats(long total, long cancelled, long delivered, long failedDeliveries) {

    public static final UserOrderStats EMPTY = new UserOrderStats(0, 0, 0, 0);

    private static final long HIGH_RISK_FAILED_DELIVERIES = 3;

    /** Đơn hủy vì hết hàng, quá hạn thanh toán hoặc khách hủy sớm không bị tính. */
    public boolean highCancelRisk() {
        return failedDeliveries >= HIGH_RISK_FAILED_DELIVERIES;
    }
}
