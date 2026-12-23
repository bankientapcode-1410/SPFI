import type { ProductSummaryDTO } from '@/features/product-catalog/types/product.types';
import { productService } from '@/services/productService';

export interface PopupAddedItemSummary {
  product_id: string;
  category_code: string;
}

export const COMPLEMENTARY_CATEGORY_MAP: Record<string, string[]> = {
  CPU: ['MOTHERBOARD', 'CPU_COOLER', 'RAM', 'SSD_M2'],
  MOTHERBOARD: ['CPU', 'RAM', 'SSD_M2', 'CASE'],
  GPU: ['PSU', 'MONITOR', 'CPU', 'CASE'],
  RAM: ['SSD_M2', 'MOTHERBOARD', 'CPU', 'CPU_COOLER'],
  SSD_M2: ['RAM', 'MOTHERBOARD', 'SSD_SATA', 'CASE'],
  SSD_SATA: ['SSD_M2', 'RAM', 'MOTHERBOARD', 'CASE'],
  PSU: ['GPU', 'CASE', 'MOTHERBOARD', 'CPU_COOLER'],
  CASE: ['PSU', 'CPU_COOLER', 'MOTHERBOARD', 'GPU'],
  CPU_COOLER: ['CPU', 'CASE', 'RAM', 'SSD_M2'],
  MONITOR: ['KEYBOARD', 'MOUSE', 'GPU', 'SSD_M2'],
  KEYBOARD: ['MOUSE', 'MONITOR', 'RAM', 'SSD_M2'],
  MOUSE: ['KEYBOARD', 'MONITOR', 'RAM', 'SSD_M2'],
};

const BUILDER_DEFAULT_CATEGORIES = [
  'MONITOR',
  'KEYBOARD',
  'MOUSE',
  'SSD_SATA',
  'CPU_COOLER',
  'RAM',
  'SSD_M2',
];

const GENERAL_DEFAULT_CATEGORIES = [
  'CPU',
  'GPU',
  'MOTHERBOARD',
  'RAM',
  'SSD_M2',
  'MONITOR',
  'KEYBOARD',
  'MOUSE',
];

function normalizeCategoryCode(code?: string): string {
  return (code || '').trim().toUpperCase();
}

function getPreferredCategories(
  addedItems: PopupAddedItemSummary[],
  source: 'PRODUCT' | 'BUILDER'
): string[] {
  if (source === 'BUILDER') {
    const addedCats = new Set(
      addedItems.map((it) => normalizeCategoryCode(it.category_code))
    );
    const missingFromDefault = BUILDER_DEFAULT_CATEGORIES.filter(
      (cat) => !addedCats.has(cat)
    );
    return missingFromDefault.length > 0
      ? [...missingFromDefault, ...GENERAL_DEFAULT_CATEGORIES]
      : GENERAL_DEFAULT_CATEGORIES;
  }

  const primaryCategory = normalizeCategoryCode(addedItems[0]?.category_code);
  return COMPLEMENTARY_CATEGORY_MAP[primaryCategory] ?? GENERAL_DEFAULT_CATEGORIES;
}

export function selectRecommendedProducts(
  candidates: ProductSummaryDTO[],
  addedItems: PopupAddedItemSummary[],
  cartProductIds: Iterable<string>,
  source: 'PRODUCT' | 'BUILDER',
  limit = 4
): ProductSummaryDTO[] {
  if (!Array.isArray(candidates) || candidates.length === 0 || limit <= 0) {
    return [];
  }

  const excludedIds = new Set<string>();
  for (const item of addedItems) {
    if (item?.product_id) excludedIds.add(item.product_id);
  }
  for (const id of cartProductIds) {
    if (id) excludedIds.add(id);
  }

  const eligible = candidates
    .filter(
      (product) =>
        Boolean(product?.product_id) &&
        product.in_stock &&
        !excludedIds.has(product.product_id)
    )
    .sort((a, b) => (b.benchmark_score || 0) - (a.benchmark_score || 0));

  if (eligible.length === 0) {
    return [];
  }

  const preferredCategories = getPreferredCategories(addedItems, source);
  const addedCategorySet = new Set(
    addedItems.map((item) => normalizeCategoryCode(item.category_code))
  );

  const selected: ProductSummaryDTO[] = [];
  const pickedIds = new Set<string>();

  const pickProduct = (product: ProductSummaryDTO | undefined) => {
    if (!product || pickedIds.has(product.product_id) || selected.length >= limit) {
      return;
    }
    pickedIds.add(product.product_id);
    selected.push(product);
  };

  // Round 1: pick 1 representative product from each preferred complementary category
  for (const cat of preferredCategories) {
    if (selected.length >= limit) break;
    const match = eligible.find(
      (p) =>
        !pickedIds.has(p.product_id) &&
        normalizeCategoryCode(p.category_code) === cat
    );
    pickProduct(match);
  }

  // Round 2: fill remaining slots from preferred complementary categories
  if (selected.length < limit) {
    const preferredSet = new Set(preferredCategories);
    for (const product of eligible) {
      if (selected.length >= limit) break;
      if (preferredSet.has(normalizeCategoryCode(product.category_code))) {
        pickProduct(product);
      }
    }
  }

  // Round 3: fill remaining slots from other categories first, then same category
  if (selected.length < limit) {
    for (const product of eligible) {
      if (selected.length >= limit) break;
      if (!addedCategorySet.has(normalizeCategoryCode(product.category_code))) {
        pickProduct(product);
      }
    }
  }

  if (selected.length < limit) {
    for (const product of eligible) {
      if (selected.length >= limit) break;
      pickProduct(product);
    }
  }

  return selected;
}

export async function fetchRecommendedProducts(
  addedItems: PopupAddedItemSummary[],
  cartProductIds: Iterable<string>,
  source: 'PRODUCT' | 'BUILDER',
  limit = 4
): Promise<ProductSummaryDTO[]> {
  try {
    const response = await productService.getProducts({
      page: 0,
      size: 48,
      sort: 'newest',
    });
    const list = response?.data?.content ?? [];
    return selectRecommendedProducts(list, addedItems, cartProductIds, source, limit);
  } catch {
    return [];
  }
}
