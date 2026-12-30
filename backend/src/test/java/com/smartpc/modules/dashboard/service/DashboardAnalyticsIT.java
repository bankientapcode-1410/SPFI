package com.smartpc.modules.dashboard.service;

import com.smartpc.modules.dashboard.dto.DashboardDTO;
import com.smartpc.modules.dashboard.dto.DashboardDTO.LowStockProduct;
import com.smartpc.modules.dashboard.dto.DashboardDTO.RevenuePoint;
import com.smartpc.modules.dashboard.dto.DashboardDTO.TopProduct;
import com.smartpc.modules.dashboard.model.DashboardPeriod;
import com.smartpc.modules.dashboard.service.DashboardReportService.ReportFile;
import com.smartpc.modules.order.entity.Order;
import com.smartpc.modules.order.entity.OrderDetail;
import com.smartpc.modules.order.model.OrderStatus;
import com.smartpc.modules.order.model.PaymentStatus;
import com.smartpc.modules.order.repository.OrderRepository;
import com.smartpc.modules.payment.entity.PaymentTransaction;
import com.smartpc.modules.payment.model.PaymentTransactionStatus;
import com.smartpc.modules.payment.repository.PaymentTransactionRepository;
import com.smartpc.modules.product.dto.request.ProductFilterCriteria;
import com.smartpc.modules.product.entity.Product;
import com.smartpc.modules.product.repository.CategoryRepository;
import com.smartpc.modules.product.repository.ProductRepository;
import com.smartpc.modules.product.service.ProductAdminService;
import com.smartpc.modules.ruleengine.dto.CompatibilityResult;
import com.smartpc.modules.ruleengine.dto.CompatibilityResult.ViolationDetail;
import com.smartpc.modules.ruleengine.repository.CompatCheckStatsRepository;
import com.smartpc.modules.ruleengine.service.CompatCheckStatsRecorder;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.DisabledIf;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.data.domain.PageRequest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.web.util.HtmlUtils;
import org.testcontainers.DockerClientFactory;
import org.testcontainers.containers.MySQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.TimeZone;
import java.util.UUID;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.IntStream;
import java.util.zip.ZipEntry;
import java.util.zip.ZipFile;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** Chạy riêng: {@code mvn -f backend/pom.xml test "-Dtest=DashboardAnalyticsIT"} (cần Docker). */
@SpringBootTest(properties = "smartpc.jwt.secret=test-only-jwt-secret-key-must-be-at-least-32-bytes-long")
@ActiveProfiles("dev")
@Testcontainers
@DisabledIf("isDockerUnavailable")
class DashboardAnalyticsIT {

    static {
        // Giống khi chạy thật: ứng dụng giờ Việt Nam, kết nối MySQL giờ UTC.
        TimeZone.setDefault(TimeZone.getTimeZone("Asia/Ho_Chi_Minh"));
    }

    private static final LocalDateTime NOW = LocalDateTime.of(2026, 12, 3, 14, 5);

    static boolean isDockerUnavailable() {
        try {
            return !DockerClientFactory.instance().isDockerAvailable();
        } catch (Throwable t) {
            return true;
        }
    }

    @Container
    static final MySQLContainer<?> MYSQL = new MySQLContainer<>("mysql:8.0")
            .withDatabaseName("smartpc_test")
            .withUsername("smartpc_test")
            .withPassword("smartpc_test")
            .withUrlParam("serverTimezone", "UTC");

    @DynamicPropertySource
    static void configureProperties(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", MYSQL::getJdbcUrl);
        registry.add("spring.datasource.username", MYSQL::getUsername);
        registry.add("spring.datasource.password", MYSQL::getPassword);
        registry.add("smartpc.mail.enabled", () -> "false");
        registry.add("smartpc.elasticsearch.enabled", () -> "false");
        registry.add("smartpc.vnpay.expiration-scheduler-enabled", () -> "false");
        registry.add("smartpc.vnpay.refund-recovery-enabled", () -> "false");
        registry.add("smartpc.dashboard.compat-flush-ms", () -> "3600000");
    }

    @Autowired
    private DashboardService dashboardService;
    @Autowired
    private DashboardReportService reportService;
    @Autowired
    private OrderRepository orderRepository;
    @Autowired
    private PaymentTransactionRepository transactionRepository;
    @Autowired
    private ProductRepository productRepository;
    @Autowired
    private CategoryRepository categoryRepository;
    @Autowired
    private ProductAdminService productAdminService;
    @Autowired
    private CompatCheckStatsRecorder recorder;
    @Autowired
    private CompatCheckStatsRepository statsRepository;
    @Autowired
    private JdbcTemplate jdbcTemplate;

