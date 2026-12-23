package com.smartpc.modules.cart.mapper;

import com.smartpc.modules.cart.dto.response.CartItemDTO;
import com.smartpc.modules.cart.dto.response.CartResponseDTO;
import com.smartpc.modules.cart.entity.Cart;
import com.smartpc.modules.cart.entity.CartItem;
import com.smartpc.modules.product.entity.Category;
import com.smartpc.modules.product.entity.Product;
import com.smartpc.modules.product.schema.CategorySpecSchemaRegistry;
import com.smartpc.modules.product.schema.FieldDefinition;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.util.*;

@Component
@RequiredArgsConstructor
public class CartMapper {

    private final CategorySpecSchemaRegistry schemaRegistry;

    public CartResponseDTO toCartResponseDto(Cart cart, List<CartItem> items) {
        List<CartItem> safeItems = items != null ? items : Collections.emptyList();
        List<CartItemDTO> itemDtos = new ArrayList<>(safeItems.size());

        int totalItemsCount = 0;
        int selectedItemsCount = 0;
        long selectedSubtotal = 0L;
        boolean hasStockIssues = false;

        for (CartItem item : safeItems) {
            if (item == null || item.getProduct() == null) {
                continue;
            }
            CartItemDTO dto = toCartItemDto(item);
            itemDtos.add(dto);

            totalItemsCount += dto.getQuantity();
            if (dto.isSelected() && dto.isAvailable()) {
                selectedItemsCount += dto.getQuantity();
                selectedSubtotal += dto.getLineTotal();
            }
            if (dto.isSelected() && (!dto.isAvailable() || dto.isStockInsufficient())) {
                hasStockIssues = true;
            }
        }

        return CartResponseDTO.builder()
                .cartId(cart != null ? cart.getCartId() : null)
                .totalItemsCount(totalItemsCount)
                .selectedItemsCount(selectedItemsCount)
                .selectedSubtotal(selectedSubtotal)
                .hasStockIssues(hasStockIssues)
                .items(itemDtos)
                .build();
    }

    public CartItemDTO toCartItemDto(CartItem item) {
        Product product = item.getProduct();
        Category category = product.getCategory();
        String categoryCode = category != null && category.getCategoryCode() != null
                ? category.getCategoryCode().trim().toUpperCase()
                : "UNKNOWN";
        String categoryName = category != null && category.getCategoryName() != null
                ? category.getCategoryName()
                : categoryCode;

        int qty = item.getQuantity() != null ? Math.max(1, item.getQuantity()) : 1;
        long unitPrice = product.getPrice() != null ? Math.max(0L, product.getPrice().longValue()) : 0L;
        long lineTotal = unitPrice * qty;
        int availableStock = product.getStockQuantity() != null ? Math.max(0, product.getStockQuantity()) : 0;

        boolean isActive = Boolean.TRUE.equals(product.getIsActive()) && product.getDeletedAt() == null;
        boolean stockInsufficient = !isActive || qty > availableStock;
        String unavailableReason = !isActive ? "Sản phẩm đã ngừng kinh doanh" : null;

        return CartItemDTO.builder()
                .cartItemId(item.getCartItemId())
                .productId(product.getProductId())
                .name(product.getName())
                .brand(product.getBrand())
                .categoryCode(categoryCode)
                .categoryName(categoryName)
                .imageUrl(product.getImageUrl() != null ? product.getImageUrl() : "")
                .unitPrice(unitPrice)
                .quantity(qty)
                .lineTotal(lineTotal)
                .availableStock(availableStock)
                .isSelected(Boolean.TRUE.equals(item.getIsSelected()))
                .isAvailable(isActive)
                .stockInsufficient(stockInsufficient)
                .unavailableReason(unavailableReason)
                .keySpecs(extractKeySpecs(categoryCode, product.getSpecs()))
                .build();
    }

    private Map<String, Object> extractKeySpecs(String categoryCode, Map<String, Object> specs) {
        if (specs == null || specs.isEmpty()) {
            return Collections.emptyMap();
        }
        Map<String, Object> keySpecs = new LinkedHashMap<>();
        if (schemaRegistry != null && categoryCode != null) {
            Set<String> filterableKeys = schemaRegistry.getFilterableKeys(categoryCode);
            for (String key : filterableKeys) {
                if (specs.containsKey(key) && keySpecs.size() < 4) {
                    keySpecs.put(key, specs.get(key));
                }
            }
            if (keySpecs.size() < 4) {
                for (FieldDefinition def : schemaRegistry.getSchema(categoryCode)) {
                    String key = def.getKey();
                    if (!keySpecs.containsKey(key) && specs.containsKey(key)) {
                        keySpecs.put(key, specs.get(key));
                        if (keySpecs.size() >= 4) {
                            break;
                        }
                    }
                }
            }
        }
        if (keySpecs.isEmpty()) {
            for (Map.Entry<String, Object> entry : specs.entrySet()) {
                keySpecs.put(entry.getKey(), entry.getValue());
                if (keySpecs.size() >= 4) {
                    break;
                }
            }
        }
        return keySpecs;
    }
}
