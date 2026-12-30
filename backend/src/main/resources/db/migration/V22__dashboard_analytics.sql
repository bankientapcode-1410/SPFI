-- UC8: Dashboard & Thống kê quản trị.

-- Doanh thu lọc theo đơn đã thanh toán và ngày thanh toán
CREATE INDEX idx_orders_payment_status_paid ON orders (payment_status, paid_at);

-- Số lượt kiểm tra cấu hình trong PC Builder, gộp theo ngày
CREATE TABLE compat_check_daily_stats (
    stat_date DATE NOT NULL PRIMARY KEY,
    total_checks BIGINT NOT NULL DEFAULT 0,
    compatible_checks BIGINT NOT NULL DEFAULT 0
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Không đặt khóa ngoại tới compat_rules: xóa luật vẫn giữ số liệu cũ
CREATE TABLE compat_violation_daily_stats (
    stat_date DATE NOT NULL,
    rule_id VARCHAR(36) NOT NULL,
    rule_name VARCHAR(255) NOT NULL,
    violation_count BIGINT NOT NULL DEFAULT 0,
    PRIMARY KEY (stat_date, rule_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
