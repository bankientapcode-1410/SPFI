package com.smartpc.modules.order;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.json.JsonMapper;
import com.fasterxml.jackson.datatype.jsr310.JavaTimeModule;
import com.smartpc.common.exception.BusinessException;
import com.smartpc.common.exception.ErrorCode;
import com.smartpc.common.response.PageResponse;
import com.smartpc.modules.auth.entity.User;
import com.smartpc.modules.auth.repository.UserRepository;
import com.smartpc.modules.order.dto.request.AdminOrderFilterCriteria;
import com.smartpc.modules.order.dto.response.AdminOrderDetailDTO;
import com.smartpc.modules.order.dto.response.AdminOrderStatsDTO;
import com.smartpc.modules.order.dto.response.AdminOrderSummaryDTO;
import com.smartpc.modules.order.entity.Order;
import com.smartpc.modules.order.entity.OrderDetail;
import com.smartpc.modules.order.entity.OrderStatusHistory;
import com.smartpc.modules.order.mapper.OrderAdminMapper;
import com.smartpc.modules.order.mapper.OrderMapper;
import com.smartpc.modules.order.model.OrderActorType;
import com.smartpc.modules.order.model.OrderStatus;
import com.smartpc.modules.order.model.PaymentStatus;
import com.smartpc.modules.order.repository.OrderAdminSpecifications;
import com.smartpc.modules.order.repository.OrderDetailRepository;
import com.smartpc.modules.order.repository.OrderDetailRepository.OrderItemCount;
import com.smartpc.modules.order.repository.OrderRepository;
import com.smartpc.modules.order.repository.OrderRepository.OrderStatusCount;
import com.smartpc.modules.order.repository.OrderStatusHistoryRepository;
import com.smartpc.modules.order.service.OrderAdminQueryService;
import com.smartpc.modules.payment.entity.PaymentRefund;
import com.smartpc.modules.payment.entity.PaymentTransaction;
import com.smartpc.modules.payment.model.PaymentTransactionStatus;
import com.smartpc.modules.payment.model.RefundStatus;
import com.smartpc.modules.payment.repository.PaymentRefundRepository;
import com.smartpc.modules.payment.repository.PaymentTransactionRepository;
import com.smartpc.modules.user.dto.UserOrderStats;
import com.smartpc.modules.user.repository.UserOrderReadRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;

