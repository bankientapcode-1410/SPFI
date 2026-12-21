package com.smartpc.modules.user.repository;

import com.smartpc.common.response.PageResponse;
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

    public Map<String, Long> countOrdersByUserIds(List<String> userIds) {
        if (userIds == null || userIds.isEmpty()) {
            return Collections.emptyMap();
        }
        try {
            @SuppressWarnings("unchecked")
            List<Object[]> rows = entityManager.createNativeQuery(
                            "SELECT user_id, COUNT(*) FROM orders WHERE user_id IN (:userIds) GROUP BY user_id")
                    .setParameter("userIds", userIds)
                    .getResultList();

            Map<String, Long> result = new HashMap<>();
            for (Object[] row : rows) {
                String uid = row[0] != null ? row[0].toString() : null;
                long count = row[1] instanceof Number n ? n.longValue() : 0L;
                if (uid != null) {
                    result.put(uid, count);
                }
            }
            return result;
        } catch (Exception ex) {
            return Collections.emptyMap();
        }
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
                               o.created_at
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
                        .totalAmount(asInt(row[4]))
                        .discountAmount(asInt(row[5]))
                        .shippingAddress(asString(row[6]))
                        .phone(asString(row[7]))
                        .itemCount(asLong(row[8]))
                        .createdAt(asLocalDateTime(row[9]))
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

    private Integer asInt(Object obj) {
        return obj instanceof Number n ? n.intValue() : 0;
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
