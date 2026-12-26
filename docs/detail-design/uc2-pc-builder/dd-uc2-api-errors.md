# TÀI LIỆU THIẾT KẾ CHI TIẾT CHỨC NĂNG (SUB-DD)
## UC2, UC3 - Báo đúng lỗi API trong PC Builder & trạng thái "chưa kiểm tra được"

### Agent Context Card
* **Mã tài liệu:** `DD-UC2-API-ERRORS` — **Phiên bản:** `v1.0` — **Trạng thái:** Đã triển khai (2026-12-26)
* **DD Check:** PASS (2026-12-26) — đã đối chiếu: `sdd.md`, `dd-uc2-pc-builder`, các Sub-DD UC2/UC3, `dd-uc5-admin-api-errors`, `dd-uc5-catalog-api-errors`, code Frontend / Backend (đã kiểm tra độc lập và xử lý B1–B3, M1–M3)
* **Parent DD:** [dd-uc2-pc-builder.md](../dd-uc2-pc-builder.md) (Mục 2 Shared Contracts, Mục 3.1 quyền ghi file). Cùng cách làm với [dd-uc5-admin-api-errors.md](../uc5-product-catalog/dd-uc5-admin-api-errors.md)
* **WBS:** `7.5.1`–`7.5.8` (sửa hành vi sẵn có, không thêm WBS)
* **Owned Files** (`frontend/src/`):
  * Service, store: `services/pcBuilderService.ts`, hàm `isCanceledError` (mới) trong `services/mockAuthDb.ts`, `stores/usePCBuilderStore.ts`
  * Kiểu dữ liệu: `features/pc-builder/types/builder.types.ts` (thêm 1 kiểu ở cuối file)
  * Giao diện (`features/pc-builder/`): `pages/PCBuilderPage.tsx`, `hooks/useDraftSources.ts`, `components/` gồm `BuilderBottomBar.tsx`, `BuilderTelemetryBar.tsx`, `BuilderSlotList.tsx`, `BuilderSlotRow.tsx`, `RuleDiagnosticsSidebar.tsx`, `BuilderPrintSheetModal.tsx`, `ComponentPickerModal.tsx`, `QuickFixPanel.tsx`, `UpgradeAdvisorModal.tsx`
  * Test: các file ở Mục 6
* **Chỉ đọc:** `isBackendOfflineError` trong `services/mockAuthDb.ts`, `extractErrorMessage` trong `services/authService.ts`, `test/apiErrors.ts`, `stores/useCartStore.ts`, `utils/upgradeOfflineAnalyzer.ts`, toàn bộ Backend
* **Test Target:** `TC-UC2-58..71`, `TC-UC3-16`

---

## 1. Mục tiêu & Phạm vi

Khi server trả lỗi, PC Builder hiện lý do của server; không hiện linh kiện, giá mẫu và không báo đã thêm vào giỏ. Khi chưa có kết quả kiểm tra cho cấu hình đang ráp, giao diện cảnh báo rõ là chưa kiểm tra được, có nút `Thử lại` ở sidebar, và vẫn cho phép bấm thêm vào giỏ (nhấn mạnh cảnh báo) để server kiểm tra lần cuối ở `/api/v1/pc-builder/add-to-cart` (khách có thể mua lẻ linh kiện cho bạn bè). Dữ liệu giả lập chỉ dùng khi backend không chạy.

### 1.1. Các chỗ sai tìm thấy

