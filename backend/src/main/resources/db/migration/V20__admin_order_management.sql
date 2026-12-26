-- 1. Mở rộng bảng orders phục vụ quy trình xử lý, vận đơn, hủy đơn & chống hoàn kho trùng
ALTER TABLE orders
    ADD COLUMN cancel_reason VARCHAR(500) NULL AFTER note,
    ADD COLUMN admin_note TEXT NULL AFTER cancel_reason,
    ADD COLUMN shipping_carrier VARCHAR(100) NULL AFTER shipping_method,
    ADD COLUMN tracking_code VARCHAR(100) NULL AFTER shipping_carrier,
    ADD COLUMN confirmed_at TIMESTAMP NULL AFTER paid_at,
    ADD COLUMN shipped_at TIMESTAMP NULL AFTER confirmed_at,
    ADD COLUMN delivered_at TIMESTAMP NULL AFTER shipped_at,
    ADD COLUMN cancelled_at TIMESTAMP NULL AFTER delivered_at,
    ADD COLUMN refunded_at TIMESTAMP NULL AFTER cancelled_at,
    ADD COLUMN stock_restored BOOLEAN NOT NULL DEFAULT false AFTER compatibility_bypassed;

-- Đánh dấu đơn đã hủy từ trước (UC4 scheduler/cancel-unpaid) để tuyệt đối không hoàn kho lại.
-- Gán lại updated_at để cột ON UPDATE CURRENT_TIMESTAMP không bị đổi thành giờ chạy migration.
UPDATE orders
SET stock_restored = true,
    cancelled_at = COALESCE(updated_at, created_at),
    updated_at = updated_at
WHERE status = 'CANCELLED';

CREATE INDEX idx_orders_created ON orders (created_at DESC);
CREATE INDEX idx_orders_status_created ON orders (status, created_at DESC);
CREATE INDEX idx_orders_payment_status_created ON orders (payment_status, created_at DESC);

-- 2. Bảng lịch sử chuyển trạng thái đơn hàng (Audit Trail)
CREATE TABLE order_status_history (
    history_id VARCHAR(36) PRIMARY KEY DEFAULT (UUID()),
    order_id VARCHAR(36) NOT NULL,
    from_status ENUM('PENDING', 'CONFIRMED', 'SHIPPING', 'DELIVERED', 'CANCELLED') NULL,
    to_status ENUM('PENDING', 'CONFIRMED', 'SHIPPING', 'DELIVERED', 'CANCELLED') NOT NULL,
    from_payment_status ENUM('UNPAID', 'PAID', 'REFUNDED') NULL,
    to_payment_status ENUM('UNPAID', 'PAID', 'REFUNDED') NULL,
    changed_by_user_id VARCHAR(36) NULL,
    changed_by_name VARCHAR(255) NOT NULL,
    actor_type ENUM('ADMIN', 'CUSTOMER', 'SYSTEM') NOT NULL DEFAULT 'ADMIN',
    reason VARCHAR(500) NULL,
    shipping_carrier VARCHAR(100) NULL,
    tracking_code VARCHAR(100) NULL,
    created_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6), -- micro giây: 2 lần đổi trong cùng 1 giây vẫn đúng thứ tự
    CONSTRAINT fk_order_history_order FOREIGN KEY (order_id) REFERENCES orders (order_id) ON DELETE CASCADE,
    CONSTRAINT fk_order_history_user FOREIGN KEY (changed_by_user_id) REFERENCES users (user_id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX idx_order_history_order_created ON order_status_history (order_id, created_at ASC);

-- 3. Mốc lịch sử cho đơn đã có trước V20 (trước đây chỉ có 2 sự kiện: tạo đơn, hủy đơn chưa thanh toán)
INSERT INTO order_status_history
    (history_id, order_id, from_status, to_status, changed_by_user_id, changed_by_name, actor_type, reason, created_at)
SELECT UUID(), order_id, NULL, 'PENDING', user_id, recipient_name, 'CUSTOMER', 'Khách hàng tạo đơn hàng',
       COALESCE(created_at, CURRENT_TIMESTAMP)
FROM orders;

INSERT INTO order_status_history
    (history_id, order_id, from_status, to_status, changed_by_name, actor_type, reason, created_at)
SELECT UUID(), order_id, 'PENDING', 'CANCELLED', 'Hệ thống', 'SYSTEM', 'Hủy đơn chưa thanh toán',
       COALESCE(cancelled_at, CURRENT_TIMESTAMP)
FROM orders
WHERE status = 'CANCELLED';
