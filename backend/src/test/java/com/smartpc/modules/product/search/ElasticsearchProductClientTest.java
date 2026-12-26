package com.smartpc.modules.product.search;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.smartpc.modules.product.entity.Category;
import com.smartpc.modules.product.entity.Product;
import com.smartpc.modules.product.schema.CategorySpecSchemaRegistry;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;

import static org.assertj.core.api.Assertions.assertThat;

class ElasticsearchProductClientTest {

    private HttpServer server;
    private String baseUrl;
    private List<String> requests;
    private AtomicReference<String> lastPutBody;
    private AtomicInteger headStatus;
    private AtomicInteger putStatus;

    @BeforeEach
    void setUp() throws Exception {
        requests = Collections.synchronizedList(new ArrayList<>());
        lastPutBody = new AtomicReference<>();
        headStatus = new AtomicInteger(404);
        putStatus = new AtomicInteger(200);

        server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/", exchange -> {
            String method = exchange.getRequestMethod();
            String path = exchange.getRequestURI().getPath();
            requests.add(method + " " + path);
            String reqBody = new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8);
            if ("PUT".equals(method)) {
                lastPutBody.set(reqBody);
            }
            int code;
            String resp = "{}";
            if ("HEAD".equals(method)) {
                code = headStatus.get();
                headStatus.set(200);
                exchange.sendResponseHeaders(code, -1);
                exchange.close();
                return;
            } else if ("GET".equals(method) && path.endsWith("/_count")) {
                code = 200;
                resp = "{\"count\":12}";
            } else if ("PUT".equals(method)) {
                code = putStatus.get();
            } else {
                code = 200;
            }
            byte[] bytes = resp.getBytes(StandardCharsets.UTF_8);
            exchange.sendResponseHeaders(code, bytes.length);
            exchange.getResponseBody().write(bytes);
            exchange.close();
        });
        server.start();
        baseUrl = "http://127.0.0.1:" + server.getAddress().getPort();
    }

    @AfterEach
    void tearDown() {
        server.stop(0);
    }

    @Test
    @DisplayName("TC-PROD-51: Tự tạo index với vn_analyzer & dense_vector(768), upsert/delete và circuit-breaker 30s")
    void ensuresIndexUpsertsDeletesAndOpensCircuitBreaker() {
        ElasticsearchProductClient client = new ElasticsearchProductClient(
                new ObjectMapper(), new CategorySpecSchemaRegistry(),
                true, baseUrl, "smartpc_products", 2000, 30, 768);

        Product product = Product.builder()
                .productId("p-1")
                .name("Intel Core i5-12400F")
                .brand("INTEL")
                .category(Category.builder().categoryCode("CPU").categoryName("Bộ vi xử lý").build())
                .specs(Map.of("socket_type", "LGA1700"))
                .price(3190000)
                .stockQuantity(5)
                .isActive(true)
                .build();

        assertThat(client.upsertProduct(product, List.of())).isTrue();
        assertThat(requests).contains("HEAD /smartpc_products", "PUT /smartpc_products", "PUT /smartpc_products/_doc/p-1");
        assertThat(lastPutBody.get()).contains("\"product_id\":\"p-1\"").contains("\"category_code\":\"CPU\"")
                .contains("\"in_stock\":true").contains("\"specs_text\":");

        assertThat(client.countDocuments()).hasValue(12L);
        assertThat(client.deleteProduct("p-1")).isTrue();
        assertThat(requests).contains("DELETE /smartpc_products/_doc/p-1");

        // Trigger HTTP 500 -> circuit breaker opens
        putStatus.set(500);
        int countBefore = requests.size();
        assertThat(client.upsertProduct(product, null)).isFalse();
        assertThat(client.isAvailable()).isFalse();
        assertThat(client.upsertProduct(product, null)).isFalse();
        assertThat(requests.size()).isEqualTo(countBefore + 1);
    }
}