| # | Vị trí | Hiện tại |
|---|---|---|
| 1 | 6 hàm của `pcBuilderService` | Chỉ ném lỗi `4xx`. `500`, `502`, `504` có JSON vẫn trả dữ liệu giả lập kèm `success: true`; `addBuildToCart` báo đã thêm vào giỏ |
| 2 | `usePCBuilderStore.executeEvaluate` | Lỗi hoặc `success = false` chỉ tắt `isEvaluating`, giữ `evaluation` của cấu hình trước |
| 3 | `BuilderSlotRow` | Không có kết quả kiểm tra thì mặc định hiện "Tương thích" màu xanh, nên chỉ xóa `evaluation` là chưa đủ |
| 4 | `PCBuilderPage` | Có linh kiện mà `evaluation = null` thì coi là `BLOCKED_EMPTY`: nút ghi "Chọn linh kiện để bắt đầu" và khóa `In báo giá` |
| 5 | `BuilderTelemetryBar`, `RuleDiagnosticsSidebar` | `evaluation = null` thì báo "0 W", "Chưa có linh kiện để kiểm tra", "Hãy bắt đầu bằng cách chọn CPU" dù đã chọn linh kiện |
| 6 | `buildAIPrompt`, `BuilderPrintSheetModal` | `evaluation = null` thì gửi cho AI "0W", "0 LỖI và 0 CẢNH BÁO"; bản in ghi "0W" |
| 7 | `evaluateBuild` khi mất kết nối | Linh kiện thật không có trong dữ liệu giả lập bị báo "hết hàng / ngừng bán", tổng tiền thiếu món đó |
| 8 | `handleAddToCartGate` | Lỗi khác `409` chỉ hiện câu chung; `RiskConfirmationModal` vẫn mở nên che mất câu lỗi |
| 9 | `ComponentPickerModal`, `QuickFixPanel`, `useDraftSources` | Hiện câu chung, không nêu lý do của server. Hộp chọn linh kiện giữ số lượng và phân trang của lần tải trước, không có nút tải lại |
| 10 | `UpgradeAdvisorModal` | Lỗi thì phương án của ngân sách / mục tiêu trước vẫn hiện bên dưới câu lỗi |
| 11 | `PCBuilderPage`, `useEffect` xóa `gateFeedback` | Chạy mỗi khi trạng thái nút đổi. Sau `409`, trang đánh giá lại, trạng thái đổi và câu lỗi của server biến mất ngay |
| 12 | `canUseVerifiedLocalState` | Không kiểm tra kết quả đang giữ có phải của cấu hình hiện tại. Đổi linh kiện rồi bấm ngay (trong 150ms chờ) lúc mất kết nối thì cấu hình mới vào giỏ bằng kết quả của cấu hình cũ |

### 1.2. Ngoài phạm vi

* **Backend, REST API, CSDL, enum `BuilderGateStatus`.** Hai trạng thái mới chỉ có ở Frontend.
* **`productService.getFacets`** trong `ComponentPickerModal`: thuộc [dd-uc5-catalog-api-errors.md](../uc5-product-catalog/dd-uc5-catalog-api-errors.md), làm sau DD này. Giữ nguyên `catch` hiện có (`setFacets([])`), và không đổi tên hay hành vi của `isBackendOfflineError`, `extractErrorMessage` vì DD đó cũng dùng.
* **Đồng bộ giỏ hàng (UC4):** `handleAddUpgradeOptionToCart` thêm vào giỏ trong trình duyệt và báo thành công trước khi `useCartStore.syncBuildBundle` có kết quả. Với khách đã đăng nhập, server từ chối thì không ai báo và món đó biến mất ở lần tải giỏ sau. Cần sửa trong DD UC4.
* **`BuilderGateStatus` đang giữ khi đánh giá lại:** vẫn giữ kết quả cũ trong lúc chờ để giao diện không giật ([DD `7.5.3`](dd-uc2-diagnostics-ui.md) Mục 3.2). Nút thêm vào giỏ khóa từ lúc request bắt đầu (`isEvaluating`). Trong 150ms chờ gộp thao tác trước đó, nút vẫn bấm được: server kiểm tra lại ở `/add-to-cart`, còn khi mất kết nối thì xem Mục 4.2.
* **Backend nhận request mà không trả lời:** `apiClient` không giới hạn thời gian chờ, nên giao diện ở trạng thái đang kiểm tra cho tới khi có trả lời hoặc khách đổi linh kiện.
* **Dữ liệu giả lập của `searchSlotCandidates`, `getQuickFix`, `getUpgradeSuggestions`** bỏ qua linh kiện không có trong đó. Chỉ xảy ra khi backend không chạy, không đổi ở đây.

---

## 2. Luồng xử lý

### 2.1. Đánh giá cấu hình

