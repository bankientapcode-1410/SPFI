package com.smartpc.modules.cart;

import com.smartpc.modules.cart.dto.request.CartEvaluateRequest.CartItemInput;
import com.smartpc.modules.cart.dto.response.CartEvaluationResponseDTO;
import com.smartpc.modules.cart.entity.Cart;
import com.smartpc.modules.cart.entity.CartItem;
import com.smartpc.modules.cart.repository.CartItemRepository;
import com.smartpc.modules.cart.repository.CartRepository;
import com.smartpc.modules.cart.service.CartCompatibilityService;
import com.smartpc.modules.product.entity.Category;
import com.smartpc.modules.product.entity.Product;
import com.smartpc.modules.product.repository.ProductRepository;
import com.smartpc.modules.ruleengine.calculator.AggregateCalculator;
import com.smartpc.modules.ruleengine.entity.CompatRule;
import com.smartpc.modules.ruleengine.evaluator.RuleEvaluator;
import com.smartpc.modules.ruleengine.model.PreIndexedRuleCache;
import com.smartpc.modules.ruleengine.model.RuleOperator;
import com.smartpc.modules.ruleengine.model.RuleSeverity;
import com.smartpc.modules.ruleengine.service.CompatibilityService;
import com.smartpc.modules.ruleengine.service.RuleCacheManager;
import com.smartpc.modules.ruleengine.strategy.EqualsOperatorStrategy;
import com.smartpc.modules.ruleengine.strategy.InOperatorStrategy;
import com.smartpc.modules.ruleengine.strategy.LteOperatorStrategy;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.*;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.anyCollection;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class CartCompatibilityServiceTest {

    @Mock
    private CartRepository cartRepository;

    @Mock
    private CartItemRepository cartItemRepository;

    @Mock
    private ProductRepository productRepository;

    @Mock
    private RuleCacheManager ruleCacheManager;

    private CartCompatibilityService service;
    private CompatRule socketRule;

    @BeforeEach
    void setUp() {
        AggregateCalculator aggregateCalculator = new AggregateCalculator();
        EqualsOperatorStrategy eq = new EqualsOperatorStrategy();
        InOperatorStrategy in = new InOperatorStrategy(eq);
        RuleEvaluator evaluator = new RuleEvaluator(List.of(eq, in, new LteOperatorStrategy()));
        CompatibilityService compatibilityService = new CompatibilityService(
                productRepository, ruleCacheManager, aggregateCalculator, evaluator
        );
        service = new CartCompatibilityService(
                cartRepository, cartItemRepository, productRepository, compatibilityService, aggregateCalculator
        );

        socketRule = CompatRule.builder()
                .ruleId("r-socket-01")
                .ruleName("CPU-Motherboard Socket Match")
                .sourceCategory("CPU")
                .targetCategory("MOTHERBOARD")
                .sourceSpecKey("socket_type")
                .targetSpecKey("supported_sockets")
                .operator(RuleOperator.IN)
                .severity(RuleSeverity.ERROR)
                .errorMessageTemplate("CPU socket {source_value} không tương thích với Mainboard (hỗ trợ: {target_value})")
                .isActive(true)
                .priority(1)
                .build();
    }

    @Test
    @DisplayName("TC-UC4-07 & TC-UC4-08: Chỉ kiểm tra món được chọn & trả violating_product_ids khi có xung đột")
    void testEvaluatesSelectedOnlyAndDetectsViolatingProducts() {
        Product cpu = Product.builder()
                .productId("p-cpu-1")
                .name("Intel Core i5-13400F")
                .category(Category.builder().categoryCode("CPU").categoryName("CPU").build())
                .isActive(true)
                .specs(Map.of("socket_type", "LGA1700", "tdp_w", 65))
                .build();
        Product mbAm5 = Product.builder()
                .productId("p-mb-am5")
                .name("ASUS ROG X670E")
                .category(Category.builder().categoryCode("MOTHERBOARD").categoryName("Mainboard").build())
                .isActive(true)
                .specs(Map.of("supported_sockets", List.of("AM5")))
                .build();

        Cart cart = Cart.builder().cartId("c-1").userId("u-1").build();
        when(cartRepository.findByUserId("u-1")).thenReturn(Optional.of(cart));
        when(cartItemRepository.findSelectedWithProductByCartId("c-1")).thenReturn(List.of(
                CartItem.builder().cart(cart).product(cpu).quantity(1).isSelected(true).build(),
                CartItem.builder().cart(cart).product(mbAm5).quantity(1).isSelected(true).build()
        ));
        when(productRepository.findAllActiveWithCategoryByIds(anyCollection()))
                .thenReturn(List.of(cpu, mbAm5));
        when(ruleCacheManager.getPreIndexedRules()).thenReturn(new PreIndexedRuleCache(
                Map.of("CPU:MOTHERBOARD", List.of(socketRule)),
                List.of(socketRule)
        ));

        CartEvaluationResponseDTO conflictRes = service.evaluateSelectedCartItems("u-1", null);

        assertFalse(conflictRes.getCompatibility().isCompatible());
        assertTrue(conflictRes.isRequiresBypassOnCheckout());
        assertEquals(Set.of("p-cpu-1", "p-mb-am5"), new HashSet<>(conflictRes.getViolatingProductIds()));
        assertTrue(conflictRes.getBuilderFixUrl().contains("p-cpu-1:1"));
    }

    @Test
    @DisplayName("TC-UC4-09: Tính Power Budget Telemetry không cộng TDP của CPU_COOLER")
    void testCalculatesPowerTelemetryExcludingCoolerTdp() {
        Product cpu = Product.builder()
                .productId("p-cpu")
                .name("CPU 65W")
                .category(Category.builder().categoryCode("CPU").categoryName("CPU").build())
                .isActive(true)
                .specs(Map.of("tdp_w", 65))
                .build();
        Product gpu = Product.builder()
                .productId("p-gpu")
                .name("GPU 115W")
                .category(Category.builder().categoryCode("GPU").categoryName("GPU").build())
                .isActive(true)
                .specs(Map.of("tdp_w", 115, "recommended_psu_w", 500))
                .build();
        Product cooler = Product.builder()
                .productId("p-cooler")
                .name("Cooler 180W")
                .category(Category.builder().categoryCode("CPU_COOLER").categoryName("Cooler").build())
                .isActive(true)
                .specs(Map.of("tdp_w", 180))
                .build();
        Product psu = Product.builder()
                .productId("p-psu")
                .name("PSU 650W")
                .category(Category.builder().categoryCode("PSU").categoryName("PSU").build())
                .isActive(true)
                .specs(Map.of("rated_wattage_w", 650))
                .build();

        when(productRepository.findAllActiveWithCategoryByIds(anyCollection()))
                .thenReturn(List.of(cpu, gpu, cooler, psu));
        when(ruleCacheManager.getPreIndexedRules())
                .thenReturn(new PreIndexedRuleCache(Collections.emptyMap(), Collections.emptyList()));

        CartEvaluationResponseDTO res = service.evaluateProductQuantities(Map.of(
                "p-cpu", 1, "p-gpu", 1, "p-cooler", 1, "p-psu", 1
        ));

        // Base system overhead 50W + 65W + 115W = 230W (does not add 180W cooler)
        assertEquals(230.0, res.getPowerTelemetry().getEstimatedTdpW());
        assertTrue(res.getPowerTelemetry().getRecommendedPsuW() >= 450);
        assertEquals(650, res.getPowerTelemetry().getSelectedPsuWattageW());
        assertEquals("SAFE", res.getPowerTelemetry().getPowerStatus());
    }

    @Test
    @DisplayName("TC-UC9-03: Guest (userId=null) evaluate stateless theo items trả xung đột & power telemetry")
    void testStatelessGuestEvaluateItems() {
        Product cpu = Product.builder()
                .productId("p-cpu-1")
                .name("Intel Core i5-13400F")
                .category(Category.builder().categoryCode("CPU").categoryName("CPU").build())
                .isActive(true)
                .specs(Map.of("socket_type", "LGA1700", "tdp_w", 65))
                .build();
        Product mbAm5 = Product.builder()
                .productId("p-mb-am5")
                .name("ASUS ROG X670E")
                .category(Category.builder().categoryCode("MOTHERBOARD").categoryName("Mainboard").build())
                .isActive(true)
                .specs(Map.of("supported_sockets", List.of("AM5")))
                .build();

        when(productRepository.findAllActiveWithCategoryByIds(anyCollection()))
                .thenReturn(List.of(cpu, mbAm5));
        when(ruleCacheManager.getPreIndexedRules()).thenReturn(new PreIndexedRuleCache(
                Map.of("CPU:MOTHERBOARD", List.of(socketRule)),
                List.of(socketRule)
        ));

        CartEvaluationResponseDTO res = service.evaluateSelectedCartItems(
                null,
                List.of(new CartItemInput("p-cpu-1", 1), new CartItemInput("p-mb-am5", 1)),
                null
        );
        assertFalse(res.getCompatibility().isCompatible());
        assertTrue(res.isHasHardwareItems());
        assertTrue(res.getPowerTelemetry().getEstimatedTdpW() > 0);
    }
}
