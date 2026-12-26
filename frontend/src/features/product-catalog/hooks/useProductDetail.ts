import { useState, useEffect, useCallback } from 'react';
import { ProductDetailDTO } from '../types/product.types';
import { extractErrorMessage } from '../../../services/authService';
import { productService } from '../../../services/productService';

export function useProductDetail(productId?: string) {
  const [product, setProduct] = useState<ProductDetailDTO | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [isNotFound, setIsNotFound] = useState<boolean>(false);

  const fetchDetail = useCallback(async () => {
    if (!productId) {
      setProduct(null);
      setError(null);
      setIsNotFound(false);
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    setError(null);
    setIsNotFound(false);
    try {
      const response = await productService.getProductById(productId);
      if (response.success && response.data) {
        setProduct(response.data);
      } else {
        setProduct(null);
        setIsNotFound(true);
        setError(response.message || 'Không tìm thấy sản phẩm');
      }
    } catch (err: unknown) {
      const status = (err as { response?: { status?: number } })?.response?.status;
      setProduct(null);
      setIsNotFound(status === 404 || !(err as { response?: unknown })?.response);
      setError(extractErrorMessage(err, 'Không tải được sản phẩm'));
    } finally {
      setIsLoading(false);
    }
  }, [productId]);

  useEffect(() => {
    fetchDetail();
  }, [fetchDetail]);

  return { product, isLoading, error, isNotFound, refetch: fetchDetail };
}
