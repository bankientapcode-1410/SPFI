package com.smartpc.modules.product;

import com.smartpc.common.response.PageResponse;
import com.smartpc.modules.product.controller.ProductController;
import com.smartpc.modules.product.dto.response.ProductSummaryDTO;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.DisabledIf;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.testcontainers.DockerClientFactory;
import org.testcontainers.containers.MySQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

/** Chạy câu tìm trên MySQL thật với dữ liệu seed, vì REGEXP_LIKE và collation không kiểm tra được bằng mock. */
@SpringBootTest(properties = "smartpc.jwt.secret=test-only-jwt-secret-key-must-be-at-least-32-bytes-long")
@ActiveProfiles("dev")
@Testcontainers
@DisabledIf("isDockerUnavailable")
class ProductKeywordSearchIT {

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
            .withPassword("smartpc_test");

    @DynamicPropertySource
    static void configureProperties(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", MYSQL::getJdbcUrl);
        registry.add("spring.datasource.username", MYSQL::getUsername);
        registry.add("spring.datasource.password", MYSQL::getPassword);
        registry.add("smartpc.mail.enabled", () -> "false");
        registry.add("smartpc.vnpay.expiration-scheduler-enabled", () -> "false");
    }

    @Autowired
    private ProductController productController;

    private PageResponse<ProductSummaryDTO> search(String search, String category, String sort, int page, int size) {
        return productController
                .getProducts(category, null, null, null, search, sort, page, size, Map.of())
                .getData();
    }

    private List<ProductSummaryDTO> search(String search) {
        return search(search, null, "newest", 0, 48).getContent();
    }

    @Test
    @DisplayName("TC-CHAT-34: Tìm đúng mã sản phẩm, có dấu và không dấu")
    void findsProducts() {
        assertThat(search("i5-13400F")).isNotEmpty().allMatch(p -> p.getName().contains("i5-13400F"));
        assertThat(search("rtx4060")).isNotEmpty().allMatch(p -> p.getName().contains("RTX 4060"));
        assertThat(search("ban phim khong day")).isNotEmpty()
                .allMatch(p -> p.getCategoryCode().equals("KEYBOARD")
                        && p.getName().contains("không dây")
                        && !"Wired".equals(p.getKeySpecs().get("connection_type")));
        assertThat(search("bàn phím có dây")).isNotEmpty()
                .allMatch(p -> p.getCategoryCode().equals("KEYBOARD")
                        && "Wired".equals(p.getKeySpecs().get("connection_type"))
                        && !p.getName().contains("không dây"));
        assertThat(search("bàn phím không dây corsair")).isEmpty();
        assertThat(search("ram 16gb")).isNotEmpty().noneMatch(p -> p.getName().contains("32GB"));
        assertThat(search("man hinh do hoa")).isNotEmpty().allMatch(p -> p.getName().contains("Đồ họa"));
        assertThat(search("cpu 8 nhân")).isNotEmpty().allMatch(p -> p.getName().contains("8 Cores"));
        assertThat(search("ram 16g")).isNotEmpty().noneMatch(p -> p.getName().contains("32GB"));
        assertThat(search("chuột có dây")).isNotEmpty()
                .allMatch(p -> p.getCategoryCode().equals("MOUSE")
                        && "Wired".equals(p.getKeySpecs().get("connection_type"))
                        && !p.getName().contains("không dây"));
        assertThat(search("chuột không dây")).isNotEmpty()
                .allMatch(p -> p.getCategoryCode().equals("MOUSE")
                        && p.getName().contains("không dây")
                        && !"Wired".equals(p.getKeySpecs().get("connection_type")));
        assertThat(search("màn hình từ 27 inch")).isNotEmpty().allMatch(p -> p.getName().contains("27 inch"));
        assertThat(search("g.skill")).isNotEmpty().allMatch(p -> p.getBrand().equals("GSKILL"));
    }

    @Test
    @DisplayName("TC-CHAT-34: Tìm theo socket và loại RAM trong thông số, bỏ qua linh kiện đi kèm")
    void findsBySpecsAndIgnoresCompanions() {
        assertThat(search("main am5")).isNotEmpty()
                .allMatch(p -> p.getCategoryCode().equals("MOTHERBOARD") && p.getName().contains("B650"));
        assertThat(search("cpu lga1700")).isNotEmpty().allMatch(p -> p.getBrand().equals("INTEL"));
        assertThat(search("nguồn cho rtx 4060")).isNotEmpty().allMatch(p -> p.getCategoryCode().equals("PSU"));
        assertThat(search("chuột", "CPU", "newest", 0, 48).getContent()).isEmpty();
    }

    @Test
    @DisplayName("TC-CHAT-34: Nới điều kiện, và trả rỗng khi kho không có")
    void relaxesOrReturnsNothing() {
        assertThat(search("card chiến LOL ngon")).isNotEmpty().allMatch(p -> p.getCategoryCode().equals("GPU"));
        assertThat(search("rtx 5090")).isEmpty();
        assertThat(search("20 triệu build gì")).isEmpty();
    }

    @Test
    @DisplayName("TC-CHAT-34: Kết hợp danh mục, sắp xếp và phân trang")
    void combinesWithFiltersAndPaging() {
        PageResponse<ProductSummaryDTO> first = search("asus", null, "price_asc", 0, 3);
        PageResponse<ProductSummaryDTO> second = search("asus", null, "price_asc", 1, 3);

        assertThat(first.getTotalElements()).isGreaterThan(3).isEqualTo(second.getTotalElements());
        assertThat(first.getContent()).hasSize(3).allMatch(p -> p.getBrand().equals("ASUS"));
        assertThat(first.getContent().get(2).getPrice()).isLessThanOrEqualTo(second.getContent().get(0).getPrice());

        assertThat(search("asus", "GPU", "newest", 0, 48).getContent()).isNotEmpty()
                .allMatch(p -> p.getCategoryCode().equals("GPU") && p.getBrand().equals("ASUS"));
        assertThat(search("rtx", "CPU", "newest", 0, 48).getContent()).isEmpty();
    }
}
