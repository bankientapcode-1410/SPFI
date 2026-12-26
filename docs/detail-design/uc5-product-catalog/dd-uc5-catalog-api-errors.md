# TÀI LIỆU THIẾT KẾ CHI TIẾT CHỨC NĂNG (SUB-DD)
## UC1a, UC5 - Báo đúng lỗi API khi đọc sản phẩm và danh mục

### Agent Context Card
* **Mã tài liệu:** `DD-UC5-CATALOG-API-ERRORS` — **Phiên bản:** `v1.0` — **Trạng thái:** Đã triển khai (2026-12-26)
* **DD Check:** PASS (2026-12-26) — đã đối chiếu: `sdd.md`, `dd-uc5-product-catalog`, `dd-uc5-admin-api-errors`, `dd-uc1-ai-chat`, `dd-uc2-api-errors`, `dd-uc4-cart-management`, `dd-frontend-ui-standards`, code Frontend / Backend, API đang chạy
* **Parent DD:** [dd-uc5-product-catalog.md](../dd-uc5-product-catalog.md) (Mục 7, mã lỗi `PROD_*`). Nối tiếp [dd-uc5-admin-api-errors.md](dd-uc5-admin-api-errors.md)
* **WBS:** `7.2.1`, `7.2.2`, `7.2.3`, `7.2.5` (sửa hành vi sẵn có, không thêm WBS)
* **Owned Files** (`frontend/src/`):
  * Service, store: `services/categoryService.ts`, `services/productService.ts`, hàm `updateCategory` trong `services/productAdminService.ts`, `stores/useCategoryStore.ts`
  * Dùng chung: `components/LoadErrorNotice.tsx` (mới)
  * Trang khách: `features/product-catalog/pages/CategoryBrowsePage.tsx`, `pages/ProductDetailPage.tsx`, `components/ProductGrid.tsx`, `hooks/useProductDetail.ts`
  * Popup giỏ hàng: `features/cart/utils/cartRecommendations.ts`, `features/cart/components/AddToCartSuccessModal.tsx`
  * Quản trị: `AdminCategoryPage.tsx`, `AdminProductListPage.tsx`, `ProductFormModal.tsx`
  * Test: các file ở Mục 6
* **Chỉ đọc:** `services/mockAuthDb.ts` (`isBackendOfflineError`), `services/authService.ts` (`extractErrorMessage`), `test/apiErrors.ts`, `ComponentPickerModal.tsx`, `AISearchPage.tsx`, toàn bộ Backend
* **Test Target:** `TC-PROD-38..45`, `TC-CAT-07..09`

---

## 1. Mục tiêu & Phạm vi

Khi server trả lỗi, trang khách và trang quản trị hiện câu lỗi; không hiện sản phẩm, giá, cây danh mục hay biểu mẫu giả, và không báo "không tìm thấy" khi thật ra là tải lỗi. Dữ liệu giả lập chỉ dùng khi backend không chạy.

### 1.1. Các chỗ sai tìm thấy

| # | Vị trí | Hiện tại |
|---|---|---|
| 1 | `getCategoryTree`, `getCategorySpecsSchema`, `getProducts`, `getProductById`, `getFacets` | Bắt mọi lỗi, trả dữ liệu giả lập kèm `success: true` |
| 2 | `updateCategory` | Mất kết nối và không tìm thấy danh mục trong dữ liệu giả lập vẫn báo thành công, `data` là `{}` |
| 3 | `CategoryBrowsePage` | Tải danh sách lỗi chỉ ghi console, nên lưới giữ sản phẩm của bộ lọc trước, hoặc báo "Không tìm thấy linh kiện phù hợp" |
| 4 | `CategoryBrowsePage` | Bộ lọc và biểu mẫu tải chung bằng `Promise.all`: một API lỗi thì mất cả hai, và bộ lọc của danh mục trước vẫn còn |
| 5 | `ProductDetailPage` | Mọi lỗi đều có tiêu đề "Không tìm thấy sản phẩm"; `useProductDetail` lấy `err.message` của axios ("Request failed with status code 500") |
| 6 | `useCategoryStore` | Lưu `err.message` của axios vào `error`, không nơi nào hiện `error` |
| 7 | `AdminCategoryPage` | Tải cây lỗi chỉ ghi console: khung trống, "0 Nhóm chính" |
| 8 | `ProductFormModal` | Tải biểu mẫu lỗi chỉ ghi console; đổi danh mục thì **biểu mẫu của danh mục trước vẫn còn**. Lúc chưa tải xong đã báo "Danh mục này chưa có biểu mẫu thông số kỹ thuật" |
| 9 | Popup thêm vào giỏ | `fetchRecommendedProducts` đổi mọi lỗi thành danh sách rỗng, popup báo "Hiện chưa có sản phẩm đề xuất bổ sung nào khác" |

