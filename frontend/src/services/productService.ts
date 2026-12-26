import type { AxiosResponse } from 'axios';
import apiClient, { isRequestTimeout } from './apiClient';
import {
  ProductFilterCriteria,
  ApiResponse,
  PageResponse,
  ProductSummaryDTO,
  ProductDetailDTO,
  FacetFilterGroupDTO,
  AdminProductDTO,
  buildDynamicPriceOptions,
} from '../features/product-catalog/types/product.types';
import { isBackendOfflineError } from './mockAuthDb';
import { MOCK_PRODUCTS } from './mockData';

export const productService = {
  /**
   * GET /api/v1/products
   * Duyệt sản phẩm kèm lọc Quick Chips, Whitelist specs, dải giá, phân trang
   */
  async getProducts(criteria: ProductFilterCriteria): Promise<ApiResponse<PageResponse<ProductSummaryDTO>>> {
    try {
      const params: Record<string, string> = {};

      if (criteria.category) params.category = criteria.category;
      if (criteria.brand) {
        const brands = Array.isArray(criteria.brand)
          ? criteria.brand.filter(Boolean).join(',')
          : criteria.brand;
        if (brands) params.brand = brands;
      }
      if (criteria.min_price !== undefined && criteria.min_price > 0) {
        params.min_price = String(criteria.min_price);
      }
      if (
        criteria.max_price !== undefined &&
        criteria.max_price < 999999999 &&
        Number.isFinite(criteria.max_price)
      ) {
        params.max_price = String(criteria.max_price);
      }
      if (criteria.sort && criteria.sort !== 'newest') {
        params.sort = criteria.sort;
      }
      if (criteria.page !== undefined && criteria.page > 0) {
        params.page = String(criteria.page);
      }
      if (criteria.size !== undefined && criteria.size !== 12) {
        params.size = String(criteria.size);
      }
      if (criteria.search && criteria.search.trim()) {
        params.search = criteria.search.trim();
      }

      // Serialize specs[key]
      if (criteria.specs) {
        Object.entries(criteria.specs).forEach(([key, val]) => {
          if (val !== undefined && val !== null && val !== '') {
            const strVal = Array.isArray(val) ? val.join(',') : String(val);
            if (strVal) {
              params[`specs[${key}]`] = strVal;
            }
          }
        });
      }

      const response = await apiClient.get<ApiResponse<PageResponse<ProductSummaryDTO>>>('/api/v1/products', {
        params,
      });
      return response.data;
    } catch (error) {
      if (!isBackendOfflineError(error)) throw error;
      console.warn('[productService.getProducts] Failed to call API, using fallback data:', error);
      // Fallback mock filtering
      let items = [...MOCK_PRODUCTS].filter((p) => p.is_active && !p.deleted_at);

      if (criteria.category) {
        items = items.filter((p) => p.category.category_code.toLowerCase() === criteria.category?.toLowerCase());
      }
      if (criteria.brand) {
        const brandArr = Array.isArray(criteria.brand)
          ? criteria.brand.map((b) => b.toUpperCase())
          : criteria.brand.split(',').map((b) => b.trim().toUpperCase());
        if (brandArr.length > 0 && brandArr[0] !== '') {
          items = items.filter((p) => brandArr.includes(p.brand.toUpperCase()));
        }
      }
      if (criteria.min_price !== undefined) {
        items = items.filter((p) => p.price >= (criteria.min_price || 0));
      }
      if (criteria.max_price !== undefined) {
        items = items.filter((p) => p.price <= (criteria.max_price || Infinity));
      }
      if (criteria.specs) {
        Object.entries(criteria.specs).forEach(([k, v]) => {
          if (v !== undefined && v !== null && v !== '') {
            const allowed = Array.isArray(v) ? v.map(String) : String(v).split(',').map((s) => s.trim());
            items = items.filter((p) => {
              const specVal = p.specs[k];
              if (specVal === undefined || specVal === null) return false;
              if (Array.isArray(specVal)) {
                return specVal.some((item) => allowed.includes(String(item)));
              }
              return allowed.includes(String(specVal));
            });
          }
        });
      }
      if (criteria.search) {
        items = applySemanticIntentFilter(items, criteria.search);
      }

      // Sort
      if (criteria.sort === 'price_asc') {
        items.sort((a, b) => a.price - b.price);
      } else if (criteria.sort === 'price_desc') {
        items.sort((a, b) => b.price - a.price);
      } else if (criteria.sort === 'oldest') {
        items.sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());
      } else if (!criteria.search) {
        // Chỉ sắp xếp theo mới nhất khi người dùng duyệt bình thường, không tìm kiếm.
        // Khi tìm kiếm (criteria.search), giữ nguyên thứ tự điểm liên quan (relevance ranking) đã tính!
        items.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
      }

      const page = criteria.page || 0;
      const size = criteria.size || 12;
      const totalElements = items.length;
      const totalPages = Math.ceil(totalElements / size) || 1;
      const pagedItems = items.slice(page * size, (page + 1) * size);

      const summaries: ProductSummaryDTO[] = pagedItems.map((p) => ({
        product_id: p.product_id,
        name: p.name,
        brand: p.brand,
        category_code: p.category.category_code,
        category_name: p.category.category_name,
        image_url: p.image_url || '',
        price: p.price,
        in_stock: p.stock_quantity > 0,
        benchmark_score: p.benchmark_score,
        key_specs: { ...p.specs },
      }));

      return {
        success: true,
        status_code: 200,
        message: 'Lấy danh sách sản phẩm thành công (local fallback)',
        data: {
          content: summaries,
          page,
          size,
          total_elements: totalElements,
          total_pages: totalPages,
          first: page === 0,
          last: page >= totalPages - 1,
        },
      };
    }
  },

  /**
   * GET /api/v1/products/{id}
   * Chi tiết sản phẩm đang bán
   */
  async getProductById(id: string): Promise<ApiResponse<ProductDetailDTO>> {
    try {
      const response = await apiClient.get<ApiResponse<ProductDetailDTO>>(`/api/v1/products/${id}`);
      return response.data;
    } catch (error) {
      if (!isBackendOfflineError(error)) throw error;
      console.warn(`[productService.getProductById] API call failed for id ${id}, using fallback data:`, error);
      const found = MOCK_PRODUCTS.find((p) => p.product_id === id);
      if (!found) {
        throw new Error('Sản phẩm không tồn tại');
      }

      const detail: ProductDetailDTO = {
        product_id: found.product_id,
        name: found.name,
        brand: found.brand,
        category: found.category,
        description: found.description || '',
        price: found.price,
        in_stock: found.stock_quantity > 0,
        benchmark_score: found.benchmark_score,
        image_url: found.image_url || '',
        gallery_urls: found.gallery_urls || [],
        specs: found.specs,
        spec_labels: {
          socket_type: { label: 'Socket CPU', unit: null },
          supported_sockets: { label: 'Socket hỗ trợ', unit: null },
          tdp_w: { label: 'Công suất tiêu thụ (TDP)', unit: 'W' },
          core_count: { label: 'Số nhân (Cores)', unit: 'nhân' },
          thread_count: { label: 'Số luồng (Threads)', unit: 'luồng' },
          integrated_graphics: { label: 'Đồ họa tích hợp (iGPU)', unit: null },
          vram_gb: { label: 'Dung lượng VRAM', unit: 'GB' },
          vram_type: { label: 'Loại bộ nhớ VRAM', unit: null },
          length_mm: { label: 'Chiều dài card', unit: 'mm' },
          recommended_psu_w: { label: 'Công suất nguồn khuyến nghị', unit: 'W' },
          pcie_gen: { label: 'Chuẩn giao tiếp PCIe', unit: null },
          max_pcie_gen: { label: 'Chuẩn PCIe tối đa', unit: null },
          outputs: { label: 'Cổng xuất hình', unit: null },
          form_factor: { label: 'Kích thước (Form Factor)', unit: null },
          supported_form_factors: { label: 'Hỗ trợ Mainboard', unit: null },
          supported_memory_types: { label: 'Chuẩn RAM hỗ trợ', unit: null },
          ram_slots: { label: 'Số khe cắm RAM', unit: 'khe' },
          max_ram_gb: { label: 'Dung lượng RAM tối đa', unit: 'GB' },
          m2_slots: { label: 'Số khe cắm M.2', unit: 'khe' },
          chipset: { label: 'Chipset', unit: null },
          memory_type: { label: 'Chuẩn bộ nhớ RAM', unit: null },
          capacity_gb: { label: 'Dung lượng', unit: 'GB' },
          bus_speed_mhz: { label: 'Tốc độ Bus', unit: 'MHz' },
          modules_per_kit: { label: 'Số thanh mỗi Kit', unit: 'thanh' },
          interface_type: { label: 'Chuẩn kết nối', unit: null },
          read_speed_mbps: { label: 'Tốc độ đọc tối đa', unit: 'MB/s' },
          rated_wattage_w: { label: 'Công suất định mức', unit: 'W' },
          efficiency_rating: { label: 'Chuẩn hiệu suất 80 Plus', unit: null },
          max_gpu_length_mm: { label: 'Chiều dài VGA tối đa', unit: 'mm' },
          max_cooler_height_mm: { label: 'Chiều cao tản nhiệt tối đa', unit: 'mm' },
          cooler_type: { label: 'Loại tản nhiệt', unit: null },
          height_mm: { label: 'Chiều cao tản nhiệt', unit: 'mm' },
        },
        created_at: found.created_at,
      };

      return {
        success: true,
        status_code: 200,
        message: 'Thành công',
        data: detail,
      };
    }
  },

  /**
   * GET /api/v1/products/facets?category={categoryCode}
   * Danh sách Quick Chips & dải giá sinh động từ DB
   */
  async getFacets(categoryCode: string): Promise<ApiResponse<FacetFilterGroupDTO[]>> {
    try {
      const response = await apiClient.get<ApiResponse<FacetFilterGroupDTO[]>>('/api/v1/products/facets', {
        params: { category: categoryCode },
      });
      return response.data;
    } catch (error) {
      if (!isBackendOfflineError(error)) throw error;
      console.warn(`[productService.getFacets] API call failed for category ${categoryCode}, generating fallback facets:`, error);
      const catProducts = MOCK_PRODUCTS.filter(
        (p) => p.category.category_code.toUpperCase() === categoryCode.toUpperCase()
      );

      // Brands facet
      const brandCounts: Record<string, number> = {};
      catProducts.forEach((p) => {
        brandCounts[p.brand] = (brandCounts[p.brand] || 0) + 1;
      });
      const brandOptions = Object.entries(brandCounts).map(([brand, count]) => ({
        label: brand,
        value: brand,
        count,
      }));

      const facets: FacetFilterGroupDTO[] = [
        {
          code: 'brand',
          label: 'Thương hiệu',
          filter_type: 'CHIP',
          options: brandOptions,
        },
      ];

      // Dynamic spec facets based on category
      if (categoryCode === 'CPU') {
        const socketCounts: Record<string, number> = {};
        catProducts.forEach((p) => {
          const s = p.specs.socket_type;
          if (s) socketCounts[s] = (socketCounts[s] || 0) + 1;
        });
        facets.push({
          code: 'socket_type',
          label: 'Socket',
          filter_type: 'CHIP',
          options: Object.entries(socketCounts).map(([s, count]) => ({
            label: s,
            value: s,
            count,
          })),
        });
      } else if (categoryCode === 'GPU') {
        const vramCounts: Record<string, number> = {};
        catProducts.forEach((p) => {
          const v = p.specs.vram_gb;
          if (v) vramCounts[`${v}GB`] = (vramCounts[`${v}GB`] || 0) + 1;
        });
        facets.push({
          code: 'vram_gb',
          label: 'Dung lượng VRAM',
          filter_type: 'CHIP',
          options: Object.entries(vramCounts).map(([k, count]) => ({
            label: k,
            value: k.replace('GB', ''),
            count,
          })),
        });
      } else if (categoryCode === 'MOTHERBOARD') {
        const formCounts: Record<string, number> = {};
        catProducts.forEach((p) => {
          const f = p.specs.form_factor;
          if (f) formCounts[f] = (formCounts[f] || 0) + 1;
        });
        facets.push({
          code: 'form_factor',
          label: 'Kích cỡ (Form Factor)',
          filter_type: 'CHIP',
          options: Object.entries(formCounts).map(([k, count]) => ({
            label: k,
            value: k,
            count,
          })),
        });
      } else if (categoryCode === 'RAM') {
        const memCounts: Record<string, number> = {};
        catProducts.forEach((p) => {
          const m = p.specs.memory_type;
          if (m) memCounts[m] = (memCounts[m] || 0) + 1;
        });
        facets.push({
          code: 'memory_type',
          label: 'Chuẩn RAM',
          filter_type: 'CHIP',
          options: Object.entries(memCounts).map(([k, count]) => ({
            label: k,
            value: k,
            count,
          })),
        });
      } else if (categoryCode === 'MONITOR') {
        const sizeCounts: Record<string, number> = {};
        const resCounts: Record<string, number> = {};
        const hzCounts: Record<string, number> = {};
        const panelCounts: Record<string, number> = {};
        catProducts.forEach((p) => {
          const sz = p.specs.screen_size_inch;
          if (sz !== undefined && sz !== null) {
            const key = String(sz);
            sizeCounts[key] = (sizeCounts[key] || 0) + 1;
          }
          const r = p.specs.resolution;
          if (r) resCounts[r] = (resCounts[r] || 0) + 1;
          const hz = p.specs.refresh_rate_hz;
          if (hz !== undefined && hz !== null) {
            const key = String(hz);
            hzCounts[key] = (hzCounts[key] || 0) + 1;
          }
          const panel = p.specs.panel_type;
          if (panel) panelCounts[panel] = (panelCounts[panel] || 0) + 1;
        });
        if (Object.keys(sizeCounts).length > 0) {
          facets.push({
            code: 'screen_size_inch',
            label: 'Kích thước màn hình',
            filter_type: 'CHIP',
            options: Object.entries(sizeCounts)
              .sort(([a], [b]) => Number(a) - Number(b))
              .map(([k, count]) => ({ label: `${k} inch`, value: k, count })),
          });
        }
        if (Object.keys(resCounts).length > 0) {
          facets.push({
            code: 'resolution',
            label: 'Độ phân giải',
            filter_type: 'CHIP',
            options: Object.entries(resCounts).map(([k, count]) => ({ label: k, value: k, count })),
          });
        }
        if (Object.keys(hzCounts).length > 0) {
          facets.push({
            code: 'refresh_rate_hz',
            label: 'Tần số quét',
            filter_type: 'CHIP',
            options: Object.entries(hzCounts)
              .sort(([a], [b]) => Number(a) - Number(b))
              .map(([k, count]) => ({ label: `${k} Hz`, value: k, count })),
          });
        }
        if (Object.keys(panelCounts).length > 0) {
          facets.push({
            code: 'panel_type',
            label: 'Tấm nền',
            filter_type: 'CHIP',
            options: Object.entries(panelCounts).map(([k, count]) => ({ label: k, value: k, count })),
          });
        }
      } else if (categoryCode === 'KEYBOARD') {
        const layoutCounts: Record<string, number> = {};
        const switchCounts: Record<string, number> = {};
        const ledCounts: Record<string, number> = {};
        catProducts.forEach((p) => {
          const l = p.specs.layout;
          if (l) layoutCounts[l] = (layoutCounts[l] || 0) + 1;
          const sw = p.specs.switch_type;
          if (sw) switchCounts[sw] = (switchCounts[sw] || 0) + 1;
          const led = p.specs.led_type;
          if (led) ledCounts[led] = (ledCounts[led] || 0) + 1;
        });
        if (Object.keys(layoutCounts).length > 0) {
          facets.push({
            code: 'layout',
            label: 'Layout',
            filter_type: 'CHIP',
            options: Object.entries(layoutCounts).map(([k, count]) => ({ label: k, value: k, count })),
          });
        }
        if (Object.keys(switchCounts).length > 0) {
          facets.push({
            code: 'switch_type',
            label: 'Loại Switch',
            filter_type: 'CHIP',
            options: Object.entries(switchCounts).map(([k, count]) => ({ label: k, value: k, count })),
          });
        }
        if (Object.keys(ledCounts).length > 0) {
          facets.push({
            code: 'led_type',
            label: 'Đèn LED',
            filter_type: 'CHIP',
            options: Object.entries(ledCounts).map(([k, count]) => ({ label: k, value: k, count })),
          });
        }
      } else if (categoryCode === 'MOUSE') {
        const dpiCounts: Record<string, number> = {};
        const connCounts: Record<string, number> = {};
        catProducts.forEach((p) => {
          const dpi = p.specs.dpi;
          if (dpi !== undefined && dpi !== null) {
            const key = String(dpi);
            dpiCounts[key] = (dpiCounts[key] || 0) + 1;
          }
          const c = p.specs.connection_type;
          if (c) connCounts[c] = (connCounts[c] || 0) + 1;
        });
        if (Object.keys(dpiCounts).length > 0) {
          facets.push({
            code: 'dpi',
            label: 'Độ nhạy (DPI)',
            filter_type: 'CHIP',
            options: Object.entries(dpiCounts)
              .sort(([a], [b]) => Number(a) - Number(b))
              .map(([k, count]) => ({ label: `${k} DPI`, value: k, count })),
          });
        }
        if (Object.keys(connCounts).length > 0) {
          facets.push({
            code: 'connection_type',
            label: 'Kết nối',
            filter_type: 'CHIP',
            options: Object.entries(connCounts).map(([k, count]) => ({ label: k, value: k, count })),
          });
        }
      } else if (categoryCode.toUpperCase() === 'SSD_SATA' || categoryCode.toUpperCase() === 'SSD_M2') {
        const ifaceCounts: Record<string, number> = {};
        const capCounts: Record<string, number> = {};
        catProducts.forEach((p) => {
          const iface = p.specs.interface_type;
          if (iface) ifaceCounts[iface] = (ifaceCounts[iface] || 0) + 1;
          const cap = p.specs.capacity_gb;
          if (cap !== undefined && cap !== null) {
            const key = String(cap);
            capCounts[key] = (capCounts[key] || 0) + 1;
          }
        });
        if (Object.keys(ifaceCounts).length > 0) {
          facets.push({
            code: 'interface_type',
            label: 'Chuẩn giao tiếp',
            filter_type: 'CHIP',
            options: Object.entries(ifaceCounts).map(([k, count]) => ({ label: k, value: k, count })),
          });
        }
        if (Object.keys(capCounts).length > 0) {
          facets.push({
            code: 'capacity_gb',
            label: 'Dung lượng',
            filter_type: 'CHIP',
            options: Object.entries(capCounts)
              .sort(([a], [b]) => Number(a) - Number(b))
              .map(([k, count]) => {
                const gb = Number(k);
                const label = gb >= 1000 && gb % 1000 === 0 ? `${gb / 1000}TB` : `${gb}GB`;
                return { label, value: k, count };
              }),
          });
        }
      }

      // Price options
      facets.push({
        code: 'price_ranges',
        label: 'Khoảng giá',
        filter_type: 'CHIP',
        options: buildDynamicPriceOptions(catProducts.map((p) => p.price)),
        min_price: 0,
        max_price: 30000000,
      });

      return {
        success: true,
        status_code: 200,
        message: 'Thành công',
        data: facets,
      };
    }
  },

  /**
   * Sản phẩm AI đề xuất, giữ thứ tự của AI (DD-UC1 §4.8). Sản phẩm không còn bán thì bỏ qua;
   * lỗi khác thì vẫn trả các sản phẩm tải được và bật `hasProductError`. Sản phẩm trong `loaded` không tải lại.
   */
  async getRecommendedProducts(
    productIds: string[],
    loaded: ProductSummaryDTO[] = []
  ): Promise<{ products: ProductSummaryDTO[]; hasProductError: boolean }> {
    const results = await Promise.allSettled(
      [...new Set(productIds)].map(
        async (id) => loaded.find((p) => p.product_id === id) ?? (await fetchProductSummary(id))
      )
    );
    return {
      products: results.flatMap((result) =>
        result.status === 'fulfilled' && result.value ? [result.value] : []
      ),
      hasProductError: results.some((result) => result.status === 'rejected'),
    };
  },

  /**
   * Tối đa 8 sản phẩm khác hợp với câu hỏi, không trùng sản phẩm AI đã đề xuất (DD-UC1 §4.4).
   */
  async getOtherRecommendedProducts(
    query: string,
    recommended: ProductSummaryDTO[] = []
  ): Promise<ProductSummaryDTO[]> {
    const explicitCategories = detectExplicitCategories(query);
    const categories = explicitCategories.length > 0
      ? explicitCategories
      : [...new Set(recommended.map((p) => p.category_code))];
    const pool = categories.length > 0
      ? (await Promise.all(categories.map((category) => fetchNewestProducts({ category })))).flat()
      : await fetchNewestProducts({ brands: detectExplicitBrands(query) });

    const recommendedIds = new Set(recommended.map((p) => p.product_id));
    const candidates = pool.filter((p) => !recommendedIds.has(p.product_id));
    const matches = applySemanticIntentFilter(pool.map(toIntentProduct), query)
      .map((item) => item.summary)
      .filter((p) => !recommendedIds.has(p.product_id));

    // Chưa đủ 8 thì chỉ bổ sung sản phẩm cùng danh mục, không trộn danh mục khác
    if (categories.length > 0) {
      const matchedIds = new Set(matches.map((p) => p.product_id));
      const sameCategory = candidates
        .filter((p) => !matchedIds.has(p.product_id))
        .sort((a, b) => (b.benchmark_score || 0) - (a.benchmark_score || 0));
      return [...matches, ...sameCategory].slice(0, 8);
    }
    return (matches.length > 0 ? matches : candidates).slice(0, 8);
  },
};

