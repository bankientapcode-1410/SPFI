package com.smartpc.modules.user.dto.response;

import com.fasterxml.jackson.annotation.JsonFormat;
import com.fasterxml.jackson.annotation.JsonProperty;
import com.smartpc.modules.auth.entity.AuthProvider;
import com.smartpc.modules.auth.entity.User;
import com.smartpc.modules.auth.entity.UserRole;
import com.smartpc.modules.loyalty.model.MemberTier;
import com.smartpc.modules.user.dto.UserOrderStats;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.LocalDateTime;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class AdminUserDTO {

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

    @JsonProperty("failed_login_attempts")
    private Integer failedLoginAttempts;

    @JsonProperty("locked_until")
    @JsonFormat(pattern = "yyyy-MM-dd'T'HH:mm:ss")
    private LocalDateTime lockedUntil;

    @JsonProperty("is_temp_locked")
    private Boolean isTempLocked;

    @JsonProperty("order_count")
    private Long orderCount;

    @JsonProperty("cancelled_order_count")
    private Long cancelledOrderCount;

    @JsonProperty("delivered_order_count")
    private Long deliveredOrderCount;

    /** Đơn bị hủy sau khi đã giao cho vận chuyển. */
    @JsonProperty("failed_delivery_count")
    private Long failedDeliveryCount;

    @JsonProperty("high_cancel_risk")
    private Boolean highCancelRisk;

    @JsonProperty("loyalty_points")
    private Long loyaltyPoints;

    @JsonProperty("member_tier")
    private MemberTier memberTier;

    @JsonProperty("created_at")
    @JsonFormat(pattern = "yyyy-MM-dd'T'HH:mm:ss")
    private LocalDateTime createdAt;

    @JsonProperty("last_login_at")
    @JsonFormat(pattern = "yyyy-MM-dd'T'HH:mm:ss")
    private LocalDateTime lastLoginAt;

    public static AdminUserDTO fromEntity(User user, UserOrderStats orders) {
        LocalDateTime now = LocalDateTime.now();
        return AdminUserDTO.builder()
                .userId(user.getUserId())
                .name(user.getName())
                .email(user.getEmail())
                .phone(user.getPhone())
                .address(user.getAddress())
                .role(user.getRole())
                .authProvider(user.getAuthProvider())
                .avatarUrl(user.getAvatarUrl())
                .isActive(user.getIsActive())
                .failedLoginAttempts(user.getFailedLoginAttempts())
                .lockedUntil(user.getLockedUntil())
                .isTempLocked(user.isCurrentlyTempLocked(now))
                .orderCount(orders.total())
                .cancelledOrderCount(orders.cancelled())
                .deliveredOrderCount(orders.delivered())
                .failedDeliveryCount(orders.failedDeliveries())
                .highCancelRisk(orders.highCancelRisk())
                .loyaltyPoints(user.getLoyaltyPoints())
                .memberTier(user.getMemberTier())
                .createdAt(user.getCreatedAt())
                .lastLoginAt(user.getLastLoginAt())
                .build();
    }
}
