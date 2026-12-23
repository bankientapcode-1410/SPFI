package com.smartpc.modules.personalization.service;

import com.smartpc.common.response.PageResponse;
import com.smartpc.modules.personalization.dto.response.WatchHistoryItemDTO;
import com.smartpc.modules.personalization.entity.UserWatchHistory;
import com.smartpc.modules.personalization.repository.UserWatchHistoryRepository;
import com.smartpc.modules.product.entity.Product;
import com.smartpc.modules.product.mapper.ProductMapper;
import com.smartpc.modules.product.repository.ProductRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.*;

@Slf4j
@Service
@RequiredArgsConstructor
public class WatchHistoryService {

    public static final int MAX_HISTORY_PER_USER = 100;
    private static final int MAX_VIEW_COUNT = 9999;

    private final UserWatchHistoryRepository watchRepository;
    private final ProductRepository productRepository;
    private final ProductMapper productMapper;

    @Transactional
    public void recordView(String userId, String productId) {
        if (userId == null || userId.isBlank() || productId == null || productId.isBlank()) {
            return;
        }
        Optional<Product> productOpt = productRepository.findById(productId)
                .filter(p -> Boolean.TRUE.equals(p.getIsActive()) && p.getDeletedAt() == null);
        if (productOpt.isEmpty()) {
            log.debug("Ignoring watch history record for unavailable productId={}", productId);
            return;
        }

        LocalDateTime now = LocalDateTime.now();
        Optional<UserWatchHistory> existingOpt = watchRepository.findByUserIdAndProductId(userId, productId);
        if (existingOpt.isPresent()) {
            UserWatchHistory existing = existingOpt.get();
            int currentCount = existing.getViewCount() != null ? existing.getViewCount() : 1;
            existing.setViewCount(Math.min(MAX_VIEW_COUNT, currentCount + 1));
            existing.setLastViewedAt(now);
            watchRepository.save(existing);
        } else {
            watchRepository.save(UserWatchHistory.builder()
                    .userId(userId)
                    .productId(productId)
                    .viewCount(1)
                    .lastViewedAt(now)
                    .createdAt(now)
                    .build());
        }

        List<String> allIds = watchRepository.findWatchIdsOrderByLastViewedAtDesc(userId);
        if (allIds != null && allIds.size() > MAX_HISTORY_PER_USER) {
            List<String> overflowIds = allIds.subList(MAX_HISTORY_PER_USER, allIds.size());
            watchRepository.deleteByWatchIdIn(overflowIds);
        }
    }

    @Transactional(readOnly = true)
    public PageResponse<WatchHistoryItemDTO> getWatchHistory(String userId, int page, int size) {
        int safePage = Math.max(0, page);
        int safeSize = Math.min(50, Math.max(1, size));
        Pageable pageable = PageRequest.of(safePage, safeSize);
        Page<UserWatchHistory> watchPage = watchRepository.findByUserIdOrderByLastViewedAtDesc(userId, pageable);

        if (watchPage.isEmpty()) {
            return PageResponse.fromPage(watchPage, Collections.emptyList());
        }

        List<String> productIds = watchPage.getContent().stream().map(UserWatchHistory::getProductId).toList();
        Map<String, Product> productsById = new LinkedHashMap<>();
        List<Product> activeProducts = productRepository.findAllActiveWithCategoryByIds(productIds);
        if (activeProducts != null) {
            for (Product p : activeProducts) {
                if (p != null && p.getProductId() != null) {
                    productsById.put(p.getProductId(), p);
                }
            }
        }

        List<WatchHistoryItemDTO> content = new ArrayList<>();
        for (UserWatchHistory item : watchPage.getContent()) {
            Product product = productsById.get(item.getProductId());
            if (product == null) {
                continue;
            }
            content.add(WatchHistoryItemDTO.builder()
                    .watchId(item.getWatchId())
                    .product(productMapper.toSummaryDto(product))
                    .viewCount(item.getViewCount() != null ? item.getViewCount() : 1)
                    .lastViewedAt(item.getLastViewedAt())
                    .build());
        }
        return PageResponse.fromPage(watchPage, content);
    }

    @Transactional
    public void removeItem(String userId, String productId) {
        watchRepository.deleteByUserIdAndProductId(userId, productId);
    }

    @Transactional
    public void clearAll(String userId) {
        watchRepository.deleteByUserId(userId);
    }
}
