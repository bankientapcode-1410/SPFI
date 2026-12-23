import type { ProductSummaryDTO } from '@/features/product-catalog/types/product.types';

export type MemberTier = 'SILVER' | 'GOLD' | 'PLATINUM';

export type LoyaltyTxType = 'EARN_ORDER' | 'REVERSAL_CANCEL' | 'ADJUSTMENT';

export type RecommendationReasonSource =
  | 'PURCHASED'
  | 'BOOKMARKED'
  | 'WATCHED'
  | 'COMPATIBLE_UPGRADE';

export interface LoyaltyTierThresholdDTO {
  tier: MemberTier;
  min_points: number;
  max_points: number | null;
}

export interface LoyaltySummaryDTO {
  loyalty_points: number;
  lifetime_spent_vnd: number;
  member_tier: MemberTier;
  next_tier: MemberTier | null;
  points_to_next_tier: number;
  progress_percent: number;
  earn_rate_vnd_per_point: number;
  tiers: LoyaltyTierThresholdDTO[];
}

export interface LoyaltyTransactionDTO {
  tx_id: string;
  order_id: string | null;
  tx_type: LoyaltyTxType;
  points_delta: number;
  balance_after: number;
  order_amount_vnd: number;
  description: string;
  created_at: string;
}

export interface BookmarkedProductDTO {
  bookmark_id: string;
  product: ProductSummaryDTO;
  created_at: string;
}

export interface WatchHistoryItemDTO {
  watch_id: string;
  product: ProductSummaryDTO;
  view_count: number;
  last_viewed_at: string;
}

export interface RecommendedProductDTO {
  product: ProductSummaryDTO;
  score: number;
  reason_source: RecommendationReasonSource;
  reason_text: string;
}

export interface RecommendationsSignalCountsDTO {
  purchased: number;
  bookmarked: number;
  watched: number;
}

export interface RecommendationsResponseDTO {
  is_personalized: boolean;
  signal_counts: RecommendationsSignalCountsDTO;
  items: RecommendedProductDTO[];
}
