package com.smartpc.modules.user.repository;

import com.smartpc.common.response.PageResponse;
import com.smartpc.modules.user.dto.UserOrderStats;
import com.smartpc.modules.user.dto.response.UserOrderSummaryDTO;
import jakarta.persistence.EntityManager;
import jakarta.persistence.PersistenceContext;
import org.springframework.stereotype.Repository;

import java.sql.Timestamp;
import java.time.LocalDateTime;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

@Repository
public class UserOrderReadRepository {

    @PersistenceContext
    private EntityManager entityManager;

    /** Tài khoản chưa có đơn không nằm trong kết quả. */
    public Map<String, UserOrderStats> countOrderStatsByUserIds(List<String> userIds) {
        if (userIds == null || userIds.isEmpty()) {
            return Collections.emptyMap();
        }
        @SuppressWarnings("unchecked")
        List<Object[]> rows = entityManager.createNativeQuery("""
                        SELECT user_id,
                               COUNT(*),
                               SUM(CASE WHEN status = 'CANCELLED' THEN 1 ELSE 0 END),
                               SUM(CASE WHEN status = 'DELIVERED' THEN 1 ELSE 0 END),
                               SUM(CASE WHEN status = 'CANCELLED' AND shipped_at IS NOT NULL THEN 1 ELSE 0 END)
                        FROM orders
                        WHERE user_id IN (:userIds)
                        GROUP BY user_id
                        """)
                .setParameter("userIds", userIds)
                .getResultList();

        Map<String, UserOrderStats> result = new HashMap<>();
        for (Object[] row : rows) {
            result.put(asString(row[0]),
                    new UserOrderStats(asLong(row[1]), asLong(row[2]), asLong(row[3]), asLong(row[4])));
        }
        return result;
    }

    public long countOrdersByUserId(String userId) {
        if (userId == null || userId.isBlank()) {
            return 0L;
        }
        try {
            Object single = entityManager.createNativeQuery(
                            "SELECT COUNT(*) FROM orders WHERE user_id = :userId")
                    .setParameter("userId", userId)
                    .getSingleResult();
            return single instanceof Number n ? n.longValue() : 0L;
        } catch (Exception ex) {
            return 0L;
        }
    }

    public PageResponse<UserOrderSummaryDTO> findOrdersByUserId(String userId, int page, int size) {
        int safePage = Math.max(0, page);
        int safeSize = Math.min(Math.max(1, size), 50);

        long total = countOrdersByUserId(userId);
        if (total == 0) {
            return PageResponse.<UserOrderSummaryDTO>builder()
                    .content(Collections.emptyList())
                    .page(safePage)
                    .size(safeSize)
                    .totalElements(0)
                    .totalPages(0)
                    .first(true)
                    .last(true)
                    .build();
        }

        @SuppressWarnings("unchecked")
        List<Object[]> rows = entityManager.createNativeQuery("""
                        SELECT o.order_id, o.status, o.payment_method, o.payment_status,
                               o.total_amount, o.discount_amount, o.shipping_address, o.phone,
                               COALESCE((SELECT SUM(od.quantity) FROM order_details od WHERE od.order_id = o.order_id), 0) AS item_count,
                               o.created_at, o.order_code, o.cancel_reason, o.shipping_carrier, o.tracking_code
                        FROM orders o
                        WHERE o.user_id = :userId
                        ORDER BY o.created_at DESC
                        """)
                .setParameter("userId", userId)
                .setFirstResult(safePage * safeSize)
                .setMaxResults(safeSize)
                .getResultList();

        List<UserOrderSummaryDTO> items = rows.stream()
                .map(row -> UserOrderSummaryDTO.builder()
                        .orderId(asString(row[0]))
                        .status(asString(row[1]))
                        .paymentMethod(asString(row[2]))
                        .paymentStatus(asString(row[3]))
                        .totalAmount(asLong(row[4]))
                        .discountAmount(asLong(row[5]))
                        .shippingAddress(asString(row[6]))
                        .phone(asString(row[7]))
                        .itemCount(asLong(row[8]))
                        .createdAt(asLocalDateTime(row[9]))
                        .orderCode(asString(row[10]))
                        .cancelReason(asString(row[11]))
                        .shippingCarrier(asString(row[12]))
                        .trackingCode(asString(row[13]))
                        .build())
                .toList();

        int totalPages = (int) Math.ceil((double) total / safeSize);
        return PageResponse.<UserOrderSummaryDTO>builder()
                .content(items)
                .page(safePage)
                .size(safeSize)
                .totalElements(total)
                .totalPages(totalPages)
                .first(safePage == 0)
                .last(safePage >= totalPages - 1)
                .build();
    }

    private String asString(Object obj) {
        return obj != null ? obj.toString() : null;
    }

    private Long asLong(Object obj) {
        return obj instanceof Number n ? n.longValue() : 0L;
    }

    private LocalDateTime asLocalDateTime(Object obj) {
        if (obj instanceof Timestamp ts) {
            return ts.toLocalDateTime();
        }
        if (obj instanceof LocalDateTime ldt) {
            return ldt;
        }
        return null;
    }
}
