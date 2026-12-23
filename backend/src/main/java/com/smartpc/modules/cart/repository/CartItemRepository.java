package com.smartpc.modules.cart.repository;

import com.smartpc.modules.cart.entity.CartItem;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

@Repository
public interface CartItemRepository extends JpaRepository<CartItem, String> {

    @Query("SELECT ci FROM CartItem ci JOIN FETCH ci.product p JOIN FETCH p.category WHERE ci.cart.cartId = :cartId ORDER BY ci.createdAt ASC")
    List<CartItem> findAllWithProductByCartId(@Param("cartId") String cartId);

    @Query("SELECT ci FROM CartItem ci JOIN FETCH ci.product p JOIN FETCH p.category WHERE ci.cart.cartId = :cartId AND ci.isSelected = true ORDER BY ci.createdAt ASC")
    List<CartItem> findSelectedWithProductByCartId(@Param("cartId") String cartId);

    Optional<CartItem> findByCart_CartIdAndProduct_ProductId(String cartId, String productId);

    @Modifying(clearAutomatically = true)
    @Query("DELETE FROM CartItem ci WHERE ci.cart.cartId = :cartId AND ci.product.productId = :productId")
    int deleteByCartIdAndProductId(@Param("cartId") String cartId, @Param("productId") String productId);

    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query("DELETE FROM CartItem ci WHERE ci.cart.cartId = :cartId AND ci.isSelected = true")
    int deleteByCartIdAndIsSelectedTrue(@Param("cartId") String cartId);

    @Modifying(clearAutomatically = true)
    @Query("UPDATE CartItem ci SET ci.isSelected = :selected, ci.updatedAt = CURRENT_TIMESTAMP WHERE ci.cart.cartId = :cartId")
    int updateSelectAllByCartId(@Param("cartId") String cartId, @Param("selected") boolean selected);
}
