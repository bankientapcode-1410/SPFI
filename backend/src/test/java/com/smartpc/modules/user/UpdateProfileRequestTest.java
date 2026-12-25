package com.smartpc.modules.user;

import com.smartpc.modules.user.dto.request.UpdateProfileRequest;
import jakarta.validation.Validation;
import jakarta.validation.Validator;
import jakarta.validation.ValidatorFactory;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.*;

class UpdateProfileRequestTest {

    @Test
    @DisplayName("TC-AUTH-35: Số điện thoại hồ sơ phải là số di động Việt Nam hoặc để trống")
    void validatesPhone() {
        try (ValidatorFactory factory = Validation.buildDefaultValidatorFactory()) {
            Validator validator = factory.getValidator();
            for (String phone : new String[]{"0901234567", "+84901234567", "", null}) {
                assertTrue(validator.validate(request(phone)).isEmpty(), "Phải chấp nhận: " + phone);
            }
            assertFalse(validator.validate(request("0123456789")).isEmpty());
        }
    }

    private static UpdateProfileRequest request(String phone) {
        return UpdateProfileRequest.builder().name("Nguyễn Văn An").phone(phone).build();
    }
}
