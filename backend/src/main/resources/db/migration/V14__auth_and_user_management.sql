-- ============================================================================
-- V12__auth_and_user_management.sql
-- Mở rộng bảng users, bổ sung bảng refresh_tokens, password_reset_tokens & seed
-- Phục vụ UC0 (Đăng ký, Đăng nhập, OAuth2, JWT, Brute-force Lockout, Quên MK)
-- và UC7 (Admin Quản lý Tài khoản Người dùng)
-- ============================================================================

-- 1. Mở rộng bảng users phục vụ OAuth2, Brute-force 5 lần & audit
ALTER TABLE users
    MODIFY COLUMN password_hash VARCHAR(255) NULL,
    ADD COLUMN auth_provider ENUM('LOCAL', 'GOOGLE', 'FACEBOOK') NOT NULL DEFAULT 'LOCAL' AFTER role,
    ADD COLUMN provider_id VARCHAR(255) NULL AFTER auth_provider,
    ADD COLUMN avatar_url TEXT NULL AFTER provider_id,
    ADD COLUMN failed_login_attempts INT NOT NULL DEFAULT 0 AFTER is_active,
    ADD COLUMN locked_until TIMESTAMP NULL AFTER failed_login_attempts,
    ADD COLUMN last_login_at TIMESTAMP NULL AFTER locked_until,
    ADD COLUMN updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP AFTER created_at;

CREATE INDEX idx_users_role_active ON users (role, is_active);
CREATE INDEX idx_users_provider ON users (auth_provider, provider_id);

-- 2. Bảng refresh_tokens (Quản lý phiên JWT, Ghi nhớ 30 ngày, Thu hồi khi Logout/Ban)
CREATE TABLE refresh_tokens (
    token_id VARCHAR(36) PRIMARY KEY DEFAULT (UUID()),
    user_id VARCHAR(36) NOT NULL,
    token_hash VARCHAR(64) UNIQUE NOT NULL,
    remember_me BOOLEAN NOT NULL DEFAULT false,
    expires_at TIMESTAMP NOT NULL,
    revoked BOOLEAN NOT NULL DEFAULT false,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_refresh_tokens_user FOREIGN KEY (user_id) REFERENCES users (user_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX idx_refresh_tokens_user ON refresh_tokens (user_id, revoked);

-- 3. Bảng password_reset_tokens (Quản lý mã OTP khôi phục mật khẩu)
CREATE TABLE password_reset_tokens (
    reset_id VARCHAR(36) PRIMARY KEY DEFAULT (UUID()),
    user_id VARCHAR(36) NOT NULL,
    otp_code_hash VARCHAR(64) NOT NULL,
    expires_at TIMESTAMP NOT NULL,
    used BOOLEAN NOT NULL DEFAULT false,
    attempt_count INT NOT NULL DEFAULT 0,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_password_reset_user FOREIGN KEY (user_id) REFERENCES users (user_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX idx_password_reset_user ON password_reset_tokens (user_id, used, expires_at);

-- 4. Seed tài khoản mặc định cho Local Dev & Demo (Admin@123 & User@123)
INSERT IGNORE INTO users (
    user_id, name, email, password_hash, phone, address,
    role, auth_provider, is_active, failed_login_attempts, created_at
) VALUES
(
    'u0000001-0000-0000-0000-000000000001',
    'Admin SmartPC',
    'admin@smartpc.vn',
    '$2a$10$gB7NmaDm1Cqac3rO3o00SOQ6mfQ3a6x.hUgg4xp0aOdBgri8rX84m',
    '19008899',
    '45 Thái Hà, Quận Đống Đa, Hà Nội',
    'ADMIN',
    'LOCAL',
    true,
    0,
    NOW()
),
(
    'u0000001-0000-0000-0000-000000000002',
    'Nguyễn Văn An',
    'user@smartpc.vn',
    '$2a$10$c.tci91HXDp1m7GqKRaAl.ln5wxeQklKhsvS6B3MMTM1ZR4uCXEPO',
    '0901234567',
    '180 Nguyễn Thị Minh Khai, Quận 3, TP.HCM',
    'USER',
    'LOCAL',
    true,
    0,
    NOW()
),
(
    'u0000001-0000-0000-0000-000000000003',
    'Trần Minh Khang',
    'khang.tran@smartpc.vn',
    '$2a$10$c.tci91HXDp1m7GqKRaAl.ln5wxeQklKhsvS6B3MMTM1ZR4uCXEPO',
    '0987654321',
    '12 Cầu Giấy, Hà Nội',
    'USER',
    'LOCAL',
    true,
    0,
    NOW()
);
