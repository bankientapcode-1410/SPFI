package com.smartpc.modules.auth.dto.request;

import com.fasterxml.jackson.annotation.JsonProperty;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class VerifyRegistrationRequest {

    @NotBlank(message = "Thiếu mã yêu cầu đăng ký")
    @Size(max = 36, message = "Mã yêu cầu đăng ký không hợp lệ")
    @JsonProperty("registration_id")
    private String registrationId;

    @NotBlank(message = "Mã OTP không được để trống")
    @Pattern(regexp = "^\\d{6}$", message = "Mã OTP gồm đúng 6 chữ số")
    @JsonProperty("otp_code")
    private String otpCode;
}
