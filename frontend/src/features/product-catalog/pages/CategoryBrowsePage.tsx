import { useNavigate } from 'react-router-dom';
import React, { useEffect, useState, useCallback } from 'react';
import { Search, Filter, ShieldCheck, Cpu, CheckCircle2 } from 'lucide-react';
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
  const navigate = useNavigate();
  const { categories, fetchCategories } = useCategoryStore();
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

  useEffect(() => {
    setSearchInput(filters.search || '');
  }, [filters.search]);

  // Load category tree on mount
  useEffect(() => {
    fetchCategories();
  }, [fetchCategories]);

  // Load facets and specs schema when category changes
  useEffect(() => {
    const loadCategoryMetadata = async () => {
      if (filters.category) {
        try {
          const [facetRes, specRes] = await Promise.all([
            productService.getFacets(filters.category),
            categoryService.getCategorySpecsSchema(filters.category),
          ]);
          if (facetRes.success && facetRes.data) {
            setFacets(facetRes.data);
          }
          if (specRes.success && specRes.data) {
            setSpecMetadata(specRes.data);
          }
        } catch (err) {
          console.error('Error loading facets/specs schema:', err);
        }
      } else {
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
    };

    loadCategoryMetadata();
  }, [filters.category]);

  // Fetch product list
  const fetchProducts = useCallback(async () => {
    setIsLoading(true);
    try {
      const response = await productService.getProducts(filters);
      if (response.success && response.data) {
        setProducts(response.data.content);
        setTotalPages(response.data.total_pages);
        setTotalElements(response.data.total_elements);
      }
    } catch (err) {
      console.error('Failed to load products:', err);
    } finally {
      setIsLoading(false);
    }
  }, [filters]);

  useEffect(() => {
    fetchProducts();
  }, [fetchProducts]);

  // Handle Search Submit -> Hỏi Chuyên gia AI
  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (searchInput.trim()) {
      navigate(`/ai-search?q=${encodeURIComponent(searchInput.trim())}`);
    } else {
      navigate('/ai-search');
    }
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto px-4 py-6">
      {/* Workbench Hero Panel (Ink Light + Cobalt) */}
      <section className="bg-white border border-slate-900/[0.08] rounded-2xl p-6 md:p-8 shadow-ink-xs">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-center">
          <div className="lg:col-span-8 space-y-4">
            <h1 className="text-2xl md:text-[32px] font-medium tracking-[-0.02em] text-ink-primary leading-[1.15]">
              Linh kiện máy tính &amp; kiểm tra tương thích phần cứng
            </h1>

            <p className="text-sm text-ink-secondary leading-relaxed max-w-2xl">
              Mọi linh kiện đều chuẩn hóa thông số kỹ thuật theo từng dòng sản phẩm, tự động đối soát Socket CPU, chuẩn RAM, chiều dài GPU và công suất nguồn.
            </p>

            {/* Search bar */}
            <form onSubmit={handleSearchSubmit} className="relative max-w-xl pt-1">
              <div className="relative flex items-center">
                <Search className="w-4 h-4 text-ink-muted absolute left-3.5 pointer-events-none" strokeWidth={1.5} />
                <input
                  type="text"
                  placeholder="Tìm linh kiện hoặc nhập nhu cầu cấu hình"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  className="w-full h-11 pl-10 pr-28 bg-ink-bg focus:bg-white border border-slate-900/[0.1] focus:border-smart-blue rounded-[10px] text-sm text-ink-primary placeholder:text-ink-muted focus:outline-none transition-colors duration-150 ease-smooth"
                />
                <button
                  type="submit"
                  className="absolute right-1.5 h-8 px-4 bg-smart-blue hover:bg-smart-blue-hover active:scale-[0.98] text-white rounded-[8px] text-xs font-medium transition-[background-color,transform] duration-150 ease-smooth"
                  title="Tìm kiếm và tư vấn cấu hình SmartPC"
                >
                  Tìm kiếm
                </button>
              </div>
            </form>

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
                  onClick={() => navigate(`/ai-search?q=${encodeURIComponent(prompt)}`)}
                  className="text-xs px-2.5 py-1 rounded-[6px] bg-ink-bg hover:bg-ink-raised text-ink-secondary hover:text-ink-primary border border-slate-900/[0.08] transition-colors duration-150 ease-smooth"
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>

          {/* Right compact technical summary column */}
          <div className="lg:col-span-4 bg-ink-bg border border-slate-900/[0.06] rounded-xl p-4 space-y-3">
            <div className="flex items-start gap-3">
              <Cpu className="w-4 h-4 text-ink-muted mt-0.5 flex-shrink-0" strokeWidth={1.5} />
              <div className="min-w-0">
                <div className="text-xs font-medium text-ink-primary">Đối soát tương thích tự động</div>
                <div className="text-xs text-ink-muted font-mono tabular-nums mt-0.5">Rule Engine &lt; 2 ms</div>
              </div>
            </div>
            <div className="border-t border-slate-900/[0.06] pt-3 flex items-start gap-3">
              <CheckCircle2 className="w-4 h-4 text-[#16A34A] mt-0.5 flex-shrink-0" strokeWidth={1.5} />
              <div className="min-w-0">
                <div className="text-xs font-medium text-ink-primary">Thông số kỹ thuật chuẩn hóa</div>
                <div className="text-xs text-ink-muted mt-0.5">Lọc nhanh theo Socket, VRAM, TDP, Form Factor</div>
              </div>
            </div>
            <div className="border-t border-slate-900/[0.06] pt-3 flex items-start gap-3">
              <ShieldCheck className="w-4 h-4 text-ink-muted mt-0.5 flex-shrink-0" strokeWidth={1.5} />
              <div className="min-w-0">
                <div className="text-xs font-medium text-ink-primary">Bảo hành chính hãng 36 tháng</div>
                <div className="text-xs text-ink-muted mt-0.5">Hỗ trợ 1 đổi 1 và giao nhanh nội thành 2h</div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Personalized Recommendations Strip (Members only — Zero-401 for Guests) */}
      <PersonalizedRecommendationsStrip />

      {/* Category Hierarchy Navigation */}
      <CategoryHierarchyNav
        categories={categories}
        selectedCategoryCode={filters.category}
        onSelectCategory={setCategory}
      />

      {/* Quick Chips Filter Bar */}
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

      {/* Toolbar: Product Count & Sort */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white px-4 py-3 rounded-xl border border-slate-900/[0.08] shadow-ink-xs">
        <div className="flex items-center gap-2">
          <Filter className="w-4 h-4 text-ink-muted" strokeWidth={1.5} />
          <span className="text-sm text-ink-secondary">
            Tìm thấy{' '}
            <span className="font-mono font-medium text-ink-primary tabular-nums">
              {totalElements}
            </span>{' '}
            sản phẩm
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
    </div>
  );
};
