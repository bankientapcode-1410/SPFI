package com.smartpc.config;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.smartpc.common.exception.ErrorCode;
import com.smartpc.common.response.ApiResponse;
import com.smartpc.security.JwtAuthenticationFilter;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.security.config.annotation.method.configuration.EnableMethodSecurity;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.security.config.annotation.web.configurers.AbstractHttpConfigurer;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.AuthenticationEntryPoint;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.access.AccessDeniedHandler;
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.CorsConfigurationSource;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.List;

@Configuration
@EnableWebSecurity
@EnableMethodSecurity
@RequiredArgsConstructor
public class SecurityConfig {

    private final JwtAuthenticationFilter jwtAuthenticationFilter;
    private final ObjectMapper objectMapper;

    @Bean
    public PasswordEncoder passwordEncoder() {
        return new BCryptPasswordEncoder(10);
    }

    @Bean
    public SecurityFilterChain securityFilterChain(HttpSecurity http) throws Exception {
        http
                .csrf(AbstractHttpConfigurer::disable)
                .cors(cors -> cors.configurationSource(corsConfigurationSource()))
                .sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .exceptionHandling(ex -> ex
                        .authenticationEntryPoint(restAuthenticationEntryPoint())
                        .accessDeniedHandler(restAccessDeniedHandler())
                )
                .authorizeHttpRequests(auth -> auth
                        // Public Auth endpoints
                        .requestMatchers(
                                "/api/v1/auth/register",
                                "/api/v1/auth/register/verify",
                                "/api/v1/auth/register/resend",
                                "/api/v1/auth/login",
                                "/api/v1/auth/social",
                                "/api/v1/auth/refresh",
                                "/api/v1/auth/forgot-password",
                                "/api/v1/auth/reset-password"
                        ).permitAll()
                        // Public Storefront, Catalog, Rule Engine, PC Builder & AI Chat endpoints
                        .requestMatchers(HttpMethod.GET, "/api/v1/products/**", "/api/v1/categories/**").permitAll()
                        .requestMatchers("/api/v1/compatibility/**", "/api/v1/ai/**", "/api/v1/pc-builder/**").permitAll()
                        // Stateless cart evaluation & Guest checkout / order actions
                        .requestMatchers(HttpMethod.POST, "/api/v1/cart/evaluate").permitAll()
                        .requestMatchers(HttpMethod.POST, "/api/v1/orders/checkout").permitAll()
                        .requestMatchers(HttpMethod.POST, "/api/v1/orders/*/cancel-unpaid").permitAll()
                        .requestMatchers(HttpMethod.GET, "/api/v1/payments/vnpay/ipn", "/api/v1/payments/vnpay/return").permitAll()
                        .requestMatchers(HttpMethod.POST, "/api/v1/payments/vnpay/retry/*").permitAll()
                        // Strictly authenticated member endpoints (declare /orders/my BEFORE /orders/*)
                        .requestMatchers(HttpMethod.GET, "/api/v1/orders/my").authenticated()
                        .requestMatchers(HttpMethod.GET, "/api/v1/orders/*").permitAll()
                        .requestMatchers(HttpMethod.POST, "/api/v1/vouchers/preview").authenticated()
                        .requestMatchers("/api/v1/cart", "/api/v1/cart/**").authenticated()
                        // Swagger / OpenAPI / Health
                        .requestMatchers("/swagger-ui/**", "/swagger-ui.html", "/v3/api-docs/**", "/actuator/health").permitAll()
                        // Admin endpoints strictly require ROLE_ADMIN (UC5, UC6, UC7)
                        .requestMatchers("/api/v1/admin/**").hasRole("ADMIN")
                        // Authenticated endpoints (/api/v1/auth/me, /api/v1/auth/logout, /api/v1/users/me/**, etc.)
                        .requestMatchers("/api/**").authenticated()
                        .anyRequest().permitAll()
                )
                .addFilterBefore(jwtAuthenticationFilter, UsernamePasswordAuthenticationFilter.class);

        return http.build();
    }

    @Bean
    public CorsConfigurationSource corsConfigurationSource() {
        CorsConfiguration config = new CorsConfiguration();
        config.setAllowedOriginPatterns(List.of("http://localhost:*", "http://127.0.0.1:*"));
        config.setAllowedMethods(List.of("GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"));
        config.setAllowedHeaders(List.of("*"));
        config.setAllowCredentials(true);
        config.setMaxAge(3600L);

        UrlBasedCorsConfigurationSource source = new UrlBasedCorsConfigurationSource();
        source.registerCorsConfiguration("/**", config);
        return source;
    }

    @Bean
    public AuthenticationEntryPoint restAuthenticationEntryPoint() {
        return (request, response, authException) -> {
            String uri = request != null ? request.getRequestURI() : "";
            ErrorCode code = "/api/v1/vouchers/preview".equals(uri)
                    ? ErrorCode.AUTH_REQUIRED_FOR_VOUCHER
                    : ErrorCode.UNAUTHORIZED;
            writeJsonError(
                    response,
                    HttpServletResponse.SC_UNAUTHORIZED,
                    code.getCode(),
                    code.getDefaultMessage()
            );
        };
    }

    @Bean
    public AccessDeniedHandler restAccessDeniedHandler() {
        return (request, response, accessDeniedException) -> writeJsonError(
                response,
                HttpServletResponse.SC_FORBIDDEN,
                ErrorCode.FORBIDDEN.getCode(),
                ErrorCode.FORBIDDEN.getDefaultMessage()
        );
    }

    private void writeJsonError(HttpServletResponse response, int status, String errorCode, String message) throws IOException {
        response.setStatus(status);
        response.setCharacterEncoding(StandardCharsets.UTF_8.name());
        response.setContentType(MediaType.APPLICATION_JSON_VALUE);
        ApiResponse<Void> body = ApiResponse.error(status, errorCode, message);
        response.getWriter().write(objectMapper.writeValueAsString(body));
    }
}
