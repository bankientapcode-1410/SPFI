-- ============================================================================
-- V13__cart_checkout_and_vouchers.sql
-- UC4 & WBS 7.7: Cart Management, Vouchers, ACID Order Checkout & VNPAY Sandbox
-- ============================================================================

-- 1. Extend cart_items with selection state & audit timestamps
ALTER TABLE cart_items
    ADD COLUMN is_selected BOOLEAN NOT NULL DEFAULT true,
    ADD COLUMN created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    ADD COLUMN updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP;

CREATE INDEX idx_cart_items_cart_selected ON cart_items (cart_id, is_selected);

-- 2. Extend orders for server-authoritative pricing, VNPAY gateway, idempotency & async email
ALTER TABLE orders
    ADD COLUMN order_code VARCHAR(32) NOT NULL AFTER order_id,
    ADD COLUMN recipient_name VARCHAR(255) NOT NULL AFTER user_id,
    ADD COLUMN recipient_email VARCHAR(255) NOT NULL AFTER phone,
    ADD COLUMN shipping_method ENUM('SMARTSPEED_2H', 'STANDARD_ESD') NOT NULL DEFAULT 'SMARTSPEED_2H' AFTER recipient_email,
    MODIFY COLUMN payment_method ENUM('COD', 'TRANSFER', 'CARD', 'EWALLET', 'INSTALLMENT') NOT NULL DEFAULT 'COD',
    ADD COLUMN payment_gateway VARCHAR(32) NULL AFTER payment_status,
    ADD COLUMN payment_channel VARCHAR(32) NULL AFTER payment_gateway,
    ADD COLUMN paid_at TIMESTAMP NULL AFTER payment_channel,
    ADD COLUMN payment_expires_at TIMESTAMP NULL AFTER paid_at,
    ADD COLUMN subtotal_amount BIGINT NOT NULL DEFAULT 0 AFTER status,
    MODIFY COLUMN total_amount BIGINT NOT NULL DEFAULT 0,
    MODIFY COLUMN discount_amount BIGINT NOT NULL DEFAULT 0,
    ADD COLUMN shipping_fee BIGINT NOT NULL DEFAULT 0 AFTER discount_amount,
    ADD COLUMN compatibility_bypassed BOOLEAN NOT NULL DEFAULT false AFTER note,
    ADD COLUMN compatibility_snapshot JSON NULL AFTER compatibility_bypassed,
    ADD COLUMN idempotency_key VARCHAR(64) NULL AFTER compatibility_snapshot,
    ADD COLUMN email_status ENUM('PENDING', 'SENT', 'FAILED') NOT NULL DEFAULT 'PENDING' AFTER idempotency_key,
    ADD COLUMN updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP AFTER created_at,
    ADD CONSTRAINT uq_orders_order_code UNIQUE (order_code),
    ADD CONSTRAINT uq_orders_user_idempotency UNIQUE (user_id, idempotency_key);

CREATE INDEX idx_orders_user_created ON orders (user_id, created_at DESC);
CREATE INDEX idx_orders_unpaid_expiry ON orders (payment_gateway, status, payment_status, payment_expires_at);

-- 3. Extend order_details with BIGINT unit/line totals and immutable product snapshots
ALTER TABLE order_details
    MODIFY COLUMN unit_price BIGINT NOT NULL DEFAULT 0,
    ADD COLUMN line_total BIGINT NOT NULL DEFAULT 0 AFTER unit_price,
    ADD COLUMN product_name_snapshot VARCHAR(255) NOT NULL DEFAULT '' AFTER product_id,
    ADD COLUMN category_code_snapshot VARCHAR(50) NOT NULL DEFAULT '' AFTER product_name_snapshot,
    ADD COLUMN image_url_snapshot TEXT NULL AFTER category_code_snapshot;