### 1.2. Danh mục chưa có biểu mẫu trả `404`

DD UC5 Mục 4.1 từng ghi `specs-schema` trả `has_schema = false`. Backend thật trả `404 PROD_CATEGORY_NOT_FOUND`, câu "Danh mục không tồn tại hoặc chưa có schema thông số kỹ thuật: ..." (đã gọi thử ngày 2026-12-26). Hiện dữ liệu giả lập che mất điều này. Nếu ném mọi `4xx` thì danh mục admin mới tạo sẽ báo lỗi cả ở trang khách lẫn form sản phẩm, nên `getCategorySpecsSchema` đổi riêng mã này thành `has_schema = false`.

### 1.3. Ngoài phạm vi

* **Backend, REST API, CSDL.**
* **`pcBuilderService` (UC2):** 6 hàm chỉ ném lỗi `4xx`, còn `500` có JSON vẫn dùng dữ liệu giả lập, kể cả `addBuildToCart`. Sửa ở đây chưa đủ: `usePCBuilderStore` bỏ qua lỗi của `evaluateBuild` và giữ kết quả tương thích cũ, nên cần thiết kế trạng thái "chưa đánh giá được" trong DD UC2: [dd-uc2-api-errors.md](../uc2-pc-builder/dd-uc2-api-errors.md).
* **Chat và `/ai-search` (UC1):** `getOtherRecommendedProducts` và `resolveChatAdvice` không gọi API sản phẩm; thẻ sản phẩm **luôn** lấy từ dữ liệu giả lập, kể cả khi server chạy tốt. Đây không phải lỗi xử lý ngoại lệ mà là thiếu nguồn dữ liệu, thuộc DD UC1. `searchSemantic` cũng vậy và chưa có nơi gọi.

---

## 2. Luồng xử lý

```mermaid
sequenceDiagram
    actor U as Khách / Admin
    participant UI as Trang
    participant Svc as productService / categoryService
    participant API as Backend

    U->>UI: Mở trang, đổi bộ lọc, bấm Thử lại
    UI->>Svc: Gọi hàm đọc
    Svc->>API: GET
    alt 2xx
        API-->>Svc: Dữ liệu
        Svc-->>UI: Trả về
    else specs-schema trả 404 PROD_CATEGORY_NOT_FOUND
        Svc-->>UI: has_schema = false
    else Server trả lỗi khác (JSON có error_code)
        API-->>Svc: 400 / 401 / 404 / 500
        Svc-->>UI: Ném nguyên lỗi
        UI-->>U: Xóa dữ liệu cũ, hiện câu lỗi và nút xử lý
    else Backend không chạy
        API--xSvc: Lỗi mạng, hoặc proxy trả 500 / 502–504 không có JSON
        Svc-->>UI: Dữ liệu giả lập, hoặc ném "Không tìm thấy ..."
    end
```

---

## 3. Thiết kế Service & Store

