package com.smartpc.modules.payment.service;

import java.util.Map;

public final class VNPayResponseCodeMapper {

    private static final Map<String, String> MESSAGES = Map.ofEntries(
            Map.entry("00", "Giao dịch thanh toán thành công"),
            Map.entry("07", "Trừ tiền thành công. Giao dịch bị nghi ngờ (liên hệ VNPAY để đối soát)"),
            Map.entry("09", "Thẻ/Tài khoản chưa đăng ký dịch vụ InternetBanking tại ngân hàng"),
            Map.entry("10", "Xác thực thông tin thẻ/tài khoản không đúng quá 3 lần"),
            Map.entry("11", "Đã hết hạn chờ thanh toán. Vui lòng thực hiện lại giao dịch"),
            Map.entry("12", "Thẻ/Tài khoản của khách hàng bị khóa"),
            Map.entry("13", "Nhập sai mật khẩu xác thực giao dịch (OTP)"),
            Map.entry("24", "Khách hàng đã hủy giao dịch thanh toán"),
            Map.entry("51", "Tài khoản của quý khách không đủ số dư để thực hiện giao dịch"),
            Map.entry("65", "Tài khoản của quý khách đã vượt quá hạn mức giao dịch trong ngày"),
            Map.entry("75", "Ngân hàng thanh toán đang bảo trì"),
            Map.entry("79", "Nhập sai mật khẩu thanh toán quá số lần quy định"),
            Map.entry("99", "Giao dịch không thành công hoặc lỗi từ cổng thanh toán VNPAY")
    );

    private VNPayResponseCodeMapper() {
    }

    public static String mapMessage(String responseCode, String transactionStatus) {
        if ("00".equals(responseCode) && "00".equals(transactionStatus)) {
            return MESSAGES.get("00");
        }
        if (responseCode != null && MESSAGES.containsKey(responseCode)) {
            return MESSAGES.get(responseCode);
        }
        if (transactionStatus != null && MESSAGES.containsKey(transactionStatus)) {
            return MESSAGES.get(transactionStatus);
        }
        return "Giao dịch thanh toán chưa hoàn tất (mã VNPAY: "
                + (responseCode != null ? responseCode : "UNKNOWN") + ")";
    }
}