/** Số sản phẩm mỗi trang lớn nhất mà `GET /products` cho phép. */
const MAX_PAGE_SIZE = 48;

const PRODUCT_TIMEOUT_MS = 10_000;

/** Chỉ khi backend không chạy mới được dùng dữ liệu giả lập. */
const canUseSampleData = (error: unknown) => !isRequestTimeout(error) && isBackendOfflineError(error);

function toProductSummary(product: AdminProductDTO): ProductSummaryDTO {
  return {
    product_id: product.product_id,
    name: product.name,
    brand: product.brand,
    category_code: product.category.category_code,
    category_name: product.category.category_name,
    image_url: product.image_url || '',
    price: product.price,
    in_stock: product.stock_quantity > 0,
    benchmark_score: product.benchmark_score,
    key_specs: { ...product.specs },
  };
}

/** Trả `null` khi sản phẩm không tồn tại hoặc đã ngừng bán. */
async function fetchProductSummary(productId: string): Promise<ProductSummaryDTO | null> {
  let response: AxiosResponse<ApiResponse<ProductDetailDTO>>;
  try {
    response = await apiClient.get(`/api/v1/products/${encodeURIComponent(productId)}`, {
      timeout: PRODUCT_TIMEOUT_MS,
    });
  } catch (error) {
    if (canUseSampleData(error)) {
      const sample = MOCK_PRODUCTS.find((p) => p.product_id === productId);
      return sample ? toProductSummary(sample) : null;
    }
    if ((error as { response?: { status?: number } }).response?.status === 404) return null;
    throw error;
  }
  const detail = response.data.data;
  return {
    product_id: detail.product_id,
    name: detail.name,
    brand: detail.brand,
    category_code: detail.category.category_code,
    category_name: detail.category.category_name,
    image_url: detail.image_url || '',
    price: detail.price,
    in_stock: detail.in_stock,
    benchmark_score: detail.benchmark_score,
    key_specs: { ...detail.specs },
  };
}

