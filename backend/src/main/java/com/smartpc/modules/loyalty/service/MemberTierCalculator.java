package com.smartpc.modules.loyalty.service;

import com.smartpc.modules.loyalty.model.MemberTier;
import org.springframework.stereotype.Component;

@Component
public class MemberTierCalculator {

    public static final long POINTS_PER_VND_UNIT = 50_000L;
    public static final long GOLD_MIN_POINTS = 500L;
    public static final long PLATINUM_MIN_POINTS = 2_000L;

    public long calculateEarnedPoints(long totalAmountVnd) {
        if (totalAmountVnd <= 0L) {
            return 0L;
        }
        return totalAmountVnd / POINTS_PER_VND_UNIT;
    }

    public MemberTier resolveTier(long loyaltyPoints) {
        if (loyaltyPoints >= PLATINUM_MIN_POINTS) {
            return MemberTier.PLATINUM;
        }
        if (loyaltyPoints >= GOLD_MIN_POINTS) {
            return MemberTier.GOLD;
        }
        return MemberTier.SILVER;
    }

    public MemberTier resolveNextTier(MemberTier current) {
        if (current == null || current == MemberTier.SILVER) {
            return MemberTier.GOLD;
        }
        if (current == MemberTier.GOLD) {
            return MemberTier.PLATINUM;
        }
        return null;
    }

    public long pointsToNextTier(long loyaltyPoints) {
        long safePoints = Math.max(0L, loyaltyPoints);
        MemberTier current = resolveTier(safePoints);
        return switch (current) {
            case SILVER -> Math.max(0L, GOLD_MIN_POINTS - safePoints);
            case GOLD -> Math.max(0L, PLATINUM_MIN_POINTS - safePoints);
            case PLATINUM -> 0L;
        };
    }

    public int calculateProgressPercent(long loyaltyPoints) {
        long safePoints = Math.max(0L, loyaltyPoints);
        MemberTier current = resolveTier(safePoints);
        return switch (current) {
            case SILVER -> (int) Math.min(100L, (safePoints * 100L) / GOLD_MIN_POINTS);
            case GOLD -> (int) Math.min(100L, ((safePoints - GOLD_MIN_POINTS) * 100L) / (PLATINUM_MIN_POINTS - GOLD_MIN_POINTS));
            case PLATINUM -> 100;
        };
    }
}
