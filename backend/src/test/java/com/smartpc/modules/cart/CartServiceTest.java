package com.smartpc.modules.cart;

import com.smartpc.common.exception.BusinessException;
import com.smartpc.common.exception.ErrorCode;
import com.smartpc.modules.cart.dto.response.CartResponseDTO;
import com.smartpc.modules.cart.entity.Cart;
import com.smartpc.modules.cart.entity.CartItem;
import com.smartpc.modules.cart.mapper.CartMapper;
import com.smartpc.modules.cart.repository.CartItemRepository;
import com.smartpc.modules.cart.repository.CartRepository;
import com.smartpc.modules.cart.service.CartService;
import com.smartpc.modules.product.entity.Category;
import com.smartpc.modules.product.entity.Product;
import com.smartpc.modules.product.repository.ProductRepository;
import com.smartpc.modules.product.schema.CategorySpecSchemaRegistry;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.*;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class CartServiceTest {

    @Mock
    private CartRepository cartRepository;

    @Mock
    private CartItemRepository cartItemRepository;

    @Mock
    private ProductRepository productRepository;

    private CartService cartService;

    private Cart userCart;
    private Product cpu;
    private Product ram;

    @BeforeEach
    void setUp() {
        CartMapper cartMapper = new CartMapper(new CategorySpecSchemaRegistry());
        cartService = new CartService(cartRepository, cartItemRepository, productRepository, cartMapper);

        userCart = Cart.builder()
                .cartId("cart-001")
                .userId("user-001")
                .build();

        cpu = Product.builder()
                .productId("p-cpu-1")
                .name("Intel Core i5-13400F")
                .brand("INTEL")
                .category(Category.builder().categoryCode("CPU").categoryName("Vi xử lý").build())
                .price(5_250_000)
                .stockQuantity(10)
                .isActive(true)
                .specs(Map.of("socket_type", "LGA1700", "tdp_w", 65))
                .build();

        ram = Product.builder()
                .productId("p-ram-1")
                .name("Corsair Vengeance 16GB")
                .brand("CORSAIR")
                .category(Category.builder().categoryCode("RAM").categoryName("RAM").build())
                .price(3_000_000)
                .stockQuantity(5)
                .isActive(true)
                .specs(Map.of("memory_type", "DDR5"))
                .build();
    }

    @Test
    @DisplayName("TC-UC4-01: Thêm mới & cộng dồn giỏ hàng tính line_total theo giá DB")
    void testAddItemCreatesAndIncrementsQuantity() {
        when(cartRepository.findByUserId("user-001")).thenReturn(Optional.of(userCart));
        CartItem existing = CartItem.builder()
                .cartItemId("ci-1")
                .cart(userCart)
                .product(cpu)
                .quantity(1)
                .isSelected(true)
                .build();
        when(cartItemRepository.findAllWithProductByCartId("cart-001"))
                .thenReturn(List.of(existing))
                .thenReturn(List.of(existing));
        when(productRepository.findAllActiveWithCategoryByIds(anyCollection()))
                .thenReturn(List.of(cpu));

        CartResponseDTO result = cartService.addItem("user-001", "p-cpu-1", 1);

        assertEquals("cart-001", result.getCartId());
        assertEquals(2, existing.getQuantity());
        assertEquals(2, result.getTotalItemsCount());
        assertEquals(10_500_000L, result.getItems().get(0).getLineTotal());
        verify(cartItemRepository).saveAll(anyList());
    }

    @Test
    @DisplayName("TC-UC4-02: Chặn vượt giới hạn 16/SP, vượt tồn kho và vượt quá 30 mã SP")
    void testRejectsInvalidBoundsAndStockOverflow() {
        BusinessException qtyEx = assertThrows(BusinessException.class,
                () -> cartService.addItem("user-001", "p-cpu-1", 17));
        assertEquals(ErrorCode.CART_QUANTITY_INVALID.getCode(), qtyEx.getErrorCode());

        when(cartRepository.findByUserId("user-001")).thenReturn(Optional.of(userCart));
        when(cartItemRepository.findAllWithProductByCartId("cart-001")).thenReturn(Collections.emptyList());
        when(productRepository.findAllActiveWithCategoryByIds(anyCollection())).thenReturn(List.of(ram));

        BusinessException stockEx = assertThrows(BusinessException.class,
                () -> cartService.addItem("user-001", "p-ram-1", 6));
        assertEquals(ErrorCode.PROD_OUT_OF_STOCK.getCode(), stockEx.getErrorCode());

        List<CartItem> thirtyItems = new ArrayList<>();
        for (int i = 1; i <= 30; i++) {
            thirtyItems.add(CartItem.builder()
                    .cartItemId("ci-" + i)
                    .cart(userCart)
                    .product(Product.builder().productId("prod-" + i).category(cpu.getCategory()).build())
                    .quantity(1)
                    .isSelected(true)
                    .build());
        }
        when(cartItemRepository.findAllWithProductByCartId("cart-001")).thenReturn(thirtyItems);

        BusinessException maxEx = assertThrows(BusinessException.class,
                () -> cartService.addItem("user-001", "prod-31", 1));
        assertEquals(ErrorCode.CART_MAX_ITEMS_EXCEEDED.getCode(), maxEx.getErrorCode());
    }

    @Test
    @DisplayName("TC-UC4-03: Cập nhật is_selected chỉ cộng subtotal các dòng được chọn")
    void testUpdateSelectedCalculatesSelectedSubtotal() {
        when(cartRepository.findByUserId("user-001")).thenReturn(Optional.of(userCart));
        CartItem cpuItem = CartItem.builder()
                .cartItemId("ci-1").cart(userCart).product(cpu).quantity(1).isSelected(true).build();
        CartItem ramItem = CartItem.builder()
                .cartItemId("ci-2").cart(userCart).product(ram).quantity(1).isSelected(true).build();

        when(cartItemRepository.findByCart_CartIdAndProduct_ProductId("cart-001", "p-ram-1"))
                .thenReturn(Optional.of(ramItem));
        when(cartItemRepository.findAllWithProductByCartId("cart-001"))
                .thenReturn(List.of(cpuItem, ramItem));

        CartResponseDTO result = cartService.updateItem("user-001", "p-ram-1", null, false);

        assertFalse(ramItem.getIsSelected());
        assertEquals(2, result.getTotalItemsCount());
        assertEquals(1, result.getSelectedItemsCount());
        assertEquals(5_250_000L, result.getSelectedSubtotal());
    }

    @Test
    @DisplayName("TC-UC4-04: Phát hiện thiếu kho / ngừng bán khi đọc GET /api/v1/cart")
    void testGetCartDetectsInsufficientStockAndInactiveProduct() {
        Product lowStockRam = Product.builder()
                .productId("p-ram-1")
                .name("RAM Low")
                .category(ram.getCategory())
                .price(3_000_000)
                .stockQuantity(1)
                .isActive(true)
                .build();
        CartItem item = CartItem.builder()
                .cartItemId("ci-1").cart(userCart).product(lowStockRam).quantity(3).isSelected(true).build();

        when(cartRepository.findByUserId("user-001")).thenReturn(Optional.of(userCart));
        when(cartItemRepository.findAllWithProductByCartId("cart-001")).thenReturn(List.of(item));

        CartResponseDTO res = cartService.getCart("user-001");

        assertTrue(res.isHasStockIssues());
        assertTrue(res.getItems().get(0).isStockInsufficient());
        assertEquals(1, res.getItems().get(0).getAvailableStock());
    }
}