```mermaid
sequenceDiagram
    actor U as Khách
    participant UI as PCBuilderPage
    participant Store as usePCBuilderStore
    participant Svc as pcBuilderService
    participant API as Backend

    U->>UI: Chọn, đổi, bỏ linh kiện hoặc bấm kiểm tra lại
    UI->>Store: triggerEvaluate()
    Note over Store: Chờ 150ms, trừ khi immediate = true
    Store->>Store: isEvaluating = true, evaluationError = null
    Store->>Svc: evaluateBuild(items, signal)
    Svc->>API: POST /evaluate
    alt 2xx
        API-->>Svc: Kết quả
        Svc-->>Store: Trả về
        Store->>Store: evaluation = kết quả, evaluatedSignature = chữ ký của items
    else Request bị hủy
        Svc-->>Store: Ném nguyên lỗi
        Store->>Store: Bỏ qua, lượt mới đang chạy
    else Server trả lỗi (JSON có error_code)
        API-->>Svc: 400 / 409 / 500 / 502 / 504
        Svc-->>Store: Ném nguyên lỗi
        Store->>Store: evaluation = null, evaluatedSignature = null, evaluationError = câu của server
        UI-->>U: "Chưa kiểm tra được", nút kiểm tra lại
    else Backend không chạy
        API--xSvc: Lỗi mạng, hoặc proxy trả 500 / 502–504 không có JSON
        alt Mọi linh kiện có trong dữ liệu giả lập
            Svc-->>Store: Kết quả giả lập (is_offline_mock)
        else Có linh kiện không có trong đó
            Svc-->>Store: Ném Error "Không kết nối được máy chủ..."
            Store->>Store: Như nhánh server trả lỗi
        end
    end
```

### 2.2. Trạng thái nút thêm vào giỏ

```mermaid
stateDiagram-v2
    state "gate_status của Backend" as CoKetQua
    [*] --> BLOCKED_EMPTY
    BLOCKED_EMPTY --> CHECK_PENDING: chọn linh kiện đầu tiên
    CHECK_PENDING --> CoKetQua: evaluate thành công
    CHECK_PENDING --> CHECK_FAILED: evaluate lỗi
    CoKetQua --> CoKetQua: evaluate lại thành công
    CoKetQua --> CHECK_FAILED: evaluate lại bị lỗi
    CHECK_FAILED --> CHECK_PENDING: kiểm tra lại hoặc đổi linh kiện
    CoKetQua --> BLOCKED_EMPTY: bỏ hết linh kiện
    CHECK_FAILED --> BLOCKED_EMPTY: bỏ hết linh kiện
```

### 2.3. Các thành phần

```mermaid
classDiagram
    class pcBuilderService {
        <<object>>
        +searchSlotCandidates()
        +evaluateBuild()
        +getQuickFix()
        +addBuildToCart()
        +resolveShareBuild()
        +getUpgradeSuggestions()
        -postWithOfflineFallback(url, body, signal, message, offline)
    }
    class mockAuthDb {
        <<module>>
        +isBackendOfflineError(error) boolean
        +isCanceledError(error) boolean
    }
    class usePCBuilderStore {
        +evaluation: PCBuilderEvaluateResponse?
        +isEvaluating: boolean
        +evaluationError: string?
        +evaluatedSignature: string?
        +triggerEvaluate(options)
    }
    class PCBuilderPage {
        -gateViewStatus: BuilderGateViewStatus
        -handleRetryEvaluate()
        -handleAddToCartGate(acknowledged)
    }
    class BuilderBottomBar
    class BuilderTelemetryBar
    class RuleDiagnosticsSidebar
    class BuilderSlotRow
    pcBuilderService ..> mockAuthDb
    usePCBuilderStore ..> pcBuilderService
    usePCBuilderStore ..> mockAuthDb
    PCBuilderPage --> usePCBuilderStore
    PCBuilderPage --> BuilderBottomBar : gateStatus
    PCBuilderPage --> BuilderTelemetryBar : gateStatus
    PCBuilderPage --> RuleDiagnosticsSidebar : gateStatus, evaluationError, onRetryEvaluate
    PCBuilderPage --> BuilderSlotRow : slotStatuses (qua BuilderSlotList)
```

---

## 3. Thiết kế Service & Store

### 3.1. `pcBuilderService`

Sáu khối `catch` giống nhau được thay bằng một hàm nội bộ `postWithOfflineFallback`. Thứ tự kiểm tra trong `catch`:

