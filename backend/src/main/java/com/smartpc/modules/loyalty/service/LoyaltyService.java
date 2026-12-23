package com.smartpc.modules.loyalty.service;

import com.smartpc.common.exception.BusinessException;
import com.smartpc.common.exception.ErrorCode;
import com.smartpc.common.response.PageResponse;
import com.smartpc.modules.auth.entity.User;
import com.smartpc.modules.auth.repository.UserRepository;
import com.smartpc.modules.loyalty.dto.response.LoyaltySummaryDTO;
import com.smartpc.modules.loyalty.dto.response.LoyaltySummaryDTO.TierThresholdDTO;
import com.smartpc.modules.loyalty.dto.response.LoyaltyTransactionDTO;
import com.smartpc.modules.loyalty.entity.LoyaltyPointTransaction;
import com.smartpc.modules.loyalty.model.LoyaltyTxType;
import com.smartpc.modules.loyalty.model.MemberTier;
import com.smartpc.modules.loyalty.repository.LoyaltyPointTransactionRepository;
import com.smartpc.modules.order.entity.Order;
import com.smartpc.modules.order.model.OrderStatus;
import com.smartpc.modules.order.repository.OrderRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.List;

@Slf4j
@Service
@RequiredArgsConstructor
public class LoyaltyService {

    private final UserRepository userRepository;
    private final OrderRepository orderRepository;
    private final LoyaltyPointTransactionRepository txRepository;
    private final MemberTierCalculator tierCalculator;

    @Transactional
    public long awardPointsForOrder(Order order) {
        if (order == null || order.getUserId() == null || order.getUserId().isBlank()) {
            return 0L;
        }
        if (order.getPointsAwardedAt() != null) {
            return order.getPointsEarned() != null ? order.getPointsEarned() : 0L;
        }

        User user = userRepository.findByIdForUpdate(order.getUserId()).orElse(null);
        if (user == null) {
            log.warn("Cannot award loyalty points: user {} not found for order {}", order.getUserId(), order.getOrderCode());
            return 0L;
        }

        if (order.getOrderId() != null && txRepository.existsByOrderIdAndTxType(order.getOrderId(), LoyaltyTxType.EARN_ORDER)) {
            return order.getPointsEarned() != null ? order.getPointsEarned() : 0L;
        }

        long totalAmount = order.getTotalAmount() != null ? Math.max(0L, order.getTotalAmount()) : 0L;
        long earned = tierCalculator.calculateEarnedPoints(totalAmount);

        long currentPoints = user.getLoyaltyPoints() != null ? user.getLoyaltyPoints() : 0L;
        long currentSpent = user.getLifetimeSpentVnd() != null ? user.getLifetimeSpentVnd() : 0L;

        long newSpent = currentSpent + totalAmount;
        long newPoints = currentPoints + earned;
        MemberTier newTier = tierCalculator.resolveTier(newPoints);

        user.setLifetimeSpentVnd(newSpent);
        user.setLoyaltyPoints(newPoints);
        user.setMemberTier(newTier);
        userRepository.save(user);

        if (earned > 0L) {
            LoyaltyPointTransaction tx = LoyaltyPointTransaction.builder()
                    .userId(user.getUserId())
                    .orderId(order.getOrderId())
                    .txType(LoyaltyTxType.EARN_ORDER)
                    .pointsDelta(earned)
                    .balanceAfter(newPoints)
                    .orderAmountVnd(totalAmount)
                    .description("Tích điểm đơn hàng " + order.getOrderCode())
                    .build();
            txRepository.save(tx);
        }

        order.setPointsEarned(earned);
        order.setPointsAwardedAt(LocalDateTime.now());
        orderRepository.save(order);

        return earned;
    }

