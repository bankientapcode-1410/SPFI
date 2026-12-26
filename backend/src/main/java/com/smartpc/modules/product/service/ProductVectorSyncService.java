package com.smartpc.modules.product.service;

import com.smartpc.common.exception.BusinessException;
import com.smartpc.common.exception.ErrorCode;
import com.smartpc.modules.ai.service.GeminiEmbeddingModel;
import com.smartpc.modules.product.cache.ProductListCacheManager;
import com.smartpc.modules.product.dto.response.VectorSyncResultDTO;
import com.smartpc.modules.product.entity.Product;
import com.smartpc.modules.product.entity.ProductEmbedding;
import com.smartpc.modules.product.entity.ProductSyncStatus;
import com.smartpc.modules.product.repository.ProductEmbeddingRepository;
import com.smartpc.modules.product.repository.ProductRepository;
import com.smartpc.modules.product.schema.CategorySpecSchemaRegistry;
import com.smartpc.modules.product.schema.FieldDefinition;
import com.smartpc.modules.product.search.ElasticsearchProductClient;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.ai.embedding.EmbeddingModel;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Async;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.LocalDateTime;
import java.util.*;
import java.util.function.Supplier;

@Service
public class ProductVectorSyncService {

    private static final Logger log = LoggerFactory.getLogger(ProductVectorSyncService.class);
    private static final String DEFAULT_EMBEDDING_MODEL = "gemini-embedding-001";
    private static final int DEFAULT_TARGET_DIMENSIONS = 768;

    private final ProductRepository productRepository;
    private final ProductEmbeddingRepository embeddingRepository;
    private final CategorySpecSchemaRegistry schemaRegistry;
    private final EmbeddingModel embeddingModel;
    private final ElasticsearchProductClient elasticsearchClient;
    private final ProductListCacheManager listCache;
    private final String embeddingModelName;
    private final int targetDimensions;

    @Autowired(required = false)
    private PlatformTransactionManager transactionManager;

    @Autowired
    public ProductVectorSyncService(
            ProductRepository productRepository,
            ProductEmbeddingRepository embeddingRepository,
            CategorySpecSchemaRegistry schemaRegistry,
            @Autowired(required = false) EmbeddingModel embeddingModel,
            @Autowired(required = false) ElasticsearchProductClient elasticsearchClient,
            @Autowired(required = false) ProductListCacheManager listCache,
            @Value("${smartpc.ai.embedding.model:gemini-embedding-001}") String embeddingModelName,
            @Value("${smartpc.ai.embedding.dimensions:768}") int targetDimensions
    ) {
        this.productRepository = productRepository;
        this.embeddingRepository = embeddingRepository;
        this.schemaRegistry = schemaRegistry;
        this.embeddingModel = embeddingModel;
        this.elasticsearchClient = elasticsearchClient;
        this.listCache = listCache;
        this.embeddingModelName = (embeddingModelName == null || embeddingModelName.isBlank())
                ? DEFAULT_EMBEDDING_MODEL : embeddingModelName;
        this.targetDimensions = targetDimensions > 0 ? targetDimensions : DEFAULT_TARGET_DIMENSIONS;
    }

    public ProductVectorSyncService(
            ProductRepository productRepository,
            ProductEmbeddingRepository embeddingRepository,
            CategorySpecSchemaRegistry schemaRegistry
    ) {
        this(productRepository, embeddingRepository, schemaRegistry, null, null, null,
                DEFAULT_EMBEDDING_MODEL, DEFAULT_TARGET_DIMENSIONS);
    }

    public String getEmbeddingModelName() {
        return embeddingModelName;
    }

    public int getTargetDimensions() {
        return targetDimensions;
    }

