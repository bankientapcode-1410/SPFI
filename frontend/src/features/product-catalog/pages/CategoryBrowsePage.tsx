import React, { useEffect, useState, useCallback, useRef } from 'react';
import { Search, Filter } from 'lucide-react';
import { LoadErrorNotice } from '@/components/LoadErrorNotice';
import { SearchModeToggle } from '@/components/SearchModeToggle';
import { RetryNotice } from '@/features/ai-chat/components/RetryNotice';
import { KEYWORD_PLACEHOLDER, useSearchMode } from '@/hooks/useSearchMode';
import { extractErrorMessage } from '../../../services/authService';
import { useCategoryStore } from '../../../stores/useCategoryStore';
import { useProductFilter } from '../hooks/useProductFilter';
import { productService } from '../../../services/productService';
import { categoryService } from '../../../services/categoryService';
import {
  ProductSummaryDTO,
  FacetFilterGroupDTO,
  SpecMetadataDTO,
  DEFAULT_PRICE_OPTIONS,
} from '../types/product.types';

import { CategoryHierarchyNav } from '../components/CategoryHierarchyNav';
import { QuickChipsFilterBar } from '../components/QuickChipsFilterBar';
import { DynamicSpecsFilterPanel } from '../components/DynamicSpecsFilterPanel';
import { SortDropdown, SortValue } from '../components/SortDropdown';
import { ProductGrid } from '../components/ProductGrid';
import { PersonalizedRecommendationsStrip } from '@/features/personalization/components/PersonalizedRecommendationsStrip';

