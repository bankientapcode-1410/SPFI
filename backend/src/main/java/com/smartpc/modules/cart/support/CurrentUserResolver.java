package com.smartpc.modules.cart.support;

import com.smartpc.common.exception.BusinessException;
import com.smartpc.common.exception.ErrorCode;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.authentication.AnonymousAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.stereotype.Component;

import java.util.regex.Pattern;

@Component
public class CurrentUserResolver {

    public static final String DEMO_USER_ID = "u0000001-0000-0000-0000-000000000001";
    private static final String DEMO_USER_HEADER = "X-Demo-User-Id";
    private static final Pattern SAFE_USER_ID_PATTERN = Pattern.compile("^[A-Za-z0-9\\-_]{3,36}$");

    private final boolean allowDemoUserFallback;

    public CurrentUserResolver(
            @Value("${smartpc.checkout.allow-demo-user-fallback:false}") boolean allowDemoUserFallback
    ) {
        this.allowDemoUserFallback = allowDemoUserFallback;
    }

    public String resolveUserId(HttpServletRequest request, Authentication authentication) {
        if (authentication != null
                && authentication.isAuthenticated()
                && !(authentication instanceof AnonymousAuthenticationToken)) {
            String principalName = authentication.getName();
            if (principalName != null && !principalName.isBlank() && !"anonymousUser".equalsIgnoreCase(principalName)) {
                return principalName.trim();
            }
        }

        if (allowDemoUserFallback) {
            if (request != null) {
                String headerUserId = request.getHeader(DEMO_USER_HEADER);
                if (headerUserId != null && !headerUserId.isBlank()) {
                    String trimmed = headerUserId.trim();
                    if (SAFE_USER_ID_PATTERN.matcher(trimmed).matches()) {
                        return trimmed;
                    }
                    throw new BusinessException(ErrorCode.BAD_REQUEST, "Header X-Demo-User-Id không hợp lệ");
                }
            }
            return DEMO_USER_ID;
        }

        throw new BusinessException(ErrorCode.UNAUTHORIZED);
    }

    public boolean isAdmin(Authentication authentication) {
        if (authentication == null || !authentication.isAuthenticated() || authentication.getAuthorities() == null) {
            return false;
        }
        for (GrantedAuthority authority : authentication.getAuthorities()) {
            if (authority == null || authority.getAuthority() == null) {
                continue;
            }
            String role = authority.getAuthority().trim().toUpperCase();
            if ("ROLE_ADMIN".equals(role) || "ADMIN".equals(role)) {
                return true;
            }
        }
        return false;
    }
}
