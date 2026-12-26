import { productService } from '../../../services/productService';
import type { ChatAdvice, ChatResponse } from '../types/chat.types';

/**
 * Chuyển phản hồi AI thành nội dung hiển thị, sản phẩm lấy theo mã mà server trả về (DD-UC1 §4.8).
 * Có `previous` thì chỉ tải các thẻ còn thiếu.
 */
export async function resolveChatAdvice(
  response: ChatResponse,
  previous?: ChatAdvice | null
): Promise<ChatAdvice> {
  const { products, hasProductError } = await productService.getRecommendedProducts(
    response.recommended_product_ids ?? [],
    previous?.products
  );

  return {
    reply: response.reply,
    products,
    hasProductError,
    warnings: response.warnings ?? [],
    isTruncated: response.is_truncated ?? false,
    isBuildVerified: response.is_build_verified ?? false,
  };
}