/** Sản phẩm đang bán, mới nhất trước; không truyền điều kiện nào thì lấy mọi sản phẩm. */
async function fetchNewestProducts({
  category,
  brands = [],
}: {
  category?: string;
  brands?: string[];
}): Promise<ProductSummaryDTO[]> {
  // Dữ liệu có cả "LIAN LI" và "LIANLI"; Backend chỉ cho phép tối đa 10 brand
  const brandNames = [...new Set(brands.flatMap((brand) => [brand, brand.replace(/\s/g, '')]))].slice(0, 10);
  let response: AxiosResponse<ApiResponse<PageResponse<ProductSummaryDTO>>>;
  try {
    response = await apiClient.get('/api/v1/products', {
      params: { category, brand: brandNames.join(',') || undefined, size: MAX_PAGE_SIZE },
      timeout: PRODUCT_TIMEOUT_MS,
    });
  } catch (error) {
    if (!canUseSampleData(error)) throw error;
    return MOCK_PRODUCTS.filter(
      (p) =>
        p.is_active &&
        !p.deleted_at &&
        (!category || p.category.category_code === category) &&
        (brandNames.length === 0 || brandNames.includes(p.brand.toUpperCase()))
    ).map(toProductSummary);
  }
  return response.data.data.content;
}

/** Phần thông tin sản phẩm mà bộ lọc theo câu hỏi cần. */
type IntentProduct = Pick<AdminProductDTO, 'name' | 'brand' | 'price' | 'description' | 'specs'> & {
  category: { category_code: string };
};

