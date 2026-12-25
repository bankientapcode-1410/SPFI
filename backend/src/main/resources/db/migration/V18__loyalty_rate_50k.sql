-- ============================================================================
-- V18__loyalty_rate_50k.sql
-- UC9 & WBS 7.9.2 (v1.1): quy đổi điểm đã cộng từ 1 điểm / 10.000₫
-- sang 1 điểm / 50.000₫. Sổ cái cũ giữ nguyên, chỉ thêm dòng ADJUSTMENT.
-- Thứ tự bắt buộc: ADJUSTMENT (cần điểm cũ) -> users -> orders.
-- ============================================================================

-- 1. Ghi điều chỉnh: điểm mới tính lại từ sổ cái, làm tròn xuống theo từng đơn
INSERT INTO loyalty_point_transactions
    (tx_id, user_id, order_id, tx_type, points_delta, balance_after, order_amount_vnd, description)
SELECT UUID(), u.user_id, NULL, 'ADJUSTMENT',
       r.new_points - u.loyalty_points, r.new_points, 0,
       'Quy đổi điểm theo tỷ lệ mới 1 điểm / 50.000₫'
FROM users u
JOIN (
    SELECT user_id,
           GREATEST(0, SUM(CASE tx_type
               WHEN 'EARN_ORDER' THEN order_amount_vnd DIV 50000
               WHEN 'REVERSAL_CANCEL' THEN -(order_amount_vnd DIV 50000)
               ELSE 0 END)) AS new_points
    FROM loyalty_point_transactions
    GROUP BY user_id
) r ON r.user_id = u.user_id
WHERE r.new_points <> u.loyalty_points;

-- 2. Cập nhật số dư & hạng (trước V18 chưa có luồng nào ghi ADJUSTMENT)
UPDATE users u
JOIN loyalty_point_transactions t ON t.user_id = u.user_id AND t.tx_type = 'ADJUSTMENT'
SET u.loyalty_points = t.balance_after,
    u.member_tier = CASE
        WHEN t.balance_after >= 2000 THEN 'PLATINUM'
        WHEN t.balance_after >= 500 THEN 'GOLD'
        ELSE 'SILVER' END;

-- 3. Quy đổi điểm lưu trên đơn để hủy đơn sau này trừ đúng số điểm mới
UPDATE orders
SET points_earned = total_amount DIV 50000
WHERE points_awarded_at IS NOT NULL AND points_earned > 0;
