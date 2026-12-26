package com.smartpc.modules.payment.repository;

import com.smartpc.modules.payment.entity.PaymentRefund;
import jakarta.persistence.LockModeType;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;
import java.util.Set;

@Repository
public interface PaymentRefundRepository extends JpaRepository<PaymentRefund, String> {

    List<PaymentRefund> findByOrderId(String orderId);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT r FROM PaymentRefund r WHERE r.orderId = :orderId")
    List<PaymentRefund> findByOrderIdForUpdate(@Param("orderId") String orderId);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT r FROM PaymentRefund r WHERE r.refundId = :refundId")
    Optional<PaymentRefund> findByIdForUpdate(@Param("refundId") String refundId);

    /**
     * Đơn có khoản hoàn lỗi hoặc chưa rõ kết quả, hoặc có tiền thu thừa chưa hoàn. Phần thu thừa phải khớp
     * {@code PaymentRefundService.findRefundableTransactionIds}.
     */
    @Query("""
            SELECT o.orderId FROM PaymentTransaction t JOIN t.order o
            LEFT JOIN PaymentRefund r ON r.transactionId = t.transactionId
            WHERE t.status = com.smartpc.modules.payment.model.PaymentTransactionStatus.SUCCESS
              AND (r.refundId IS NULL OR r.status IN (
                   com.smartpc.modules.payment.model.RefundStatus.FAILED,
                   com.smartpc.modules.payment.model.RefundStatus.UNKNOWN))
            GROUP BY o.orderId, o.status
            HAVING COUNT(r.refundId) > 0
                OR o.status = com.smartpc.modules.order.model.OrderStatus.CANCELLED
                OR COUNT(t.transactionId) >= 2
            """)
    Set<String> findOrderIdsNeedingAttention();

    @Query("SELECT r.refundId FROM PaymentRefund r "
            + "WHERE r.status = com.smartpc.modules.payment.model.RefundStatus.PENDING AND r.updatedAt < :before "
            + "ORDER BY r.updatedAt")
    List<String> findStalePendingIds(@Param("before") LocalDateTime before, Pageable pageable);

    @Transactional
    @Modifying
    @Query("UPDATE PaymentRefund r SET r.status = com.smartpc.modules.payment.model.RefundStatus.UNKNOWN, "
            + "r.message = :message, r.updatedAt = :now "
            + "WHERE r.status = com.smartpc.modules.payment.model.RefundStatus.SENDING AND r.lastAttemptAt < :before")
    int markStaleSendingAsUnknown(@Param("before") LocalDateTime before,
                                  @Param("now") LocalDateTime now,
                                  @Param("message") String message);
}
