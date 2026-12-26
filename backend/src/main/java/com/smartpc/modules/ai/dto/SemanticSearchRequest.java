package com.smartpc.modules.ai.dto;

import com.fasterxml.jackson.annotation.JsonProperty;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.util.ArrayList;
import java.util.List;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class SemanticSearchRequest {

    @NotBlank(message = "Câu truy vấn tìm kiếm không được để trống")
    @Size(max = 500, message = "Câu truy vấn tìm kiếm không được vượt quá 500 ký tự")
    private String query;

    @Min(value = 1, message = "Số lượng kết quả tối thiểu là 1")
    @Max(value = 24, message = "Số lượng kết quả tối đa là 24")
    @Builder.Default
    private Integer limit = 8;

    @JsonProperty("exclude_ids")
    @Size(max = 50, message = "Danh sách loại trừ tối đa 50 sản phẩm")
    @Builder.Default
    private List<String> excludeIds = new ArrayList<>();
}