function toIntentProduct(summary: ProductSummaryDTO): IntentProduct & { summary: ProductSummaryDTO } {
  return {
    name: summary.name,
    brand: summary.brand,
    price: summary.price,
    specs: summary.key_specs,
    category: { category_code: summary.category_code },
    summary,
  };
}

const VIETNAMESE_STOP_WORDS = new Set([
  'máy', 'tính', 'cho', 'của', 'các', 'những', 'cần', 'mua', 'tìm', 'kiếm',
  'loại', 'nào', 'được', 'với', 'trong', 'hàng', 'chính', 'hãng', 'bộ',
  'dàn', 'chiếc', 'cái', 'con', 'em', 'mình', 'tôi', 'bạn', 'giúp', 'pc'
]);

interface TierRule {
  id: string;
  category: string;
  matchQuery: (q: string) => boolean;
  isAllowedProduct: (name: string) => boolean;
  isForbiddenProduct: (name: string) => boolean;
}

const TIER_RULES: TierRule[] = [
  // Intel Core i5
  {
    id: 'intel_i5',
    category: 'CPU',
    matchQuery: (q) => /\b(i5|core\s*i5)\b/i.test(q),
    isAllowedProduct: (name) => /\bi5\b|core\s*i5/i.test(name),
    isForbiddenProduct: (name) => /\b(i3|i7|i9|core\s*i[379]|ryzen|r[3579])\b/i.test(name),
  },
  // Intel Core i7
  {
    id: 'intel_i7',
    category: 'CPU',
    matchQuery: (q) => /\b(i7|core\s*i7)\b/i.test(q),
    isAllowedProduct: (name) => /\bi7\b|core\s*i7/i.test(name),
    isForbiddenProduct: (name) => /\b(i3|i5|i9|core\s*i[359]|ryzen|r[3579])\b/i.test(name),
  },
  // Intel Core i3
  {
    id: 'intel_i3',
    category: 'CPU',
    matchQuery: (q) => /\b(i3|core\s*i3)\b/i.test(q),
    isAllowedProduct: (name) => /\bi3\b|core\s*i3/i.test(name),
    isForbiddenProduct: (name) => /\b(i5|i7|i9|core\s*i[579]|ryzen|r[3579])\b/i.test(name),
  },
  // Intel Core i9
  {
    id: 'intel_i9',
    category: 'CPU',
    matchQuery: (q) => /\b(i9|core\s*i9)\b/i.test(q),
    isAllowedProduct: (name) => /\bi9\b|core\s*i9/i.test(name),
    isForbiddenProduct: (name) => /\b(i3|i5|i7|core\s*i[357]|ryzen|r[3579])\b/i.test(name),
  },
  // AMD Ryzen 5
  {
    id: 'ryzen_5',
    category: 'CPU',
    matchQuery: (q) => /\b(ryzen\s*5|r5)\b/i.test(q),
    isAllowedProduct: (name) => /\bryzen\s*5\b/i.test(name),
    isForbiddenProduct: (name) => /\b(ryzen\s*[379]|r[379]|intel|core\s*i[3579])\b/i.test(name),
  },
  // AMD Ryzen 7
  {
    id: 'ryzen_7',
    category: 'CPU',
    matchQuery: (q) => /\b(ryzen\s*7|r7)\b/i.test(q),
    isAllowedProduct: (name) => /\bryzen\s*7\b/i.test(name),
    isForbiddenProduct: (name) => /\b(ryzen\s*[359]|r[359]|intel|core\s*i[3579])\b/i.test(name),
  },
  // AMD Ryzen 9
  {
    id: 'ryzen_9',
    category: 'CPU',
    matchQuery: (q) => /\b(ryzen\s*9|r9)\b/i.test(q),
    isAllowedProduct: (name) => /\bryzen\s*9\b/i.test(name),
    isForbiddenProduct: (name) => /\b(ryzen\s*[357]|r[357]|intel|core\s*i[3579])\b/i.test(name),
  },
  // RTX 4060
  {
    id: 'rtx_4060',
    category: 'GPU',
    matchQuery: (q) => /\b(4060|rtx\s*4060)\b/i.test(q),
    isAllowedProduct: (name) => /\b4060\b/i.test(name),
    isForbiddenProduct: (name) => /\b(4070|4080|4090|3060|3070|3080|7800|6600)\b/i.test(name),
  },
  // RTX 4070
  {
    id: 'rtx_4070',
    category: 'GPU',
    matchQuery: (q) => /\b(4070|rtx\s*4070)\b/i.test(q),
    isAllowedProduct: (name) => /\b4070\b/i.test(name),
    isForbiddenProduct: (name) => /\b(4060|4080|4090|3060|3070|3080|7800|6600)\b/i.test(name),
  },
  // RTX 4080
  {
    id: 'rtx_4080',
    category: 'GPU',
    matchQuery: (q) => /\b(4080|rtx\s*4080)\b/i.test(q),
    isAllowedProduct: (name) => /\b4080\b/i.test(name),
    isForbiddenProduct: (name) => /\b(4060|4070|4090|3060|3070|3080|7800|6600)\b/i.test(name),
  },
  // RTX 4090
  {
    id: 'rtx_4090',
    category: 'GPU',
    matchQuery: (q) => /\b(4090|rtx\s*4090)\b/i.test(q),
    isAllowedProduct: (name) => /\b4090\b/i.test(name),
    isForbiddenProduct: (name) => /\b(4060|4070|4080|3060|3070|3080|7800|6600)\b/i.test(name),
  },
  // RTX 3060
  {
    id: 'rtx_3060',
    category: 'GPU',
    matchQuery: (q) => /\b(3060|rtx\s*3060)\b/i.test(q),
    isAllowedProduct: (name) => /\b3060\b/i.test(name),
    isForbiddenProduct: (name) => /\b(4060|4070|4080|4090|3070|3080|7800)\b/i.test(name),
  },
  // RX 7800 XT
  {
    id: 'rx_7800',
    category: 'GPU',
    matchQuery: (q) => /\b(7800|rx\s*7800)\b/i.test(q),
    isAllowedProduct: (name) => /\b7800\b/i.test(name),
    isForbiddenProduct: (name) => /\b(rtx|gtx|4060|4070|4080|4090|6600)\b/i.test(name),
  },
  // RX 6600
  {
    id: 'rx_6600',
    category: 'GPU',
    matchQuery: (q) => /\b(6600|rx\s*6600)\b/i.test(q),
    isAllowedProduct: (name) => /\b6600\b/i.test(name),
    isForbiddenProduct: (name) => /\b(rtx|gtx|7800|4060|4070)\b/i.test(name),
  },
  // RAM DDR5
  {
    id: 'ram_ddr5',
    category: 'RAM',
    matchQuery: (q) => /\bddr\s*5\b/i.test(q) && !/\bddr\s*4\b/i.test(q),
    isAllowedProduct: (name) => /\bddr5\b/i.test(name),
    isForbiddenProduct: (name) => /\bddr4\b/i.test(name),
  },
  // RAM DDR4
  {
    id: 'ram_ddr4',
    category: 'RAM',
    matchQuery: (q) => /\bddr\s*4\b/i.test(q) && !/\bddr\s*5\b/i.test(q),
    isAllowedProduct: (name) => /\bddr4\b/i.test(name),
    isForbiddenProduct: (name) => /\bddr5\b/i.test(name),
  },
  // Mainboard B760
  {
    id: 'mb_b760',
    category: 'MOTHERBOARD',
    matchQuery: (q) => /\bb760\b/i.test(q),
    isAllowedProduct: (name) => /\bb760\b/i.test(name),
    isForbiddenProduct: (name) => /\b(b650|h610|z790|x670)\b/i.test(name),
  },
  // Mainboard B650
  {
    id: 'mb_b650',
    category: 'MOTHERBOARD',
    matchQuery: (q) => /\bb650\b/i.test(q),
    isAllowedProduct: (name) => /\bb650\b/i.test(name),
    isForbiddenProduct: (name) => /\b(b760|h610|z790|x670)\b/i.test(name),
  },
  // Mainboard H610
  {
    id: 'mb_h610',
    category: 'MOTHERBOARD',
    matchQuery: (q) => /\bh610\b/i.test(q),
    isAllowedProduct: (name) => /\bh610\b/i.test(name),
    isForbiddenProduct: (name) => /\b(b760|b650|z790|x670)\b/i.test(name),
  },
  // Mainboard Z790
  {
    id: 'mb_z790',
    category: 'MOTHERBOARD',
    matchQuery: (q) => /\bz790\b/i.test(q),
    isAllowedProduct: (name) => /\bz790\b/i.test(name),
    isForbiddenProduct: (name) => /\b(b760|b650|h610|x670)\b/i.test(name),
  },
];

