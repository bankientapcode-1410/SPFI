package com.smartpc.modules.order.dto.request;

import com.fasterxml.jackson.annotation.JsonProperty;
import jakarta.validation.constraints.Size;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@NoArgsConstructor
@AllArgsConstructor
public class UpdateOrderNoteRequest {

    @Size(max = 1000, message = "Ghi chú nội bộ tối đa 1000 ký tự")
    @JsonProperty("admin_note")
    private String adminNote;
}
