package com.smartpc.modules.ai.dto;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.util.List;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class SemanticSearchResponse {
    /** ELASTICSEARCH_KNN | MYSQL_VECTOR | KEYWORD_FALLBACK */
    private String engine;
    private List<SemanticSearchItemDTO> items;
}
