package com.smartpc.modules.dashboard.repository;

import com.smartpc.modules.dashboard.dto.DashboardDTO.LowStockProduct;
import com.smartpc.modules.dashboard.dto.DashboardDTO.TopProduct;
import com.smartpc.modules.order.model.OrderStatus;
import com.smartpc.modules.order.model.PaymentMethod;
import jakarta.persistence.EntityManager;
import jakarta.persistence.PersistenceContext;
import org.springframework.stereotype.Repository;

import java.time.LocalDateTime;
import java.util.EnumMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** Truy vấn tổng hợp chỉ đọc cho Dashboard. Mọi khoảng thời gian là nửa mở {@code [from, to)}. */
@Repository
public class DashboardReadRepository {

    /** Tập đơn tính doanh thu, dùng chung cho mọi số liệu tiền (DD-UC8 §4). */
    private static final String PAID_IN_RANGE =
            " o.paymentStatus = com.smartpc.modules.order.model.PaymentStatus.PAID"
                    + " AND o.paidAt >= :from AND o.paidAt < :to ";

    private static final String LOW_STOCK =
            " p.isActive = true AND p.deletedAt IS NULL AND p.stockQuantity <= :threshold ";

    @PersistenceContext
    private EntityManager entityManager;

    public record RevenueSlice(LocalDateTime firstPaidAt, long revenue, long orderCount) {
    }

    public record PaidOrderRow(
            String orderId, String orderCode, LocalDateTime createdAt, LocalDateTime paidAt, OrderStatus status,
            PaymentMethod paymentMethod, long subtotal, long discount, long shippingFee, long total
    ) {
    }

    public long sumRevenue(LocalDateTime from, LocalDateTime to) {
        Long sum = entityManager.createQuery(
                        "SELECT SUM(o.totalAmount) FROM Order o WHERE" + PAID_IN_RANGE, Long.class)
                .setParameter("from", from)
                .setParameter("to", to)
                .getSingleResult();
        return sum != null ? sum : 0L;
    }

    /**
     * Gom theo giờ rồi trả {@code MIN(paidAt)}: phiên MySQL chạy giờ UTC nên không lấy ngày ngay trong SQL được,
     * Hibernate đổi giá trị này về giờ địa phương để Service xếp vào đúng ngày.
     */
    public List<RevenueSlice> sumRevenueByHour(LocalDateTime from, LocalDateTime to) {
        return entityManager.createQuery(
                        "SELECT MIN(o.paidAt), SUM(o.totalAmount), COUNT(o) FROM Order o WHERE" + PAID_IN_RANGE
                                + "GROUP BY FUNCTION('DATE_FORMAT', o.paidAt, '%Y-%m-%d %H')", Object[].class)
                .setParameter("from", from)
                .setParameter("to", to)
                .getResultList().stream()
                .map(row -> new RevenueSlice((LocalDateTime) row[0], number(row[1]), number(row[2])))
                .toList();
    }

    public Map<OrderStatus, Long> countOrdersByStatus(LocalDateTime from, LocalDateTime to) {
        Map<OrderStatus, Long> counts = new EnumMap<>(OrderStatus.class);
        entityManager.createQuery(
                        "SELECT o.status, COUNT(o) FROM Order o"
                                + " WHERE o.createdAt >= :from AND o.createdAt < :to GROUP BY o.status", Object[].class)
                .setParameter("from", from)
                .setParameter("to", to)
                .getResultList()
                .forEach(row -> counts.put((OrderStatus) row[0], number(row[1])));
        return counts;
    }

    public List<TopProduct> findTopProducts(LocalDateTime from, LocalDateTime to, int limit) {
        return entityManager.createQuery(
                        "SELECT p.productId, p.name, p.imageUrl, c.categoryCode, c.categoryName,"
                                + " SUM(d.quantity), SUM(d.lineTotal)"
                                + " FROM OrderDetail d JOIN d.order o JOIN Product p ON p.productId = d.productId"
                                + " JOIN p.category c WHERE" + PAID_IN_RANGE
                                + "GROUP BY p.productId, p.name, p.imageUrl, c.categoryCode, c.categoryName"
                                + " ORDER BY SUM(d.quantity) DESC, SUM(d.lineTotal) DESC, p.productId ASC",
                        Object[].class)
                .setParameter("from", from)
                .setParameter("to", to)
                .setMaxResults(limit)
                .getResultList().stream()
                .map(row -> new TopProduct((String) row[0], (String) row[1], (String) row[2], (String) row[3],
                        (String) row[4], number(row[5]), number(row[6])))
                .toList();
    }

    public long countLowStock(int threshold) {
        return entityManager.createQuery("SELECT COUNT(p) FROM Product p WHERE" + LOW_STOCK, Long.class)
                .setParameter("threshold", threshold)
                .getSingleResult();
    }

    public List<LowStockProduct> findLowStock(int threshold, int limit) {
        return entityManager.createQuery(
                        "SELECT p.productId, p.name, c.categoryCode, c.categoryName, p.stockQuantity"
                                + " FROM Product p JOIN p.category c WHERE" + LOW_STOCK
                                + "ORDER BY p.stockQuantity ASC, p.name ASC, p.productId ASC", Object[].class)
                .setParameter("threshold", threshold)
                .setMaxResults(limit)
                .getResultList().stream()
                .map(row -> new LowStockProduct((String) row[0], (String) row[1], (String) row[2], (String) row[3],
                        (Integer) row[4]))
                .toList();
    }

    public List<PaidOrderRow> findPaidOrders(LocalDateTime from, LocalDateTime to) {
        return entityManager.createQuery(
                        "SELECT o.orderId, o.orderCode, o.createdAt, o.paidAt, o.status, o.paymentMethod,"
                                + " o.subtotalAmount, o.discountAmount, o.shippingFee, o.totalAmount"
                                + " FROM Order o WHERE" + PAID_IN_RANGE + "ORDER BY o.paidAt ASC, o.orderCode ASC",
                        Object[].class)
                .setParameter("from", from)
                .setParameter("to", to)
                .getResultList().stream()
                .map(row -> new PaidOrderRow((String) row[0], (String) row[1], (LocalDateTime) row[2],
                        (LocalDateTime) row[3], (OrderStatus) row[4], (PaymentMethod) row[5], number(row[6]),
                        number(row[7]), number(row[8]), number(row[9])))
                .toList();
    }

    /** Mã giao dịch VNPAY thành công theo {@code order_id}; đơn có nhiều giao dịch thì nối bằng dấu phẩy. */
    public Map<String, String> findVnpayTransactionNos(LocalDateTime from, LocalDateTime to) {
        Map<String, String> numbers = new LinkedHashMap<>();
        entityManager.createQuery(
                        "SELECT o.orderId, t.vnpTransactionNo FROM PaymentTransaction t JOIN t.order o WHERE"
                                + PAID_IN_RANGE
                                + "AND t.status = com.smartpc.modules.payment.model.PaymentTransactionStatus.SUCCESS"
                                + " AND t.vnpTransactionNo IS NOT NULL ORDER BY t.createdAt ASC, t.transactionId ASC",
                        Object[].class)
                .setParameter("from", from)
                .setParameter("to", to)
                .getResultList()
                .forEach(row -> numbers.merge((String) row[0], (String) row[1], (a, b) -> a + ", " + b));
        return numbers;
    }

    private static long number(Object value) {
        return value != null ? ((Number) value).longValue() : 0L;
    }
}
