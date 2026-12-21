package com.smartpc.modules.user.dto.request;

import com.smartpc.modules.auth.entity.AuthProvider;
import com.smartpc.modules.auth.entity.UserRole;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class UserFilterCriteria {
    private String search;
    private UserRole role;
    private Boolean isActive;
    private AuthProvider authProvider;
    private Boolean tempLockedOnly;
}