interface BrandPattern {
  brand: string;
  pattern: RegExp;
}

const KNOWN_BRAND_PATTERNS: BrandPattern[] = [
  { brand: 'ASUS', pattern: /\b(asus|rog|tuf)\b/i },
  { brand: 'MSI', pattern: /\b(msi|meg|mpg|mag|ventus)\b/i },
  { brand: 'GIGABYTE', pattern: /\b(gigabyte|aorus)\b/i },
  { brand: 'ASROCK', pattern: /\b(asrock|taichi|phantom)\b/i },
  { brand: 'CORSAIR', pattern: /\b(corsair|vengeance|dominator)\b/i },
  { brand: 'KINGSTON', pattern: /\b(kingston|fury)\b/i },
  { brand: 'GSKILL', pattern: /\b(g\.?skill|trident)\b/i },
  { brand: 'ADATA', pattern: /\b(adata|xpg)\b/i },
  { brand: 'CRUCIAL', pattern: /\b(crucial)\b/i },
  { brand: 'SAMSUNG', pattern: /\b(samsung|evo|990\s*pro|980\s*pro)\b/i },
  { brand: 'INTEL', pattern: /\b(intel)\b/i },
  { brand: 'AMD', pattern: /\b(amd|ryzen|radeon)\b/i },
  { brand: 'NZXT', pattern: /\b(nzxt|kraken)\b/i },
  { brand: 'DEEPCOOL', pattern: /\b(deepcool)\b/i },
  { brand: 'THERMALRIGHT', pattern: /\b(thermalright|peerless|assassin)\b/i },
  { brand: 'MONTECH', pattern: /\b(montech)\b/i },
  { brand: 'LIAN LI', pattern: /\b(lian\s*li|lianli|o11)\b/i },
  { brand: 'XIGMATEK', pattern: /\b(xigmatek)\b/i },
  { brand: 'LOGITECH', pattern: /\b(logitech|logi)\b/i },
  { brand: 'RAZER', pattern: /\b(razer)\b/i },
  { brand: 'STEELSERIES', pattern: /\b(steelseries)\b/i },
  { brand: 'KEYCHRON', pattern: /\b(keychron)\b/i },
  { brand: 'AKKO', pattern: /\b(akko)\b/i },
  { brand: 'DAREU', pattern: /\b(dareu)\b/i },
  { brand: 'E-DRA', pattern: /\b(e-?dra)\b/i },
  { brand: 'LEOPOLD', pattern: /\b(leopold)\b/i },
  { brand: 'PULSAR', pattern: /\b(pulsar)\b/i },
  { brand: 'DELL', pattern: /\b(dell|alienware)\b/i },
  { brand: 'LG', pattern: /\b(lg|ultragear)\b/i },
  { brand: 'AOC', pattern: /\b(aoc)\b/i },
];

function detectExplicitBrands(query: string): string[] {
  const q = query.toLowerCase();
  const matched: string[] = [];
  for (const item of KNOWN_BRAND_PATTERNS) {
    if (item.pattern.test(q)) {
      matched.push(item.brand);
    }
  }
  return matched;
}

