package com.smartpc.modules.personalization;

import com.smartpc.common.exception.BusinessException;
import com.smartpc.common.exception.ErrorCode;
import com.smartpc.modules.personalization.dto.response.BookmarkedProductDTO;
import com.smartpc.modules.personalization.entity.UserBookmark;
import com.smartpc.modules.personalization.repository.UserBookmarkRepository;
import com.smartpc.modules.personalization.service.BookmarkService;
import com.smartpc.modules.product.dto.response.ProductSummaryDTO;
import com.smartpc.modules.product.entity.Product;
import com.smartpc.modules.product.mapper.ProductMapper;
import com.smartpc.modules.product.repository.ProductRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class BookmarkServiceTest {

    @Mock
    private UserBookmarkRepository bookmarkRepository;

    @Mock
    private ProductRepository productRepository;

    @Mock
    private ProductMapper productMapper;

    private BookmarkService bookmarkService;

    @BeforeEach
    void setUp() {
        bookmarkService = new BookmarkService(bookmarkRepository, productRepository, productMapper);
    }

    @Test
    @DisplayName("TC-UC9-17 & TC-UC9-18 & TC-UC9-19: Bookmark idempotent, chặn SP ngừng bán 404, xóa & lấy IDs")
    void testBookmarkLifecycle() {
        Product active = Product.builder().productId("p-1").name("GPU").isActive(true).stockQuantity(5).build();
        Product inactive = Product.builder().productId("p-dead").name("Old GPU").isActive(false).build();
        UserBookmark existing = UserBookmark.builder().bookmarkId("bm-1").userId("u-1").productId("p-1").build();

        when(productRepository.findById("p-1")).thenReturn(Optional.of(active));
        when(productRepository.findById("p-dead")).thenReturn(Optional.of(inactive));
        when(bookmarkRepository.findByUserIdAndProductId("u-1", "p-1"))
                .thenReturn(Optional.of(existing));
        when(productMapper.toSummaryDto(active))
                .thenReturn(ProductSummaryDTO.builder().productId("p-1").name("GPU").build());

        // Idempotent add returns existing without saving again
        BookmarkedProductDTO dto = bookmarkService.addBookmark("u-1", "p-1");
        assertEquals("bm-1", dto.getBookmarkId());
        verify(bookmarkRepository, never()).save(any());

        // Inactive product throws 404 BOOKMARK_PRODUCT_UNAVAILABLE
        BusinessException ex = assertThrows(BusinessException.class,
                () -> bookmarkService.addBookmark("u-1", "p-dead"));
        assertEquals(ErrorCode.BOOKMARK_PRODUCT_UNAVAILABLE.getCode(), ex.getErrorCode());

        // Remove & list IDs
        bookmarkService.removeBookmark("u-1", "p-1");
        verify(bookmarkRepository).deleteByUserIdAndProductId("u-1", "p-1");

        when(bookmarkRepository.findProductIdsByUserId("u-1")).thenReturn(List.of("p-2"));
        assertEquals(List.of("p-2"), bookmarkService.getBookmarkIds("u-1"));
    }
}
