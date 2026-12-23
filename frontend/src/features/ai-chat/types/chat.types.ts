// ==========================================
// SmartPC AI Chat Types (DD-UC1-AI-CHAT)
// ==========================================

import type { AdminProductDTO } from '../../product-catalog/types/product.types';

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  /** Chỉ có ở câu trả lời của AI: nội dung kèm sản phẩm và cảnh báo để hiển thị. */
  advice?: ChatAdvice;
}

/** Câu trả lời AI đã sẵn sàng hiển thị, dùng chung cho trang /ai-search và chat popup. */
export interface ChatAdvice {
  reply: string;
  products: AdminProductDTO[];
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