    @BeforeEach
    void cleanUp() {
        transactionRepository.deleteAll();
        orderRepository.deleteAll();
        jdbcTemplate.update("DELETE FROM compat_check_daily_stats");
        jdbcTemplate.update("DELETE FROM compat_violation_daily_stats");
        jdbcTemplate.update("UPDATE products SET stock_quantity = 100");
    }

    @Test
    @DisplayName("TC-UC8-04: Doanh thu vào đúng ngày giờ Việt Nam, chỉ tính đơn đã thanh toán")
    void sumsRevenueByLocalDay() {
        paidOrder(LocalDateTime.of(2026, 12, 1, 0, 30), 100, PaymentStatus.PAID);
        paidOrder(LocalDateTime.of(2026, 12, 1, 23, 30), 20, PaymentStatus.PAID);
        paidOrder(LocalDateTime.of(2026, 12, 3, 9, 0), 3, PaymentStatus.PAID);
        paidOrder(LocalDateTime.of(2026, 12, 2, 9, 0), 5_000, PaymentStatus.REFUNDED);
        paidOrder(null, 7_000, PaymentStatus.UNPAID);
        paidOrder(LocalDateTime.of(2026, 11, 30, 23, 59), 9_000, PaymentStatus.PAID);
        paidOrder(LocalDateTime.of(2026, 11, 2, 10, 0), 246, PaymentStatus.PAID);

        DashboardDTO data = dashboard(DashboardPeriod.THIS_MONTH);

        assertEquals(List.of(
                new RevenuePoint(LocalDateTime.of(2026, 12, 1, 0, 0), 120, 2),
                new RevenuePoint(LocalDateTime.of(2026, 12, 2, 0, 0), 0, 0),
                new RevenuePoint(LocalDateTime.of(2026, 12, 3, 0, 0), 3, 1)), data.revenueSeries().points());
        assertEquals(123, data.revenue().total());
        assertEquals(3, data.revenue().paidOrderCount());
        // Kỳ trước dừng ở 03/11 14:05 nên không có đơn ngày 30/11.
        assertEquals(246, data.revenue().previousTotal());
        assertEquals("-50.0", data.revenue().growthPercent().toPlainString());
    }

    @Test
    @DisplayName("TC-UC8-05: Đếm đơn theo trạng thái, chỉ tính đơn tạo trong kỳ")
    void countsOrdersByStatus() {
        order(LocalDateTime.of(2026, 12, 1, 0, 0), OrderStatus.PENDING);
        order(LocalDateTime.of(2026, 12, 2, 8, 0), OrderStatus.PENDING);
        order(LocalDateTime.of(2026, 12, 3, 8, 0), OrderStatus.CANCELLED);
        order(LocalDateTime.of(2026, 11, 30, 23, 59), OrderStatus.DELIVERED);

        DashboardDTO data = dashboard(DashboardPeriod.THIS_MONTH);

        assertEquals(List.of(2L, 0L, 0L, 0L, 1L), data.orders().byStatus().stream().map(s -> s.count()).toList());
        assertEquals(3, data.orders().total());
    }

    @Test
    @DisplayName("TC-UC8-06: Top 5 xếp theo số lượng, rồi tiền hàng, rồi mã sản phẩm")
    void ranksTopProducts() {
        List<Product> products = IntStream.range(0, 6).mapToObj(i -> product("Top " + i, 100)).toList();
        Order order = baseOrder().paymentStatus(PaymentStatus.PAID).paidAt(NOW.minusDays(1)).build();
        int[] quantities = {1, 2, 9, 5, 5, 4};
        long[] amounts = {10, 20, 90, 50, 70, 40};
        for (int i = 0; i < 6; i++) {
            order.addOrderDetail(detail(products.get(i), quantities[i], amounts[i]));
        }
        orderRepository.save(order);
        Order unpaid = baseOrder().build();
        unpaid.addOrderDetail(detail(products.get(0), 50, 500));
        orderRepository.save(unpaid);

        List<TopProduct> top = dashboard(DashboardPeriod.THIS_MONTH).topProducts();

        assertEquals(List.of("Top 2", "Top 4", "Top 3", "Top 5", "Top 1"), top.stream().map(TopProduct::name).toList());
        assertEquals(9, top.get(0).quantitySold());
        assertEquals(90, top.get(0).amount());
        assertEquals("CPU", top.get(0).categoryCode());
    }

