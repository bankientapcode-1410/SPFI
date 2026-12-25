package com.smartpc.modules.auth.repository;

import com.smartpc.modules.auth.entity.PendingRegistration;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.time.LocalDateTime;
import java.util.Optional;

@Repository
public interface PendingRegistrationRepository extends JpaRepository<PendingRegistration, String> {

    // Khóa bản ghi để các yêu cầu song song không vượt được giới hạn số lần nhập sai.
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT pr FROM PendingRegistration pr WHERE pr.registrationId = :registrationId")
    Optional<PendingRegistration> findByIdForUpdate(@Param("registrationId") String registrationId);

    Optional<PendingRegistration> findTopByEmailOrderByLastSentAtDesc(String email);

    @Modifying
    @Query("DELETE FROM PendingRegistration pr WHERE pr.email = :email")
    int deleteByEmail(@Param("email") String email);

    @Modifying
    @Query("DELETE FROM PendingRegistration pr WHERE pr.lastSentAt < :cutoff")
    int deleteByLastSentAtBefore(@Param("cutoff") LocalDateTime cutoff);
}