    public String buildEmbeddingContent(Product p) {
        StringBuilder sb = new StringBuilder();
        sb.append("Linh kiện máy tính: ").append(p.getName()).append('\n');
        sb.append("Thương hiệu: ").append(p.getBrand()).append('\n');
        if (p.getCategory() != null) {
            sb.append("Danh mục: ").append(p.getCategory().getCategoryName()).append('\n');
        }
        sb.append("Thông số kỹ thuật: ");

        String categoryCode = p.getCategory() != null ? p.getCategory().getCategoryCode() : "";
        Map<String, FieldDefinition> defs = schemaRegistry.getSchemaAsMap(categoryCode);

        if (p.getSpecs() != null) {
            new TreeMap<>(p.getSpecs()).forEach((key, val) -> {
                FieldDefinition def = defs.get(key);
                String label = (def != null) ? def.getLabel() : key;
                String unit = (def != null && def.getUnit() != null) ? " " + def.getUnit() : "";
                String value = (val instanceof Collection<?> c)
                        ? String.join(", ", c.stream().map(String::valueOf).toList())
                        : String.valueOf(val);
                sb.append(label).append(": ").append(value).append(unit).append("; ");
            });
        }

        if (p.getDescription() != null && !p.getDescription().isBlank()) {
            sb.append("\nMô tả: ").append(p.getDescription().strip());
        }
        return sb.toString();
    }

