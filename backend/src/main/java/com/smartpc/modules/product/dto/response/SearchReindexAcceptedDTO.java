package com.smartpc.modules.product.dto.response;

import com.fasterxml.jackson.annotation.JsonProperty;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class SearchReindexAcceptedDTO {

    @JsonProperty("job_id")
    private String jobId;

    @JsonProperty("total_products")
    private int totalProducts;

    @JsonProperty("elasticsearch_available")
    private boolean elasticsearchAvailable;
}