    @Transactional
    public long reversePointsForOrder(Order order) {
        if (order == null || order.getUserId() == null || order.getUserId().isBlank()) {
            return 0L;
        }
        long earned = order.getPointsEarned() != null ? order.getPointsEarned() : 0L;
        if (order.getPointsAwardedAt() == null || earned <= 0L) {
            return 0L;
        }
        if (order.getStatus() == OrderStatus.DELIVERED) {
            throw new BusinessException(ErrorCode.LOYALTY_REVERSAL_INVALID);
        }
        if (order.getOrderId() != null && txRepository.existsByOrderIdAndTxType(order.getOrderId(), LoyaltyTxType.REVERSAL_CANCEL)) {
            return 0L;
        }

        User user = userRepository.findByIdForUpdate(order.getUserId()).orElse(null);
        if (user == null) {
            return 0L;
        }

        long totalAmount = order.getTotalAmount() != null ? Math.max(0L, order.getTotalAmount()) : 0L;
        long currentPoints = user.getLoyaltyPoints() != null ? user.getLoyaltyPoints() : 0L;
        long currentSpent = user.getLifetimeSpentVnd() != null ? user.getLifetimeSpentVnd() : 0L;

        long newPoints = Math.max(0L, currentPoints - earned);
        long newSpent = Math.max(0L, currentSpent - totalAmount);
        MemberTier newTier = tierCalculator.resolveTier(newPoints);

        user.setLoyaltyPoints(newPoints);
        user.setLifetimeSpentVnd(newSpent);
        user.setMemberTier(newTier);
        userRepository.save(user);

        LoyaltyPointTransaction tx = LoyaltyPointTransaction.builder()
                .userId(user.getUserId())
                .orderId(order.getOrderId())
                .txType(LoyaltyTxType.REVERSAL_CANCEL)
                .pointsDelta(-earned)
                .balanceAfter(newPoints)
                .orderAmountVnd(totalAmount)
                .description("Hoàn điểm do hủy đơn hàng " + order.getOrderCode())
                .build();
        txRepository.save(tx);

        return earned;
    }

    @Transactional(readOnly = true)
    public LoyaltySummaryDTO getLoyaltySummary(String userId) {
        User user = userRepository.findById(userId)
                .orElseThrow(() -> new BusinessException(ErrorCode.USER_NOT_FOUND));

        long points = user.getLoyaltyPoints() != null ? Math.max(0L, user.getLoyaltyPoints()) : 0L;
        long spent = user.getLifetimeSpentVnd() != null ? Math.max(0L, user.getLifetimeSpentVnd()) : 0L;
        MemberTier currentTier = tierCalculator.resolveTier(points);

        return LoyaltySummaryDTO.builder()
                .loyaltyPoints(points)
                .lifetimeSpentVnd(spent)
                .memberTier(currentTier)
                .nextTier(tierCalculator.resolveNextTier(currentTier))
                .pointsToNextTier(tierCalculator.pointsToNextTier(points))
                .progressPercent(tierCalculator.calculateProgressPercent(points))
                .earnRateVndPerPoint(MemberTierCalculator.POINTS_PER_VND_UNIT)
                .tiers(List.of(
                        TierThresholdDTO.builder().tier(MemberTier.SILVER).minPoints(0L).maxPoints(499L).build(),
                        TierThresholdDTO.builder().tier(MemberTier.GOLD).minPoints(500L).maxPoints(1999L).build(),
                        TierThresholdDTO.builder().tier(MemberTier.PLATINUM).minPoints(2000L).maxPoints(null).build()
                ))
                .build();
    }

    @Transactional(readOnly = true)
    public PageResponse<LoyaltyTransactionDTO> getTransactions(String userId, int page, int size) {
        int safePage = Math.max(0, page);
        int safeSize = Math.min(50, Math.max(1, size));
        Pageable pageable = PageRequest.of(safePage, safeSize);
        Page<LoyaltyPointTransaction> txPage = txRepository.findByUserIdOrderByCreatedAtDesc(userId, pageable);
        List<LoyaltyTransactionDTO> content = txPage.getContent().stream()
                .map(LoyaltyTransactionDTO::fromEntity)
                .toList();
        return PageResponse.fromPage(txPage, content);
    }
}
