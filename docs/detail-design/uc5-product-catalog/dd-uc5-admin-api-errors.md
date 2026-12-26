# TÀI LIỆU THIẾT KẾ CHI TIẾT CHỨC NĂNG (SUB-DD)
## UC5, UC6 - Báo đúng lỗi API trên trang quản trị Sản phẩm, Danh mục, Tập luật

### Agent Context Card
* **Mã tài liệu:** `DD-UC5-ADMIN-API-ERRORS` — **Phiên bản:** `v1.0` — **Trạng thái:** User đã xác nhận (2026-12-26), đã triển khai
* **Parent DD:** [dd-uc5-product-catalog.md](../dd-uc5-product-catalog.md) (Mục 7, mã lỗi `PROD_*`), [dd-uc6-core-rule-engine.md](../dd-uc6-core-rule-engine.md) (Mục 7, mã lỗi `RULE_*`)
* **WBS:** `7.2.1`, `7.2.2`, `7.2.6`, `7.4.1` (sửa hành vi sẵn có, không thêm WBS)
* **Owned Files** (`frontend/src/`):
  * Service: `services/productAdminService.ts`, `services/ruleAdminService.ts`, hàm `isBackendOfflineError` trong `services/mockAuthDb.ts`
  * Giao diện: `features/admin/products/pages/AdminProductListPage.tsx`, `features/admin/categories/pages/AdminCategoryPage.tsx`, `features/admin/rules/pages/AdminRuleListPage.tsx`, `features/admin/rules/components/DryRunSandboxPanel.tsx`
  * Test: các file ở Mục 6, `test/apiErrors.ts` (lỗi mẫu dùng chung)
* **Chỉ đọc:** `services/authService.ts` (`extractErrorMessage`), `services/apiClient.ts`, `ManualSyncButton.tsx`, `CategoryTreeEditor.tsx`, `ProductFormModal.tsx`, `RuleFormModal.tsx`, toàn bộ Backend
* **Test Target:** `TC-PROD-34..37`, `TC-CAT-06`, `TC-RE-24..27`

---

## 1. Mục tiêu & Phạm vi

Khi server từ chối một thao tác, admin phải thấy lý do của server và giao diện giữ nguyên. Dữ liệu giả lập chỉ dùng khi backend không chạy.

Sáu hàm tạo / sửa đã đúng ([dd-frontend-ui-standards.md](../dd-frontend-ui-standards.md) Mục 4.3). Tài liệu này áp dụng cho 12 hàm còn lại và nơi gọi chúng.

**Ngoài phạm vi:** Backend, REST API, CSDL; `categoryService`, `productService` (dùng chung với trang khách) và nhánh mất kết nối của `updateCategory`: xem [dd-uc5-catalog-api-errors.md](dd-uc5-catalog-api-errors.md).

### 1.1. Các chỗ sai tìm thấy

| # | Vị trí | Hiện tại |
|---|---|---|
| 1 | 12 hàm ở Mục 3.2 | Bắt mọi lỗi, trả kết quả thành công giả |
| 2 | `isBackendOfflineError` | Coi mọi `502`–`504` là backend tắt. API đồng bộ AI trả `502 PROD_AI_GATEWAY_ERROR` và `504 PROD_AI_GATEWAY_TIMEOUT` khi backend vẫn chạy, nên chỉ thêm điều kiện này vào `triggerSyncVector` thì đồng bộ lỗi vẫn báo thành công |
| 3 | `DryRunSandboxPanel` | `catch` tự tính lại PASS / FAIL trong trình duyệt, nên service ném lỗi thì khung chạy thử vẫn hiện kết quả |
| 4 | `AdminCategoryPage` | Backend trả `204` không có body khi xóa được, trang lại đọc `res.success`, nên **xóa thành công bị báo "Xóa danh mục thất bại"** và cây không tải lại |
| 5 | `AdminProductListPage` | Đổi trạng thái / xóa lỗi thì hiện `err.message` của axios ("Request failed with status code 409"); tải danh sách lỗi thì chỉ ghi console, bảng báo "Không tìm thấy linh kiện nào" |
| 6 | `AdminRuleListPage` | Tải metadata lỗi thì chỉ ghi console; tải danh sách lỗi thì vẫn hiện bảng cũ |
| 7 | Nhánh giả lập của các hàm xóa / đổi trạng thái / đồng bộ | Không tìm thấy bản ghi trong dữ liệu giả lập vẫn báo thành công |

---

## 2. Luồng xử lý

