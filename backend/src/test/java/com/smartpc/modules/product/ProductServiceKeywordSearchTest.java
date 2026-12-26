package com.smartpc.modules.product;

import com.smartpc.common.response.PageResponse;
import com.smartpc.modules.product.cache.ProductListCacheManager;
import com.smartpc.modules.product.dto.request.ProductFilterCriteria;
import com.smartpc.modules.product.dto.response.ProductSummaryDTO;
import com.smartpc.modules.product.entity.Product;
import com.smartpc.modules.product.mapper.ProductMapper;
import com.smartpc.modules.product.repository.ProductRepository;
import com.smartpc.modules.product.service.ProductService;
import com.smartpc.modules.product.validator.ProductFilterValidator;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentMatchers;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.jpa.domain.Specification;

import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class ProductServiceKeywordSearchTest {

    private static final PageRequest FIRST_PAGE = PageRequest.of(0, 12);
    private static final Page<Product> NOTHING = new PageImpl<>(List.of(), FIRST_PAGE, 0);
    private static final Page<Product> ONE_PRODUCT = new PageImpl<>(List.of(new Product()), FIRST_PAGE, 1);

    @Mock
    private ProductRepository productRepository;
    @Mock
    private ProductFilterValidator filterValidator;
    @Mock
    private ProductListCacheManager listCache;
    @Mock
    private ProductMapper productMapper;
    @InjectMocks
    private ProductService productService;

    @BeforeEach
    void missCache() {
        when(listCache.get(any())).thenReturn(Optional.empty());
    }

    private PageResponse<ProductSummaryDTO> search(String search) {
        return productService.getFilteredProducts(ProductFilterCriteria.builder().search(search).build(), FIRST_PAGE);
    }

    private static Specification<Product> anySpec() {
        return ArgumentMatchers.<Specification<Product>>any();
    }

    @Test
    @DisplayName("TC-CHAT-31: Có sản phẩm khớp đủ thì không nới điều kiện")
    void returnsExactMatches() {
        when(productRepository.findAll(anySpec(), any(PageRequest.class))).thenReturn(ONE_PRODUCT);

        assertThat(search("card asus tuf").getTotalElements()).isEqualTo(1);
        verify(productRepository, times(1)).findAll(anySpec(), any(PageRequest.class));
    }

    @Test
    @DisplayName("TC-CHAT-31: Không khớp đủ thì bỏ từ tùy chọn và tìm lại, cache giữ nguyên câu tìm")
    void relaxesWhenNothingMatchesEveryWord() {
        when(productRepository.findAll(anySpec(), any(PageRequest.class))).thenReturn(NOTHING, ONE_PRODUCT);

        assertThat(search("card chiến LOL ngon").getTotalElements()).isEqualTo(1);
        verify(productRepository, times(2)).findAll(anySpec(), any(PageRequest.class));
        verify(listCache).put(argThat(criteria -> "card chiến LOL ngon".equals(criteria.getSearch())), any());
    }

    @Test
    @DisplayName("TC-CHAT-31: Mẫu không có trong kho thì trả rỗng, không đưa mẫu khác vào")
    void doesNotRelaxModelNumbers() {
        when(productRepository.findAll(anySpec(), any(PageRequest.class))).thenReturn(NOTHING);

        assertThat(search("rtx 5090").getTotalElements()).isZero();
        verify(productRepository, times(1)).findAll(anySpec(), any(PageRequest.class));
    }

    @Test
    @DisplayName("TC-CHAT-31: Từ khóa trống thì như không tìm")
    void ignoresBlankSearch() {
        when(productRepository.findAll(anySpec(), any(PageRequest.class))).thenReturn(ONE_PRODUCT);

        assertThat(search("   ").getTotalElements()).isEqualTo(1);
        verify(productRepository, times(1)).findAll(anySpec(), any(PageRequest.class));
    }

    @Test
    @DisplayName("TC-CHAT-46: Elasticsearch trả kết quả thì dùng luôn; trả empty thì fallback MySQL")
    void usesElasticsearchOrFallsBackToMysql() {
        var esService = mock(com.smartpc.modules.product.search.ElasticsearchProductSearchService.class);
        productService.setEsSearchService(esService);

        when(esService.search(any(), any(), any())).thenReturn(Optional.of(ONE_PRODUCT));
        assertThat(search("corsar").getTotalElements()).isEqualTo(1);
        verify(productRepository, never()).findAll(anySpec(), any(PageRequest.class));

        when(esService.search(any(), any(), any())).thenReturn(Optional.empty());
        when(productRepository.findAll(anySpec(), any(PageRequest.class))).thenReturn(ONE_PRODUCT);
        assertThat(search("corsar").getTotalElements()).isEqualTo(1);
        verify(productRepository, times(1)).findAll(anySpec(), any(PageRequest.class));
    }
}