    public String computeContentHash(String content) {
        String input = embeddingModelName + "|" + content;
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            byte[] digest = md.digest(input.getBytes(StandardCharsets.UTF_8));
            StringBuilder sb = new StringBuilder();
            for (byte b : digest) {
                sb.append(String.format("%02x", b));
            }
            return sb.toString();
        } catch (NoSuchAlgorithmException e) {
            return Integer.toHexString(input.hashCode());
        }
    }

    public VectorSyncResultDTO syncProductVector(String productId) {
        Product product = productRepository.findByIdWithCategory(productId)
                .orElseThrow(() -> new BusinessException(ErrorCode.PROD_NOT_FOUND, "Không tìm thấy sản phẩm"));

        if (product.getDeletedAt() != null) {
            throw new BusinessException(ErrorCode.PROD_NOT_FOUND, "Sản phẩm đã bị xóa");
        }

        String content = buildEmbeddingContent(product);
        String hash = computeContentHash(content);

        // Nếu hash & model khớp thì không gọi lại Gemini, nhưng vẫn đẩy best-effort lên Elasticsearch.
        Optional<ProductEmbedding> existingOpt = embeddingRepository.findById(productId);
        if (existingOpt.isPresent()
                && hash.equals(existingOpt.get().getContentHash())
                && embeddingModelName.equals(existingOpt.get().getEmbeddingModel())
                && Objects.equals(targetDimensions, existingOpt.get().getDimensions())) {
            log.info("Content hash unchanged for productId: {}. Updating sync_status to SYNCED", productId);
            updateSyncStatusInNewTx(productId, ProductSyncStatus.SYNCED);
            syncToElasticsearchBestEffort(product, existingOpt.get().getEmbeddingVector());
            return VectorSyncResultDTO.builder()
                    .productId(productId)
                    .syncStatus(ProductSyncStatus.SYNCED)
                    .embeddingModel(embeddingModelName)
                    .vectorDimensions(existingOpt.get().getDimensions())
                    .syncedAt(existingOpt.get().getSyncedAt())
                    .build();
        }

        if (embeddingModel == null) {
            log.warn("EmbeddingModel bean is not configured. Marking productId {} as FAILED", productId);
            updateSyncStatusInNewTx(productId, ProductSyncStatus.FAILED);
            throw new BusinessException(ErrorCode.PROD_AI_GATEWAY_ERROR,
                    "Dịch vụ AI Embedding chưa được cấu hình");
        }

        // Gọi HTTP tới Gemini nằm ngoài DB transaction để không giữ kết nối MySQL trong lúc chờ AI
        List<Float> vector;
        try {
            float[] response = (embeddingModel instanceof GeminiEmbeddingModel gemini)
                    ? gemini.embedDocument(content)
                    : embeddingModel.embed(content);
            if (response == null) {
                throw new IllegalStateException("EmbeddingModel trả về null");
            }
            vector = new ArrayList<>(response.length);
            for (float f : response) {
                vector.add(f);
            }
        } catch (Exception ex) {
            log.warn("AI Embedding generation failed for productId: {}: {}", productId, ex.getMessage());
            updateSyncStatusInNewTx(productId, ProductSyncStatus.FAILED);
            String msg = ex.getMessage() != null ? ex.getMessage() : "";
            if (msg.contains("timeout") || msg.contains("Timeout")
                    || ex instanceof java.util.concurrent.TimeoutException
                    || ex.getCause() instanceof java.util.concurrent.TimeoutException) {
                throw new BusinessException(ErrorCode.PROD_AI_GATEWAY_TIMEOUT,
                        "Dịch vụ AI Embedding phản hồi quá chậm");
            }
            throw new BusinessException(ErrorCode.PROD_AI_GATEWAY_ERROR,
                    "Không thể kết nối đến dịch vụ AI Embedding: " + msg);
        }

        if (vector.size() != targetDimensions) {
            log.error("AI Embedding returned invalid dimensions for productId {}: expected {}, got {}",
                    productId, targetDimensions, vector.size());
            updateSyncStatusInNewTx(productId, ProductSyncStatus.FAILED);
            throw new BusinessException(ErrorCode.PROD_AI_GATEWAY_ERROR,
                    "Kích thước vector không hợp lệ (yêu cầu " + targetDimensions + " chiều)");
        }

        // Đọc lại kèm category và ghi DB trong một transaction REQUIRES_NEW (an toàn cả khi self-invocation từ @Async)
        record PersistedEmbedding(Product product, LocalDateTime syncedAt) {}
        PersistedEmbedding persisted = inNewTransaction(() -> {
            Product currentProduct = productRepository.findByIdWithCategory(productId).orElse(null);
            if (currentProduct == null || currentProduct.getDeletedAt() != null) {
                return null;
            }
            String currentHash = computeContentHash(buildEmbeddingContent(currentProduct));
            if (!hash.equals(currentHash)) {
                log.info("Product {} changed concurrently while generating embedding; discarding obsolete vector", productId);
                return null;
            }
            LocalDateTime now = LocalDateTime.now();
            ProductEmbedding embedding = embeddingRepository.findById(productId)
                    .orElseGet(() -> ProductEmbedding.builder().product(currentProduct).build());
            embedding.setProduct(currentProduct);
            embedding.setEmbeddingVector(vector);
            embedding.setEmbeddingModel(embeddingModelName);
            embedding.setDimensions(targetDimensions);
            embedding.setContentHash(hash);
            embedding.setSyncedAt(now);
            // saveAndFlush bắt buộc: updateSyncStatus có clearAutomatically = true sẽ xóa PC trước khi flush
            embeddingRepository.saveAndFlush(embedding);
            productRepository.updateSyncStatus(productId, ProductSyncStatus.SYNCED, now);
            return new PersistedEmbedding(currentProduct, now);
        });

        if (persisted != null) {
            syncToElasticsearchBestEffort(persisted.product(), vector);
            return VectorSyncResultDTO.builder()
                    .productId(productId)
                    .syncStatus(ProductSyncStatus.SYNCED)
                    .embeddingModel(embeddingModelName)
                    .vectorDimensions(targetDimensions)
                    .syncedAt(persisted.syncedAt())
                    .build();
        }

        return VectorSyncResultDTO.builder()
                .productId(productId)
                .syncStatus(ProductSyncStatus.PENDING)
                .embeddingModel(embeddingModelName)
                .vectorDimensions(targetDimensions)
                .syncedAt(LocalDateTime.now())
                .build();
    }

    @Async("vectorSyncExecutor")
    public void syncProductVectorAsync(String productId) {
        try {
            syncProductVector(productId);
        } catch (Exception e) {
            log.warn("Async vector sync encountered error for productId: {}: {}", productId, e.getMessage());
        }
    }

    @Async("vectorSyncExecutor")
    public void processBatchSyncAsync(String jobId, List<String> productIds) {
        log.info("Starting batch vector sync job: {} with {} products", jobId, productIds.size());
        runBatchedSync(jobId, productIds);
        log.info("Finished batch vector sync job: {}", jobId);
    }

    @Async("vectorSyncExecutor")
    public void processReindexAllAsync(String jobId) {
        log.info("Starting full search reindex job: {}", jobId);
        List<Product> activeProducts = productRepository.findAllActiveWithCategory();
        if (activeProducts.isEmpty()) {
            log.info("No active products to reindex for job: {}", jobId);
            return;
        }

        List<String> allIds = activeProducts.stream().map(Product::getProductId).toList();
        Map<String, ProductEmbedding> existingById = new HashMap<>();
        for (ProductEmbedding emb : embeddingRepository.findAllById(allIds)) {
            existingById.put(emb.getProductId(), emb);
        }

        List<String> needEmbedding = new ArrayList<>();
        int pushedExisting = 0;
        for (Product product : activeProducts) {
            String pid = product.getProductId();
            String hash = computeContentHash(buildEmbeddingContent(product));
            ProductEmbedding existing = existingById.get(pid);
            if (existing != null
                    && hash.equals(existing.getContentHash())
                    && embeddingModelName.equals(existing.getEmbeddingModel())
                    && Objects.equals(targetDimensions, existing.getDimensions())) {
                syncToElasticsearchBestEffort(product, existing.getEmbeddingVector());
                if (product.getSyncStatus() != ProductSyncStatus.SYNCED) {
                    updateSyncStatusInNewTx(pid, ProductSyncStatus.SYNCED);
                }
                pushedExisting++;
            } else {
                needEmbedding.add(pid);
            }
        }

        log.info("Reindex job {}: pushed {} existing embeddings to ES, {} products need embedding",
                jobId, pushedExisting, needEmbedding.size());

        if (!needEmbedding.isEmpty()) {
            runBatchedSync(jobId, needEmbedding);
        }
        if (listCache != null) {
            listCache.evictAll();
        }
        log.info("Finished full search reindex job: {}", jobId);
    }

    private void runBatchedSync(String jobId, List<String> productIds) {
        int batchSize = 10;
        for (int i = 0; i < productIds.size(); i += batchSize) {
            int end = Math.min(i + batchSize, productIds.size());
            List<String> chunk = productIds.subList(i, end);

            boolean quotaExceeded = false;
            for (String pid : chunk) {
                try {
                    syncProductVector(pid);
                } catch (BusinessException be) {
                    if (ErrorCode.PROD_AI_GATEWAY_ERROR.getCode().equals(be.getErrorCode())
                            && be.getMessage() != null && be.getMessage().contains("429")) {
                        quotaExceeded = true;
                        break;
                    }
                } catch (Exception e) {
                    log.warn("Error syncing product {} in batch {}: {}", pid, jobId, e.getMessage());
                }
            }

            if (quotaExceeded) {
                log.warn("AI Quota (429) hit during batch sync {}. Marking remaining products as FAILED", jobId);
                for (int j = i; j < productIds.size(); j++) {
                    updateSyncStatusInNewTx(productIds.get(j), ProductSyncStatus.FAILED);
                }
                break;
            }

            if (end < productIds.size()) {
                try {
                    Thread.sleep(1000);
                } catch (InterruptedException e) {
                    Thread.currentThread().interrupt();
                    break;
                }
            }
        }
    }

    private void updateSyncStatusInNewTx(String productId, ProductSyncStatus status) {
        inNewTransaction(() -> {
            productRepository.updateSyncStatus(productId, status, LocalDateTime.now());
            return null;
        });
    }

    private <T> T inNewTransaction(Supplier<T> action) {
        if (transactionManager == null) {
            return action.get();
        }
        TransactionTemplate txTemplate = new TransactionTemplate(transactionManager);
        txTemplate.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
        return txTemplate.execute(status -> action.get());
    }

    private void syncToElasticsearchBestEffort(Product product, List<Float> vector) {
        if (elasticsearchClient == null) {
            return;
        }
        try {
            elasticsearchClient.upsertProduct(product, vector);
        } catch (Exception e) {
            log.warn("Best-effort Elasticsearch upsert failed for productId {}: {}",
                    product.getProductId(), e.getMessage());
        }
    }
}