1. `isCanceledError(error)` $\rightarrow$ ném nguyên lỗi. Phải đứng trước vì request bị hủy không có `response`, nên `isBackendOfflineError` cũng trả `true`.
2. `!isBackendOfflineError(error)` $\rightarrow$ ném nguyên lỗi.
3. Còn lại $\rightarrow$ ghi `console.warn` và trả dữ liệu giả lập, giữ nguyên câu `message` hiện có của từng hàm.

`isCanceledError(error)` trả `true` khi `axios.isCancel(error)`, `code === 'ERR_CANCELED'` hoặc `name === 'AbortError'`. Hàm đặt cạnh `isBackendOfflineError`, thay cho `isAbortError` của store và 6 đoạn kiểm tra lặp lại. `ComponentPickerModal` và `QuickFixPanel` cũng dùng hàm này.

| Hàm | Khi backend không chạy |
|---|---|
| `searchSlotCandidates`, `getQuickFix`, `resolveShareBuild`, `getUpgradeSuggestions` | Như hiện tại |
| `addBuildToCart` | Như hiện tại, kể cả `OfflineBuilderError` và `isOfflineUnavailable` |
| `evaluateBuild` | Kết quả giả lập. Nếu `compatibility.unresolved_product_ids` khác rỗng thì ném `Error("Không kết nối được máy chủ nên chưa kiểm tra được cấu hình này.")` |

Kiểm tra `unresolved_product_ids` nằm trong hàm `evaluateBuild`, không nằm trong `evaluateBuildOffline`, vì `addBuildToCartOffline`, `resolveShareBuildOffline` và `upgradeOfflineAnalyzer` còn dùng hàm đó. Khi server trả lời, `unresolved_product_ids` vẫn dẫn tới `BLOCKED_OUT_OF_STOCK` như hiện tại.

### 3.2. `usePCBuilderStore`

Thêm 2 trường, mặc định `null`, không lưu vào `localStorage` (`partialize` giữ nguyên 3 trường):

* `evaluationError: string | null`: lý do chưa có kết quả.
* `evaluatedSignature: string | null`: `getBuildSignature(items)` của cấu hình đã cho ra `evaluation`. Luôn đặt cùng lúc với `evaluation`: có kết quả thì là chữ ký của danh sách linh kiện đã gửi (ở `loadFromResolved` tính từ **kết quả sau khi nạp vào slot** `nextCoreSlots` + `nextPeripherals`; ở `setEvaluation` lấy danh sách linh kiện hiện có trong store `getSelectedItemsInput()`), `evaluation = null` thì là `null`.

| Tình huống | `evaluation` | `isEvaluating` | `evaluationError` |
|---|---|---|---|
| Đổi linh kiện (`selectProduct`, `removeSlotProduct`, `updateSlotQuantity`, `replaceSlotProduct`) | giữ nguyên | giữ nguyên | **`null`** (để `CHECK_FAILED` chuyển ngay sang `CHECK_PENDING`, không chờ 150ms) |
| Bắt đầu đánh giá | giữ nguyên | `true` | `null` |
| Thành công | kết quả mới | `false` | `null` |
| Ném lỗi, không phải request bị hủy | **`null`** | `false` | `extractErrorMessage(error, 'Không kiểm tra được tương thích. Vui lòng thử lại.')` |
| `success = false` hoặc không có `data` | **`null`** | `false` | `response.message`, trống thì dùng câu mặc định trên |
| Request bị hủy, hoặc kết quả của lượt cũ (`evaluationSeq` đã tăng) | không đổi | không đổi | không đổi |
| Hết linh kiện, `clearBuild`, `loadFromResolved` | như hiện tại | như hiện tại | `null` |
| `setEvaluation` | giá trị truyền vào | không đổi | `null` |

Danh sách linh kiện, `activeBuild` và `acknowledgedWarnings` không đổi khi đánh giá lỗi.

### 3.3. `BuilderGateViewStatus`

```typescript
/** Trạng thái hiển thị ở Frontend. Hai giá trị sau không có trong API. */
export type BuilderGateViewStatus = BuilderGateStatus | 'CHECK_PENDING' | 'CHECK_FAILED';
```

