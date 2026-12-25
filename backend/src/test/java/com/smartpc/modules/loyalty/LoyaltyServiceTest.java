package com.smartpc.modules.loyalty;

import com.smartpc.common.exception.BusinessException;
import com.smartpc.common.exception.ErrorCode;
import com.smartpc.modules.auth.entity.User;
import com.smartpc.modules.auth.repository.UserRepository;
import com.smartpc.modules.loyalty.entity.LoyaltyPointTransaction;
import com.smartpc.modules.loyalty.model.LoyaltyTxType;
import com.smartpc.modules.loyalty.model.MemberTier;
import com.smartpc.modules.loyalty.repository.LoyaltyPointTransactionRepository;
import com.smartpc.modules.loyalty.service.LoyaltyService;
import com.smartpc.modules.loyalty.service.MemberTierCalculator;
import com.smartpc.modules.order.entity.Order;
import com.smartpc.modules.order.model.OrderStatus;
import com.smartpc.modules.order.repository.OrderRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.time.LocalDateTime;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class LoyaltyServiceTest {

    @Mock
    private UserRepository userRepository;

    @Mock
    private OrderRepository orderRepository;

    @Mock
    private LoyaltyPointTransactionRepository txRepository;

    private LoyaltyService loyaltyService;

    @BeforeEach
    void setUp() {
        loyaltyService = new LoyaltyService(
                userRepository, orderRepository, txRepository, new MemberTierCalculator()
        );
    }

    @Test
    @DisplayName("TC-UC9-10: Cộng điểm cho đơn thành viên 62.750.000₫ -> +1255 pts, hạng GOLD")
    void testAwardPointsPromotesToGold() {
        User user = User.builder()
                .userId("u-1")
                .loyaltyPoints(0L)
                .lifetimeSpentVnd(0L)
                .memberTier(MemberTier.SILVER)
                .build();
        Order order = Order.builder()
                .orderId("o-1")
                .orderCode("SPC-20261223-COD1")
                .userId("u-1")
                .totalAmount(62_750_000L)
                .pointsEarned(0L)
                .build();

        when(userRepository.findByIdForUpdate("u-1")).thenReturn(Optional.of(user));
        when(txRepository.existsByOrderIdAndTxType("o-1", LoyaltyTxType.EARN_ORDER)).thenReturn(false);

        long earned = loyaltyService.awardPointsForOrder(order);

        assertEquals(1_255L, earned);
        assertEquals(1_255L, user.getLoyaltyPoints());
        assertEquals(62_750_000L, user.getLifetimeSpentVnd());
        assertEquals(MemberTier.GOLD, user.getMemberTier());
        assertEquals(1_255L, order.getPointsEarned());
        assertNotNull(order.getPointsAwardedAt());

        ArgumentCaptor<LoyaltyPointTransaction> captor = ArgumentCaptor.forClass(LoyaltyPointTransaction.class);
        verify(txRepository).save(captor.capture());
        assertEquals(LoyaltyTxType.EARN_ORDER, captor.getValue().getTxType());
        assertEquals(1_255L, captor.getValue().getPointsDelta());
        assertEquals(1_255L, captor.getValue().getBalanceAfter());
    }

    @Test
    @DisplayName("TC-UC9-12 & TC-UC9-13: Cộng điểm idempotent khi IPN/Return trùng & bỏ qua đơn Guest")
    void testIdempotentAwardAndGuestNoOp() {
        Order guestOrder = Order.builder().orderId("o-guest").userId(null).totalAmount(20_000_000L).build();
        assertEquals(0L, loyaltyService.awardPointsForOrder(guestOrder));
        verify(userRepository, never()).findByIdForUpdate(any());

        User user = User.builder().userId("u-1").loyaltyPoints(1_500L).memberTier(MemberTier.GOLD).build();
        Order order = Order.builder().orderId("o-vnpay").userId("u-1").totalAmount(75_000_000L).pointsEarned(1_500L).build();
        when(userRepository.findByIdForUpdate("u-1")).thenReturn(Optional.of(user));
        when(txRepository.existsByOrderIdAndTxType("o-vnpay", LoyaltyTxType.EARN_ORDER)).thenReturn(true);

        long replayEarned = loyaltyService.awardPointsForOrder(order);
        assertEquals(1_500L, replayEarned);
        verify(txRepository, never()).save(any());
    }

    @Test
    @DisplayName("TC-UC9-14: Hoàn điểm khi hủy đơn hạ hạng GOLD -> SILVER & clamp >= 0; chặn hoàn đơn DELIVERED")
    void testReversePointsAndDeliveredGuard() {
        User user = User.builder()
                .userId("u-1")
                .loyaltyPoints(600L)
                .lifetimeSpentVnd(30_000_000L)
                .memberTier(MemberTier.GOLD)
                .build();
        Order cancelledOrder = Order.builder()
                .orderId("o-c1")
                .orderCode("SPC-CANCEL")
                .userId("u-1")
                .status(OrderStatus.CANCELLED)
                .totalAmount(30_000_000L)
                .pointsEarned(600L)
                .pointsAwardedAt(LocalDateTime.now())
                .build();

        when(userRepository.findByIdForUpdate("u-1")).thenReturn(Optional.of(user));
        when(txRepository.existsByOrderIdAndTxType("o-c1", LoyaltyTxType.REVERSAL_CANCEL)).thenReturn(false);

        long reversed = loyaltyService.reversePointsForOrder(cancelledOrder);
        assertEquals(600L, reversed);
        assertEquals(0L, user.getLoyaltyPoints());
        assertEquals(0L, user.getLifetimeSpentVnd());
        assertEquals(MemberTier.SILVER, user.getMemberTier());

        Order deliveredOrder = Order.builder()
                .orderId("o-d1")
                .userId("u-1")
                .status(OrderStatus.DELIVERED)
                .pointsEarned(500L)
                .pointsAwardedAt(LocalDateTime.now())
                .build();
        BusinessException ex = assertThrows(BusinessException.class,
                () -> loyaltyService.reversePointsForOrder(deliveredOrder));
        assertEquals(ErrorCode.LOYALTY_REVERSAL_INVALID.getCode(), ex.getErrorCode());
    }
}
