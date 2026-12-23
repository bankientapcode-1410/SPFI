package com.smartpc.modules.personalization.service;

import com.smartpc.common.exception.BusinessException;
import com.smartpc.common.exception.ErrorCode;
import com.smartpc.common.response.PageResponse;
import com.smartpc.modules.personalization.dto.response.BookmarkedProductDTO;
import com.smartpc.modules.personalization.entity.UserBookmark;
import com.smartpc.modules.personalization.repository.UserBookmarkRepository;
import com.smartpc.modules.product.entity.Product;
import com.smartpc.modules.product.mapper.ProductMapper;
import com.smartpc.modules.product.repository.ProductRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.*;

@Service
@RequiredArgsConstructor
public class BookmarkService {

    private final UserBookmarkRepository bookmarkRepository;
    private final ProductRepository productRepository;
    private final ProductMapper productMapper;

    @Transactional(readOnly = true)
    public List<String> getBookmarkIds(String userId) {
        return bookmarkRepository.findProductIdsByUserId(userId);
    }

    @Transactional(readOnly = true)
    public PageResponse<BookmarkedProductDTO> getBookmarks(String userId, int page, int size) {
        int safePage = Math.max(0, page);
        int safeSize = Math.min(50, Math.max(1, size));
        Pageable pageable = PageRequest.of(safePage, safeSize);
        Page<UserBookmark> bmPage = bookmarkRepository.findByUserIdOrderByCreatedAtDesc(userId, pageable);

        if (bmPage.isEmpty()) {
            return PageResponse.fromPage(bmPage, Collections.emptyList());
        }

        List<String> productIds = bmPage.getContent().stream().map(UserBookmark::getProductId).toList();
        Map<String, Product> productsById = new LinkedHashMap<>();
        List<Product> activeProducts = productRepository.findAllActiveWithCategoryByIds(productIds);
        if (activeProducts != null) {
            for (Product p : activeProducts) {
                if (p != null && p.getProductId() != null) {
                    productsById.put(p.getProductId(), p);
                }
            }
        }

        List<BookmarkedProductDTO> content = new ArrayList<>();
        for (UserBookmark bm : bmPage.getContent()) {
            Product product = productsById.get(bm.getProductId());
            if (product == null) {
                continue;
            }
            content.add(BookmarkedProductDTO.builder()
                    .bookmarkId(bm.getBookmarkId())
                    .product(productMapper.toSummaryDto(product))
                    .createdAt(bm.getCreatedAt())
                    .build());
        }
        return PageResponse.fromPage(bmPage, content);
    }

    @Transactional
    public BookmarkedProductDTO addBookmark(String userId, String productId) {
        Product product = productRepository.findById(productId)
                .filter(p -> Boolean.TRUE.equals(p.getIsActive()) && p.getDeletedAt() == null)
                .orElseThrow(() -> new BusinessException(ErrorCode.BOOKMARK_PRODUCT_UNAVAILABLE));

        UserBookmark bookmark = bookmarkRepository.findByUserIdAndProductId(userId, productId)
                .orElseGet(() -> bookmarkRepository.save(UserBookmark.builder()
                        .userId(userId)
                        .productId(productId)
                        .build()));

        return BookmarkedProductDTO.builder()
                .bookmarkId(bookmark.getBookmarkId())
                .product(productMapper.toSummaryDto(product))
                .createdAt(bookmark.getCreatedAt())
                .build();
    }

    @Transactional
    public void removeBookmark(String userId, String productId) {
        bookmarkRepository.deleteByUserIdAndProductId(userId, productId);
    }
}
