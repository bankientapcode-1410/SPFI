package com.smartpc.modules.pcbuilder.entity;

import jakarta.persistence.*;
import lombok.*;

import java.time.LocalDateTime;
import java.util.UUID;

/**
 * Một ô lưu cấu hình PC Builder của tài khoản (WBS 7.5.7), mỗi user có tối đa 5 ô.
 */
@Entity
@Table(
        name = "pc_profiles",
        uniqueConstraints = {
                @UniqueConstraint(name = "uq_pc_profiles_user_slot", columnNames = {"user_id", "slot_no"})
        }
)
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class SavedBuild {

    @Id
    @Column(name = "profile_id", length = 36, nullable = false)
    private String profileId;

    @Column(name = "user_id", length = 36, nullable = false, updatable = false)
    private String userId;

    @Column(name = "slot_no", nullable = false, updatable = false)
    private Integer slotNo;

    @Column(name = "profile_name", length = 255, nullable = false)
    private String profileName;

    @Column(name = "saved_total_price", nullable = false)
    @Builder.Default
    private Long savedTotalPrice = 0L;

    @Column(name = "created_at", updatable = false)
    private LocalDateTime createdAt;

    @Column(name = "updated_at")
    private LocalDateTime updatedAt;

    @PrePersist
    public void prePersist() {
        if (this.profileId == null || this.profileId.isBlank()) {
            this.profileId = UUID.randomUUID().toString();
        }
        if (this.createdAt == null) {
            this.createdAt = LocalDateTime.now();
        }
        if (this.updatedAt == null) {
            this.updatedAt = this.createdAt;
        }
    }
}
