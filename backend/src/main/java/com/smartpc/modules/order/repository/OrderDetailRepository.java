package com.smartpc.modules.order.repository;

import com.smartpc.modules.order.entity.OrderDetail;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.Collection;
import java.util.List;

@Repository
public interface OrderDetailRepository extends JpaRepository<OrderDetail, String> {

    interface OrderItemCount {
        String getOrderId();

        long getItemCount();
    }

    @Query("SELECT d.order.orderId AS orderId, SUM(d.quantity) AS itemCount FROM OrderDetail d " +
           "WHERE d.order.orderId IN :orderIds GROUP BY d.order.orderId")
    List<OrderItemCount> sumQuantityByOrderIds(@Param("orderIds") Collection<String> orderIds);
}
