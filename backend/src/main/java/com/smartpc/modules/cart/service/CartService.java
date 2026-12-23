package com.smartpc.modules.cart.service;

import com.smartpc.common.exception.BusinessException;
import com.smartpc.common.exception.ErrorCode;
import com.smartpc.common.response.FieldErrorDTO;
import com.smartpc.modules.cart.dto.response.CartResponseDTO;
import com.smartpc.modules.cart.entity.Cart;
import com.smartpc.modules.cart.entity.CartItem;
import com.smartpc.modules.cart.mapper.CartMapper;
import com.smartpc.modules.cart.repository.CartItemRepository;
import com.smartpc.modules.cart.repository.CartRepository;
import com.smartpc.modules.product.entity.Product;
import com.smartpc.modules.product.repository.ProductRepository;
import com.smartpc.modules.ruleengine.service.CompatibilityService;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.*;

@Service
@RequiredArgsConstructor
public class CartService {

    public static final int MAX_DISTINCT_PRODUCTS = CompatibilityService.MAX_DISTINCT_PRODUCTS;
    public static final int MAX_QUANTITY_PER_PRODUCT = CompatibilityService.MAX_QUANTITY_PER_PRODUCT;

    private final CartRepository cartRepository;
    private final CartItemRepository cartItemRepository;
    private final ProductRepository productRepository;
    private final CartMapper cartMapper;

    @Transactional
    public CartResponseDTO getCart(String userId) {
        Cart cart = getOrCreateCart(userId);
        List<CartItem> items = cartItemRepository.findAllWithProductByCartId(cart.getCartId());
        return cartMapper.toCartResponseDto(cart, items);
    }

    @Transactional
    public CartResponseDTO addItem(String userId, String productId, int quantity) {
        if (productId == null || productId.isBlank()) {
            throw new BusinessException(ErrorCode.BAD_REQUEST, "Mã sản phẩm không được để trống");
        }
        validateQuantityBounds(quantity);
        Map<String, Integer> map = new LinkedHashMap<>();
        map.put(productId.trim(), quantity);
        return mergeItems(userId, map);
    }

    @Transactional(rollbackFor = Exception.class)
    public CartResponseDTO mergeItems(String userId, Map<String, Integer> productQuantities) {
        if (productQuantities == null || productQuantities.isEmpty()) {
            throw new BusinessException(ErrorCode.CART_EMPTY);
        }

        Map<String, Integer> normalized = new LinkedHashMap<>();
        for (Map.Entry<String, Integer> entry : productQuantities.entrySet()) {
            if (entry.getKey() == null || entry.getKey().isBlank()) {
                continue;
            }
            int qty = entry.getValue() != null ? entry.getValue() : 1;
            validateQuantityBounds(qty);
            String pid = entry.getKey().trim();
            int combined = normalized.getOrDefault(pid, 0) + qty;
            validateQuantityBounds(combined);
            normalized.put(pid, combined);
        }

        if (normalized.isEmpty()) {
            throw new BusinessException(ErrorCode.CART_EMPTY);
        }

        Cart cart = getOrCreateCart(userId);
        List<CartItem> existingItems = cartItemRepository.findAllWithProductByCartId(cart.getCartId());
        Map<String, CartItem> existingByProductId = new LinkedHashMap<>();
        for (CartItem item : existingItems) {
            if (item != null && item.getProduct() != null && item.getProduct().getProductId() != null) {
                existingByProductId.put(item.getProduct().getProductId(), item);
            }
        }

        Set<String> projectedDistinct = new LinkedHashSet<>(existingByProductId.keySet());
        projectedDistinct.addAll(normalized.keySet());
        if (projectedDistinct.size() > MAX_DISTINCT_PRODUCTS) {
            throw new BusinessException(ErrorCode.CART_MAX_ITEMS_EXCEEDED);
        }

        List<Product> activeProducts = productRepository.findAllActiveWithCategoryByIds(normalized.keySet());
        Map<String, Product> productMap = new LinkedHashMap<>();
        if (activeProducts != null) {
            for (Product product : activeProducts) {
                if (product != null && product.getProductId() != null) {
                    productMap.put(product.getProductId(), product);
                }
            }
        }

        List<FieldErrorDTO> stockErrors = new ArrayList<>();
        List<CartItem> itemsToSave = new ArrayList<>();

        for (Map.Entry<String, Integer> entry : normalized.entrySet()) {
            String pid = entry.getKey();
            int addQty = entry.getValue();
            Product product = productMap.get(pid);
            if (product == null) {
                throw new BusinessException(ErrorCode.PROD_NOT_FOUND);
            }

            CartItem existing = existingByProductId.get(pid);
            int targetQty = (existing != null ? existing.getQuantity() : 0) + addQty;
            validateQuantityBounds(targetQty);

            int availableStock = product.getStockQuantity() != null ? Math.max(0, product.getStockQuantity()) : 0;
            if (targetQty > availableStock) {
                stockErrors.add(FieldErrorDTO.builder()
                        .field(pid)
                        .message("Sản phẩm " + product.getName() + " chỉ còn " + availableStock
                                + " trong kho (yêu cầu " + targetQty + ")")
                        .build());
                continue;
            }

            if (existing != null) {
                existing.setQuantity(targetQty);
                existing.setIsSelected(true);
                itemsToSave.add(existing);
            } else {
                CartItem created = CartItem.builder()
                        .cart(cart)
                        .product(product)
                        .quantity(targetQty)
                        .isSelected(true)
                        .build();
                itemsToSave.add(created);
            }
        }

        if (!stockErrors.isEmpty()) {
            throw new BusinessException(
                    ErrorCode.PROD_OUT_OF_STOCK,
                    ErrorCode.PROD_OUT_OF_STOCK.getDefaultMessage(),
                    stockErrors
            );
        }

        cartItemRepository.saveAll(itemsToSave);
        List<CartItem> refreshed = cartItemRepository.findAllWithProductByCartId(cart.getCartId());
        return cartMapper.toCartResponseDto(cart, refreshed);
    }

