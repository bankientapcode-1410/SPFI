-- ============================================================================
-- seed-demo-users.sql - Tài khoản demo cho trang Quản lý tài khoản (UC7)
-- Chạy: .\dev.cmd seed-users
-- CHỈ DÙNG CHO LOCAL/DEMO: mật khẩu yếu và công khai, không chạy trên production.
--   admin (admin@demo.smartpc.vn) / admin123
--   Các tài khoản LOCAL còn lại   / User@123
-- Chạy lại sẽ đưa 10 tài khoản này về trạng thái ban đầu.
-- ============================================================================
SET NAMES utf8mb4;

SET @admin_hash = '$2a$10$IPVJAyO/9wUAF5hfkBHnk.w/zvTsVKroiQtJIk1ZyqA7X5UNEv7X2';
SET @user_hash = '$2a$10$c.tci91HXDp1m7GqKRaAl.ln5wxeQklKhsvS6B3MMTM1ZR4uCXEPO';

INSERT INTO users (
    user_id, name, email, password_hash, phone, address,
    role, auth_provider, is_active, failed_login_attempts, locked_until, last_login_at, created_at
) VALUES
('d0000001-0000-0000-0000-000000000001', 'Admin Demo', 'admin@demo.smartpc.vn', @admin_hash, '0912000001', '45 Thái Hà, Quận Đống Đa, Hà Nội',
 'ADMIN', 'LOCAL', true, 0, NULL, NULL, NOW() - INTERVAL 120 DAY),
('d0000001-0000-0000-0000-000000000002', 'Lê Thu Hà', 'ha.le@demo.smartpc.vn', @user_hash, '0912000002', '25 Lý Thường Kiệt, Quận Hoàn Kiếm, Hà Nội',
 'ADMIN', 'LOCAL', true, 0, NULL, NOW() - INTERVAL 2 DAY, NOW() - INTERVAL 90 DAY),
('d0000001-0000-0000-0000-000000000003', 'Phạm Quốc Huy', 'huy.pham@demo.smartpc.vn', @user_hash, '0912000003', '123 Nguyễn Văn Linh, Quận 7, TP. Hồ Chí Minh',
 'USER', 'LOCAL', true, 0, NULL, NOW() - INTERVAL 1 DAY, NOW() - INTERVAL 60 DAY),
('d0000001-0000-0000-0000-000000000004', 'Võ Ngọc Mai', 'mai.vo@demo.smartpc.vn', @user_hash, '0912000004', '78 Lê Duẩn, Quận Hải Châu, Đà Nẵng',
 'USER', 'LOCAL', true, 0, NULL, NOW() - INTERVAL 3 DAY, NOW() - INTERVAL 45 DAY),
('d0000001-0000-0000-0000-000000000005', 'Đặng Hoàng Long', 'long.dang@demo.smartpc.vn', @user_hash, NULL, NULL,
 'USER', 'LOCAL', true, 0, NULL, NULL, NOW() - INTERVAL 1 DAY),
('d0000001-0000-0000-0000-000000000006', 'Bùi Thanh Tùng', 'tung.bui@demo.smartpc.vn', @user_hash, '0912000006', '9 Trần Phú, Quận Hà Đông, Hà Nội',
 'USER', 'LOCAL', false, 0, NULL, NOW() - INTERVAL 30 DAY, NOW() - INTERVAL 80 DAY),
('d0000001-0000-0000-0000-000000000007', 'Hoàng Gia Linh', 'linh.hoang@demo.smartpc.vn', NULL, '0912000007', NULL,
 'USER', 'GOOGLE', false, 0, NULL, NOW() - INTERVAL 20 DAY, NOW() - INTERVAL 70 DAY),
('d0000001-0000-0000-0000-000000000008', 'Ngô Đức Anh', 'anh.ngo@demo.smartpc.vn', @user_hash, '0912000008', '56 Nguyễn Trãi, Quận Thanh Xuân, Hà Nội',
 'USER', 'LOCAL', true, 5, NOW() + INTERVAL 1 DAY, NOW() - INTERVAL 5 DAY, NOW() - INTERVAL 30 DAY),
('d0000001-0000-0000-0000-000000000009', 'Trịnh Khánh Vy', 'vy.trinh@demo.smartpc.vn', NULL, NULL, NULL,
 'USER', 'GOOGLE', true, 0, NULL, NOW() - INTERVAL 1 DAY, NOW() - INTERVAL 20 DAY),
('d0000001-0000-0000-0000-000000000010', 'Mai Tuấn Kiệt', 'kiet.mai@demo.smartpc.vn', NULL, NULL, NULL,
 'USER', 'FACEBOOK', true, 0, NULL, NOW() - INTERVAL 4 DAY, NOW() - INTERVAL 10 DAY)
AS demo
ON DUPLICATE KEY UPDATE
    name = demo.name,
    password_hash = demo.password_hash,
    phone = demo.phone,
    address = demo.address,
    role = demo.role,
    auth_provider = demo.auth_provider,
    is_active = demo.is_active,
    failed_login_attempts = demo.failed_login_attempts,
    locked_until = demo.locked_until,
    last_login_at = demo.last_login_at,
    created_at = demo.created_at;

SELECT email, name, role, auth_provider, is_active, locked_until IS NOT NULL AS temp_locked
FROM users
WHERE email LIKE '%@demo.smartpc.vn'
ORDER BY user_id;
