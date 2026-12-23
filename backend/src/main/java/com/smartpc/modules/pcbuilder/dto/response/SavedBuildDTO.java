package com.smartpc.modules.pcbuilder.dto.response;

import com.fasterxml.jackson.annotation.JsonProperty;
import com.smartpc.modules.pcbuilder.dto.request.BuildItemInput;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;

/**
 * Một bản lưu cấu hình PC Builder của tài khoản (WBS 7.5.7).
 */
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class SavedBuildDTO {

    @JsonProperty("slot_no")
    private int slotNo;

    private String name;

    /** Số linh kiện khác nhau, không cộng số lượng. */
    @JsonProperty("items_count")
    private int itemsCount;

    /** Tổng giá tại thời điểm lưu, không phải giá hiện hành. */
    @JsonProperty("saved_total_price")
    private long savedTotalPrice;

    @JsonProperty("updated_at")
    private Instant updatedAt;

    @Builder.Default
    private List<BuildItemInput> items = new ArrayList<>();
}
