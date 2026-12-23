package com.smartpc.modules.cart.repository;

import com.smartpc.modules.cart.entity.Voucher;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.time.LocalDateTime;
import java.util.Optional;

@Repository
public interface VoucherRepository extends JpaRepository<Voucher, String> {

    Optional<Voucher> findByCodeIgnoreCase(String code);

    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query("UPDATE Voucher v SET v.usedCount = v.usedCount + 1, v.version = v.version + 1 " +
           "WHERE v.voucherId = :id AND v.isActive = true " +
           "AND v.startsAt <= :now AND v.expiresAt >= :now " +
           "AND (v.usageLimit IS NULL OR v.usedCount < v.usageLimit)")
    int consumeVoucherAtomically(@Param("id") String voucherId, @Param("now") LocalDateTime now);

    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query("UPDATE Voucher v SET v.usedCount = CASE WHEN v.usedCount > 0 THEN v.usedCount - 1 ELSE 0 END, " +
           "v.version = v.version + 1 WHERE UPPER(v.code) = UPPER(:code)")
    int releaseVoucherAtomically(@Param("code") String code);
}
