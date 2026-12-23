import { extractProductsFromAiReply } from '../../../services/aiChatService';
import { MOCK_PRODUCTS } from '../../../services/mockData';
import type { AdminProductDTO } from '../../product-catalog/types/product.types';
import type { ChatAdvice, ChatResponse } from '../types/chat.types';

/**
 * Chuyển phản hồi AI thành nội dung hiển thị (DD-UC1 §4.7).
 * Ưu tiên danh sách mã sản phẩm; chỉ dò theo tên trong câu trả lời khi không có mã nào.
 */
export function resolveChatAdvice(response: ChatResponse): ChatAdvice {
  const { cleanReply, recommendedProducts } = extractProductsFromAiReply(response.reply);
  const productsById = (response.recommended_product_ids ?? [])
    .map((id) => MOCK_PRODUCTS.find((product) => product.product_id === id))
    .filter((product): product is AdminProductDTO => product !== undefined);

  return {
    reply: cleanReply || response.reply,
    products: productsById.length > 0 ? productsById : recommendedProducts,
    warnings: response.warnings ?? [],
    isTruncated: response.is_truncated ?? false,
    isBuildVerified: response.is_build_verified ?? false,
  };
}