export const CategoryBrowsePage: React.FC = () => {
  const { mode: searchMode, failedQuestion, maxLength, search, changeMode } = useSearchMode();
  const { categories, error: categoryError, fetchCategories } = useCategoryStore();
  const {
    filters,
    setCategory,
    toggleBrand,
    clearBrands,
    toggleSpec,
    setSpec,
    clearAllSpecs,
    setPriceRange,
    setSort,
    setPage,
    resetFilters,
  } = useProductFilter();

  const [products, setProducts] = useState<ProductSummaryDTO[]>([]);
  const [facets, setFacets] = useState<FacetFilterGroupDTO[]>([]);
  const [specMetadata, setSpecMetadata] = useState<SpecMetadataDTO | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [totalPages, setTotalPages] = useState<number>(1);
  const [totalElements, setTotalElements] = useState<number>(0);
  const [searchInput, setSearchInput] = useState<string>(filters.search || '');
  const [productsError, setProductsError] = useState<{
    message: string;
    isBadRequest: boolean;
  } | null>(null);
  const [filtersError, setFiltersError] = useState<string | null>(null);
  const productsReqSeqRef = useRef(0);
  const metaReqSeqRef = useRef(0);

  useEffect(() => {
    setSearchInput(filters.search || '');
  }, [filters.search]);

  // Load category tree on mount
  useEffect(() => {
    fetchCategories();
  }, [fetchCategories]);

  // Load facets and specs schema when category changes
  const loadCategoryMetadata = useCallback(async () => {
    const reqSeq = ++metaReqSeqRef.current;
    if (filters.category) {
      setFacets([]);
      setSpecMetadata(null);
      setFiltersError(null);
      const [facetResult, specResult] = await Promise.allSettled([
        productService.getFacets(filters.category),
        categoryService.getCategorySpecsSchema(filters.category),
      ]);
      if (reqSeq !== metaReqSeqRef.current) return;

      let hasError = false;
      if (facetResult.status === 'fulfilled' && facetResult.value.success && facetResult.value.data) {
        setFacets(facetResult.value.data);
      } else {
        hasError = true;
      }
      if (specResult.status === 'fulfilled' && specResult.value.success && specResult.value.data) {
        setSpecMetadata(specResult.value.data);
      } else {
        hasError = true;
      }
      setFiltersError(hasError ? 'Không tải được bộ lọc' : null);
    } else {
      setFiltersError(null);
      // Fallback generic facets when no specific category is selected
      setFacets([
        {
          code: 'brand',
          label: 'Thương hiệu phổ biến',
          filter_type: 'CHIP',
          options: [
            { label: 'ASUS', value: 'ASUS', count: 0 },
            { label: 'MSI', value: 'MSI', count: 0 },
            { label: 'INTEL', value: 'INTEL', count: 0 },
            { label: 'AMD', value: 'AMD', count: 0 },
            { label: 'CORSAIR', value: 'CORSAIR', count: 0 },
          ],
        },
        {
          code: 'price_ranges',
          label: 'Khoảng giá',
          filter_type: 'CHIP',
          options: DEFAULT_PRICE_OPTIONS,
        },
      ]);
      setSpecMetadata(null);
    }
  }, [filters.category]);

  useEffect(() => {
    void loadCategoryMetadata();
  }, [loadCategoryMetadata]);

  // Fetch product list
  const fetchProducts = useCallback(async () => {
    const reqSeq = ++productsReqSeqRef.current;
    setIsLoading(true);
    setProductsError(null);
    try {
      const response = await productService.getProducts(filters);
      if (reqSeq !== productsReqSeqRef.current) return;
      if (response.success && response.data) {
        setProducts(response.data.content);
        setTotalPages(response.data.total_pages);
        setTotalElements(response.data.total_elements);
      } else {
        setProducts([]);
        setTotalPages(0);
        setTotalElements(0);
        setProductsError({
          message: response.message || 'Không tải được danh sách sản phẩm',
          isBadRequest: false,
        });
      }
    } catch (err) {
      if (reqSeq !== productsReqSeqRef.current) return;
      const status = (err as { response?: { status?: number } })?.response?.status;
      setProducts([]);
      setTotalPages(0);
      setTotalElements(0);
      setProductsError({
        message: extractErrorMessage(err, 'Không tải được danh sách sản phẩm'),
        isBadRequest: status === 400,
      });
    } finally {
      if (reqSeq === productsReqSeqRef.current) {
        setIsLoading(false);
      }
    }
  }, [filters]);

  const handleRetryAll = useCallback(() => {
    void fetchProducts();
    if (categoryError && categories.length === 0) {
      void fetchCategories();
    }
    if (filtersError) {
      void loadCategoryMetadata();
    }
  }, [fetchProducts, categoryError, categories.length, fetchCategories, filtersError, loadCategoryMetadata]);

  useEffect(() => {
    fetchProducts();
  }, [fetchProducts]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    search(searchInput);
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto px-4 py-6">
      {/* Workbench Hero Panel (Ink Light + Cobalt) */}
      <section className="bg-white border border-slate-900/[0.08] rounded-2xl p-6 md:p-8 shadow-ink-xs">
        <div className="space-y-4">
          <h1 className="text-2xl md:text-[32px] font-medium tracking-[-0.02em] text-ink-primary leading-[1.15]">
            Linh kiện máy tính &amp; kiểm tra tương thích phần cứng
          </h1>

          <SearchModeToggle mode={searchMode} onChange={(next) => changeMode(next, searchInput)} />

          {/* Search bar */}
          <form onSubmit={handleSearchSubmit} className="relative max-w-xl pt-1">
            <div className="relative flex items-center">
              <Search className="w-4 h-4 text-ink-muted absolute left-3.5 pointer-events-none" strokeWidth={1.5} />
              <input
                type="text"
                placeholder={
                  searchMode === 'keyword' ? KEYWORD_PLACEHOLDER : 'Tìm linh kiện hoặc nhập nhu cầu cấu hình'
                }
                maxLength={maxLength}
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                className="w-full h-11 pl-10 pr-28 bg-ink-bg focus:bg-white border border-slate-900/[0.1] focus:border-smart-blue rounded-[10px] text-sm text-ink-primary placeholder:text-ink-muted focus:outline-none transition-colors duration-150 ease-smooth"
              />
              <button
                type="submit"
                className="absolute right-1.5 h-8 px-4 bg-smart-blue hover:bg-smart-blue-hover active:scale-[0.98] text-white rounded-[8px] text-xs font-medium transition-[background-color,transform] duration-150 ease-smooth"
                title={
                  searchMode === 'keyword' ? 'Tìm kiếm linh kiện' : 'Tìm kiếm và tư vấn cấu hình SmartPC'
                }
              >
                Tìm kiếm
              </button>
            </div>
          </form>

          {searchMode === 'ai' && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs text-ink-muted">Gợi ý:</span>
              {[
                '20 triệu build gì',
                'Card chiến LOL ngon',
                'Chip cho máy văn phòng',
                'Cấu hình đồ họa 25 triệu',
              ].map((prompt, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => search(prompt, 'ai')}
                  className="text-xs px-2.5 py-1 rounded-[6px] bg-ink-bg hover:bg-ink-raised text-ink-secondary hover:text-ink-primary border border-slate-900/[0.08] transition-colors duration-150 ease-smooth"
                >
                  {prompt}
                </button>
              ))}
            </div>
          )}
        </div>
      </section>

      {failedQuestion && (
        <RetryNotice
          role="alert"
          message="AI tạm thời không khả dụng, hiển thị kết quả tìm kiếm theo từ khóa."
          actionLabel="Thử lại với AI"
          onRetry={() => search(failedQuestion, 'ai')}
        />
      )}

      {/* Personalized Recommendations Strip (Members only — Zero-401 for Guests) */}
      <PersonalizedRecommendationsStrip />

      {/* Category Hierarchy Navigation */}
      {!productsError && categoryError && categories.length === 0 && (
        <LoadErrorNotice
          variant="inline"
          message="Không tải được danh mục"
          onRetry={() => void fetchCategories()}
        />
      )}
      <CategoryHierarchyNav
        categories={categories}
        selectedCategoryCode={filters.category}
        onSelectCategory={setCategory}
      />

      {/* Quick Chips Filter Bar */}
      {!productsError && filtersError && (
        <LoadErrorNotice
          variant="inline"
          message={filtersError}
          onRetry={() => void loadCategoryMetadata()}
        />
      )}
      <QuickChipsFilterBar
        facets={facets}
        activeBrands={Array.isArray(filters.brand) ? filters.brand : filters.brand ? [filters.brand] : []}
        activeSpecs={filters.specs}
        minPrice={filters.min_price}
        maxPrice={filters.max_price}
        onToggleBrand={toggleBrand}
        onClearBrands={clearBrands}
        onSetPriceRange={setPriceRange}
        onResetFilters={resetFilters}
      />

      {/* Dynamic Specs Filter Panel (if category is selected and has schema) */}
      {filters.category && specMetadata && (
        <DynamicSpecsFilterPanel
          specMetadata={specMetadata}
          facets={facets}
          activeSpecs={filters.specs}
          onToggleSpec={toggleSpec}
          onSetSpec={setSpec}
          onClearSpecs={clearAllSpecs}
        />
      )}

      {productsError ? (
        <LoadErrorNotice
          variant="card"
          message={productsError.message}
          onRetry={productsError.isBadRequest ? resetFilters : handleRetryAll}
          actionLabel={productsError.isBadRequest ? 'Xóa toàn bộ bộ lọc' : 'Thử lại'}
        />
      ) : (
        <>
          {/* Toolbar: Product Count & Sort */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white px-4 py-3 rounded-xl border border-slate-900/[0.08] shadow-ink-xs">
            <div className="flex items-center gap-2">
              <Filter className="w-4 h-4 text-ink-muted" strokeWidth={1.5} />
              <span className="text-sm text-ink-secondary">
                {isLoading && filters.search ? (
                  `Đang tìm "${filters.search}"`
                ) : (
                  <>
                    Tìm thấy{' '}
                    <span className="font-mono font-medium text-ink-primary tabular-nums">
                      {totalElements}
                    </span>{' '}
                    sản phẩm
                    {filters.search && ` cho "${filters.search}"`}
                  </>
                )}
              </span>
              {filters.category && (
                <span className="spec-tag text-smart-blue bg-smart-blue/[0.06] border-smart-blue/20">
                  {filters.category}
                </span>
              )}
            </div>

            <SortDropdown
              value={(filters.sort as SortValue) || 'newest'}
              onChange={(val) => setSort(val)}
            />
          </div>

          {/* Main Product Grid */}
          <ProductGrid
            products={products}
            isLoading={isLoading}
            currentPage={filters.page || 0}
            totalPages={totalPages}
            totalElements={totalElements}
            onPageChange={setPage}
            onResetFilters={resetFilters}
          />
        </>
      )}
    </div>
  );
};
