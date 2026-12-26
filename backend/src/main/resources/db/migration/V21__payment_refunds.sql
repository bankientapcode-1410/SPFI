-- UC7 / 7.8.6: hoàn tiền qua API VNPAY khi hủy đơn đã thanh toán.

ALTER TABLE payment_transactions
    ADD COLUMN vnp_create_date VARCHAR(14) NULL AFTER vnp_txn_ref;

CREATE INDEX idx_payment_tx_status_order ON payment_transactions (status, order_id);

CREATE TABLE payment_refunds (
    refund_id VARCHAR(36) PRIMARY KEY DEFAULT (UUID()),
    transaction_id VARCHAR(36) NOT NULL,
    order_id VARCHAR(36) NOT NULL,
    amount BIGINT NOT NULL CHECK (amount > 0),
    status ENUM('PENDING', 'SENDING', 'ACCEPTED', 'FAILED', 'UNKNOWN', 'MANUAL') NOT NULL DEFAULT 'PENDING',
    request_id VARCHAR(32) NULL,
    attempt_count INT NOT NULL DEFAULT 0,
    vnp_response_code VARCHAR(16) NULL,
    vnp_transaction_status VARCHAR(16) NULL,
    vnp_refund_transaction_no VARCHAR(64) NULL,
    message VARCHAR(255) NULL,
    manual_reference VARCHAR(100) NULL,
    requested_by_user_id VARCHAR(36) NULL,
    requested_by_name VARCHAR(255) NOT NULL,
    last_attempt_at TIMESTAMP NULL,
    completed_at TIMESTAMP NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT uq_payment_refund_tx UNIQUE (transaction_id),
    CONSTRAINT fk_payment_refund_tx FOREIGN KEY (transaction_id) REFERENCES payment_transactions (transaction_id) ON DELETE RESTRICT,
    CONSTRAINT fk_payment_refund_order FOREIGN KEY (order_id) REFERENCES orders (order_id) ON DELETE RESTRICT,
    CONSTRAINT fk_payment_refund_user FOREIGN KEY (requested_by_user_id) REFERENCES users (user_id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX idx_payment_refund_status_updated ON payment_refunds (status, updated_at);
CREATE INDEX idx_payment_refund_order ON payment_refunds (order_id);