import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class OrderAdminQueryServiceTest {

    @Mock
    private OrderRepository orderRepository;
    @Mock
    private OrderDetailRepository orderDetailRepository;
    @Mock
    private OrderStatusHistoryRepository historyRepository;
    @Mock
    private PaymentTransactionRepository paymentTransactionRepository;
    @Mock
    private PaymentRefundRepository paymentRefundRepository;
    @Mock
    private UserRepository userRepository;
    @Mock
    private UserOrderReadRepository userOrderReadRepository;

    private OrderAdminQueryService service;

    @BeforeEach
    void setUp() {
        service = new OrderAdminQueryService(orderRepository, orderDetailRepository, historyRepository,
                paymentTransactionRepository, paymentRefundRepository, userRepository, userOrderReadRepository,
                new OrderAdminMapper(new OrderMapper()));
    }

    @Test
    @DisplayName("TC-UC7-01: Lọc, sắp xếp theo giá và đếm sản phẩm bằng đúng 1 truy vấn cho cả trang")
    void listsOrdersWithBatchedItemCount() {
        Order first = order("o-1").build();
        Order second = order("o-2").userId(null).build();
        when(orderRepository.findAll(any(Specification.class), any(Pageable.class)))
                .thenAnswer(inv -> new PageImpl<>(List.of(first, second), inv.getArgument(1), 2));
        when(orderDetailRepository.sumQuantityByOrderIds(List.of("o-1", "o-2")))
                .thenReturn(List.of(itemCount("o-1", 5)));
        when(paymentRefundRepository.findOrderIdsNeedingAttention()).thenReturn(Set.of("o-2", "o-khac"));

        PageResponse<AdminOrderSummaryDTO> page = service.getOrders(AdminOrderFilterCriteria.builder()
                .search("SPC2026").status(OrderStatus.PENDING).paymentStatus(PaymentStatus.PAID)
                .fromDate("2026-12-01").toDate("2026-12-31").sort("price_desc").build(), -1, 500);

        assertEquals(List.of(5L, 0L), page.getContent().stream().map(AdminOrderSummaryDTO::getItemCount).toList());
        assertFalse(page.getContent().get(0).isGuestOrder());
        assertTrue(page.getContent().get(1).isGuestOrder());
        assertEquals(List.of(false, true), page.getContent().stream().map(AdminOrderSummaryDTO::isRefundAttention).toList());
        verify(orderDetailRepository, times(1)).sumQuantityByOrderIds(any());

        ArgumentCaptor<Pageable> pageable = ArgumentCaptor.forClass(Pageable.class);
        verify(orderRepository).findAll(any(Specification.class), pageable.capture());
        assertEquals(0, pageable.getValue().getPageNumber());
        assertEquals(100, pageable.getValue().getPageSize());
        assertEquals(Sort.by(Sort.Order.desc("totalAmount"), Sort.Order.asc("orderId")), pageable.getValue().getSort());
    }

    @ParameterizedTest
    @CsvSource({"newest,createdAt,DESC", "oldest,createdAt,ASC", "price_asc,totalAmount,ASC", "'',createdAt,DESC", ",createdAt,DESC"})
    @DisplayName("TC-UC7-01b: Bộ sắp xếp đúng 4 giá trị, mặc định mới nhất")
    void mapsSort(String sort, String property, Sort.Direction direction) {
        when(orderRepository.findAll(any(Specification.class), any(Pageable.class))).thenReturn(new PageImpl<>(List.of()));

        service.getOrders(AdminOrderFilterCriteria.builder().sort(sort).build(), 0, 20);

        ArgumentCaptor<Pageable> pageable = ArgumentCaptor.forClass(Pageable.class);
        verify(orderRepository).findAll(any(Specification.class), pageable.capture());
        assertEquals(Sort.by(direction, property).and(Sort.by("orderId")), pageable.getValue().getSort());
    }

    @ParameterizedTest
    @CsvSource({"hack_sql,,", "newest,2026-12-25,2026-12-20", "newest,25/12/2026,", "newest,,2026-13-01"})
    @DisplayName("TC-UC7-02: Tham số sắp xếp hoặc khoảng ngày xấu trả ORDER_INVALID_FILTER")
    void rejectsBadFilter(String sort, String from, String to) {
        BusinessException ex = assertThrows(BusinessException.class, () -> service.getOrders(
                AdminOrderFilterCriteria.builder().sort(sort).fromDate(from).toDate(to).build(), 0, 20));

        assertEquals(ErrorCode.ORDER_INVALID_FILTER.getCode(), ex.getErrorCode());
        verifyNoInteractions(orderRepository);
    }

    @Test
    @DisplayName("TC-UC7-51: Số điện thoại đầy đủ so theo 9 số cuối, từ khóa khác giữ nguyên")
    void normalizesPhoneKeyword() {
        for (String phone : List.of("0988123456", "84988123456", "+84988123456", "0988 123 456", "0988.123.456")) {
            assertEquals("988123456", OrderAdminSpecifications.toPhoneKeyword(phone));
        }
        for (String other : List.of("0988", "spc-2026", "nguyễn văn a", "0188123456")) {
            assertEquals(other, OrderAdminSpecifications.toPhoneKeyword(other));
        }
    }

    @Test
    @DisplayName("TC-UC7-03: KPI đếm đúng từng trạng thái, trạng thái không có đơn trả 0")
    void countsOrdersByStatus() {
        when(orderRepository.countGroupByStatus()).thenReturn(List.of(
                statusCount(OrderStatus.PENDING, 7), statusCount(OrderStatus.CONFIRMED, 5),
                statusCount(OrderStatus.DELIVERED, 28), statusCount(OrderStatus.CANCELLED, 4)));
        when(orderRepository.countPendingUnpaidVnpay()).thenReturn(2L);
        when(orderRepository.countByCompatibilityBypassedTrue()).thenReturn(1L);
        when(paymentRefundRepository.findOrderIdsNeedingAttention()).thenReturn(Set.of("o-1", "o-2", "o-3"));

        AdminOrderStatsDTO stats = service.getOrderStats();

        assertEquals(new AdminOrderStatsDTO(44, 7, 5, 0, 28, 4, 2, 1, 3), stats);
    }

    @Test
    @DisplayName("TC-UC7-04: Chi tiết đơn thành viên có đủ giao dịch, lịch sử và cảnh báo không nhận hàng")
    void returnsMemberOrderDetail() throws Exception {
        Order order = order("o-1").adminNote("Nội bộ").guestAccessTokenHash("hash-bi-mat").idempotencyKey("khoa-chong-trung")
                .compatibilitySnapshot("{\"warnings\":[{\"message\":\"Nguồn hơi thấp\"}]}").build();
        order.addOrderDetail(OrderDetail.builder().productId("p-1").productNameSnapshot("CPU").quantity(2)
                .unitPrice(100L).lineTotal(200L).build());
        when(orderRepository.findWithDetailsByOrderId("o-1")).thenReturn(Optional.of(order));
        when(historyRepository.findByOrderIdOrderByCreatedAtAsc("o-1")).thenReturn(List.of(OrderStatusHistory.builder()
                .toStatus(OrderStatus.PENDING).changedByName("An").actorType(OrderActorType.CUSTOMER).build()));
        when(paymentTransactionRepository.findByOrder_OrderIdOrderByCreatedAtDesc("o-1")).thenReturn(List.of(
                PaymentTransaction.builder().transactionId("t-1").amount(200L).status(PaymentTransactionStatus.SUCCESS)
                        .rawCallbackParams("{\"vnp_CardNumber\":\"9704\"}").build(),
                PaymentTransaction.builder().transactionId("t-2").amount(200L).status(PaymentTransactionStatus.FAILED).build()));
        when(paymentRefundRepository.findByOrderId("o-1")).thenReturn(List.of(PaymentRefund.builder().transactionId("t-1")
                .amount(200L).status(RefundStatus.FAILED).message("VNPAY từ chối hoàn tiền").requestedByName("Admin").build()));
        when(paymentRefundRepository.findOrderIdsNeedingAttention()).thenReturn(Set.of("o-1"));
        when(userRepository.findById("u-1")).thenReturn(Optional.of(User.builder().userId("u-1").name("An").isActive(true).build()));
        when(userOrderReadRepository.countOrderStatsByUserIds(List.of("u-1")))
                .thenReturn(Map.of("u-1", new UserOrderStats(6, 4, 2, 3)));

        AdminOrderDetailDTO detail = service.getOrderDetail("o-1");

        JsonNode json = JsonMapper.builder().addModule(new JavaTimeModule()).build().valueToTree(detail);
        assertEquals("Nguồn hơi thấp", new JsonMapper().readTree(
                JsonMapper.builder().addModule(new JavaTimeModule()).build().writeValueAsString(detail))
                .at("/compatibility_snapshot/warnings/0/message").asText());
        assertEquals(2, json.at("/items/0/quantity").asInt());
        assertEquals("t-1", json.at("/payment_transactions/0/transaction_id").asText());
        assertEquals("FAILED", json.at("/payment_transactions/0/refund/status").asText());
        assertTrue(json.at("/payment_transactions/0/refundable").asBoolean());
        assertTrue(json.at("/payment_transactions/1/refund").isNull());
        assertFalse(json.at("/payment_transactions/1/refundable").asBoolean());
        assertTrue(json.at("/refund_attention").asBoolean());
        assertEquals("CUSTOMER", json.at("/status_history/0/actor_type").asText());
        assertEquals(3, json.at("/customer_summary/failed_deliveries").asInt());
        assertTrue(json.at("/customer_summary/high_cancel_risk").asBoolean());
        assertTrue(json.at("/customer_summary/is_active").asBoolean());
        String raw = json.toString();
        assertFalse(raw.contains("hash-bi-mat") || raw.contains("khoa-chong-trung") || raw.contains("9704"), raw);
    }

    @Test
    @DisplayName("TC-UC7-05: Đơn khách vãng lai không có hồ sơ khách; đơn không tồn tại trả 404")
    void handlesGuestAndMissingOrder() {
        when(orderRepository.findWithDetailsByOrderId("o-guest")).thenReturn(Optional.of(order("o-guest").userId(null).build()));
        when(orderRepository.findWithDetailsByOrderId("missing")).thenReturn(Optional.empty());

        AdminOrderDetailDTO guest = service.getOrderDetail("o-guest");
        assertTrue(guest.isGuestOrder());
        assertNull(guest.getCustomerSummary());
        verifyNoInteractions(userRepository, userOrderReadRepository);

        BusinessException ex = assertThrows(BusinessException.class, () -> service.getOrderDetail("missing"));
        assertEquals(ErrorCode.ORDER_NOT_FOUND.getCode(), ex.getErrorCode());
    }

    @Test
    @DisplayName("TC-UC7-06: Ghi chú nội bộ được trim, xóa trắng thành null, khóa đơn và giữ nguyên trạng thái")
    void updatesAdminNoteUnderLock() {
        Order order = order("o-1").userId(null).status(OrderStatus.SHIPPING).build();
        when(orderRepository.findByIdForUpdate("o-1")).thenReturn(Optional.of(order));
        when(orderRepository.save(order)).thenReturn(order);

        assertEquals("Đã kiểm tra kho", service.updateAdminNote("o-1", "  Đã kiểm tra kho  ").getAdminNote());
        assertNull(service.updateAdminNote("o-1", "   ").getAdminNote());
        assertEquals(OrderStatus.SHIPPING, order.getStatus());
        verify(orderRepository, never()).findById(any());
    }

    private static Order.OrderBuilder order(String id) {
        return Order.builder().orderId(id).orderCode("SPC-" + id).userId("u-1").recipientName("An")
                .phone("0988123456").recipientEmail("an@example.com").shippingAddress("Hà Nội").totalAmount(200L);
    }

    private static OrderItemCount itemCount(String orderId, long count) {
        return new OrderItemCount() {
            @Override
            public String getOrderId() {
                return orderId;
            }

            @Override
            public long getItemCount() {
                return count;
            }
        };
    }

    private static OrderStatusCount statusCount(OrderStatus status, long total) {
        return new OrderStatusCount() {
            @Override
            public OrderStatus getStatus() {
                return status;
            }

            @Override
            public long getTotal() {
                return total;
            }
        };
    }
}