```mermaid
sequenceDiagram
    actor Admin as Quản trị viên
    participant UI as Trang / component
    participant Svc as productAdminService / ruleAdminService
    participant API as Backend

    Admin->>UI: Xóa, đổi trạng thái, đồng bộ, chạy thử
    UI->>Svc: Gọi hàm
    Svc->>API: HTTP request
    alt 2xx
        API-->>Svc: Kết quả (xóa: 204, body rỗng)
        Svc-->>UI: Trả về
        UI-->>Admin: Báo thành công, tải lại dữ liệu
    else Server trả lỗi (JSON có error_code)
        API-->>Svc: 400 / 401 / 403 / 404 / 409 / 500 / 502 / 504
        Svc-->>UI: Ném nguyên lỗi
        UI-->>Admin: Hiện câu lỗi của server, giữ nguyên giao diện
    else Backend không chạy
        API--xSvc: Lỗi mạng, hoặc proxy trả 500 / 502–504 không có JSON
        alt Bản ghi có trong dữ liệu giả lập
            Svc-->>UI: Kết quả giả lập
        else Không có
            Svc-->>UI: Ném Error "Không tìm thấy ..."
        end
    end
```

---

## 3. Thiết kế Service

### 3.1. `isBackendOfflineError`

| Lỗi nhận được | Kết quả |
|---|---|
| Không có `response` | Backend tắt |
| `502`–`504`, body không có `error_code` (trang HTML của Nginx, body rỗng) | Backend tắt |
| `502`–`504`, body có `error_code` | **Server trả lời** (đổi so với hiện tại) |
| `500`, body là chuỗi (Vite proxy trả `text/plain` rỗng) | Backend tắt |
| Còn lại | Server trả lời |

Hàm dùng chung với `authService` và `userService`. Hai service này không nhận mã `502`–`504` nào có `error_code`, nên hành vi của chúng không đổi.

### 3.2. Các hàm sửa

Mọi `catch` bắt đầu bằng `if (!isBackendOfflineError(error)) throw error;`.

| Hàm | Khi backend không chạy |
|---|---|
| `getAdminProducts`, `getRules`, `getMetadataSchema` | Trả danh sách / metadata giả lập như hiện tại |
| `getRuleById` | Như hiện tại: trả bản ghi giả lập, không có thì ném lỗi |
| `updateProductStatus`, `triggerSyncVector` | Sửa bản ghi giả lập; không có thì ném `Không tìm thấy sản phẩm` |
| `deleteProduct` | Như trên; trả `Promise<void>` |
| `deleteCategory` | Xóa khỏi cây giả lập; không có thì ném `Không tìm thấy danh mục`; trả `Promise<void>` |
| `triggerBatchSyncVectors` | ID không có trong dữ liệu giả lập đưa vào `rejected[]` với `PROD_NOT_FOUND`, giống Backend |
| `updateRuleStatus`, `deleteRule` | Sửa / xóa bản ghi giả lập; không có thì ném `Không tìm thấy quy tắc` |
| `dryRun` | Tính bằng dữ liệu giả lập; không linh kiện nào có trong đó thì ném `Không tìm thấy linh kiện mẫu` |

* **`updateRuleStatus`:** `throw error` hiện có ở cuối `catch` chỉ chạy khi không tìm thấy luật trong bộ nhớ. Luật có ID trùng 8 luật giả lập (chính là luật seed trong CSDL) vẫn bị báo thành công, nên phải kiểm tra lỗi ngay đầu `catch`.
* **`deleteProduct`, `deleteCategory` trả `Promise<void>`** như `deleteRule`: `204` không có body để đọc. Không ném lỗi nghĩa là đã xóa.

---

## 4. Thiết kế Giao diện

Câu lỗi lấy bằng `extractErrorMessage(err, <câu mặc định>)` có sẵn: ưu tiên `errors[].message`, rồi `message` của server, rồi `err.message`.

