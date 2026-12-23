package com.smartpc.modules.order.dto.request;

import com.fasterxml.jackson.annotation.JsonProperty;
import com.smartpc.modules.order.model.PaymentMethod;
import com.smartpc.modules.order.model.ShippingMethod;
import com.smartpc.modules.payment.model.PaymentChannel;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.util.List;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class CheckoutRequest {

    @NotBlank(message = "Vui lòng nhập họ và tên người nhận")
    @Size(min = 2, max = 100, message = "Họ và tên người nhận phải từ 2 đến 100 ký tự")
    @JsonProperty("recipient_name")
    private String recipientName;

    @NotBlank(message = "Vui lòng nhập số điện thoại liên lạc")
    private String phone;

    @NotBlank(message = "Vui lòng nhập email nhận hóa đơn")
    @Email(message = "Địa chỉ email không hợp lệ")
    @JsonProperty("recipient_email")
    private String recipientEmail;

    @NotBlank(message = "Vui lòng nhập địa chỉ giao hàng")
    @Size(min = 5, max = 500, message = "Địa chỉ giao hàng phải từ 5 đến 500 ký tự")
    @JsonProperty("shipping_address")
    private String shippingAddress;

    @NotNull(message = "Vui lòng chọn phương thức vận chuyển")
    @JsonProperty("shipping_method")
    @Builder.Default
    private ShippingMethod shippingMethod = ShippingMethod.SMARTSPEED_2H;

    @NotNull(message = "Vui lòng chọn phương thức thanh toán")
    @JsonProperty("payment_method")
    @Builder.Default
    private PaymentMethod paymentMethod = PaymentMethod.COD;

    @JsonProperty("payment_channel")
    private PaymentChannel paymentChannel;

    @JsonProperty("voucher_code")
    private String voucherCode;

    @Size(max = 500, message = "Ghi chú không được vượt quá 500 ký tự")
    private String note;

    @JsonProperty("force_bypass")
    private boolean forceBypass;

    @JsonProperty("idempotency_key")
    private String idempotencyKey;

    private List<CheckoutItemInput> items;

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class CheckoutItemInput {
        @JsonProperty("product_id")
        private String productId;

        private Integer quantity;
    }
}