`PCBuilderPage` tính `gateViewStatus` thay cho `effectiveGateStatus`, theo thứ tự:

1. Chưa chọn linh kiện nào $\rightarrow$ `BLOCKED_EMPTY`.
2. Có `evaluation` $\rightarrow$ `evaluation.gate_status`.
3. Có `evaluationError` $\rightarrow$ `CHECK_FAILED`.
4. Còn lại $\rightarrow$ `CHECK_PENDING`.

---

## 4. Thiết kế Giao diện

### 4.1. Khi chưa có kết quả kiểm tra

Các trạng thái khác giữ nguyên như hiện tại.

| Thành phần | `CHECK_PENDING` | `CHECK_FAILED` |
|---|---|---|
| Nút chính của `BuilderBottomBar` | Khóa, nhãn `Đang kiểm tra tương thích...`, tooltip `Vui lòng chờ kiểm tra xong` | **Bấm được** (khóa khi `isEvaluating` hoặc `isSubmitting`), kiểu cảnh báo hổ phách (`bg-amber-500 hover:bg-amber-600`), icon `ShoppingCart`, nhãn `Thêm vào giỏ (chưa kiểm tra)`, tooltip `Chưa kiểm tra được tương thích — nhấn để thêm vào giỏ, máy chủ sẽ kiểm tra lần cuối`, gọi `onAddToCart` |
| Huy hiệu của `BuilderBottomBar` | Hiện vòng xoay `Đang đánh giá...` khi `isEvaluating \|\| gateStatus === 'CHECK_PENDING'` | Hổ phách `Chưa kiểm tra được tương thích` (`AlertTriangle`) |
| `In báo giá`, `Sao chép mã`, `Xóa tất cả` | Dùng được | Dùng được |
| `BuilderTelemetryBar`: tổng chi phí | Tính từ giá trong nháp | Như bên trái |
| `BuilderTelemetryBar`: công suất | `—`, dòng dưới để trống | Như bên trái |
| `BuilderTelemetryBar`: tương thích | `Đang kiểm tra` | `Chưa kiểm tra được` |
| `BuilderTelemetryBar`: cân bằng | `—`, bỏ nhãn "CHƯA ĐỦ DỮ LIỆU" và dòng gợi ý chọn CPU, GPU | Như bên trái |
| `RuleDiagnosticsSidebar` | `Đang kiểm tra cấu hình` | Khung `role="alert"`: tiêu đề `Chưa kiểm tra được tương thích`, câu `evaluationError`, nút `Thử lại` gọi `onRetryEvaluate` |
| `BuilderSlotRow` có linh kiện | Huy hiệu xám `Chưa kiểm tra`, viền xám | Như bên trái |
| `BuilderPrintSheetModal` | Huy hiệu sẵn có `Chưa đánh giá tương thích`, công suất `—` | Như bên trái |
| Nút `Hỏi AI Tư vấn Cấu hình` (`buildAIPrompt`) | Bỏ phần công suất, thay dòng kết quả bằng `Chưa kiểm tra được tương thích của cấu hình này.` | Như bên trái |

* **`BuilderTelemetryBar`, `RuleDiagnosticsSidebar`** nhận thêm `gateStatus?: BuilderGateViewStatus`; `RuleDiagnosticsSidebar` nhận thêm `evaluationError?: string | null` và `onRetryEvaluate?: () => void`; `BuilderBottomBar` nhận thêm `onRetryEvaluate?: () => void`. Các prop mới là tùy chọn, không truyền thì hiển thị như hiện tại.
* **`BuilderBottomBar`:** đổi kiểu `gateStatus` từ `BuilderGateStatus` sang `BuilderGateViewStatus`; nhánh huy hiệu dùng điều kiện `isEvaluating || gateStatus === 'CHECK_PENDING'`; `switch` có nhánh mặc định là `READY_SAFE` và `handlePrimaryClick` mặc định gọi `onAddToCart`, nên phải có nhánh riêng cho `CHECK_PENDING` (khóa) và `CHECK_FAILED` (cảnh báo, gọi `onAddToCart`). Biểu tượng nút dùng `ShoppingCart` cho `READY_SAFE`, `WARNING_CONFIRM_REQUIRED`, `CHECK_FAILED`.
* **Server trả `unresolved_product_ids`** mà không có lỗi hay cảnh báo:
  * `BuilderTelemetryBar`: thêm `unresolvedCount === 0` vào điều kiện nhánh `"Chưa có linh kiện để kiểm tra"`; khi `unresolvedCount > 0 && errorsCount === 0 && warningsCount === 0` luôn hiện pill hổ phách `{n} linh kiện chưa kiểm tra được` thay cho `100% Tương thích`.
  * `RuleDiagnosticsSidebar`: hiện khung hổ phách `{n} linh kiện chưa kiểm tra được` khi `unresolvedCount > 0 && errors.length === 0 && warnings.length === 0` (độc lập với `info.length`), và không hiện khung `Tương thích chuẩn` khi `unresolvedCount > 0`. Nút vẫn khóa theo `BLOCKED_OUT_OF_STOCK` như hiện tại.
