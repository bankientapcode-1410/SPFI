package com.smartpc.modules.pcbuilder.model;

/**
 * Kết quả tổng quát của phiên phân tích & đề xuất nâng cấp PC (UC3 / WBS 7.5.8).
 */
public enum UpgradeOutcomeStatus {
    UPGRADE_AVAILABLE,
    ALREADY_BALANCED,
    BUDGET_TOO_LOW,
    PLATFORM_END_OF_LIFE
}
