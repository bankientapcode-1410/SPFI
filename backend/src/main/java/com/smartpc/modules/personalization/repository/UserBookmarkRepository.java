package com.smartpc.modules.personalization.repository;

import com.smartpc.modules.personalization.entity.UserBookmark;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

@Repository
public interface UserBookmarkRepository extends JpaRepository<UserBookmark, String> {

    Optional<UserBookmark> findByUserIdAndProductId(String userId, String productId);

    void deleteByUserIdAndProductId(String userId, String productId);

    @Query("SELECT b.productId FROM UserBookmark b WHERE b.userId = :userId ORDER BY b.createdAt DESC")
    List<String> findProductIdsByUserId(@Param("userId") String userId);

    Page<UserBookmark> findByUserIdOrderByCreatedAtDesc(String userId, Pageable pageable);
}