    @Transactional
    public CartResponseDTO updateItem(String userId, String productId, Integer quantity, Boolean isSelected) {
        if (productId == null || productId.isBlank()) {
            throw new BusinessException(ErrorCode.CART_ITEM_NOT_FOUND);
        }
        Cart cart = getOrCreateCart(userId);
        CartItem item = cartItemRepository.findByCart_CartIdAndProduct_ProductId(cart.getCartId(), productId.trim())
                .orElseThrow(() -> new BusinessException(ErrorCode.CART_ITEM_NOT_FOUND));

        if (quantity != null) {
            validateQuantityBounds(quantity);
            Product product = item.getProduct();
            boolean isActive = product != null && Boolean.TRUE.equals(product.getIsActive()) && product.getDeletedAt() == null;
            if (!isActive) {
                throw new BusinessException(ErrorCode.PROD_NOT_FOUND);
            }
            int availableStock = product.getStockQuantity() != null ? Math.max(0, product.getStockQuantity()) : 0;
            if (quantity > availableStock) {
                throw new BusinessException(
                        ErrorCode.PROD_OUT_OF_STOCK,
                        "Sản phẩm " + product.getName() + " chỉ còn " + availableStock + " trong kho",
                        List.of(FieldErrorDTO.builder()
                                .field(product.getProductId())
                                .message("Sản phẩm " + product.getName() + " chỉ còn " + availableStock + " trong kho")
                                .build())
                );
            }
            item.setQuantity(quantity);
        }

        if (isSelected != null) {
            item.setIsSelected(isSelected);
        }

        cartItemRepository.save(item);
        List<CartItem> refreshed = cartItemRepository.findAllWithProductByCartId(cart.getCartId());
        return cartMapper.toCartResponseDto(cart, refreshed);
    }

    @Transactional
    public CartResponseDTO selectAll(String userId, boolean selected) {
        Cart cart = getOrCreateCart(userId);
        cartItemRepository.updateSelectAllByCartId(cart.getCartId(), selected);
        List<CartItem> refreshed = cartItemRepository.findAllWithProductByCartId(cart.getCartId());
        return cartMapper.toCartResponseDto(cart, refreshed);
    }

    @Transactional
    public CartResponseDTO removeItem(String userId, String productId) {
        if (productId == null || productId.isBlank()) {
            throw new BusinessException(ErrorCode.CART_ITEM_NOT_FOUND);
        }
        Cart cart = getOrCreateCart(userId);
        int deleted = cartItemRepository.deleteByCartIdAndProductId(cart.getCartId(), productId.trim());
        if (deleted == 0) {
            throw new BusinessException(ErrorCode.CART_ITEM_NOT_FOUND);
        }
        List<CartItem> refreshed = cartItemRepository.findAllWithProductByCartId(cart.getCartId());
        return cartMapper.toCartResponseDto(cart, refreshed);
    }

    @Transactional
    public CartResponseDTO removeSelectedItems(String userId) {
        Cart cart = getOrCreateCart(userId);
        cartItemRepository.deleteByCartIdAndIsSelectedTrue(cart.getCartId());
        List<CartItem> refreshed = cartItemRepository.findAllWithProductByCartId(cart.getCartId());
        return cartMapper.toCartResponseDto(cart, refreshed);
    }

    @Transactional
    public Cart getOrCreateCart(String userId) {
        return cartRepository.findByUserId(userId)
                .orElseGet(() -> cartRepository.save(Cart.builder().userId(userId).build()));
    }

    private void validateQuantityBounds(int qty) {
        if (qty < 1 || qty > MAX_QUANTITY_PER_PRODUCT) {
            throw new BusinessException(ErrorCode.CART_QUANTITY_INVALID);
        }
    }
}
