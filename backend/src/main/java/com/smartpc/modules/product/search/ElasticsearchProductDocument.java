package com.smartpc.modules.product.search;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonProperty;

import java.util.List;
import java.util.Map;

/**
 * Tài liệu sản phẩm đồng bộ lên Elasticsearch index {@code smartpc_products} (DD-UC5-EMBEDDING-ES-SYNC §5.2).
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
public record ElasticsearchProductDocument(
        @JsonProperty("product_id") String productId,
        @JsonProperty("name") String name,
        @JsonProperty("brand") String brand,
        @JsonProperty("category_code") String categoryCode,
        @JsonProperty("category_name") String categoryName,
        @JsonProperty("description") String description,
        @JsonProperty("specs_text") String specsText,
        @JsonProperty("specs") Map<String, Object> specs,
        @JsonProperty("price") Integer price,
        @JsonProperty("benchmark_score") Double benchmarkScore,
        @JsonProperty("is_active") Boolean isActive,
        @JsonProperty("in_stock") Boolean inStock,
        @JsonProperty("created_at") String createdAt,
        @JsonProperty("embedding_vector") List<Float> embeddingVector
) {
}
