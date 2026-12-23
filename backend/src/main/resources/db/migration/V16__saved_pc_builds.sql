-- ============================================================================
-- V16__saved_pc_builds.sql
-- UC2 & WBS 7.5.7: Bản lưu cấu hình PC Builder theo tài khoản (tối đa 5 ô / người)
-- Dùng lại pc_profiles và profile_components của V1 (chưa từng có dữ liệu).
-- ============================================================================

ALTER TABLE pc_profiles
    ADD COLUMN slot_no INT NOT NULL AFTER user_id,
    ADD COLUMN saved_total_price BIGINT NOT NULL DEFAULT 0 AFTER profile_name,
    ADD CONSTRAINT uq_pc_profiles_user_slot UNIQUE (user_id, slot_no),
    ADD CONSTRAINT chk_pc_profiles_slot CHECK (slot_no BETWEEN 1 AND 5);

ALTER TABLE profile_components
    ADD CONSTRAINT uq_profile_components_product UNIQUE (profile_id, product_id);
