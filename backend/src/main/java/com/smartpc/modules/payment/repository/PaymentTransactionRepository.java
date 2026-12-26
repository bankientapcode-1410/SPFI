package com.smartpc.modules.payment.repository;

import com.smartpc.modules.payment.entity.PaymentTransaction;
import com.smartpc.modules.payment.model.PaymentTransactionStatus;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

@Repository
public interface PaymentTransactionRepository extends JpaRepository<PaymentTransaction, String> {

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT pt FROM PaymentTransaction pt WHERE pt.vnpTxnRef = :txnRef")
    Optional<PaymentTransaction> findByVnpTxnRefForUpdate(@Param("txnRef") String txnRef);

    Optional<PaymentTransaction> findByVnpTxnRef(String vnpTxnRef);

    long countByOrder_OrderId(String orderId);

    List<PaymentTransaction> findByOrder_OrderIdOrderByCreatedAtDesc(String orderId);

    Optional<PaymentTransaction> findFirstByOrder_OrderIdAndStatusOrderByCreatedAtDesc(
            String orderId,
            PaymentTransactionStatus status
    );

    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query("UPDATE PaymentTransaction pt SET pt.status = com.smartpc.modules.payment.model.PaymentTransactionStatus.EXPIRED, " +
           "pt.updatedAt = CURRENT_TIMESTAMP " +
           "WHERE pt.order.orderId = :orderId AND pt.status = com.smartpc.modules.payment.model.PaymentTransactionStatus.PENDING")
    int expirePendingByOrderId(@Param("orderId") String orderId);
}
