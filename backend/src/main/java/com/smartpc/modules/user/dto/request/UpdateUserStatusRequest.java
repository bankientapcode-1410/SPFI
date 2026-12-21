package com.smartpc.modules.user.dto.request;

import com.fasterxml.jackson.annotation.JsonProperty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class UpdateUserStatusRequest {

    @NotNull(message = "Trạng thái kích hoạt (is_active) không được để trống")
    @JsonProperty("is_active")
    private Boolean isActive;

    @Size(max = 500, message = "Lý do tối đa 500 ký tự")
    private String reason;
}
