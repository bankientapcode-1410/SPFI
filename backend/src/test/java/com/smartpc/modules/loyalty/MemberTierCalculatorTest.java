package com.smartpc.modules.loyalty;

import com.smartpc.modules.loyalty.model.MemberTier;
import com.smartpc.modules.loyalty.service.MemberTierCalculator;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.*;

class MemberTierCalculatorTest {

    private final MemberTierCalculator calculator = new MemberTierCalculator();

    @Test
    @DisplayName("TC-UC9-09: Tính điểm & hạng thành viên tại đúng các ngưỡng biên")
    void testPointAndTierBoundaries() {
        assertEquals(0L, calculator.calculateEarnedPoints(49_999L));
        assertEquals(1L, calculator.calculateEarnedPoints(50_000L));
        assertEquals(500L, calculator.calculateEarnedPoints(25_000_000L));
        assertEquals(1_999L, calculator.calculateEarnedPoints(99_999_999L));
        assertEquals(2_000L, calculator.calculateEarnedPoints(100_000_000L));

        assertEquals(MemberTier.SILVER, calculator.resolveTier(0L));
        assertEquals(MemberTier.SILVER, calculator.resolveTier(499L));
        assertEquals(MemberTier.GOLD, calculator.resolveTier(500L));
        assertEquals(MemberTier.GOLD, calculator.resolveTier(1_999L));
        assertEquals(MemberTier.PLATINUM, calculator.resolveTier(2_000L));

        assertEquals(MemberTier.GOLD, calculator.resolveNextTier(MemberTier.SILVER));
        assertEquals(MemberTier.PLATINUM, calculator.resolveNextTier(MemberTier.GOLD));
        assertNull(calculator.resolveNextTier(MemberTier.PLATINUM));

        assertEquals(750L, calculator.pointsToNextTier(1_250L));
        assertEquals(50, calculator.calculateProgressPercent(1_250L));
        assertEquals(0L, calculator.pointsToNextTier(2_500L));
        assertEquals(100, calculator.calculateProgressPercent(2_500L));
    }
}
