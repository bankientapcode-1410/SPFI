package com.smartpc.modules.order.service;

import com.smartpc.common.exception.BusinessException;
import com.smartpc.common.exception.ErrorCode;
import com.smartpc.common.response.PageResponse;
import com.smartpc.modules.auth.repository.UserRepository;
import com.smartpc.modules.order.dto.request.AdminOrderFilterCriteria;
import com.smartpc.modules.order.dto.response.AdminOrderCustomerDTO;
import com.smartpc.modules.order.dto.response.AdminOrderDetailDTO;
import com.smartpc.modules.order.dto.response.AdminOrderStatsDTO;
import com.smartpc.modules.order.dto.response.AdminOrderSummaryDTO;
import com.smartpc.modules.order.entity.Order;
import com.smartpc.modules.order.mapper.OrderAdminMapper;
import com.smartpc.modules.order.model.OrderStatus;
import com.smartpc.modules.order.repository.OrderAdminSpecifications;
import com.smartpc.modules.order.repository.OrderDetailRepository;
import com.smartpc.modules.order.repository.OrderDetailRepository.OrderItemCount;
import com.smartpc.modules.order.repository.OrderRepository;
import com.smartpc.modules.order.repository.OrderRepository.OrderStatusCount;
import com.smartpc.modules.order.repository.OrderStatusHistoryRepository;
import com.smartpc.modules.payment.repository.PaymentRefundRepository;
import com.smartpc.modules.payment.repository.PaymentTransactionRepository;
import com.smartpc.modules.user.dto.UserOrderStats;
import com.smartpc.modules.user.repository.UserOrderReadRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.util.EnumMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
@Transactional(readOnly = true)
public class OrderAdminQueryService {

    private static final int MAX_PAGE_SIZE = 100;

    private final OrderRepository orderRepository;
    private final OrderDetailRepository orderDetailRepository;
    private final OrderStatusHistoryRepository historyRepository;
    private final PaymentTransactionRepository paymentTransactionRepository;
    private final PaymentRefundRepository paymentRefundRepository;
    private final UserRepository userRepository;
    private final UserOrderReadRepository userOrderReadRepository;
    private final OrderAdminMapper mapper;

    public PageResponse<AdminOrderSummaryDTO> getOrders(AdminOrderFilterCriteria criteria, int page, int size) {
        LocalDate fromDate = parseDate(criteria.getFromDate());
        LocalDate toDate = parseDate(criteria.getToDate());
        if (fromDate != null && toDate != null && fromDate.isAfter(toDate)) {
            throw new BusinessException(ErrorCode.ORDER_INVALID_FILTER);
        }
        PageRequest pageable = PageRequest.of(
                Math.max(0, page),
                Math.min(Math.max(1, size), MAX_PAGE_SIZE),
                resolveSort(criteria.getSort())
        );

        Set<String> refundAttentionIds = paymentRefundRepository.findOrderIdsNeedingAttention();
        Page<Order> orders = orderRepository.findAll(
                OrderAdminSpecifications.buildFilter(criteria, fromDate, toDate, refundAttentionIds), pageable);
        Map<String, Long> itemCounts = countItems(orders.getContent());
        return PageResponse.from(orders, order -> mapper.toSummaryDto(
                order,
                itemCounts.getOrDefault(order.getOrderId(), 0L),
                refundAttentionIds.contains(order.getOrderId())));
    }

    public AdminOrderStatsDTO getOrderStats() {
        Map<OrderStatus, Long> counts = new EnumMap<>(OrderStatus.class);
        for (OrderStatusCount row : orderRepository.countGroupByStatus()) {
            counts.put(row.getStatus(), row.getTotal());
        }
        return AdminOrderStatsDTO.builder()
                .totalOrders(counts.values().stream().mapToLong(Long::longValue).sum())
                .pendingCount(counts.getOrDefault(OrderStatus.PENDING, 0L))
                .confirmedCount(counts.getOrDefault(OrderStatus.CONFIRMED, 0L))
                .shippingCount(counts.getOrDefault(OrderStatus.SHIPPING, 0L))
                .deliveredCount(counts.getOrDefault(OrderStatus.DELIVERED, 0L))
                .cancelledCount(counts.getOrDefault(OrderStatus.CANCELLED, 0L))
                .unpaidVnpayCount(orderRepository.countPendingUnpaidVnpay())
                .compatibilityBypassedCount(orderRepository.countByCompatibilityBypassedTrue())
                .refundAttentionCount(paymentRefundRepository.findOrderIdsNeedingAttention().size())
                .build();
    }

    public AdminOrderDetailDTO getOrderDetail(String orderId) {
        Order order = orderRepository.findWithDetailsByOrderId(orderId)
                .orElseThrow(() -> new BusinessException(ErrorCode.ORDER_NOT_FOUND));
        return toDetail(order);
    }

    @Transactional
    public AdminOrderDetailDTO updateAdminNote(String orderId, String adminNote) {
        // Entity Order ghi lại mọi cột khi lưu, nên phải khóa đơn để không đè trạng thái vừa được đổi.
        Order order = orderRepository.findByIdForUpdate(orderId)
                .orElseThrow(() -> new BusinessException(ErrorCode.ORDER_NOT_FOUND));
        order.setAdminNote(adminNote == null || adminNote.isBlank() ? null : adminNote.trim());
        return toDetail(orderRepository.save(order));
    }

    private AdminOrderDetailDTO toDetail(Order order) {
        return mapper.toDetailDto(
                order,
                historyRepository.findByOrderIdOrderByCreatedAtAsc(order.getOrderId()),
                paymentTransactionRepository.findByOrder_OrderIdOrderByCreatedAtDesc(order.getOrderId()),
                paymentRefundRepository.findByOrderId(order.getOrderId()),
                paymentRefundRepository.findOrderIdsNeedingAttention().contains(order.getOrderId()),
                findCustomer(order.getUserId())
        );
    }

    private AdminOrderCustomerDTO findCustomer(String userId) {
        if (userId == null) {
            return null;
        }
        return userRepository.findById(userId)
                .map(user -> mapper.toCustomerDto(user, userOrderReadRepository
                        .countOrderStatsByUserIds(List.of(userId))
                        .getOrDefault(userId, UserOrderStats.EMPTY)))
                .orElse(null);
    }

    private Map<String, Long> countItems(List<Order> orders) {
        if (orders.isEmpty()) {
            return Map.of();
        }
        List<String> orderIds = orders.stream().map(Order::getOrderId).toList();
        return orderDetailRepository.sumQuantityByOrderIds(orderIds).stream()
                .collect(Collectors.toMap(OrderItemCount::getOrderId, OrderItemCount::getItemCount));
    }

    private static Sort resolveSort(String sort) {
        Sort primary = switch (sort == null || sort.isBlank() ? "newest" : sort.trim()) {
            case "newest" -> Sort.by(Sort.Direction.DESC, "createdAt");
            case "oldest" -> Sort.by(Sort.Direction.ASC, "createdAt");
            case "price_asc" -> Sort.by(Sort.Direction.ASC, "totalAmount");
            case "price_desc" -> Sort.by(Sort.Direction.DESC, "totalAmount");
            default -> throw new BusinessException(ErrorCode.ORDER_INVALID_FILTER);
        };
        return primary.and(Sort.by(Sort.Direction.ASC, "orderId"));
    }

    private static LocalDate parseDate(String value) {
        if (value == null || value.isBlank()) {
            return null;
        }
        try {
            return LocalDate.parse(value.trim());
        } catch (DateTimeParseException ex) {
            throw new BusinessException(ErrorCode.ORDER_INVALID_FILTER);
        }
    }
}
