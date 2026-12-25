package com.smartpc.modules.pcbuilder.model;

/**
 * Mục tiêu sử dụng khi phân tích điểm nghẽn và đề xuất nâng cấp PC (UC3 / WBS 7.5.8).
 */
public enum UpgradeGoal {
    GAMING("Gaming"),
    CREATOR_WORKSTATION("Đồ họa / Render"),
    OFFICE_MULTITASK("Văn phòng & Đa nhiệm"),
    STREAMING("Streaming");

    private final String label;

    UpgradeGoal(String label) {
        this.label = label;
    }

    public static UpgradeGoal fromNullable(UpgradeGoal goal) {
        return goal != null ? goal : GAMING;
    }

    public String displayLabel() {
        return label;
    }
}
