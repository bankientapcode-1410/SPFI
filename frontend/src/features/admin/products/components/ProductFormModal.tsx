import React, { useState, useEffect } from 'react';
import { X, Save, AlertTriangle } from 'lucide-react';
import {
  AdminProductDTO,
  CreateProductRequest,
  UpdateProductRequest,
  SpecMetadataDTO,
  CategoryTreeDTO,
} from '../../../product-catalog/types/product.types';
import { extractErrorMessage } from '../../../../services/authService';
import { categoryService } from '../../../../services/categoryService';
import { productAdminService } from '../../../../services/productAdminService';
import { FieldError } from '@/components/FieldError';
import { LoadErrorNotice } from '@/components/LoadErrorNotice';
import { INVALID_INPUT_CLASS, keepFocus, useFieldErrors } from '@/hooks/useFieldErrors';
import { parseNumberInput } from '@/utils/numberInput';
import {
  PRODUCT_FIELDS,
  parseGallery,
  specFieldName,
  validateProduct,
} from '../utils/productValidation';
import { DynamicSpecsEditor } from './DynamicSpecsEditor';

interface ProductFormModalProps {
  isOpen: boolean;
  product?: AdminProductDTO | null; // If provided -> Update mode, else Create mode
  leafCategories: CategoryTreeDTO[];
  onClose: () => void;
  onSuccess: () => void;
}

