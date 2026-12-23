package com.smartpc.modules.order.validator;

import com.smartpc.common.exception.BusinessException;
import com.smartpc.common.exception.ErrorCode;
import com.smartpc.common.response.FieldErrorDTO;
import com.smartpc.modules.order.dto.request.CheckoutRequest;
import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.List;
import java.util.regex.Pattern;

@Component
public class OrderValidator {

    private static final Pattern VN_PHONE_PATTERN = Pattern.compile("^(0|\\+84)(3|5|7|8|9)\\d{8}$");
    private static final Pattern EMAIL_PATTERN = Pattern.compile("^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$");

    public void validateCheckoutRequest(CheckoutRequest request) {
        if (request == null) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR);
        }
        List<FieldErrorDTO> errors = new ArrayList<>();

        String name = request.getRecipientName() != null ? request.getRecipientName().trim() : "";
        if (name.length() < 2 || name.length() > 100) {
            errors.add(FieldErrorDTO.builder()
                    .field("recipient_name")
                    .message("Họ và tên người nhận phải từ 2 đến 100 ký tự")
                    .build());
        }

        String normalizedPhone = normalizePhone(request.getPhone());
        if (!VN_PHONE_PATTERN.matcher(normalizedPhone).matches()) {
            errors.add(FieldErrorDTO.builder()
                    .field("phone")
                    .message("Số điện thoại Việt Nam không hợp lệ (VD: 0988123456)")
                    .build());
        }

        String email = request.getRecipientEmail() != null ? request.getRecipientEmail().trim() : "";
        if (!EMAIL_PATTERN.matcher(email).matches()) {
            errors.add(FieldErrorDTO.builder()
                    .field("recipient_email")
                    .message("Địa chỉ email không hợp lệ")
                    .build());
        }

        String address = request.getShippingAddress() != null ? request.getShippingAddress().trim() : "";
        if (address.length() < 5 || address.length() > 500) {
            errors.add(FieldErrorDTO.builder()
                    .field("shipping_address")
                    .message("Địa chỉ giao hàng phải từ 5 đến 500 ký tự")
                    .build());
        }

        if (request.getNote() != null && request.getNote().length() > 500) {
            errors.add(FieldErrorDTO.builder()
                    .field("note")
                    .message("Ghi chú tối đa 500 ký tự")
                    .build());
        }

        if (!errors.isEmpty()) {
            throw new BusinessException(
                    ErrorCode.VALIDATION_ERROR,
                    "Thông tin đặt hàng không hợp lệ",
                    errors
            );
        }
    }

    public String normalizePhone(String phone) {
        if (phone == null) {
            return "";
        }
        return phone.replaceAll("\\s+", "").trim();
    }
}