* **`BuilderSlotRow`** nhận thêm `isEvaluated?: boolean` (mặc định `true`), do `BuilderSlotList` tính bằng `slotStatuses !== undefined` cho cả linh kiện chính và ngoại vi. Hàng có linh kiện hiện `Chưa kiểm tra` khi:
  * `isEvaluated = false`, hoặc
  * `diagnostic.status = 'EMPTY'`: kết quả đang có không tính món này (vừa thêm vào khe trống, hoặc ID không tồn tại trên server).
* `SSD_SATA` và ngoại vi không có trong `slot_statuses` của Backend. Khi đã có kết quả thì chúng vẫn hiện `Tương thích` như hiện tại.

### 4.2. Thêm vào giỏ (`handleAddToCartGate`)

| Bước | Quy tắc |
|---|---|
| Điều kiện gọi | Chỉ khi `gateViewStatus` là `READY_SAFE`, `WARNING_CONFIRM_REQUIRED` hoặc `CHECK_FAILED`. Đổi từ danh sách chặn sang danh sách cho phép, để trạng thái khác không lọt qua. Khi `CHECK_FAILED` thành công (`200 OK`), hiện `Đã thêm trọn bộ cấu hình (${totalQtyAdded} sản phẩm) vào giỏ hàng.` |
| Backend không chạy | Như hiện tại: dùng kết quả giả lập; linh kiện không có trong đó thì dùng kết quả server đã xác nhận trước khi mất kết nối (`canUseVerifiedLocalState`). Thêm điều kiện `evaluatedSignature === getBuildSignature(selectedItems)`. Không dùng được kết quả đó thì hiện `Không kết nối được máy chủ nên chưa thêm được vào giỏ hàng.` và dừng. Phải xét trước dòng `409`, vì `OfflineBuilderError` có `isOfflineUnavailable` cũng mang mã `409` với câu "không tồn tại hoặc đã ngừng kinh doanh" |
| `409` | Như hiện tại: hiện `data.message` (trống thì câu mặc định sẵn có) và đánh giá lại. Không dùng `extractErrorMessage`, vì Backend kèm `errors[]` theo từng món có ID sản phẩm và hàm này ưu tiên `errors[]`. Nhận biết bằng `error.response?.status === 409`, bỏ `axios.isAxiosError` |
| Lỗi khác (`400`, `500`...) | Hiện `Chưa thêm được vào giỏ hàng: ` + `extractErrorMessage(error, 'Vui lòng thử lại.')`. Giữ kết quả kiểm tra để khách bấm lại được |
| Mọi lỗi | Đóng `RiskConfirmationModal`, đặt lại `acknowledgedWarnings = false`. Không gọi `addBuildBundle`, `syncBuildBundle`, `openAddToCartPopup` |
| Xóa câu thông báo (`gateFeedback`) | Chỉ khi danh sách linh kiện đổi, khi bấm thêm vào giỏ lần nữa, hoặc khi khách bấm `Đóng`. Tách khỏi `useEffect` đóng `RiskConfirmationModal`, vì effect đó còn chạy khi `gateViewStatus` đổi |

### 4.3. Các nơi gọi khác

Câu lỗi lấy bằng `extractErrorMessage(error, <câu mặc định>)`. Câu mặc định là câu đang có ở từng nơi; `useDraftSources` dùng `Vui lòng thử lại.`.

