package com.smartpc.modules.auth.dto.response;

import com.fasterxml.jackson.annotation.JsonFormat;
import com.fasterxml.jackson.annotation.JsonProperty;
import com.smartpc.modules.auth.entity.AuthProvider;
import com.smartpc.modules.auth.entity.User;
import com.smartpc.modules.auth.entity.UserRole;
import com.smartpc.modules.loyalty.model.MemberTier;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.LocalDateTime;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class UserProfileDTO {

    @JsonProperty("user_id")
    private String userId;

    private String name;

    private String email;

    private String phone;

    private String address;

    private UserRole role;

    @JsonProperty("auth_provider")
    private AuthProvider authProvider;

    @JsonProperty("avatar_url")
    private String avatarUrl;

    @JsonProperty("is_active")
    private Boolean isActive;

    @JsonProperty("has_password")
    private Boolean hasPassword;

    @JsonProperty("loyalty_points")
    private long loyaltyPoints;

    @JsonProperty("lifetime_spent_vnd")
    private long lifetimeSpentVnd;

    @JsonProperty("member_tier")
    private MemberTier memberTier;

    @JsonProperty("created_at")
    @JsonFormat(pattern = "yyyy-MM-dd'T'HH:mm:ss")
    private LocalDateTime createdAt;

    @JsonProperty("last_login_at")
    @JsonFormat(pattern = "yyyy-MM-dd'T'HH:mm:ss")
    private LocalDateTime lastLoginAt;

    public static UserProfileDTO fromEntity(User user) {
        return UserProfileDTO.builder()
                .userId(user.getUserId())
                .name(user.getName())
                .email(user.getEmail())
                .phone(user.getPhone())
                .address(user.getAddress())
                .role(user.getRole())
                .authProvider(user.getAuthProvider())
                .avatarUrl(user.getAvatarUrl())
                .isActive(user.getIsActive())
                .hasPassword(user.getPasswordHash() != null && !user.getPasswordHash().isBlank())
                .loyaltyPoints(user.getLoyaltyPoints() != null ? user.getLoyaltyPoints() : 0L)
                .lifetimeSpentVnd(user.getLifetimeSpentVnd() != null ? user.getLifetimeSpentVnd() : 0L)
                .memberTier(user.getMemberTier() != null ? user.getMemberTier() : MemberTier.SILVER)
                .createdAt(user.getCreatedAt())
                .lastLoginAt(user.getLastLoginAt())
                .build();
    }
}
