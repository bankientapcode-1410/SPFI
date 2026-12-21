package com.smartpc.modules.auth.dto.request;

import com.fasterxml.jackson.annotation.JsonProperty;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class LogoutRequest {

    @JsonProperty("refresh_token")
    private String refreshToken;

    @JsonProperty("logout_all")
    @Builder.Default
    private Boolean logoutAll = false;
}