| Hàm | Server trả lỗi | Backend không chạy |
|---|---|---|
| `getCategoryTree`, `getProducts`, `getFacets` | Ném nguyên lỗi | Dữ liệu giả lập như hiện tại |
| `getCategorySpecsSchema` | `404 PROD_CATEGORY_NOT_FOUND`: trả `has_schema: false`, `fields: []`. Còn lại: ném nguyên lỗi | Biểu mẫu giả lập như hiện tại |
| `getProductById` | Ném nguyên lỗi | Như hiện tại: không có thì ném `Sản phẩm không tồn tại` |
| `updateCategory` | Đã đúng | Không có trong cây giả lập thì ném `Không tìm thấy danh mục` |

* **`useCategoryStore.fetchCategories`:** `error` lấy bằng `extractErrorMessage(err, 'Không thể tải danh mục')`. Giữ `categories` đã tải trước đó, vì đó là dữ liệu thật và không phụ thuộc bộ lọc. Nơi dùng chỉ hiện lỗi khi `categories` rỗng.
* **`useProductDetail`** trả thêm `isNotFound`: `true` khi lỗi là `404`, hoặc khi không có `response` (tra dữ liệu giả lập không thấy).

---

## 4. Thiết kế Giao diện

`LoadErrorNotice { message, onRetry, variant }`: `card` thay cho nội dung chính, `inline` là một dòng tại chỗ. Cả hai có `role="alert"` và nút "Thử lại". Mục 4.8 của DD UC1 có `RetryNotice` cùng vai trò với dạng `inline`; nếu file đó đã có khi triển khai thì dùng lại, không viết bản thứ hai.

### 4.1. Trang khách

| Nơi | Khi lỗi |
|---|---|
| `CategoryBrowsePage`: danh sách sản phẩm | Khung lỗi thay lưới: câu của server và nút "Thử lại". Lỗi `400` (bộ lọc trong đường dẫn không hợp lệ) thì nút là "Xóa toàn bộ bộ lọc", vì thử lại không có tác dụng. Xóa sản phẩm cũ, ẩn "Tìm thấy n sản phẩm" và phân trang |
| `CategoryBrowsePage`: cây danh mục, bộ lọc | Một dòng tại chỗ: "Không tải được danh mục" / "Không tải được bộ lọc". Ẩn khi danh sách cũng lỗi, để khách chỉ thấy một thông báo. "Thử lại" ở khung chính tải lại cả ba |
| `ProductDetailPage`: `404` | Như hiện tại: "Không tìm thấy sản phẩm", nút quay lại |
| `ProductDetailPage`: lỗi khác | Tiêu đề "Không tải được sản phẩm", câu của server, nút "Thử lại" và nút quay lại |
| `ComponentPickerModal`: bộ lọc nhanh | Đã đúng: ẩn hàng lọc nhanh, vẫn tìm và chọn được linh kiện. Không sửa |
| Popup thêm vào giỏ: gợi ý mua kèm | `fetchRecommendedProducts` để lỗi đi ra ngoài; popup hiện "Không tải được sản phẩm gợi ý." ở khung gợi ý. Thông báo đã thêm vào giỏ không đổi |

`CategoryBrowsePage` tải bộ lọc và biểu mẫu bằng `Promise.allSettled`, xóa dữ liệu của danh mục trước khi tải, và bỏ kết quả của bộ lọc cũ về trễ. Không có bước cuối thì lỗi của yêu cầu cũ có thể đè lên danh sách vừa tải đúng.

### 4.2. Trang quản trị

| Nơi | Khi lỗi |
|---|---|
| `AdminCategoryPage` | Khung lỗi thay cây, số nhóm hiện `—`, khóa nút "Thêm danh mục mới" (form cần danh sách nhóm cha) |
| `AdminProductListPage`: danh mục | Một dòng dưới thanh lọc kèm "Thử lại"; khóa nút "Thêm linh kiện" khi chưa có danh mục nào, vì form sẽ ngầm chọn `CPU` |
| `ProductFormModal`: biểu mẫu thông số | Xóa biểu mẫu cũ ngay khi đổi danh mục. Đang tải: "Đang tải biểu mẫu thông số...". Lỗi: câu của server và "Thử lại" ở Mục 2 của form. Giá trị đã nhập giữ nguyên. Vẫn lưu được; server kiểm tra lại thông số |

---