    @Test
    @DisplayName("TC-UC8-07: Sắp hết hàng gồm tồn kho 0 tới 5, bỏ sản phẩm ẩn và xóa mềm")
    void listsLowStock() {
        product("Hết hàng", 0);
        product("Còn 5", 5);
        product("Còn 6", 6);
        Product hidden = product("Đang ẩn", 1);
        hidden.setIsActive(false);
        productRepository.save(hidden);
        Product deleted = product("Đã xóa", 1);
        deleted.setDeletedAt(NOW);
        productRepository.save(deleted);

        DashboardDTO data = dashboard(DashboardPeriod.TODAY);

        assertEquals(List.of("Hết hàng", "Còn 5"),
                data.lowStock().items().stream().map(LowStockProduct::name).toList());
        assertEquals(2, data.lowStock().total());
    }

    @Test
    @DisplayName("TC-UC8-10: Cộng dồn trong ngày, lấy tên luật mới nhất, chỉ 5 luật nhiều nhất")
    void accumulatesCompatibilityStats() {
        for (int rule = 1; rule <= 6; rule++) {
            for (int i = 0; i < rule; i++) {
                recorder.record(checkWithError("r-" + rule, "Luật " + rule), 2);
            }
        }
        recorder.flush();
        recorder.record(checkWithError("r-6", "Luật 6 đổi tên"), 2);
        recorder.record(CompatibilityResult.builder().build(), 2);
        recorder.flush();
        // Ngày cũ hơn mang tên cũ hơn
        jdbcTemplate.update("INSERT INTO compat_violation_daily_stats VALUES (?, 'r-6', 'Tên hôm qua', 10)",
                LocalDate.now().minusDays(1));

        LocalDate today = LocalDate.now();
        assertEquals(new CompatCheckStatsRepository.CheckTotal(23, 1), statsRepository.sumChecks(today, today));
        List<CompatCheckStatsRepository.ViolationTotal> top =
                statsRepository.findTopViolations(today.minusDays(1), today, 5);
        assertEquals(List.of("r-6", "r-5", "r-4", "r-3", "r-2"), top.stream().map(v -> v.ruleId()).toList());
        assertEquals(new CompatCheckStatsRepository.ViolationTotal("r-6", "Luật 6 đổi tên", 17), top.get(0));
    }

    @Test
    @DisplayName("TC-UC8-13: File Excel đủ 6 trang, tổng khớp doanh thu, không có thông tin khách")
    void exportsWorkbook() throws Exception {
        LocalDateTime paidAt = LocalDate.now().atStartOfDay();
        Order first = baseOrder().orderCode("ORD-A").paymentStatus(PaymentStatus.PAID).paidAt(paidAt)
                .totalAmount(1_500L).build();
        first.addOrderDetail(detail(product("=1+1", 3), 1, 1_500));
        orderRepository.save(first);
        transaction(first, "VNP-1");
        transaction(first, "VNP-2");
        orderRepository.save(baseOrder().orderCode("ORD-B").paymentStatus(PaymentStatus.PAID).paidAt(paidAt)
                .totalAmount(500L).build());
        IntStream.range(0, 12).forEach(i -> product("Kho " + i, 1));

        ReportFile file = reportService.buildWorkbook(DashboardPeriod.TODAY);

        assertEquals("Bao-cao-MTPC-" + LocalDate.now() + "_" + LocalDate.now() + ".xlsx", file.fileName());
        Map<String, String> parts = unzip(file.content());
        assertEquals(List.of("Tổng quan", "Doanh thu", "Đơn đã thanh toán", "Bán chạy", "Sắp hết hàng", "Lỗi tương thích"),
                matches(parts.get("xl/workbook.xml"), "<sheet name=\"([^\"]+)\""));
        // Đơn đã thanh toán: dòng 1 tiêu đề, 2 đơn, dòng 4 là tổng
        assertEquals("1500", cell(parts.get("xl/worksheets/sheet3.xml"), "J2"));
        assertEquals("500", cell(parts.get("xl/worksheets/sheet3.xml"), "J3"));
        assertEquals("2000", cell(parts.get("xl/worksheets/sheet3.xml"), "J4"));
        assertEquals("2000", cell(parts.get("xl/worksheets/sheet1.xml"), "B5"));
        // Đủ 12 sản phẩm + 1 sản phẩm còn 3, không cắt ở 10
        assertEquals("3", cell(parts.get("xl/worksheets/sheet5.xml"), "C14"));

        String all = String.join("\n", parts.values());
        assertTrue(all.contains("VNP-1, VNP-2"));
        assertFalse(all.contains("<f>"), "tên sản phẩm không được thành công thức");
        for (String personal : List.of("Khách Thử", "0912345678", "khach@example.com", "12 Đường Thử")) {
            assertFalse(all.contains(personal), personal);
        }
    }

