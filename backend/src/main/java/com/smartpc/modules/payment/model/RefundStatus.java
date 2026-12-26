package com.smartpc.modules.payment.model;

public enum RefundStatus {
    /** Đã ghi nhận, chưa gửi. */
    PENDING,
    /** Đang gọi VNPAY. */
    SENDING,
    /** VNPAY đã nhận yêu cầu, chưa chắc tiền đã về khách. */
    ACCEPTED,
    /** Chắc chắn chưa hoàn. */
    FAILED,
    /** Không rõ VNPAY đã nhận hay chưa, nên không được tự gửi lại. */
    UNKNOWN,
    /** Admin đã hoàn trên trang quản trị VNPAY. */
    MANUAL
}
