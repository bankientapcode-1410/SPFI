package com.smartpc.modules.auth.dto.response;

import com.fasterxml.jackson.annotation.JsonProperty;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class RegistrationPendingResponse {

    @JsonProperty("registration_id")
    private String registrationId;

    private String email;

    @JsonProperty("expires_in_seconds")
    private long expiresInSeconds;

    @JsonProperty("resend_after_seconds")
    private long resendAfterSeconds;
}