export const ProductFormModal: React.FC<ProductFormModalProps> = ({
  isOpen,
  product,
  leafCategories,
  onClose,
  onSuccess,
}) => {
  const isEditMode = !!product;

  const [formData, setFormData] = useState<{
    name: string;
    brand: string;
    category_code: string;
    price?: number;
    stock_quantity?: number;
    benchmark_score?: number;
    image_url: string;
    description: string;
    is_active: boolean;
    specs: Record<string, any>;
    version: number;
  }>({
    name: '',
    brand: '',
    category_code: 'CPU',
    price: undefined,
    stock_quantity: 0,
    benchmark_score: 0,
    image_url: '',
    description: '',
    is_active: true,
    specs: {},
    version: 0,
  });

  const [specMetadata, setSpecMetadata] = useState<SpecMetadataDTO | null>(null);
  const [isLoadingSchema, setIsLoadingSchema] = useState<boolean>(false);
  const [schemaError, setSchemaError] = useState<string | null>(null);
  const [schemaRetryTick, setSchemaRetryTick] = useState<number>(0);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [generalError, setGeneralError] = useState<string | null>(null);
  const [galleryInput, setGalleryInput] = useState<string>('');

  const specFields = specMetadata?.has_schema ? specMetadata.fields : [];
  const specFieldNames = specFields.map((field) => specFieldName(field.key));
  const { errorOf, fieldProps, touch, revealAll, showServerErrors, clearServerError, reset } =
    useFieldErrors<string>(validateProduct(formData, galleryInput, specFields));

  const updateField = (
    field: (typeof PRODUCT_FIELDS)[number],
    value: string | number | undefined
  ) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
    clearServerError(field);
  };

  // Populate form on edit
  useEffect(() => {
    if (product) {
      setFormData({
        name: product.name,
        brand: product.brand,
        category_code: product.category.category_code,
        price: product.price,
        stock_quantity: product.stock_quantity,
        benchmark_score: product.benchmark_score ?? 0,
        image_url: product.image_url || '',
        description: product.description || '',
        is_active: product.is_active,
        specs: { ...(product.specs || {}) },
        version: product.version ?? 0,
      });
      setGalleryInput((product.gallery_urls || []).join('\n'));
    } else {
      const defaultCategory = leafCategories.length > 0 ? leafCategories[0].category_code : 'CPU';
      setFormData({
        name: '',
        brand: '',
        category_code: defaultCategory,
        price: undefined,
        stock_quantity: 10,
        benchmark_score: 0,
        image_url: '',
        description: '',
        is_active: true,
        specs: {},
        version: 0,
      });
      setGalleryInput('');
    }
    reset();
    setGeneralError(null);
  }, [product, leafCategories, isOpen]);

  // Load SpecMetadata when category changes
  useEffect(() => {
    if (!isOpen || !formData.category_code) return;
    let cancelled = false;
    setSpecMetadata(null);
    setSchemaError(null);
    setIsLoadingSchema(true);

    const loadSchema = async () => {
      try {
        const res = await categoryService.getCategorySpecsSchema(formData.category_code);
        if (cancelled) return;
        if (res.success && res.data) {
          setSpecMetadata(res.data);
        } else {
          setSchemaError(res.message || 'Không tải được biểu mẫu thông số kỹ thuật');
        }
      } catch (err) {
        if (cancelled) return;
        setSpecMetadata(null);
        setSchemaError(
          extractErrorMessage(err, 'Không tải được biểu mẫu thông số kỹ thuật')
        );
      } finally {
        if (!cancelled) {
          setIsLoadingSchema(false);
        }
      }
    };
    void loadSchema();
    return () => {
      cancelled = true;
    };
  }, [isOpen, formData.category_code, schemaRetryTick]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const fieldOrder = [...PRODUCT_FIELDS, ...specFieldNames];
    setGeneralError(null);
    if (revealAll(form, fieldOrder)) return;
    setIsSubmitting(true);

    try {
      if (isEditMode && product) {
        const payload: UpdateProductRequest = {
          name: formData.name.trim(),
          brand: formData.brand.trim().toUpperCase(),
          category_code: formData.category_code,
          price: Number(formData.price),
          stock_quantity: Number(formData.stock_quantity),
          benchmark_score: formData.benchmark_score ?? 0,
          image_url: formData.image_url.trim() || undefined,
          gallery_urls: parseGallery(galleryInput),
          description: formData.description.trim() || undefined,
          is_active: formData.is_active,
          specs: formData.specs,
          version: formData.version,
        };

        const res = await productAdminService.updateProduct(product.product_id, payload);
        if (res.success) {
          onSuccess();
          onClose();
        } else {
          setGeneralError(res.message || 'Cập nhật sản phẩm thất bại');
        }
      } else {
        const payload: CreateProductRequest = {
          name: formData.name.trim(),
          brand: formData.brand.trim().toUpperCase(),
          category_code: formData.category_code,
          price: Number(formData.price),
          stock_quantity: Number(formData.stock_quantity),
          benchmark_score: formData.benchmark_score ?? 0,
          image_url: formData.image_url.trim() || undefined,
          gallery_urls: parseGallery(galleryInput),
          description: formData.description.trim() || undefined,
          is_active: formData.is_active,
          specs: formData.specs,
        };

        const res = await productAdminService.createProduct(payload);
        if (res.success) {
          onSuccess();
          onClose();
        } else {
          setGeneralError(res.message || 'Thêm mới sản phẩm thất bại');
        }
      }
    } catch (err: any) {
      const data = err?.response?.data;
      if (data) {
        if (data.error_code === 'PROD_CONCURRENT_MODIFICATION') {
          setGeneralError(
            'Sản phẩm vừa được người khác chỉnh sửa. Vui lòng tải lại trang và thử lại.'
          );
        } else if (!showServerErrors(err, form, fieldOrder)) {
          const details = (data.errors ?? []).map((item: { message?: string }) => item.message);
          setGeneralError(
            details.filter(Boolean).join(' • ') || data.message || 'Đã có lỗi xảy ra'
          );
        }
      } else {
        setGeneralError(err?.message || 'Lỗi mạng hoặc máy chủ không phản hồi');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white rounded-3xl max-w-4xl w-full max-h-[90vh] overflow-hidden shadow-2xl flex flex-col border border-slate-200 animate-in fade-in zoom-in-95">
        {/* Modal Header */}
        <div className="px-6 py-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
          <h3 className="font-extrabold text-base md:text-lg text-smart-navy">
            {isEditMode ? `Chỉnh sửa linh kiện: ${product?.name}` : 'Thêm mới linh kiện phần cứng'}
          </h3>
          <button
            onMouseDown={keepFocus}
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-slate-600 rounded-xl hover:bg-slate-200 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body Form */}
        <form onSubmit={handleSubmit} noValidate className="flex-1 overflow-y-auto p-6 space-y-6">
          {generalError && (
            <div className="p-4 bg-red-50 border border-red-200 rounded-2xl flex items-start gap-3 text-xs md:text-sm text-smart-red font-semibold">
              <AlertTriangle className="w-5 h-5 flex-shrink-0 text-smart-red mt-0.5" />
              <span>{generalError}</span>
            </div>
          )}

          {/* Section 1: Basic Info */}
          <div className="space-y-4">
            <h4 className="font-bold text-sm text-smart-navy border-b border-slate-100 pb-2">
              1. Thông tin thương mại cơ bản
            </h4>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="md:col-span-2 space-y-1">
                <label className="text-xs font-bold text-slate-700">
                  Tên sản phẩm linh kiện <span className="text-smart-red">*</span>
                </label>
                <input
                  type="text"
                  required
                  placeholder="VD: Card màn hình ASUS Dual GeForce RTX 4060 V2 OC 8GB GDDR6"
                  value={formData.name}
                  onChange={(e) => updateField('name', e.target.value)}
                  {...fieldProps('name')}
                  className={`w-full text-xs md:text-sm px-3.5 py-2.5 border border-slate-200 rounded-xl focus:outline-none focus:border-smart-blue focus:ring-2 focus:ring-smart-blue/20 ${INVALID_INPUT_CLASS}`}
                />
                <FieldError field="name" message={errorOf('name')} />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-700">
                  Thương hiệu (Brand) <span className="text-smart-red">*</span>
                </label>
                <input
                  type="text"
                  required
                  placeholder="VD: ASUS, MSI, INTEL, AMD..."
                  value={formData.brand}
                  onChange={(e) => updateField('brand', e.target.value.toUpperCase())}
                  {...fieldProps('brand')}
                  className={`w-full text-xs md:text-sm px-3.5 py-2.5 border border-slate-200 rounded-xl uppercase focus:outline-none focus:border-smart-blue focus:ring-2 focus:ring-smart-blue/20 ${INVALID_INPUT_CLASS}`}
                />
                <FieldError field="brand" message={errorOf('brand')} />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-700">
                  Danh mục phần cứng <span className="text-smart-red">*</span>
                </label>
                <select
                  disabled={isEditMode}
                  value={formData.category_code}
                  onChange={(e) => {
                    setFormData({ ...formData, category_code: e.target.value, specs: {} });
                    if (specFieldNames.length > 0) reset(...specFieldNames);
                  }}
                  className="w-full text-xs md:text-sm px-3.5 py-2.5 border border-slate-200 rounded-xl bg-white disabled:bg-slate-100 disabled:cursor-not-allowed focus:outline-none focus:border-smart-blue"
                >
                  {leafCategories.map((cat) => (
                    <option key={cat.category_id} value={cat.category_code}>
                      {cat.category_name} ({cat.category_code})
                    </option>
                  ))}
                </select>
                {isEditMode && (
                  <span className="text-[11px] text-slate-400">Không thể đổi danh mục sau khi tạo</span>
                )}
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-700">
                  Giá bán niêm yết (VND) <span className="text-smart-red">*</span>
                </label>
                <input
                  type="number"
                  required
                  value={formData.price ?? ''}
                  onChange={(e) => updateField('price', parseNumberInput(e.target.value))}
                  {...fieldProps('price')}
                  className={`w-full text-xs md:text-sm px-3.5 py-2.5 border border-slate-200 rounded-xl focus:outline-none focus:border-smart-blue ${INVALID_INPUT_CLASS}`}
                />
                <FieldError field="price" message={errorOf('price')} />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-700">
                  Số lượng tồn kho <span className="text-smart-red">*</span>
                </label>
                <input
                  type="number"
                  required
                  min={0}
                  value={formData.stock_quantity ?? ''}
                  onChange={(e) => updateField('stock_quantity', parseNumberInput(e.target.value))}
                  {...fieldProps('stock_quantity')}
                  className={`w-full text-xs md:text-sm px-3.5 py-2.5 border border-slate-200 rounded-xl focus:outline-none focus:border-smart-blue ${INVALID_INPUT_CLASS}`}
                />
                <FieldError field="stock_quantity" message={errorOf('stock_quantity')} />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-700">
                  Điểm Benchmark chuẩn hóa (0 - 100)
                </label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  step={0.1}
                  value={formData.benchmark_score ?? ''}
                  onChange={(e) => updateField('benchmark_score', parseNumberInput(e.target.value))}
                  {...fieldProps('benchmark_score')}
                  className={`w-full text-xs md:text-sm px-3.5 py-2.5 border border-slate-200 rounded-xl focus:outline-none focus:border-smart-blue ${INVALID_INPUT_CLASS}`}
                />
                <FieldError field="benchmark_score" message={errorOf('benchmark_score')} />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-700">Trạng thái kinh doanh</label>
                <div className="flex items-center gap-3 pt-2">
                  <label className="inline-flex items-center gap-2 cursor-pointer text-xs font-semibold text-slate-700">
                    <input
                      type="checkbox"
                      checked={formData.is_active}
                      onChange={(e) => setFormData({ ...formData, is_active: e.target.checked })}
                      className="w-4 h-4 rounded text-smart-blue focus:ring-smart-blue"
                    />
                    <span>Đang bán</span>
                  </label>
                </div>
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-bold text-slate-700">URL Ảnh đại diện</label>
              <input
                type="text"
                placeholder="/images/products/... hoặc https://..."
                value={formData.image_url}
                onChange={(e) => updateField('image_url', e.target.value)}
                {...fieldProps('image_url')}
                className={`w-full text-xs px-3.5 py-2 border border-slate-200 rounded-xl focus:outline-none focus:border-smart-blue ${INVALID_INPUT_CLASS}`}
              />
              <FieldError field="image_url" message={errorOf('image_url')} />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-bold text-slate-700">
                Ảnh bổ sung (mỗi đường dẫn một dòng, tối đa 10 ảnh)
              </label>
              <textarea
                rows={2}
                placeholder="/images/products/... hoặc https://..."
                value={galleryInput}
                onChange={(e) => {
                  setGalleryInput(e.target.value);
                  clearServerError('gallery_urls');
                }}
                {...fieldProps('gallery_urls')}
                className={`w-full text-xs px-3.5 py-2 border border-slate-200 rounded-xl focus:outline-none focus:border-smart-blue ${INVALID_INPUT_CLASS}`}
              />
              <FieldError field="gallery_urls" message={errorOf('gallery_urls')} />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-bold text-slate-700">Mô tả sản phẩm</label>
              <textarea
                rows={3}
                placeholder="Giới thiệu tính năng, công nghệ tản nhiệt, bảo hành..."
                value={formData.description}
                onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                className="w-full text-xs px-3.5 py-2 border border-slate-200 rounded-xl focus:outline-none focus:border-smart-blue"
              />
            </div>
          </div>

          {/* Section 2: Specs */}
          <div className="space-y-4 pt-4 border-t border-slate-200">
            <h4 className="font-bold text-sm text-smart-navy">
              2. Thông số kỹ thuật
            </h4>

            {isLoadingSchema ? (
              <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-500 font-semibold">
                Đang tải biểu mẫu thông số...
              </div>
            ) : schemaError ? (
              <LoadErrorNotice
                variant="inline"
                message={schemaError}
                onRetry={() => setSchemaRetryTick((n) => n + 1)}
              />
            ) : (
              <DynamicSpecsEditor
                specMetadata={specMetadata}
                values={formData.specs}
                onChange={(specs) => setFormData({ ...formData, specs })}
                errorOf={errorOf}
                fieldProps={fieldProps}
                onFieldTouched={touch}
                onFieldEdited={clearServerError}
              />
            )}
          </div>

          {/* Footer Submit Buttons */}
          <div className="pt-6 border-t border-slate-200 flex items-center justify-end gap-3 sticky bottom-0 bg-white py-2">
            <button
              type="button"
              onMouseDown={keepFocus}
              onClick={onClose}
              disabled={isSubmitting}
              className="px-5 py-2.5 rounded-xl text-xs md:text-sm font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 transition"
            >
              Hủy bỏ
            </button>
            <button
              type="submit"
              onMouseDown={keepFocus}
              disabled={isSubmitting}
              className="px-6 py-2.5 rounded-xl text-xs md:text-sm font-bold bg-smart-blue hover:bg-blue-700 text-white shadow-lg shadow-blue-500/20 flex items-center gap-2 transition active:scale-95 disabled:opacity-50"
            >
              {isSubmitting ? (
                <>
                  <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  <span>Đang lưu...</span>
                </>
              ) : (
                <>
                  <Save className="w-4 h-4" />
                  <span>{isEditMode ? 'Cập nhật linh kiện' : 'Lưu sản phẩm'}</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