-- 4. Vouchers table & standard SmartPC promo seeds
CREATE TABLE vouchers (
    voucher_id VARCHAR(36) PRIMARY KEY DEFAULT (UUID()),
    code VARCHAR(50) UNIQUE NOT NULL,
    description VARCHAR(255) NOT NULL,
    discount_type ENUM('FIXED_AMOUNT', 'PERCENTAGE') NOT NULL,
    discount_value BIGINT NOT NULL CHECK (discount_value > 0),
    max_discount_amount BIGINT NULL,
    min_order_amount BIGINT NOT NULL DEFAULT 0 CHECK (min_order_amount >= 0),
    usage_limit INT NULL,
    used_count INT NOT NULL DEFAULT 0 CHECK (used_count >= 0),
    starts_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    expires_at TIMESTAMP NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT true,
    version BIGINT NOT NULL DEFAULT 0,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX idx_vouchers_active_code ON vouchers (code, is_active, expires_at);

INSERT IGNORE INTO vouchers (
    voucher_id, code, description, discount_type, discount_value, max_discount_amount,
    min_order_amount, usage_limit, used_count, starts_at, expires_at, is_active, version
) VALUES
(
    'v0000001-0000-0000-0000-000000000001',
    'SMARTAI500',
    'Giảm trực tiếp 500.000đ cho đơn linh kiện từ 5.000.000đ',
    'FIXED_AMOUNT',
    500000,
    NULL,
    5000000,
    500,
    0,
    '2025-01-01 00:00:00',
    '2030-12-31 23:59:59',
    true,
    0
),
(
    'v0000001-0000-0000-0000-000000000002',
    'SMARTPC10',
    'Giảm 10% (tối đa 1.000.000đ) cho đơn build PC từ 10.000.000đ',
    'PERCENTAGE',
    10,
    1000000,
    10000000,
    300,
    0,
    '2025-01-01 00:00:00',
    '2030-12-31 23:59:59',
    true,
    0
),
(
    'v0000001-0000-0000-0000-000000000003',
    'SMARTPC2025',
    'Giảm trực tiếp 250.000đ cho đơn linh kiện từ 2.000.000đ',
    'FIXED_AMOUNT',
    250000,
    NULL,
    2000000,
    1000,
    0,
    '2025-01-01 00:00:00',
    '2030-12-31 23:59:59',
    true,
    0
);

-- 5. Payment transactions audit & retry table (VNPAY Sandbox v2.1.0)
CREATE TABLE payment_transactions (
    transaction_id VARCHAR(36) PRIMARY KEY DEFAULT (UUID()),
    order_id VARCHAR(36) NOT NULL,
    gateway ENUM('VNPAY') NOT NULL DEFAULT 'VNPAY',
    bank_code_requested VARCHAR(32) NULL,
    vnp_txn_ref VARCHAR(64) NOT NULL,
    amount BIGINT NOT NULL CHECK (amount > 0),
    status ENUM('PENDING', 'SUCCESS', 'FAILED', 'EXPIRED') NOT NULL DEFAULT 'PENDING',
    vnp_transaction_no VARCHAR(64) NULL,
    vnp_bank_code VARCHAR(32) NULL,
    vnp_card_type VARCHAR(32) NULL,
    vnp_response_code VARCHAR(16) NULL,
    vnp_transaction_status VARCHAR(16) NULL,
    vnp_pay_date VARCHAR(20) NULL,
    raw_callback_params JSON NULL,
    expires_at TIMESTAMP NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT uq_payment_tx_vnp_txn_ref UNIQUE (vnp_txn_ref),
    CONSTRAINT fk_payment_tx_order FOREIGN KEY (order_id) REFERENCES orders(order_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX idx_payment_tx_order_created ON payment_transactions (order_id, created_at DESC);

-- 6. Demo customer account for local dev before UC0 Auth/JWT is enabled
INSERT IGNORE INTO users (
    user_id, name, email, password_hash, phone, address, role, is_active
) VALUES (
    'u0000001-0000-0000-0000-000000000001',
    'Khách hàng Demo SmartPC',
    'demo.customer@smartpc.vn',
    '$2a$10$demoPlaceholderHashNotUsedDirectLogin00000000000000000',
    '0988123456',
    'Cầu Giấy, Hà Nội',
    'USER',
    true
);
