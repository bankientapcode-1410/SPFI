package com.smartpc.modules.auth.repository;

import com.smartpc.modules.auth.entity.PasswordResetToken;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.Optional;

@Repository
public interface PasswordResetTokenRepository extends JpaRepository<PasswordResetToken, String> {

    Optional<PasswordResetToken> findTopByUser_UserIdAndUsedFalseOrderByCreatedAtDesc(String userId);

    // Tính cả mã đã dùng hoặc đã hủy: khoảng chờ gửi lại phải áp dụng cả sau khi nhập sai hết lượt.
    Optional<PasswordResetToken> findTopByUser_UserIdOrderByCreatedAtDesc(String userId);

    @Modifying
    @Query("UPDATE PasswordResetToken prt SET prt.used = true WHERE prt.user.userId = :userId AND prt.used = false")
    void invalidateActiveTokensByUserId(@Param("userId") String userId);
}
