package com.smartpc.modules.order;

import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.DisabledIf;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.testcontainers.DockerClientFactory;
import org.testcontainers.containers.MySQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;

@Testcontainers
@DisabledIf("isDockerUnavailable")
class OrderAdminMigrationIT {

    static boolean isDockerUnavailable() {
        try {
            return !DockerClientFactory.instance().isDockerAvailable();
        } catch (Throwable t) {
            return true;
        }
    }

    @Container
    static final MySQLContainer<?> MYSQL = new MySQLContainer<>("mysql:8.0")
            .withTmpFs(Map.of("/var/lib/mysql", "rw"));

    @Test
    @DisplayName("TC-UC7-37: V20 chạy trên đơn có sẵn, đánh dấu đơn đã hủy và tạo mốc lịch sử")
    void backfillsExistingOrders() {
        DriverManagerDataSource dataSource =
                new DriverManagerDataSource(MYSQL.getJdbcUrl(), MYSQL.getUsername(), MYSQL.getPassword());
        JdbcTemplate jdbc = new JdbcTemplate(dataSource);
        Flyway.configure().dataSource(dataSource).target("19").load().migrate();
        insertOrder(jdbc, "o-open", "PENDING");
        insertOrder(jdbc, "o-cancelled", "CANCELLED");

        Flyway.configure().dataSource(dataSource).target("20").load().migrate();

        Map<String, Object> cancelled = jdbc.queryForMap(
                "SELECT stock_restored, CAST(cancelled_at AS CHAR) c, CAST(updated_at AS CHAR) u FROM orders WHERE order_id = 'o-cancelled'");
        assertEquals(true, cancelled.get("stock_restored"));
        assertEquals("2026-01-02 00:00:00", cancelled.get("c"));
        assertEquals("2026-01-02 00:00:00", cancelled.get("u"));

        Map<String, Object> open = jdbc.queryForMap(
                "SELECT stock_restored, cancelled_at, CAST(updated_at AS CHAR) u FROM orders WHERE order_id = 'o-open'");
        assertEquals(false, open.get("stock_restored"));
        assertNull(open.get("cancelled_at"));
        assertEquals("2026-01-02 00:00:00", open.get("u"));

        assertEquals(List.of("PENDING:CUSTOMER"), history(jdbc, "o-open"));
        assertEquals(List.of("PENDING:CUSTOMER", "CANCELLED:SYSTEM"), history(jdbc, "o-cancelled"));
    }

    private static List<String> history(JdbcTemplate jdbc, String orderId) {
        return jdbc.queryForList("SELECT CONCAT(to_status, ':', actor_type) FROM order_status_history "
                + "WHERE order_id = ? ORDER BY created_at", String.class, orderId);
    }

    private static void insertOrder(JdbcTemplate jdbc, String orderId, String status) {
        jdbc.update("""
                INSERT INTO orders (order_id, order_code, recipient_name, recipient_email, shipping_address, phone,
                                    status, created_at, updated_at)
                VALUES (?, ?, 'Khách cũ', 'cu@example.com', 'Hà Nội', '0988123456', ?,
                        '2026-01-01 00:00:00', '2026-01-02 00:00:00')
                """, orderId, "SPC-" + orderId, status);
    }
}
