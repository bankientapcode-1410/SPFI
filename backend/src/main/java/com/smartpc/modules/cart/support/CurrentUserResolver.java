package com.smartpc.modules.cart.support;

import com.smartpc.common.exception.BusinessException;
import com.smartpc.common.exception.ErrorCode;
import com.smartpc.security.UserPrincipal;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.security.authentication.AnonymousAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.stereotype.Component;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.util.Base64;
import java.util.HexFormat;
import java.util.Locale;
import java.util.Optional;

@Component
public class CurrentUserResolver {

    public static final String GUEST_ORDER_TOKEN_HEADER = "X-Guest-Order-Token";
    public static final String GUEST_ORDER_TOKEN_PARAM = "access_token";

    private static final int GUEST_TOKEN_BYTES = 32;
    private static final SecureRandom SECURE_RANDOM = new SecureRandom();

    public Optional<String> resolveOptionalUserId(Authentication authentication) {
        if (authentication == null
                || !authentication.isAuthenticated()
                || authentication instanceof AnonymousAuthenticationToken) {
            return Optional.empty();
        }
        Object principal = authentication.getPrincipal();
        if (principal instanceof UserPrincipal userPrincipal) {
            String userId = userPrincipal.getUserId();
            if (userId != null && !userId.isBlank()) {
                return Optional.of(userId.trim());
            }
        }
        String principalName = authentication.getName();
        if (principalName != null
                && !principalName.isBlank()
                && !"anonymousUser".equalsIgnoreCase(principalName)) {
            return Optional.of(principalName.trim());
        }
        return Optional.empty();
    }

    public String requireAuthenticatedUserId(Authentication authentication) {
        return resolveOptionalUserId(authentication)
                .orElseThrow(() -> new BusinessException(ErrorCode.UNAUTHORIZED));
    }

    public String resolveUserId(HttpServletRequest request, Authentication authentication) {
        return requireAuthenticatedUserId(authentication);
    }

    public boolean isAdmin(Authentication authentication) {
        if (authentication == null || !authentication.isAuthenticated() || authentication.getAuthorities() == null) {
            return false;
        }
        for (GrantedAuthority authority : authentication.getAuthorities()) {
            if (authority == null || authority.getAuthority() == null) {
                continue;
            }
            String role = authority.getAuthority().trim().toUpperCase(Locale.ROOT);
            if ("ROLE_ADMIN".equals(role) || "ADMIN".equals(role)) {
                return true;
            }
        }
        return false;
    }

    public String generateGuestToken() {
        byte[] bytes = new byte[GUEST_TOKEN_BYTES];
        SECURE_RANDOM.nextBytes(bytes);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }

    public String hashGuestToken(String rawToken) {
        if (rawToken == null || rawToken.isBlank()) {
            return null;
        }
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            byte[] hashed = digest.digest(rawToken.trim().getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(hashed);
        } catch (NoSuchAlgorithmException ex) {
            throw new IllegalStateException("SHA-256 algorithm not available", ex);
        }
    }

    public boolean verifyGuestToken(String rawToken, String storedHash) {
        if (rawToken == null || rawToken.isBlank() || storedHash == null || storedHash.isBlank()) {
            return false;
        }
        String computedHex = hashGuestToken(rawToken);
        if (computedHex == null) {
            return false;
        }
        byte[] expected = storedHash.trim().toLowerCase(Locale.ROOT).getBytes(StandardCharsets.UTF_8);
        byte[] actual = computedHex.toLowerCase(Locale.ROOT).getBytes(StandardCharsets.UTF_8);
        return MessageDigest.isEqual(expected, actual);
    }

    public String extractGuestToken(HttpServletRequest request) {
        if (request == null) {
            return null;
        }
        String headerToken = request.getHeader(GUEST_ORDER_TOKEN_HEADER);
        if (headerToken != null && !headerToken.isBlank()) {
            return headerToken.trim();
        }
        String queryToken = request.getParameter(GUEST_ORDER_TOKEN_PARAM);
        if (queryToken != null && !queryToken.isBlank()) {
            return queryToken.trim();
        }
        return null;
    }

    public void assertOrderAccess(
            String orderUserId,
            String guestAccessTokenHash,
            String currentUserIdOrNull,
            boolean isAdmin,
            String guestToken
    ) {
        if (isAdmin) {
            return;
        }
        if (orderUserId != null && !orderUserId.isBlank()) {
            if (currentUserIdOrNull == null || !orderUserId.equals(currentUserIdOrNull)) {
                throw new BusinessException(ErrorCode.ORDER_ACCESS_DENIED);
            }
            return;
        }
        if (!verifyGuestToken(guestToken, guestAccessTokenHash)) {
            throw new BusinessException(ErrorCode.GUEST_ORDER_TOKEN_INVALID);
        }
    }
}
