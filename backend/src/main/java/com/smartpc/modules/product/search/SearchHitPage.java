package com.smartpc.modules.product.search;

import java.util.List;

/**
 * Kết quả phân trang từ Elasticsearch chỉ gồm ID sản phẩm và tổng số bản ghi (DD-UC1-ES-FUZZY-SEARCH).
 */
public record SearchHitPage(List<String> productIds, long totalElements) {
}
