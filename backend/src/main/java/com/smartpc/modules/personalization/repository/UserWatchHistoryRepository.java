package com.smartpc.modules.personalization.repository;

import com.smartpc.modules.personalization.entity.UserWatchHistory;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.Collection;
import java.util.List;
import java.util.Optional;

@Repository
public interface UserWatchHistoryRepository extends JpaRepository<UserWatchHistory, String> {

    Optional<UserWatchHistory> findByUserIdAndProductId(String userId, String productId);

    void deleteByUserIdAndProductId(String userId, String productId);

    void deleteByUserId(String userId);

    long countByUserId(String userId);

    Page<UserWatchHistory> findByUserIdOrderByLastViewedAtDesc(String userId, Pageable pageable);

    @Query("SELECT w.watchId FROM UserWatchHistory w WHERE w.userId = :userId ORDER BY w.lastViewedAt DESC")
    List<String> findWatchIdsOrderByLastViewedAtDesc(@Param("userId") String userId);

    @Modifying(clearAutomatically = true)
    @Query("DELETE FROM UserWatchHistory w WHERE w.watchId IN :watchIds")
    void deleteByWatchIdIn(@Param("watchIds") Collection<String> watchIds);
}
