package com.smartpc.modules.personalization.entity;

import jakarta.persistence.*;
import lombok.*;

import java.time.LocalDateTime;
import java.util.UUID;

@Entity
@Table(
        name = "user_watch_history",
        uniqueConstraints = {
                @UniqueConstraint(name = "uq_user_watch_pair", columnNames = {"user_id", "product_id"})
        }
)
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class UserWatchHistory {

    @Id
    @Column(name = "watch_id", length = 36, nullable = false)
    private String watchId;

    @Column(name = "user_id", length = 36, nullable = false)
    private String userId;

    @Column(name = "product_id", length = 36, nullable = false)
    private String productId;

    @Column(name = "view_count", nullable = false)
    @Builder.Default
    private Integer viewCount = 1;

    @Column(name = "last_viewed_at", nullable = false)
    private LocalDateTime lastViewedAt;

    @Column(name = "created_at", nullable = false, updatable = false)
    private LocalDateTime createdAt;

    @PrePersist
    public void prePersist() {
        if (this.watchId == null || this.watchId.isBlank()) {
            this.watchId = UUID.randomUUID().toString();
        }
        if (this.viewCount == null || this.viewCount <= 0) {
            this.viewCount = 1;
        }
        LocalDateTime now = LocalDateTime.now();
        if (this.lastViewedAt == null) {
            this.lastViewedAt = now;
        }
        if (this.createdAt == null) {
            this.createdAt = now;
        }
    }
}