| Nơi gọi | Khi lỗi |
|---|---|
| `AdminProductListPage`: đổi trạng thái, xóa, đồng bộ hàng loạt | `alert` câu lỗi; không gọi lại danh sách; giữ các dòng đang chọn |
| `AdminProductListPage`: tải danh sách | Xóa dữ liệu bảng cũ (không còn khớp bộ lọc), hiện câu lỗi trong bảng thay cho "Không tìm thấy linh kiện nào" |
| `AdminCategoryPage`: xóa | `alert` câu lỗi, không tải lại cây. Khi xóa được: báo thành công và tải lại cây, không đọc giá trị trả về |
| `AdminRuleListPage`: đổi trạng thái, xóa | `alert` câu lỗi; không hiện toast; không gọi lại danh sách |
| `AdminRuleListPage`: tải danh sách | Khung lỗi sẵn có; ẩn bảng; số quy tắc hiện `—` |
| `AdminRuleListPage`: tải metadata | Khung lỗi, trừ khi đang hiện lỗi tải danh sách. Form vẫn mở được với danh sách mặc định; server vẫn kiểm tra khi lưu |
| `DryRunSandboxPanel`: chạy thử | Hiện câu lỗi ở `errorMsg`, xóa kết quả cũ. Bỏ `evaluateLocally` và phần tính lại trong `catch`; chế độ không có backend do `ruleAdminService.dryRun` lo |
| `DryRunSandboxPanel`: tải linh kiện mẫu | Hiện câu lỗi ở `errorMsg` |

**Không cần sửa:**
* `ManualSyncButton`: đã hiện `message` của server và chỉ gọi `onSyncComplete` khi thành công.
* `CategoryTreeEditor`, `ProductFormModal`, `RuleFormModal`: chỉ gọi hàm tạo / sửa, đã đúng.
* `getRuleById`: chưa có nơi gọi trên giao diện.

**Thay đổi admin sẽ thấy:** chạy thử luật khi chưa nhập tên sẽ báo "Tên quy tắc không được để trống", vì server kiểm tra cả định nghĩa luật. Trước đây lỗi này bị kết quả tính trong trình duyệt che mất.

---

## 5. REST API & Cơ sở Dữ liệu

Không đổi. Mã lỗi dùng lại ở DD UC5 Mục 7 và DD UC6 Mục 7.

---

## 6. Kịch bản Kiểm thử

Test giả lập ở tầng `apiClient`, để service và giao diện chạy code thật.

| Mã | File test (`frontend/src/`) | Kịch bản | Kỳ vọng |
|---|---|---|---|
| `TC-PROD-34` | `services/productAdminService.test.ts` | 6 hàm nhận `409`; thêm `400`, `403`, `404`, `500` JSON cho `deleteProduct` | Ném đúng lỗi nhận được; dữ liệu giả lập không đổi |
| `TC-PROD-35` | như trên | 6 hàm khi mất kết nối (lỗi mạng, `500` text, `502` HTML); ID không có trong dữ liệu giả lập | Dùng dữ liệu giả lập; ID lạ thì ném "Không tìm thấy ..." hoặc vào `rejected[]` |
| `TC-PROD-36` | như trên | `triggerSyncVector` nhận `502` / `504` có `error_code` | Ném lỗi, không báo `SYNCED` |
| `TC-PROD-37` | `features/admin/products/pages/AdminProductListPage.test.tsx` | `409` khi đổi trạng thái, xóa, đồng bộ 1 dòng, đồng bộ hàng loạt; `403` khi tải danh sách | Hiện câu lỗi của server; danh sách không tải lại; bảng không báo "Không tìm thấy linh kiện nào" |
| `TC-CAT-06` | `features/admin/categories/pages/AdminCategoryPage.test.tsx` | Xóa nhận `409`; xóa nhận `204` body rỗng | `409`: hiện lý do, không tải lại cây. `204`: báo đã xóa, tải lại cây |
| `TC-RE-24` | `services/ruleAdminService.test.ts` | 6 hàm nhận `409`, gồm `updateRuleStatus` với ID trùng luật giả lập | Ném đúng lỗi nhận được; dữ liệu giả lập không đổi |
| `TC-RE-25` | như trên | 6 hàm khi mất kết nối; ID không có trong dữ liệu giả lập | Dùng dữ liệu giả lập; ID lạ thì ném lỗi |
| `TC-RE-26` | `features/admin/rules/pages/AdminRuleListPage.test.tsx` | `409` khi đổi trạng thái, xóa; lỗi khi tải danh sách, metadata | Hiện câu lỗi; không có toast "Đã ..."; danh sách không tải lại |
| `TC-RE-27` | `features/admin/rules/components/DryRunSandboxPanel.test.tsx` | Chạy thử nhận `409`, nhận `400` có `errors[]`, mất kết nối; tải linh kiện mẫu lỗi | Lỗi server: hiện lý do, không có PASS / FAIL. Mất kết nối: có kết quả giả lập |

**Cổng kiểm chứng:** `npx vitest run` (chạy trong `frontend/`) và `npm --prefix frontend run build`.
