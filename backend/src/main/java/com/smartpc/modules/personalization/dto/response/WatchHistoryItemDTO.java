package com.smartpc.modules.personalization.dto.response;

import com.fasterxml.jackson.annotation.JsonFormat;
import com.fasterxml.jackson.annotation.JsonProperty;
import com.smartpc.modules.product.dto.response.ProductSummaryDTO;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.LocalDateTime;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class WatchHistoryItemDTO {

    @JsonProperty("watch_id")
    private String watchId;

    private ProductSummaryDTO product;

    @JsonProperty("view_count")
    private int viewCount;

    @JsonFormat(pattern = "yyyy-MM-dd'T'HH:mm:ss")
    @JsonProperty("last_viewed_at")
    private LocalDateTime lastViewedAt;
}
