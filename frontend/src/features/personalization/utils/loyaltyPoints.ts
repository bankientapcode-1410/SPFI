/** Phải khớp MemberTierCalculator.POINTS_PER_VND_UNIT ở backend. */
export const LOYALTY_VND_PER_POINT = 50_000;

/** Điểm dự kiến của một đơn hàng, làm tròn xuống như backend. */
export const calculateLoyaltyPoints = (amountVnd: number): number =>
  amountVnd > 0 ? Math.floor(amountVnd / LOYALTY_VND_PER_POINT) : 0;
