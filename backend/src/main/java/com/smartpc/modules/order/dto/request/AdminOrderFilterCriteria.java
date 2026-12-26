package com.smartpc.modules.order.dto.request;

import com.smartpc.modules.order.model.OrderStatus;
import com.smartpc.modules.order.model.PaymentMethod;
import com.smartpc.modules.order.model.PaymentStatus;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class AdminOrderFilterCriteria {

    private String search;

    private OrderStatus status;

    private PaymentStatus paymentStatus;

    private PaymentMethod paymentMethod;

    private String userId;

    private Boolean compatibilityBypassed;

    /** Chỉ {@code true} mới lọc. */
    private boolean refundAttention;

    /** Giữ dạng chuỗi để ngày sai định dạng trả {@code ORDER_INVALID_FILTER} thay vì {@code BAD_REQUEST}. */
    private String fromDate;

    private String toDate;

    private String sort;
}
