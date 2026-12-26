// ==========================================
// SmartPC AI Chat Types (DD-UC1-AI-CHAT)
// ==========================================

import type { ProductSummaryDTO } from '../../product-catalog/types/product.types';

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  /** Chỉ có ở câu trả lời của AI: nội dung kèm sản phẩm và cảnh báo để hiển thị. */
  advice?: ChatAdvice;
  /** Câu hỏi mà tin này trả lời, để gửi lại khi bấm "Thử lại". */
  question?: string;
  /** Phản hồi gốc, để tải lại thẻ sản phẩm mà không hỏi lại AI. */
  response?: ChatResponse;
  /** Tin báo lỗi, không gửi vào lịch sử hội thoại. */
  isError?: boolean;
}

/** Câu trả lời AI đã sẵn sàng hiển thị, dùng chung cho trang /ai-search và chat popup. */
export interface ChatAdvice {
  reply: string;
  products: ProductSummaryDTO[];
  /** Có sản phẩm đề xuất không tải được vì server lỗi. */
  hasProductError: boolean;
  warnings: string[];
  isTruncated: boolean;
  isBuildVerified: boolean;
}

export interface ChatRequest {
  message: string;
  history?: Array<{
    role: string;
    content: string;
  }>;
}

export interface ChatResponse {
  reply: string;
  suggestions?: string[];
  recommended_product_ids?: string[];
  /** Lỗi của cấu hình được đề xuất mà AI chưa sửa được. */
  warnings?: string[];
  is_truncated?: boolean;
  /** Cấu hình đã qua kiểm tra ngân sách và tương thích ở server. */
  is_build_verified?: boolean;
  is_fallback?: boolean;
  fallback?: boolean;
}

