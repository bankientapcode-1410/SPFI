package com.smartpc.modules.pcbuilder.entity;

import jakarta.persistence.*;
import lombok.*;

import java.util.UUID;

/**
 * Linh kiện thuộc một bản lưu cấu hình PC Builder (WBS 7.5.7).
 */
@Entity
@Table(
        name = "profile_components",
        uniqueConstraints = {
                @UniqueConstraint(name = "uq_profile_components_product", columnNames = {"profile_id", "product_id"})
        }
)
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class SavedBuildComponent {

    @Id
    @Column(name = "component_id", length = 36, nullable = false)
    private String componentId;

    @Column(name = "profile_id", length = 36, nullable = false)
    private String profileId;

    @Column(name = "product_id", length = 36, nullable = false)
    private String productId;

    @Column(name = "quantity", nullable = false)
    @Builder.Default
    private Integer quantity = 1;

    @PrePersist
    public void prePersist() {
        if (this.componentId == null || this.componentId.isBlank()) {
            this.componentId = UUID.randomUUID().toString();
        }
    }
}
