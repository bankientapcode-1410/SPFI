package com.smartpc.modules.order.service;

import com.smartpc.common.exception.BusinessException;
import com.smartpc.common.exception.ErrorCode;
import com.smartpc.common.response.PageResponse;
import com.smartpc.modules.cart.support.CurrentUserResolver;
import com.smartpc.modules.order.dto.response.OrderResponseDTO;
import com.smartpc.modules.order.entity.Order;
import com.smartpc.modules.order.mapper.OrderMapper;
import com.smartpc.modules.order.model.PaymentStatus;
import com.smartpc.modules.order.repository.OrderRepository;
import com.smartpc.modules.payment.entity.PaymentTransaction;
import com.smartpc.modules.payment.model.PaymentTransactionStatus;
import com.smartpc.modules.payment.repository.PaymentTransactionRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

@Service
@RequiredArgsConstructor
public class OrderQueryService {

    private final OrderRepository orderRepository;
    private final PaymentTransactionRepository transactionRepository;
    private final OrderMapper orderMapper;
    private final CurrentUserResolver currentUserResolver;

    @Transactional(readOnly = true)
    public OrderResponseDTO getOrderByIdForUser(String orderId, String currentUserId, boolean isAdmin) {
        return getOrderById(orderId, currentUserId, isAdmin, null);
    }

    @Transactional(readOnly = true)
    public OrderResponseDTO getOrderById(
            String orderId,
            String currentUserIdOrNull,
            boolean isAdmin,
            String guestToken
    ) {
        Order order = orderRepository.findWithDetailsByOrderId(orderId)
                .orElseThrow(() -> new BusinessException(ErrorCode.ORDER_NOT_FOUND));

        currentUserResolver.assertOrderAccess(
                order.getUserId(),
                order.getGuestAccessTokenHash(),
                currentUserIdOrNull,
                isAdmin,
                guestToken
        );

        String vnpTxnNo = null;
        if (transactionRepository != null && order.getPaymentStatus() == PaymentStatus.PAID) {
            vnpTxnNo = transactionRepository
                    .findFirstByOrder_OrderIdAndStatusOrderByCreatedAtDesc(orderId, PaymentTransactionStatus.SUCCESS)
                    .map(PaymentTransaction::getVnpTransactionNo)
                    .orElse(null);
        }

        return orderMapper.toOrderResponseDto(order, null, vnpTxnNo, null);
    }

    @Transactional(readOnly = true)
    public PageResponse<OrderResponseDTO> getMyOrders(String userId, int page, int size) {
        int safePage = Math.max(0, page);
        int safeSize = Math.min(50, Math.max(1, size));
        Pageable pageable = PageRequest.of(safePage, safeSize);
        Page<Order> orderPage = orderRepository.findByUserIdOrderByCreatedAtDesc(userId, pageable);

        if (orderPage.isEmpty()) {
            return PageResponse.fromPage(orderPage, Collections.emptyList());
        }

        List<String> orderIds = orderPage.getContent().stream().map(Order::getOrderId).toList();
        List<Order> loadedWithDetails = orderRepository.findAllWithDetailsByOrderIdIn(orderIds);
        Map<String, Order> byId = new LinkedHashMap<>();
        if (loadedWithDetails != null) {
            for (Order o : loadedWithDetails) {
                byId.put(o.getOrderId(), o);
            }
        }

        List<OrderResponseDTO> content = orderPage.getContent().stream()
                .map(o -> orderMapper.toOrderResponseDto(byId.getOrDefault(o.getOrderId(), o)))
                .toList();

        return PageResponse.fromPage(orderPage, content);
    }
}
