package com.smartpc.modules.cart.dto.request;

import com.fasterxml.jackson.annotation.JsonProperty;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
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
public class MergeCartItemsRequest {

    @NotEmpty(message = "Danh sách sản phẩm gộp vào giỏ không được rỗng")
    @Valid
    @Builder.Default
    private List<MergeItemInput> items = new ArrayList<>();

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class MergeItemInput {
        @NotBlank(message = "Mã sản phẩm không được để trống")
        @JsonProperty("product_id")
        private String productId;

        @Min(value = 1, message = "Số lượng sản phẩm tối thiểu là 1")
        @Max(value = 16, message = "Số lượng tối đa cho mỗi sản phẩm là 16")
        @Builder.Default
        private int quantity = 1;
    }
}