| Nơi gọi | Khi lỗi |
|---|---|
| `ComponentPickerModal` | Xóa danh sách, đưa tổng số và số trang về `0`; hiện câu lỗi kèm nút `Thử lại` (tải lại với đúng bộ lọc đang chọn); ẩn số sản phẩm ở tiêu đề và thanh phân trang |
| `QuickFixPanel` | Hiện câu lỗi trong khung sẵn có, đã có nút `Thử lại` |
| `UpgradeAdvisorModal` | Kiểm tra `response.success && response.data` trước khi đặt kết quả (không đạt thì `setResult(null)` và hiện `response.message` hoặc câu mặc định). Khi lỗi: hiện câu lỗi, xóa kết quả cũ (`setResult(null)`). Bỏ `axios.isAxiosError` |
| `useDraftSources` (mở bản lưu, mã, link) | `Không thể mở <nguồn>. <câu lỗi>`. Giữ nguyên nháp và `activeBuild`. Vẫn xóa `?items=` khỏi URL như hiện tại |

---

## 5. REST API & Cơ sở Dữ liệu

Không đổi. Mã lỗi dùng lại ở Master DD Mục 2.3; lỗi `500` của Backend là `INTERNAL_SERVER_ERROR`, câu "Đã xảy ra lỗi máy chủ nội bộ. Vui lòng thử lại sau.".

---

## 6. Kịch bản Kiểm thử

`pcBuilderService.test.ts`, `PCBuilderPage.apiErrors.test.tsx`, cùng các ca mới trong `usePCBuilderStore.test.ts`, giả lập ở tầng `apiClient` để service, store và giao diện chạy code thật. Các file đang giả lập `pcBuilderService` (`ComponentPickerModal`, `QuickFixPanel`, `UpgradeAdvisorModal`, `PCBuilderPage.savedBuilds`) giữ cách đó và cho hàm giả ném lỗi. Lỗi mẫu lấy từ `test/apiErrors.ts`.

