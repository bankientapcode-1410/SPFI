package com.smartpc.modules.pcbuilder.dto.request;

import com.fasterxml.jackson.annotation.JsonProperty;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Size;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.util.ArrayList;
import java.util.List;

/**
 * Request lưu cấu hình PC Builder vào một ô của tài khoản (WBS 7.5.7).
 */
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class SaveBuildRequest {

    @JsonProperty("name")
    private String name;

    /** true khi người dùng đã xác nhận ghi đè ô đang có cấu hình. */
    @JsonProperty("overwrite")
    private boolean overwrite;

    @Builder.Default
    @Valid
    @Size(max = PCBuilderEvaluateRequest.MAX_REQUEST_ENTRIES, message = "Danh sách linh kiện lưu tối đa 100 phần tử")
    @JsonProperty("items")
    private List<BuildItemInput> items = new ArrayList<>();
}
