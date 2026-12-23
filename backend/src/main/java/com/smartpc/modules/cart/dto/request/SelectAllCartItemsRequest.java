package com.smartpc.modules.cart.dto.request;

import jakarta.validation.constraints.NotNull;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class SelectAllCartItemsRequest {

    @NotNull(message = "Trạng thái chọn không được để trống")
    private Boolean selected;
}
