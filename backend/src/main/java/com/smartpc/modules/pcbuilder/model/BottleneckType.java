package com.smartpc.modules.pcbuilder.model;

/**
 * Phân loại điểm nghẽn chính của cấu hình PC (UC3 / WBS 7.5.8).
 */
public enum BottleneckType {
    MISSING_GPU,
    PSU_HEADROOM_LOW,
    GPU_BOUND,
    CPU_BOUND,
    RAM_LIMITED,
    STORAGE_LIMITED,
    BALANCED
}
