-- ============================================================================
-- V17__pending_registrations.sql
-- Lưu tạm thông tin đăng ký cho tới khi email được xác thực bằng OTP (UC0 - WBS 7.1.8)
-- ============================================================================

CREATE TABLE pending_registrations (
    registration_id VARCHAR(36) PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    email VARCHAR(255) NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    phone VARCHAR(20) NULL,
    address TEXT NULL,
    otp_code_hash VARCHAR(64) NOT NULL,
    otp_expires_at TIMESTAMP NOT NULL,
    attempt_count INT NOT NULL DEFAULT 0,
    last_sent_at TIMESTAMP NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX idx_pending_registrations_email ON pending_registrations (email, last_sent_at);
CREATE INDEX idx_pending_registrations_last_sent ON pending_registrations (last_sent_at);
