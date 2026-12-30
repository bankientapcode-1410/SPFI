package com.smartpc.modules.dashboard.dto;

import com.fasterxml.jackson.annotation.JsonProperty;
import com.smartpc.modules.dashboard.model.DashboardPeriod;
import com.smartpc.modules.dashboard.model.SeriesGranularity;
import com.smartpc.modules.order.model.OrderStatus;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;

/** Toàn bộ số liệu của một kỳ (DD-UC8 §6). */
public record DashboardDTO(
        DashboardPeriod period,
        @JsonProperty("from_date") LocalDate fromDate,
        @JsonProperty("to_date") LocalDate toDate,
        @JsonProperty("generated_at") LocalDateTime generatedAt,
        Revenue revenue,
        @JsonProperty("revenue_series") RevenueSeries revenueSeries,
        Orders orders,
        @JsonProperty("top_products") List<TopProduct> topProducts,
        @JsonProperty("low_stock") LowStock lowStock,
        Compatibility compatibility
) {

    /** {@code growthPercent} là null khi kỳ trước không có doanh thu. */
    public record Revenue(
            long total,
            @JsonProperty("previous_total") long previousTotal,
            @JsonProperty("growth_percent") BigDecimal growthPercent,
            @JsonProperty("paid_order_count") long paidOrderCount
    ) {
    }

    public record RevenueSeries(SeriesGranularity granularity, List<RevenuePoint> points) {
    }

    public record RevenuePoint(
            @JsonProperty("bucket_start") LocalDateTime bucketStart,
            long revenue,
            @JsonProperty("order_count") long orderCount
    ) {
    }

    public record Orders(long total, @JsonProperty("by_status") List<StatusCount> byStatus) {
    }

    public record StatusCount(OrderStatus status, long count) {
    }

    public record TopProduct(
            @JsonProperty("product_id") String productId,
            String name,
            @JsonProperty("image_url") String imageUrl,
            @JsonProperty("category_code") String categoryCode,
            @JsonProperty("category_name") String categoryName,
            @JsonProperty("quantity_sold") long quantitySold,
            long amount
    ) {
    }

    public record LowStock(int threshold, long total, List<LowStockProduct> items) {
    }

    public record LowStockProduct(
            @JsonProperty("product_id") String productId,
            String name,
            @JsonProperty("category_code") String categoryCode,
            @JsonProperty("category_name") String categoryName,
            @JsonProperty("stock_quantity") int stockQuantity
    ) {
    }

    /** {@code compatiblePercent} là null khi chưa có lượt kiểm tra nào. */
    public record Compatibility(
            @JsonProperty("total_checks") long totalChecks,
            @JsonProperty("compatible_checks") long compatibleChecks,
            @JsonProperty("compatible_percent") BigDecimal compatiblePercent,
            @JsonProperty("top_violations") List<TopViolation> topViolations
    ) {
    }

    public record TopViolation(
            @JsonProperty("rule_id") String ruleId,
            @JsonProperty("rule_name") String ruleName,
            long count
    ) {
    }
}
