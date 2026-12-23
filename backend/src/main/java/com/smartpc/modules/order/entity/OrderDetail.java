package com.smartpc.modules.order.entity;

import jakarta.persistence.*;
import lombok.*;

import java.util.UUID;

@Entity
@Table(name = "order_details")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class OrderDetail {

    @Id
    @Column(name = "order_detail_id", length = 36, nullable = false)
    private String orderDetailId;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "order_id", nullable = false)
    private Order order;

    @Column(name = "product_id", length = 36, nullable = false)
    private String productId;

    @Column(name = "product_name_snapshot", length = 255, nullable = false)
    @Builder.Default
    private String productNameSnapshot = "";

    @Column(name = "category_code_snapshot", length = 50, nullable = false)
    @Builder.Default
    private String categoryCodeSnapshot = "";

    @Column(name = "image_url_snapshot", columnDefinition = "text")
    private String imageUrlSnapshot;

    @Column(name = "quantity", nullable = false)
    @Builder.Default
    private Integer quantity = 1;

    @Column(name = "unit_price", nullable = false)
    @Builder.Default
    private Long unitPrice = 0L;

    @Column(name = "line_total", nullable = false)
    @Builder.Default
    private Long lineTotal = 0L;

    @PrePersist
    public void prePersist() {
        if (this.orderDetailId == null || this.orderDetailId.isBlank()) {
            this.orderDetailId = UUID.randomUUID().toString();
        }
        if (this.productNameSnapshot == null) {
            this.productNameSnapshot = "";
        }
        if (this.categoryCodeSnapshot == null) {
            this.categoryCodeSnapshot = "";
        }
        if (this.quantity == null || this.quantity <= 0) {
            this.quantity = 1;
        }
        if (this.unitPrice == null) {
            this.unitPrice = 0L;
        }
        if (this.lineTotal == null) {
            this.lineTotal = this.unitPrice * this.quantity;
        }
    }
}
