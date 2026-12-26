package com.smartpc.modules.order.repository;

import com.smartpc.modules.order.entity.Order;
import com.smartpc.modules.order.model.EmailDeliveryStatus;
import com.smartpc.modules.order.model.OrderStatus;
import jakarta.persistence.LockModeType;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;

@Repository
public interface OrderRepository extends JpaRepository<Order, String>, JpaSpecificationExecutor<Order> {

    interface OrderStatusCount {
        OrderStatus getStatus();

        long getTotal();
    }

    @Query("SELECT o FROM Order o LEFT JOIN FETCH o.orderDetails WHERE o.userId = :userId AND o.idempotencyKey = :idempotencyKey")
    Optional<Order> findWithDetailsByUserIdAndIdempotencyKey(@Param("userId") String userId,
                                                             @Param("idempotencyKey") String idempotencyKey);

    @Query("SELECT o FROM Order o LEFT JOIN FETCH o.orderDetails WHERE o.idempotencyKey = :idempotencyKey")
    Optional<Order> findWithDetailsByIdempotencyKey(@Param("idempotencyKey") String idempotencyKey);

    @Query("SELECT o.orderId FROM Order o WHERE o.userId = :userId " +
           "AND o.status <> com.smartpc.modules.order.model.OrderStatus.CANCELLED " +
           "ORDER BY o.createdAt DESC")
    List<String> findRecentNonCancelledOrderIdsByUserId(@Param("userId") String userId, Pageable pageable);

    @Query("SELECT o FROM Order o LEFT JOIN FETCH o.orderDetails WHERE o.orderId = :orderId")
    Optional<Order> findWithDetailsByOrderId(@Param("orderId") String orderId);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT o FROM Order o LEFT JOIN FETCH o.orderDetails WHERE o.orderId = :orderId")
    Optional<Order> findByIdForUpdate(@Param("orderId") String orderId);

    Page<Order> findByUserIdOrderByCreatedAtDesc(String userId, Pageable pageable);

    @Query("SELECT DISTINCT o FROM Order o LEFT JOIN FETCH o.orderDetails WHERE o.orderId IN :orderIds ORDER BY o.createdAt DESC")
    List<Order> findAllWithDetailsByOrderIdIn(@Param("orderIds") List<String> orderIds);

    @Query("SELECT o.orderId FROM Order o WHERE o.paymentGateway = 'VNPAY' " +
           "AND o.status = com.smartpc.modules.order.model.OrderStatus.PENDING " +
           "AND o.paymentStatus = com.smartpc.modules.order.model.PaymentStatus.UNPAID " +
           "AND o.paymentExpiresAt IS NOT NULL AND o.paymentExpiresAt < :now " +
           "ORDER BY o.paymentExpiresAt ASC")
    List<String> findExpiredUnpaidVNPayOrderIds(@Param("now") LocalDateTime now, Pageable pageable);

    @Query("SELECT o.status AS status, COUNT(o) AS total FROM Order o GROUP BY o.status")
    List<OrderStatusCount> countGroupByStatus();

    @Query("SELECT COUNT(o) FROM Order o WHERE o.paymentGateway = 'VNPAY' " +
           "AND o.status = com.smartpc.modules.order.model.OrderStatus.PENDING " +
           "AND o.paymentStatus = com.smartpc.modules.order.model.PaymentStatus.UNPAID")
    long countPendingUnpaidVnpay();

    long countByCompatibilityBypassedTrue();

    @Modifying(clearAutomatically = true)
    @Query("UPDATE Order o SET o.emailStatus = :status, o.updatedAt = CURRENT_TIMESTAMP WHERE o.orderId = :orderId")
    int updateEmailStatus(@Param("orderId") String orderId, @Param("status") EmailDeliveryStatus status);
}