## 5. REST API & Cơ sở Dữ liệu

Không đổi.

---

## 6. Kịch bản Kiểm thử

Test giả lập ở tầng `apiClient`, để service và giao diện chạy code thật.

| Mã | File test (`frontend/src/`) | Kịch bản | Kỳ vọng |
|---|---|---|---|
| `TC-PROD-38` | `services/productService.test.ts` | 3 hàm đọc nhận `400`, `404`, `500` JSON | Ném đúng lỗi nhận được |
| `TC-PROD-39` | như trên | 3 hàm đọc khi mất kết nối (lỗi mạng, `500` text, `502` HTML); ID lạ | Dùng dữ liệu giả lập; ID lạ thì ném lỗi |
| `TC-CAT-07` | `services/categoryService.test.ts` | 2 hàm nhận `500`; mất kết nối; `specs-schema` nhận `404` | Ném lỗi; dữ liệu giả lập; `has_schema: false` |
| `TC-CAT-08` | `services/productAdminService.test.ts` | `updateCategory` mất kết nối với ID có / không có; nhận `409` | Trả danh mục đã sửa; ném "Không tìm thấy danh mục"; ném nguyên lỗi |
| `TC-PROD-40` | `features/product-catalog/pages/CategoryBrowsePage.test.tsx` | Danh sách `500` rồi thử lại; `400`; danh mục và bộ lọc `500`; yêu cầu cũ lỗi về trễ | Hiện câu lỗi, không có sản phẩm hay "Không tìm thấy..."; tải lại được; nút xóa bộ lọc; một dòng tại chỗ; lỗi cũ bị bỏ qua |
| `TC-PROD-41` | `features/product-catalog/pages/ProductDetailPage.test.tsx` | `500` rồi thử lại; `404` | "Không tải được sản phẩm" và tải lại được; "Không tìm thấy sản phẩm" |
| `TC-CAT-09` | `features/admin/categories/pages/AdminCategoryPage.test.tsx` | Tải cây `500` rồi thử lại | Hiện câu lỗi, nút thêm bị khóa; cây hiện lại |
| `TC-PROD-42` | `features/admin/products/components/ProductFormModal.test.tsx` | Biểu mẫu `500` khi đổi danh mục rồi thử lại; `404` | Không còn ô của danh mục trước, hiện câu lỗi, giữ giá trị đã nhập; `404` báo chưa có biểu mẫu |
| `TC-PROD-43` | `features/admin/products/pages/AdminProductListPage.test.tsx` | Danh mục `500`, danh sách tải được | Hiện câu lỗi, nút "Thêm linh kiện" bị khóa, bảng vẫn hiện |
| `TC-PROD-44` | `stores/useCategoryStore.test.ts`, `ComponentPickerModal.test.tsx` | `500` sau khi đã có danh mục; bộ lọc nhanh `500` | Giữ danh mục cũ, `error` là câu của server; vẫn hiện linh kiện, không có hàng lọc nhanh |
| `TC-PROD-45` | `features/cart/components/AddToCartSuccessModal.test.tsx` | Gợi ý mua kèm `500` | Báo không tải được gợi ý, không báo "chưa có sản phẩm đề xuất" |

**Cổng kiểm chứng:** `npx vitest run` (chạy trong `frontend/`) và `npm --prefix frontend run build`.

---

## 7. Quyết định đã chốt (User xác nhận 2026-12-26)

| # | Điểm | Quyết định |
|---|---|---|
| 1 | Khách thấy gì khi server lỗi | Câu của server ngay tại chỗ nội dung bị lỗi, kèm nút xử lý (Mục 4.1) |
| 2 | Backend tắt hẳn trên bản production (Nginx trả `502`) | Dùng dữ liệu giả lập như các service khác. Chấp nhận việc khách thấy sản phẩm và giá mẫu trong lúc backend tắt |
| 3 | Thứ tự triển khai | Code sau khi hai phiên UC1 (Mục 4.8 của `dd-uc1-ai-chat.md`) và UC2 (`dd-uc2-api-errors.md`) xong |