export function detectExplicitCategories(query: string): string[] {
  const q = query.toLowerCase();
  const explicit: string[] = [];

  // CPU (Chip, vi xử lý, dòng CPU)
  if (/\b(cpu|chip|vi xử lý|bộ vi xử lý|bộ xử lý|processor|intel core|ryzen|core\s*i[3579]|i[3579]|r[3579]|ryzen\s*[3579]|i[3579]-?\d{3,5}[a-z]*)\b/i.test(q)) {
    explicit.push('CPU');
  }
  // GPU (Card màn hình, VGA, dòng GPU)
  if (/\b(vga|gpu|card màn hình|card đồ họa|card|rtx|rx|gtx|radeon|geforce|4060|4070|4080|4090|3060)\b/i.test(q) || /chiến lol|fps|esports/.test(q)) {
    explicit.push('GPU');
  }
  // RAM (Bộ nhớ trong)
  if (/\b(ram|thanh ram|bộ nhớ trong|ddr4|ddr5)\b/i.test(q)) {
    explicit.push('RAM');
  }
  // Mainboard (Bo mạch chủ)
  if (/\b(main|mainboard|bo mạch chủ|bo mạch|motherboard|h610|b760|b650|z790|x670)\b/i.test(q)) {
    explicit.push('MOTHERBOARD');
  }
  // SSD (Ổ cứng M.2 NVMe & SATA 2.5")
  const hasNvmeKw = /(?:^|[\s,])(m2|m\.2|nvme)(?:$|[\s,])/i.test(q);
  const hasSataKw = /(?:^|[\s,])(sata|sata\s+iii|2\.5(?:"|\s*inch)?)(?:$|[\s,])/i.test(q);
  const hasGenericStorageKw = /(?:^|[\s,])(ssd|ổ\s+cứng|ổ\s+ssd|lưu\s+trữ)(?:$|[\s,])/i.test(q);
  if (hasNvmeKw && !hasSataKw) {
    explicit.push('SSD_M2');
  } else if (hasSataKw && !hasNvmeKw) {
    explicit.push('SSD_SATA');
  } else if (hasNvmeKw || hasSataKw || hasGenericStorageKw) {
    explicit.push('SSD_M2', 'SSD_SATA');
  }
  // PSU (Nguồn máy tính)
  if (/\b(nguồn|psu|bộ nguồn|công suất nguồn|80 plus|watt)\b/i.test(q)) {
    explicit.push('PSU');
  }
  // Case (Vỏ máy tính)
  if (/\b(case|vỏ case|vỏ máy tính|thùng máy|thùng case|vỏ pc|bể cá)\b/i.test(q)) {
    explicit.push('CASE');
  }
  // Cooler (Tản nhiệt CPU)
  if (/\b(tản|tản nhiệt|tản khí|tản nước|aio|cooler|cooling|kraken|assassin)\b/i.test(q)) {
    explicit.push('CPU_COOLER');
  }
  // Monitor (Màn hình máy tính) - LOẠI TRỪ TRIỆT ĐỂ khi người dùng hỏi về Card màn hình / VGA
  if (/\b(màn|màn hình|man hinh|monitor|display)\b/i.test(q)) {
    const isGpuContext = /card\s*màn|card\s*man|card\s*màn\s*hình|card\s*man\s*hinh|card\s*đồ\s*họa|card\s*do\s*hoa|\bvga\b|\bgpu\b|\brtx\b|\bgtx\b|\brx\b|\bradeon\b|\bgeforce\b/i.test(q);
    const hasExplicitMonitor = /màn\s*hình\s*máy\s*tính|man\s*hinh\s*may\s*tinh|màn\s*máy\s*tính|cả\s*màn\s*hình|cả\s*màn\s*và\s*card/i.test(q);
    if (!isGpuContext || hasExplicitMonitor) {
      explicit.push('MONITOR');
    }
  }
  // Keyboard (Bàn phím)
  if (/\b(phím|bàn phím|keyboard)\b/i.test(q)) {
    explicit.push('KEYBOARD');
  }
  // Mouse (Chuột máy tính)
  if (/\b(chuột|mouse)\b/i.test(q)) {
    explicit.push('MOUSE');
  }

  return explicit;
}

interface PriceConstraint {
  minPrice?: number;
  maxPrice?: number;
  targetPrice?: number;
  type: 'MIN' | 'MAX' | 'RANGE' | 'TARGET';
}

function normalizePriceUnit(numStr: string, unitStr?: string): number | null {
  const val = parseFloat(numStr.replace(',', '.'));
  if (isNaN(val)) return null;

  const u = (unitStr || '').toLowerCase().trim();
  if (u === 'k' || u === 'nghìn' || u === 'ngàn' || u === 'nghin' || u === 'ngan') {
    return val * 1000;
  }
  if (u === 'triệu' || u === 'trieu' || u === 'tr' || u === 'củ' || u === 'cu' || u === 'm') {
    return val * 1000000;
  }
  if (val >= 100000) {
    return val;
  }
  if (val <= 200) {
    return val * 1000000;
  }
  return val;
}

function parsePriceConstraint(query: string): PriceConstraint | null {
  const q = query.toLowerCase();

  // 1. Khoảng giá: "từ X đến Y", "X - Y triệu", "X đến Y triệu" (cả có dấu và không dấu)
  const rangeMatch = q.match(/(?:từ|tu\s*)?(\d+(?:[.,]\d+)?)\s*(?:triệu|trieu|tr|củ|cu|k)?\s*(?:đến|den|tới|toi|-)\s*(\d+(?:[.,]\d+)?)\s*(triệu|trieu|tr|củ|cu|k|nghìn|nghin|ngàn|ngan|m)?/i);
  if (rangeMatch) {
    const unit = rangeMatch[3] || 'triệu';
    const min = normalizePriceUnit(rangeMatch[1], unit);
    const max = normalizePriceUnit(rangeMatch[2], unit);
    if (min !== null && max !== null) {
      return { minPrice: Math.min(min, max), maxPrice: Math.max(min, max), type: 'RANGE' };
    }
  }

  // 2. Chặn dưới: "trên 30 triệu", "hơn 30tr", "từ 30 triệu trở lên", "> 30 triệu", "tren 30 trieu"
  const minMatch = q.match(/(?:trên|tren|hơn|hon|lớn hơn|lon hon|cao hơn|cao hon|tối thiểu|toi thieu|ít nhất|it nhat|>|>=)\s*(\d+(?:[.,]\d+)?)\s*(triệu|trieu|tr|củ|cu|k|nghìn|nghin|ngàn|ngan|m)?/i) ||
                   q.match(/(\d+(?:[.,]\d+)?)\s*(triệu|trieu|tr|củ|cu|k|nghìn|nghin|ngàn|ngan|m)?\s*(?:trở lên|tro len)/i) ||
                   q.match(/(?:từ|tu)\s*(\d+(?:[.,]\d+)?)\s*(triệu|trieu|tr|củ|cu|k|nghìn|nghin|ngàn|ngan|m)?\s*(?:trở lên|tro len)?/i);
  if (minMatch) {
    const min = normalizePriceUnit(minMatch[1], minMatch[2] || 'triệu');
    if (min !== null) {
      return { minPrice: min, type: 'MIN' };
    }
  }

  // 3. Chặn trên: "dưới 8 triệu", "nhỏ hơn 8tr", "tối đa 8 triệu", "<= 8tr", "8 triệu đổ lại/quay đầu", "duoi 8tr"
  const maxMatch = q.match(/(?:dưới|duoi|nhỏ hơn|nho hon|thấp hơn|thap hon|ít hơn|it hon|tối đa|toi da|không quá|khong qua|<|<=)\s*(\d+(?:[.,]\d+)?)\s*(triệu|trieu|tr|củ|cu|k|nghìn|nghin|ngàn|ngan|m)?/i) ||
                   q.match(/(\d+(?:[.,]\d+)?)\s*(triệu|trieu|tr|củ|cu|k|nghìn|nghin|ngàn|ngan|m)?\s*(?:đổ lại|do lai|quay đầu|quay dau|trở xuống|tro xuong)/i);
  if (maxMatch) {
    const max = normalizePriceUnit(maxMatch[1], maxMatch[2] || 'triệu');
    if (max !== null) {
      return { maxPrice: max, type: 'MAX' };
    }
  }

  // 4. Mức giá ước lượng: "tầm 15 triệu", "khoảng 15tr", "ngân sách 15 triệu", "tam 15 trieu"
  const targetMatch = q.match(/(?:tầm|tam|khoảng|khoang|mức|muc|cỡ|co|ngân sách|ngan sach)\s*(?:giá|gia)?\s*(\d+(?:[.,]\d+)?)\s*(triệu|trieu|tr|củ|cu|k|nghìn|nghin|ngàn|ngan|m)?/i);
  if (targetMatch) {
    const target = normalizePriceUnit(targetMatch[1], targetMatch[2] || 'triệu');
    if (target !== null) {
      return { targetPrice: target, type: 'TARGET' };
    }
  }

  return null;
}

function applySemanticIntentFilter<T extends IntentProduct>(products: T[], query: string): T[] {
  const qLower = query.toLowerCase().trim();
  const explicitCats = detectExplicitCategories(query);
  const explicitBrands = detectExplicitBrands(query);
  const priceConstraint = parsePriceConstraint(query);

  let candidates = products;
  // 1. Nếu câu tìm kiếm nêu rõ linh kiện cụ thể (VD: "Chip cho máy tính văn phòng" -> CPU, "Card chiến LOL" -> GPU, "RAM 16GB" -> RAM),
  // CÔ LẬP TRIỆT ĐỂ danh mục đó, TUYỆT ĐỐI không để lọt Vỏ Case, Nguồn hay linh kiện khác vào kết quả!
  if (explicitCats.length > 0) {
    candidates = candidates.filter((p) => explicitCats.includes(p.category.category_code));
  }

  // 2. Cô lập theo Mức giá & Ngân sách (Price / Budget Isolation):
  // Ví dụ: Tìm "card trên 30 triệu" thì TUYỆT ĐỐI CHỈ LẤY CARD CÓ GIÁ >= 30 TRIỆU!
  // Tìm "card dưới 8 triệu" thì CHỈ LẤY CARD <= 8 TRIỆU.
  const isPcBuildQuery = /\b(build|cấu hình|dàn pc|nguyên bộ|trọn bộ|nguyên dàn)\b/i.test(qLower) && explicitCats.length === 0;
  if (!isPcBuildQuery && priceConstraint) {
    if (priceConstraint.minPrice !== undefined) {
      candidates = candidates.filter((p) => p.price >= priceConstraint.minPrice!);
    }
    if (priceConstraint.maxPrice !== undefined) {
      candidates = candidates.filter((p) => p.price <= priceConstraint.maxPrice!);
    }
    if (priceConstraint.targetPrice !== undefined && explicitCats.length > 0) {
      candidates = candidates.filter(
        (p) => Math.abs(p.price - priceConstraint.targetPrice!) / priceConstraint.targetPrice! <= 0.45
      );
    }
  }

  // 3. Cô lập thương hiệu (Brand Isolation):
  // Ví dụ: Tìm "RTX của ASUS" thì TUYỆT ĐỐI CHỈ LẤY ASUS, KHÔNG LẪN MSI, GIGABYTE HAY HÃNG KHÁC!
  // Tìm "Chuột Logitech" chỉ lấy Logitech, tìm "CPU AMD" chỉ lấy AMD.
  if (explicitBrands.length > 0) {
    candidates = candidates.filter((p) => {
      const pBrandUpper = (p.brand || '').toUpperCase().trim();
      const pBrandClean = pBrandUpper.replace(/[\s\-_]/g, '');
      const pNameUpper = (p.name || '').toUpperCase();
      return explicitBrands.some((b) => {
        const bUpper = b.toUpperCase().trim();
        const bClean = bUpper.replace(/[\s\-_]/g, '');
        return (
          pBrandUpper === bUpper ||
          pBrandClean === bClean ||
          pNameUpper.includes(bUpper) ||
          (bUpper === 'LIAN LI' && (pBrandUpper === 'LIANLI' || pNameUpper.includes('LIAN LI') || pNameUpper.includes('LIANLI')))
        );
      });
    });
  }

  // 4. Cô lập phân khúc / dòng sản phẩm (Tier Isolation):
  // Ví dụ: Người dùng tìm "i5" thì TUYỆT ĐỐI KHÔNG đề xuất i7, i9, i3 hay Ryzen!
  // Tìm "4060" thì TUYỆT ĐỐI KHÔNG lẫn 4070 hay 4080!
  const activeRules = TIER_RULES.filter((rule) => rule.matchQuery(qLower));
  if (activeRules.length > 0) {
    candidates = candidates.filter((p) => {
      for (const rule of activeRules) {
        if (p.category.category_code === rule.category) {
          if (!rule.isAllowedProduct(p.name)) return false;
          if (rule.isForbiddenProduct(p.name)) return false;
        }
      }
      return true;
    });
  }

  // 5. Cô lập kiến trúc / dòng GPU (GPU Series Isolation: RTX/GTX vs RX/Radeon):
  // Ví dụ: Tìm "RTX" thì TUYỆT ĐỐI KHÔNG đề xuất card AMD Radeon RX!
  const isGpuQuery = explicitCats.includes('GPU') || /\b(vga|gpu|card|rtx|gtx|geforce|rx|radeon)\b/i.test(qLower);
  if (isGpuQuery) {
    const isNvidiaSeries = /\b(rtx|gtx|geforce|nvidia)\b/i.test(qLower);
    const isAmdSeries = /\b(rx|radeon)\b/i.test(qLower);
    if (isNvidiaSeries && !isAmdSeries) {
      candidates = candidates.filter((p) => {
        if (p.category.category_code !== 'GPU') return true;
        const name = p.name.toUpperCase();
        return (name.includes('RTX') || name.includes('GTX') || name.includes('GEFORCE')) && !name.includes('RADEON') && !/\bRX\b/i.test(name);
      });
    } else if (isAmdSeries && !isNvidiaSeries) {
      candidates = candidates.filter((p) => {
        if (p.category.category_code !== 'GPU') return true;
        const name = p.name.toUpperCase();
        return (name.includes('RADEON') || /\bRX\b/i.test(name)) && !name.includes('RTX') && !name.includes('GEFORCE');
      });
    }
  }

  // 6. Cô lập chuẩn thế hệ & Dung lượng RAM (RAM Generation & Capacity Isolation):
  // Ví dụ: Tìm "RAM 16GB DDR5" thì TUYỆT ĐỐI KHÔNG lẫn RAM 32GB hay RAM DDR4!
  const isRamQuery = explicitCats.includes('RAM') || /\b(ram|ddr4|ddr5)\b/i.test(qLower);
  if (isRamQuery) {
    const hasDdr5 = /\bddr\s*5\b/i.test(qLower);
    const hasDdr4 = /\bddr\s*4\b/i.test(qLower);
    if (hasDdr5 && !hasDdr4) {
      candidates = candidates.filter((p) => {
        if (p.category.category_code !== 'RAM') return true;
        const type = String(p.specs?.memory_type || '').toUpperCase();
        return type === 'DDR5' || (p.name.toUpperCase().includes('DDR5') && !p.name.toUpperCase().includes('DDR4'));
      });
    } else if (hasDdr4 && !hasDdr5) {
      candidates = candidates.filter((p) => {
        if (p.category.category_code !== 'RAM') return true;
        const type = String(p.specs?.memory_type || '').toUpperCase();
        return type === 'DDR4' || (p.name.toUpperCase().includes('DDR4') && !p.name.toUpperCase().includes('DDR5'));
      });
    }

    const capMatch = qLower.match(/\b(8|16|32|64|128)\s*(gb|g)\b/i);
    if (capMatch) {
      const targetGb = parseInt(capMatch[1], 10);
      candidates = candidates.filter((p) => {
        if (p.category.category_code !== 'RAM') return true;
        const specCap = p.specs?.capacity_gb;
        if (specCap !== undefined && specCap !== null && Number(specCap) > 0) {
          return Number(specCap) === targetGb;
        }
        // Fallback: Check strictly total capacity from product name (avoiding 2x16GB as 16GB total)
        const nameUpper = p.name.toUpperCase();
        const isModuleSub = new RegExp(`[24]x\\s*${targetGb}\\s*gb`, 'i').test(nameUpper);
        const isTotalCap = new RegExp(`\\b${targetGb}\\s*gb\\b`, 'i').test(nameUpper);
        if (isModuleSub) return false;
        return isTotalCap;
      });
    }
  }

  // 7. Cô lập thông số Màn hình (Monitor Resolution & Size)
  const isMonitorQuery = explicitCats.includes('MONITOR') || /\b(màn|màn hình|monitor)\b/i.test(qLower);
  if (isMonitorQuery) {
    const is2K = /\b(2k|qhd|1440p|2560x1440)\b/i.test(qLower);
    const is4K = /\b(4k|uhd|2160p|3840x2160)\b/i.test(qLower);
    const isFHD = /\b(fhd|1080p|1920x1080)\b/i.test(qLower);

    if (is2K) {
      candidates = candidates.filter((p) => {
        if (p.category.category_code !== 'MONITOR') return true;
        const res = String(p.specs?.resolution || '').toUpperCase();
        return res.includes('2K') || res.includes('QHD') || res.includes('2560') || p.name.toUpperCase().includes('2K');
      });
    } else if (is4K) {
      candidates = candidates.filter((p) => {
        if (p.category.category_code !== 'MONITOR') return true;
        const res = String(p.specs?.resolution || '').toUpperCase();
        return res.includes('4K') || res.includes('UHD') || res.includes('3840') || p.name.toUpperCase().includes('4K');
      });
    } else if (isFHD) {
      candidates = candidates.filter((p) => {
        if (p.category.category_code !== 'MONITOR') return true;
        const res = String(p.specs?.resolution || '').toUpperCase();
        return res.includes('FHD') || res.includes('1080') || res.includes('1920') || p.name.toUpperCase().includes('FHD');
      });
    }
  }

  // 8. Cô lập dung lượng SSD (SSD Capacity: 500GB / 1TB / 2TB)
  const isSsdQuery = explicitCats.includes('SSD_M2') || /\b(ssd|ổ cứng|nvme|m2)\b/i.test(qLower);
  if (isSsdQuery) {
    const is1TB = /\b(1tb|1000gb)\b/i.test(qLower);
    const is2TB = /\b(2tb|2000gb)\b/i.test(qLower);
    const is500GB = /\b(500gb|512gb)\b/i.test(qLower);

    if (is1TB) {
      candidates = candidates.filter((p) => {
        if (p.category.category_code !== 'SSD_M2') return true;
        const cap = p.specs?.capacity_gb;
        return cap === 1000 || cap === 1024 || p.name.toUpperCase().includes('1TB');
      });
    } else if (is2TB) {
      candidates = candidates.filter((p) => {
        if (p.category.category_code !== 'SSD_M2') return true;
        const cap = p.specs?.capacity_gb;
        return cap === 2000 || cap === 2048 || p.name.toUpperCase().includes('2TB');
      });
    } else if (is500GB) {
      candidates = candidates.filter((p) => {
        if (p.category.category_code !== 'SSD_M2') return true;
        const cap = p.specs?.capacity_gb;
        return cap === 500 || cap === 512 || p.name.toUpperCase().includes('500GB');
      });
    }
  }

  // 9. Cô lập công suất Nguồn (PSU Wattage: 550W, 650W, 750W, 850W, 1000W)
  const isPsuQuery = explicitCats.includes('PSU') || /\b(nguồn|psu|watt)\b/i.test(qLower);
  if (isPsuQuery) {
    const wattMatch = qLower.match(/\b(550|650|750|850|1000)\s*w\b/i);
    if (wattMatch) {
      const targetW = parseInt(wattMatch[1], 10);
      candidates = candidates.filter((p) => {
        if (p.category.category_code !== 'PSU') return true;
        const specW = p.specs?.rated_wattage_w;
        if (specW) return Number(specW) === targetW;
        return p.name.toUpperCase().includes(`${targetW}W`);
      });
    }
  }

  // Model & Brand tokens
  const tokenRegex = /(12100|12400|13400|13600|14600|14700|7500|7600|7800|6600|3060|4060|4070|4080|4090|ddr4|ddr5|h610|b760|b650|z790|x670|nv2|kc3000|990|870|evo|qvo|mx500|bx500|sa510|a400|sata|550bn|cv650|rm750|rm850|nyx|air\s*100|h5|o11|assassin|ak620|aqua|lt720|kraken|asus|msi|intel|amd|corsair|kingston|adata|deepcool|nzxt|thermalright|montech|lian\s*li|xigmatek|samsung|crucial|wd)/gi;
  const queryTokens = (qLower.match(tokenRegex) || []).map((t) => t.toLowerCase());

  // Lọc từ khóa có nghĩa, loại bỏ hư từ tiếng Việt như 'máy', 'tính', 'cho', 'của' để tránh match tràn lan
  const queryWords = qLower
    .split(/\s+/)
    .map((w) => w.replace(/[^\p{L}\p{N}]/gu, ''))
    .filter((w) => w.length > 1 && !VIETNAMESE_STOP_WORDS.has(w));

  const isOffice = /văn phòng|office|học tập|word|excel/.test(qLower);
  const isBudget = /giá rẻ|sinh viên|rẻ|bình dân|tiết kiệm/.test(qLower);

  const scored = candidates.map((p) => {
    let score = 0; // Điểm bắt đầu từ 0 để không kéo theo sản phẩm rác/không liên quan
    const pNameLower = p.name.toLowerCase();
    const pBrandLower = p.brand.toLowerCase();
    const pDescLower = (p.description || '').toLowerCase();

    // Direct match boost
    if (pNameLower.includes(qLower)) {
      score += 100;
    }

    // Specific tokens match (4060, 13600, asus, intel,...)
    queryTokens.forEach((token) => {
      if (pNameLower.includes(token)) score += 40;
      if (pBrandLower.includes(token)) score += 20;
    });

    // Individual content words match
    queryWords.forEach((w) => {
      if (pNameLower.includes(w)) score += 25;
      if (pDescLower.includes(w)) score += 10;
    });

    // Nếu khớp tier rule chuẩn (VD: tìm i5 ra i5) -> cộng điểm mạnh
    if (activeRules.length > 0) {
      score += 50;
    } else if (explicitCats.includes(p.category.category_code)) {
      score += 20;
    }

    // Office & Budget boosts: ưu tiên các mẫu chip/linh kiện giá mềm, tối ưu chi phí văn phòng
    if (isOffice || isBudget) {
      if (p.price <= 3500000) score += 40;
      else if (p.price <= 6000000) score += 20;
    }

    // Price alignment boost
    if (priceConstraint) {
      if (priceConstraint.targetPrice) {
        const diff = Math.abs(p.price - priceConstraint.targetPrice);
        const ratio = diff / priceConstraint.targetPrice;
        if (ratio <= 0.1) score += 60;
        else if (ratio <= 0.25) score += 40;
        else if (ratio <= 0.45) score += 20;
      } else {
        score += 40; // Đạt chuẩn khoảng giá yêu cầu (minPrice / maxPrice)
      }
    }

    return { product: p, score };
  });

  const matched = scored.filter((item) => item.score > 0).sort((a, b) => b.score - a.score);
  if (matched.length > 0) {
    return matched.map((item) => item.product);
  }

  return candidates;
}
