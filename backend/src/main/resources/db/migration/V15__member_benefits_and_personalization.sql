-- ============================================================================
-- V15__member_benefits_and_personalization.sql
-- UC9 & WBS 7.9: Guest Auth Boundary, Loyalty Points & Tiers,
-- Bookmarks, Watch History & Personalized Recommendations
-- ============================================================================

-- 1. Mở rộng users cho điểm thưởng & hạng thành viên
ALTER TABLE users
    ADD COLUMN loyalty_points BIGINT NOT NULL DEFAULT 0 AFTER failed_login_attempts,
    ADD COLUMN lifetime_spent_vnd BIGINT NOT NULL DEFAULT 0 AFTER loyalty_points,
    ADD COLUMN member_tier ENUM('SILVER', 'GOLD', 'PLATINUM') NOT NULL DEFAULT 'SILVER' AFTER lifetime_spent_vnd;

-- 2. Hỗ trợ Guest Checkout & khóa chống trùng lặp an toàn với NULL
ALTER TABLE orders
    DROP FOREIGN KEY fk_orders_user,
    DROP INDEX uq_orders_user_idempotency;

ALTER TABLE orders
    MODIFY COLUMN user_id VARCHAR(36) NULL,
    ADD COLUMN guest_access_token_hash VARCHAR(64) NULL AFTER idempotency_key,
    ADD COLUMN points_earned BIGINT NOT NULL DEFAULT 0 AFTER guest_access_token_hash,
    ADD COLUMN points_awarded_at TIMESTAMP NULL AFTER points_earned,
    ADD CONSTRAINT fk_orders_user FOREIGN KEY (user_id) REFERENCES users (user_id) ON DELETE SET NULL,
    ADD CONSTRAINT uq_orders_idempotency_key UNIQUE (idempotency_key);

-- 3. Sổ cái lịch sử điểm thưởng (idempotent theo order_id + tx_type)
CREATE TABLE loyalty_point_transactions (
    tx_id VARCHAR(36) PRIMARY KEY DEFAULT (UUID()),
    user_id VARCHAR(36) NOT NULL,
    order_id VARCHAR(36) NULL,
    tx_type ENUM('EARN_ORDER', 'REVERSAL_CANCEL', 'ADJUSTMENT') NOT NULL,
    points_delta BIGINT NOT NULL,
    balance_after BIGINT NOT NULL,
    order_amount_vnd BIGINT NOT NULL DEFAULT 0,
    description VARCHAR(255) NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_loyalty_tx_user FOREIGN KEY (user_id) REFERENCES users (user_id) ON DELETE CASCADE,
    CONSTRAINT fk_loyalty_tx_order FOREIGN KEY (order_id) REFERENCES orders (order_id) ON DELETE SET NULL,
    CONSTRAINT uq_loyalty_tx_order_type UNIQUE (order_id, tx_type)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX idx_loyalty_tx_user_created ON loyalty_point_transactions (user_id, created_at DESC);

-- 4. Sản phẩm đã lưu (Bookmarks) & Lịch sử xem (Watch History)
CREATE TABLE user_bookmarks (
    bookmark_id VARCHAR(36) PRIMARY KEY DEFAULT (UUID()),
    user_id VARCHAR(36) NOT NULL,
    product_id VARCHAR(36) NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_user_bookmarks_pair UNIQUE (user_id, product_id),
    CONSTRAINT fk_user_bookmarks_user FOREIGN KEY (user_id) REFERENCES users (user_id) ON DELETE CASCADE,
    CONSTRAINT fk_user_bookmarks_product FOREIGN KEY (product_id) REFERENCES products (product_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX idx_user_bookmarks_user_created ON user_bookmarks (user_id, created_at DESC);

CREATE TABLE user_watch_history (
    watch_id VARCHAR(36) PRIMARY KEY DEFAULT (UUID()),
    user_id VARCHAR(36) NOT NULL,
    product_id VARCHAR(36) NOT NULL,
    view_count INT NOT NULL DEFAULT 1,
    last_viewed_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_user_watch_pair UNIQUE (user_id, product_id),
    CONSTRAINT fk_user_watch_user FOREIGN KEY (user_id) REFERENCES users (user_id) ON DELETE CASCADE,
    CONSTRAINT fk_user_watch_product FOREIGN KEY (product_id) REFERENCES products (product_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX idx_user_watch_user_last_viewed ON user_watch_history (user_id, last_viewed_at DESC);
