-- Đặt lại các sản phẩm đang bán chưa có embedding gemini-embedding-001 (768 chiều) về PENDING
-- để ProductSyncRecoveryJob / Admin reindex tạo vector thật (DD-UC5-EMBEDDING-ES-SYNC).
UPDATE products
   SET sync_status = 'PENDING',
       sync_requested_at = CURRENT_TIMESTAMP
 WHERE deleted_at IS NULL
   AND is_active = TRUE
   AND product_id NOT IN (
       SELECT product_id
         FROM product_embeddings
        WHERE embedding_model = 'gemini-embedding-001'
          AND dimensions = 768
   );
