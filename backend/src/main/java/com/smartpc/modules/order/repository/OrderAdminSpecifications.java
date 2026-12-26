package com.smartpc.modules.order.repository;

import com.smartpc.modules.order.dto.request.AdminOrderFilterCriteria;
import com.smartpc.modules.order.entity.Order;
import jakarta.persistence.criteria.Predicate;
import org.springframework.data.jpa.domain.Specification;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Stream;

public final class OrderAdminSpecifications {

    private static final char LIKE_ESCAPE = '\\';
    private static final Pattern VN_PHONE = Pattern.compile("(?:0|\\+?84)([35789]\\d{8})");

    private OrderAdminSpecifications() {
    }

    /**
     * @param toDate             tính trọn ngày
     * @param refundAttentionIds đơn có khoản hoàn tiền cần xử lý, chỉ dùng khi {@code criteria} lọc theo mục này
     */
    public static Specification<Order> buildFilter(AdminOrderFilterCriteria criteria, LocalDate fromDate, LocalDate toDate,
                                                   Set<String> refundAttentionIds) {
        return (root, query, cb) -> {
            List<Predicate> predicates = new ArrayList<>();
            if (hasText(criteria.getSearch())) {
                String keyword = criteria.getSearch().trim().toLowerCase(Locale.ROOT);
                predicates.add(cb.or(Stream.of("orderCode", "recipientName", "phone", "recipientEmail")
                        .map(field -> cb.like(
                                cb.lower(root.get(field)),
                                "%" + escapeLike(field.equals("phone") ? toPhoneKeyword(keyword) : keyword) + "%",
                                LIKE_ESCAPE))
                        .toArray(Predicate[]::new)));
            }
            if (criteria.getStatus() != null) {
                predicates.add(cb.equal(root.get("status"), criteria.getStatus()));
            }
            if (criteria.getPaymentStatus() != null) {
                predicates.add(cb.equal(root.get("paymentStatus"), criteria.getPaymentStatus()));
            }
            if (criteria.getPaymentMethod() != null) {
                predicates.add(cb.equal(root.get("paymentMethod"), criteria.getPaymentMethod()));
            }
            if (hasText(criteria.getUserId())) {
                predicates.add(cb.equal(root.get("userId"), criteria.getUserId().trim()));
            }
            if (criteria.getCompatibilityBypassed() != null) {
                predicates.add(cb.equal(root.get("compatibilityBypassed"), criteria.getCompatibilityBypassed()));
            }
            if (criteria.isRefundAttention()) {
                predicates.add(refundAttentionIds.isEmpty()
                        ? cb.disjunction()
                        : root.get("orderId").in(refundAttentionIds));
            }
            if (fromDate != null) {
                predicates.add(cb.greaterThanOrEqualTo(root.get("createdAt"), fromDate.atStartOfDay()));
            }
            if (toDate != null) {
                predicates.add(cb.lessThan(root.get("createdAt"), toDate.plusDays(1).atStartOfDay()));
            }
            return cb.and(predicates.toArray(Predicate[]::new));
        };
    }

    /** Đơn lưu số theo cả 2 dạng 0xxx và +84xxx, nên số điện thoại đầy đủ được so theo 9 số cuối. */
    public static String toPhoneKeyword(String keyword) {
        Matcher matcher = VN_PHONE.matcher(keyword.replaceAll("[\\s.-]", ""));
        return matcher.matches() ? matcher.group(1) : keyword;
    }

    private static boolean hasText(String value) {
        return value != null && !value.isBlank();
    }

    private static String escapeLike(String value) {
        return value.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_");
    }
}
