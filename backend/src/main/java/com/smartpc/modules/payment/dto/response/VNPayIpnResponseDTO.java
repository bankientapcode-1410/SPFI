package com.smartpc.modules.payment.dto.response;

import com.fasterxml.jackson.annotation.JsonProperty;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class VNPayIpnResponseDTO {

    @JsonProperty("RspCode")
    private String rspCode;

    @JsonProperty("Message")
    private String message;

    public static VNPayIpnResponseDTO of(String rspCode, String message) {
        return VNPayIpnResponseDTO.builder()
                .rspCode(rspCode)
                .message(message)
                .build();
    }
}