| Mã | File test (`frontend/src/`) | Kịch bản | Kỳ vọng |
|---|---|---|---|
| `TC-UC2-58` | `services/pcBuilderService.test.ts` (mới) | 6 hàm nhận `500`, `502` có `error_code`, `409` | Ném đúng lỗi nhận được |
| `TC-UC2-59` | như trên | 6 hàm khi mất kết nối (lỗi mạng, `500` body rỗng, `502` HTML) | Trả dữ liệu giả lập |
| `TC-UC2-60` | như trên | 6 hàm khi request bị hủy (`ERR_CANCELED`, `AbortError`) | Ném đúng lỗi, không trả dữ liệu giả lập |
| `TC-UC2-61` | như trên | `evaluateBuild` mất kết nối, có linh kiện không có trong dữ liệu giả lập | Ném "Không kết nối được máy chủ nên chưa kiểm tra được cấu hình này." |
| `TC-UC2-62` | `stores/usePCBuilderStore.test.ts` | Đã có kết quả tương thích, đổi linh kiện rồi nhận `500`; nhận `success = false` | `evaluation = null`, `evaluatedSignature = null`, `evaluationError` là câu của server, `isEvaluating = false`, linh kiện giữ nguyên |
| `TC-UC2-63` | như trên | Mất kết nối: linh kiện có và không có trong dữ liệu giả lập | Có: kết quả giả lập, không có lỗi. Không có: `evaluation = null`, `evaluatedSignature = null` và câu mất kết nối |
| `TC-UC2-64` | như trên | Request bị hủy; lỗi của lượt cũ về sau lượt mới; kiểm tra lại thành công; `clearBuild`, `loadFromResolved`, bỏ hết linh kiện; đổi linh kiện ngay khi đang `CHECK_FAILED` | Hai trường hợp đầu không đổi gì; đổi linh kiện xóa ngay `evaluationError`; các trường hợp reset `evaluationError = null`. `localStorage` không có `evaluationError` hay `evaluatedSignature` |
| `TC-UC2-65` | `features/pc-builder/pages/PCBuilderPage.apiErrors.test.tsx` (mới) | Đánh giá nhận `500` sau khi đang tương thích, bấm `Thử lại` ở sidebar rồi thành công; và bấm `Thêm vào giỏ (chưa kiểm tra)` khi `CHECK_FAILED` | Không còn chữ `Tương thích` ở hàng linh kiện và `100% Tương thích`; hiện câu của server ở sidebar; `Thử lại` gọi `/evaluate` và khôi phục `Thêm trọn bộ vào giỏ hàng`. Nút chính khi `CHECK_FAILED` gọi `/add-to-cart` và xử lý đúng `200`, `409`, `500` |
| `TC-UC2-66` | như trên | Thêm vào giỏ nhận `500` (có và không có `RiskConfirmationModal`); nhận `409` rồi `/evaluate` trả trạng thái khác, hoặc trả `500` | Giỏ không đổi, không mở popup, modal đóng, `acknowledgedWarnings = false`. Câu của server vẫn còn **sau khi** đánh giá lại xong; đổi linh kiện thì mất |
| `TC-UC2-67` | `BuilderBottomBar.test.tsx` (mới), `BuilderSlotRow.test.tsx` (mới), `BuilderTelemetryBar.test.tsx`, `RuleDiagnosticsSidebar.test.tsx`, `BuilderPrintSheetModal.test.tsx` (mới), trong `features/pc-builder/components/` | Hiển thị ở `CHECK_PENDING` (không truyền `isEvaluating={true}`), `CHECK_FAILED` (nút `Thêm vào giỏ (chưa kiểm tra)` bấm được, gọi `onAddToCart`); hàng có linh kiện mà `diagnostic.status = 'EMPTY'`; kết quả có `unresolved_product_ids` (kể cả `selectedCoreSlots = 0` hoặc có `info`); `buildAIPrompt(null, items)` | Đúng bảng Mục 4.1; câu gửi AI không có "0W" và "0 LỖI" |
| `TC-UC2-71` | `PCBuilderPage.apiErrors.test.tsx` | Mất kết nối khi thêm vào giỏ: linh kiện giả lập; linh kiện khác đã được server xác nhận; linh kiện khác vừa đổi, chưa đánh giá | Hai trường hợp đầu thêm được. Trường hợp cuối hiện câu mất kết nối, giỏ không đổi |
| `TC-UC2-68` | `components/ComponentPickerModal.test.tsx` | Trang 1 tải được, đổi bộ lọc nhận `500`, bấm `Thử lại` | Không còn linh kiện, số lượng, phân trang cũ; hiện câu của server; tải lại đúng bộ lọc |
| `TC-UC2-69` | `components/QuickFixPanel.test.tsx` | Gợi ý sửa lỗi nhận `500` | Hiện câu của server, không có linh kiện gợi ý |
| `TC-UC2-70` | `pages/PCBuilderPage.savedBuilds.test.tsx` | Mở bản lưu nhận `500` | Nháp và `activeBuild` giữ nguyên, thông báo có câu của server |
| `TC-UC3-16` | `components/UpgradeAdvisorModal.test.tsx` | Phân tích được một lần, lần sau nhận `500` | Hiện câu của server, không còn phương án cũ |

**Cổng kiểm chứng:** `npx vitest run` (chạy trong `frontend/`) và `npm --prefix frontend run build`.

---

## 7. Quyết định đã chốt (User xác nhận 2026-12-26)

| # | Câu hỏi | Quyết định |
|---|---|---|
| 1 | Chưa kiểm tra được tương thích (`CHECK_FAILED`) thì nút thêm vào giỏ làm gì? | Chỉ cảnh báo (màu hổ phách, nhãn `Thêm vào giỏ (chưa kiểm tra)`), vẫn cho bấm thêm vào giỏ vì khách có thể mua lẻ linh kiện cho bạn bè; Backend kiểm tra lần cuối ở `/api/v1/pc-builder/add-to-cart`. Nút `Thử lại` ở `RuleDiagnosticsSidebar` để kiểm tra lại `/evaluate` |
| 2 | Mất kết nối và có linh kiện không nằm trong dữ liệu giả lập thì báo gì? | Coi là chưa kiểm tra được (`evaluateBuild` ném lỗi mất kết nối, không báo "hết hàng / ngừng bán") |