    @Test
    @DisplayName("TC-UC8-23: Lọc đúng một sản phẩm theo product_id, kể cả đã xóa mềm")
    void filtersByProductId() {
        Product deleted = product("Đã xóa 23", 1);
        deleted.setDeletedAt(NOW);
        deleted.setIsActive(false);
        productRepository.save(deleted);

        ProductFilterCriteria criteria = ProductFilterCriteria.builder()
                .productId(deleted.getProductId()).includeDeleted(true).build();
        assertEquals(List.of(deleted.getProductId()),
                productAdminService.getAdminProducts(criteria, PageRequest.of(0, 20)).getContent().stream()
                        .map(p -> p.getProductId()).toList());
        criteria.setIncludeDeleted(false);
        assertEquals(0, productAdminService.getAdminProducts(criteria, PageRequest.of(0, 20)).getTotalElements());
    }

    private DashboardDTO dashboard(DashboardPeriod period) {
        return dashboardService.build(period, period.resolve(NOW), 10);
    }

    private void paidOrder(LocalDateTime paidAt, long total, PaymentStatus status) {
        orderRepository.save(baseOrder().paymentStatus(status).paidAt(paidAt).totalAmount(total).build());
    }

    private void order(LocalDateTime createdAt, OrderStatus status) {
        orderRepository.save(baseOrder().createdAt(createdAt).status(status).build());
    }

    private static Order.OrderBuilder baseOrder() {
        return Order.builder().orderCode("ORD-" + UUID.randomUUID().toString().substring(0, 20))
                .recipientName("Khách Thử").phone("0912345678").recipientEmail("khach@example.com")
                .shippingAddress("12 Đường Thử");
    }

    private static OrderDetail detail(Product product, int quantity, long lineTotal) {
        return OrderDetail.builder().productId(product.getProductId()).productNameSnapshot(product.getName())
                .categoryCodeSnapshot("CPU").quantity(quantity).unitPrice(lineTotal / quantity).lineTotal(lineTotal)
                .build();
    }

    private Product product(String name, int stock) {
        return productRepository.save(Product.builder().name(name).brand("TEST").price(1_000).stockQuantity(stock)
                .category(categoryRepository.findByCategoryCode("CPU").orElseThrow()).build());
    }

    private void transaction(Order order, String vnpNo) {
        transactionRepository.save(PaymentTransaction.builder().order(order).vnpTxnRef(UUID.randomUUID().toString())
                .amount(order.getTotalAmount()).status(PaymentTransactionStatus.SUCCESS).vnpTransactionNo(vnpNo)
                .createdAt(LocalDateTime.now().plusMinutes(vnpNo.endsWith("2") ? 1 : 0))
                .expiresAt(LocalDateTime.now().plusMinutes(15)).build());
    }

    private static CompatibilityResult checkWithError(String ruleId, String name) {
        return CompatibilityResult.builder()
                .errors(List.of(ViolationDetail.builder().ruleId(ruleId).ruleName(name).build())).build();
    }

    /** Đọc qua mục lục của file như Excel; ZipInputStream không đọc được kiểu ghi theo luồng của fastexcel. */
    private static Map<String, String> unzip(byte[] content) throws Exception {
        Path file = Files.write(Files.createTempFile("dashboard-report", ".xlsx"), content);
        Map<String, String> parts = new LinkedHashMap<>();
        try (ZipFile zip = new ZipFile(file.toFile())) {
            for (ZipEntry entry : Collections.list(zip.entries())) {
                String xml = new String(zip.getInputStream(entry).readAllBytes(), StandardCharsets.UTF_8);
                // fastexcel ghi chữ có dấu dạng &#x...; phải giải mã mới so và tìm được
                parts.put(entry.getName(), HtmlUtils.htmlUnescape(xml));
            }
        } finally {
            Files.delete(file);
        }
        return parts;
    }

    private static String cell(String sheet, String ref) {
        List<String> found = matches(sheet, "<c r=\"" + ref + "\"[^>]*><v>([^<]+)</v>");
        return found.isEmpty() ? null : found.get(0);
    }

    private static List<String> matches(String text, String regex) {
        Matcher matcher = Pattern.compile(regex).matcher(text);
        return matcher.results().map(r -> r.group(1)).toList();
    }
}
