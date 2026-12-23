package com.smartpc.modules.payment.model;

public enum PaymentChannel {
    VNPAYQR,
    VNBANK,
    INTCARD,
    ALL;

    public String toVnpBankCode() {
        return switch (this) {
            case VNPAYQR -> "VNPAYQR";
            case VNBANK -> "VNBANK";
            case INTCARD -> "INTCARD";
            case ALL -> null;
        };
    }
}
