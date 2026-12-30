package com.smartpc.modules.product.search;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.smartpc.modules.product.dto.request.ProductFilterCriteria;
import com.smartpc.modules.product.entity.Category;
import com.smartpc.modules.product.entity.Product;
import com.smartpc.modules.product.repository.ProductKeywordQuery;
import com.smartpc.modules.product.repository.ProductRepository;
import com.smartpc.modules.product.schema.CategorySpecSchemaRegistry;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;

import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.concurrent.atomic.AtomicLong;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.anyCollection;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class ElasticsearchProductSearchServiceTest {

    private final ObjectMapper objectMapper = new ObjectMapper();
    private HttpServer server;
    private String baseUrl;
    private Deque<String> searchResponses;
    private List<JsonNode> searchBodies;
    private AtomicLong docCount;
    private ProductRepository productRepository;
    private ElasticsearchProductSearchService service;

    @BeforeEach
    void setUp() throws Exception {
        searchResponses = new ArrayDeque<>();
        searchBodies = Collections.synchronizedList(new ArrayList<>());
        docCount = new AtomicLong(50L);

        server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/", exchange -> {
            String method = exchange.getRequestMethod();
            String path = exchange.getRequestURI().getPath();
            String req = new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8);
            String resp = "{}";
            if ("HEAD".equals(method)) {
                exchange.sendResponseHeaders(200, -1);
                exchange.close();
                return;
            } else if ("GET".equals(method) && path.endsWith("/_count")) {
                resp = "{\"count\":" + docCount.get() + "}";
            } else if ("POST".equals(method) && path.endsWith("/_search")) {
                searchBodies.add(objectMapper.readTree(req));
                resp = searchResponses.isEmpty() ? hitsJson(0) : searchResponses.pollFirst();
            }
            byte[] bytes = resp.getBytes(StandardCharsets.UTF_8);
            exchange.sendResponseHeaders(200, bytes.length);
            exchange.getResponseBody().write(bytes);
            exchange.close();
        });
        server.start();
        baseUrl = "http://127.0.0.1:" + server.getAddress().getPort();

        ElasticsearchProductClient client = new ElasticsearchProductClient(
                objectMapper, new CategorySpecSchemaRegistry(),
                true, baseUrl, "smartpc_products", 2000, 30, 768);
        productRepository = mock(ProductRepository.class);
        service = new ElasticsearchProductSearchService(client, productRepository);
    }

    @AfterEach
    void tearDown() {
        server.stop(0);
    }

    @Test
    @DisplayName("TC-CHAT-41: Fuzzy search gửi AUTO trên name^3 và brand.text^2")
    void fuzzySearchUsesAutoOnNameAndBrandText() {
        searchResponses.add(hitsJson(1, "p-1"));
        Product p1 = product("p-1", 1500000);
        when(productRepository.findAllActiveWithCategoryByIds(List.of("p-1"))).thenReturn(List.of(p1));

        ProductKeywordQuery kq = ProductKeywordQuery.parse("corsar", null);
        Optional<Page<Product>> res = service.search(
                ProductFilterCriteria.builder().search("corsar").build(), kq, PageRequest.of(0, 12));

        assertThat(res).isPresent();
        assertThat(res.get().getContent()).containsExactly(p1);
        String body = searchBodies.getFirst().toString();
        assertThat(body).contains("brand.text^2").contains("\"fuzziness\":\"AUTO\"");
    }

    @Test
    @DisplayName("TC-CHAT-42: Mã số rtx 5090 dùng fuzziness=0 và không nới sai sang mẫu khác")
    void modelNumberDoesNotFuzzyMatch() {
        searchResponses.add(hitsJson(0));
        ProductKeywordQuery kq = ProductKeywordQuery.parse("rtx 5090", null);
        Optional<Page<Product>> res = service.search(
                ProductFilterCriteria.builder().search("rtx 5090").build(), kq, PageRequest.of(0, 12));

        assertThat(res).isPresent();
        assertThat(res.get().getTotalElements()).isZero();
        String body = searchBodies.getFirst().toString();
        assertThat(body).contains("\"query\":\"5090\"").contains("\"fuzziness\":\"0\"");
        assertThat(searchBodies).hasSize(1);
    }

    @Test
    @DisplayName("TC-CHAT-43: Kết hợp category/brand/price/specs và sort; xung đột danh mục trả rỗng không gọi ES")
    void filtersAndSortAndConflictHandling() {
        ProductFilterCriteria conflict = ProductFilterCriteria.builder().category("CPU").search("chuột").build();
        Optional<Page<Product>> conflictRes = service.search(
                conflict, ProductKeywordQuery.parse("chuột", "CPU"), PageRequest.of(0, 12));
        assertThat(conflictRes).isPresent();
        assertThat(conflictRes.get().getContent()).isEmpty();
        assertThat(searchBodies).isEmpty();

        searchResponses.add(hitsJson(0));
        ProductFilterCriteria criteria = ProductFilterCriteria.builder()
                .category("gpu")
                .brand(List.of("asus"))
                .minPrice(5_000_000)
                .maxPrice(10_000_000)
                .specs(Map.of("vram_gb", "8"))
                .sort("price_asc")
                .search("rtx 4060")
                .build();
        service.search(criteria, ProductKeywordQuery.parse("rtx 4060", "gpu"), PageRequest.of(0, 12));
        String body = searchBodies.getFirst().toString();
        assertThat(body).contains("\"category_code\":[\"GPU\"]")
                .contains("\"brand\":[\"ASUS\"]")
                .contains("\"gte\":5000000").contains("\"lte\":10000000")
                .contains("\"specs.vram_gb\":[\"8\",\"8.0\"]")
                .contains("{\"price\":\"asc\"}");
    }

    @Test
    @DisplayName("TC-CHAT-44: Mức 1 rỗng tự gọi mức 2 nới optionalTerms")
    void relaxesWhenFirstPassReturnsZero() {
        searchResponses.add(hitsJson(0));
        searchResponses.add(hitsJson(1, "p-gpu"));
        Product gpu = product("p-gpu", 7990000);
        when(productRepository.findAllActiveWithCategoryByIds(List.of("p-gpu"))).thenReturn(List.of(gpu));

        Optional<Page<Product>> res = service.search(
                ProductFilterCriteria.builder().search("card chiến LOL ngon").build(),
                ProductKeywordQuery.parse("card chiến LOL ngon", null),
                PageRequest.of(0, 12));

        assertThat(res).isPresent();
        assertThat(res.get().getContent()).containsExactly(gpu);
        assertThat(searchBodies).hasSize(2);
    }

    @Test
    @DisplayName("TC-CHAT-45: Hydrate giữ thứ tự ES, lấy giá mới từ MySQL và bỏ SP đã ẩn")
    void hydratesInEsOrderAndSkipsHidden() {
        searchResponses.add(hitsJson(3, "p-2", "p-hidden", "p-1"));
        Product p1 = product("p-1", 111);
        Product p2 = product("p-2", 222);
        when(productRepository.findAllActiveWithCategoryByIds(anyCollection())).thenReturn(List.of(p1, p2));

        Optional<Page<Product>> res = service.search(
                ProductFilterCriteria.builder().search("ram").build(),
                ProductKeywordQuery.parse("ram", null),
                PageRequest.of(0, 12));

        assertThat(res).isPresent();
        assertThat(res.get().getContent()).containsExactly(p2, p1);
        assertThat(res.get().getContent().getFirst().getPrice()).isEqualTo(222);
        assertThat(res.get().getTotalElements()).isEqualTo(2);
    }

    @Test
    @DisplayName("TC-CHAT-47: Index rỗng trả Optional.empty để fallback MySQL")
    void emptyIndexReturnsEmptyForFallback() {
        docCount.set(0L);
        Optional<Page<Product>> res = service.search(
                ProductFilterCriteria.builder().search("rtx 4060").build(),
                ProductKeywordQuery.parse("rtx 4060", null),
                PageRequest.of(0, 12));

        assertThat(res).isEmpty();
        assertThat(searchBodies).isEmpty();
    }

    @Test
    @DisplayName("TC-CHAT-56: Lọc specs.connection_type theo từ khóa, không fuzzy khong/day, xử lý xung đột sidebar")
    void filtersByConnectionTypeWithoutFuzzyAndDetectsConflict() {
        searchResponses.add(hitsJson(0));
        service.search(
                ProductFilterCriteria.builder().search("ban phim khong day").build(),
                ProductKeywordQuery.parse("ban phim khong day", null),
                PageRequest.of(0, 12));
        JsonNode wirelessBody = searchBodies.getLast();
        assertThat(wirelessBody.toString())
                .contains("\"category_code\":[\"KEYBOARD\"]")
                .contains("\"specs.connection_type\":[\"Wireless\",\"Bluetooth / Wireless\",\"Bluetooth / Wireless / Type-C\"]")
                .doesNotContain("\"must\"")
                .doesNotContain("multi_match");

        searchResponses.add(hitsJson(0));
        service.search(
                ProductFilterCriteria.builder().search("bàn phím có dây").build(),
                ProductKeywordQuery.parse("bàn phím có dây", null),
                PageRequest.of(0, 12));
        JsonNode wiredBody = searchBodies.getLast();
        assertThat(wiredBody.toString())
                .contains("\"specs.connection_type\":[\"Wired\"]")
                .doesNotContain("\"must\"");

        searchBodies.clear();
        searchResponses.add(hitsJson(0));
        service.search(
                ProductFilterCriteria.builder().search("bàn phím không dây corsair").build(),
                ProductKeywordQuery.parse("bàn phím không dây corsair", null),
                PageRequest.of(0, 12));
        assertThat(searchBodies).hasSize(1);
        assertThat(searchBodies.getFirst().toString())
                .contains("\"brand\":[\"CORSAIR\"]")
                .contains("\"specs.connection_type\":[\"Wireless\",\"Bluetooth / Wireless\",\"Bluetooth / Wireless / Type-C\"]");

        searchBodies.clear();
        Optional<Page<Product>> conflictRes = service.search(
                ProductFilterCriteria.builder()
                        .search("bàn phím không dây")
                        .specs(Map.of("connection_type", "Wired"))
                        .build(),
                ProductKeywordQuery.parse("bàn phím không dây", null),
                PageRequest.of(0, 12));
        assertThat(conflictRes).isPresent();
        assertThat(conflictRes.get().getContent()).isEmpty();
        assertThat(searchBodies).isEmpty();

        searchResponses.add(hitsJson(0));
        service.search(
                ProductFilterCriteria.builder()
                        .search("bàn phím không dây")
                        .specs(Map.of("connection_type", "wireless"))
                        .build(),
                ProductKeywordQuery.parse("bàn phím không dây", null),
                PageRequest.of(0, 12));
        assertThat(searchBodies.getLast().toString())
                .contains("\"specs.connection_type\":[\"Wireless\"]");
    }

    private static Product product(String id, int price) {
        return Product.builder()
                .productId(id)
                .name("SP " + id)
                .brand("CORSAIR")
                .category(Category.builder().categoryCode("RAM").categoryName("RAM").build())
                .price(price)
                .stockQuantity(3)
                .isActive(true)
                .build();
    }

    private static String hitsJson(long total, String... ids) {
        StringBuilder sb = new StringBuilder("{\"hits\":{\"total\":{\"value\":").append(total).append("},\"hits\":[");
        for (int i = 0; i < ids.length; i++) {
            if (i > 0) sb.append(',');
            sb.append("{\"_id\":\"").append(ids[i]).append("\"}");
        }
        sb.append("]}}");
        return sb.toString();
    }
}
