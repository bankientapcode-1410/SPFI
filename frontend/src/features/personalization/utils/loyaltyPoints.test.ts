import { describe, expect, it } from 'vitest';
import { calculateLoyaltyPoints } from './loyaltyPoints';

describe('calculateLoyaltyPoints', () => {
  it.each([
    [-1, 0],
    [0, 0],
    [49_999, 0],
    [50_000, 1],
    [26_000_000, 520],
  ])('TC-UC9-31: đơn %i₫ nhận %i điểm', (amount, expected) => {
    expect(calculateLoyaltyPoints(amount)).toBe(expected);
  });
});
