package com.smartpc.modules.personalization.entity;

import jakarta.persistence.*;
import lombok.*;

import java.time.LocalDateTime;
import java.util.UUID;

@Entity
@Table(
        name = "user_bookmarks",
        uniqueConstraints = {
                @UniqueConstraint(name = "uq_user_bookmarks_pair", columnNames = {"user_id", "product_id"})
        }
)
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class UserBookmark {

    @Id
    @Column(name = "bookmark_id", length = 36, nullable = false)
    private String bookmarkId;

    @Column(name = "user_id", length = 36, nullable = false)
    private String userId;

    @Column(name = "product_id", length = 36, nullable = false)
    private String productId;

    @Column(name = "created_at", nullable = false, updatable = false)
    private LocalDateTime createdAt;

    @PrePersist
    public void prePersist() {
        if (this.bookmarkId == null || this.bookmarkId.isBlank()) {
            this.bookmarkId = UUID.randomUUID().toString();
        }
        if (this.createdAt == null) {
            this.createdAt = LocalDateTime.now();
        }
    }
}
