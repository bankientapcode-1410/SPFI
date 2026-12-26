# THIẾT KẾ CHI TIẾT: CHUẨN HÓA XEM TRƯỚC & IN ẤN (A4 PORTAL PRINT ISOLATION)

* **Mã tài liệu:** `DD-FRONTEND-PRINT-PREVIEW` — **Phiên bản:** `v1.0`
* **Trạng thái:** Đã triển khai (2026-12-26)
* **Thư mục Frontend:** `frontend/src/components/`, `frontend/src/index.css`, `frontend/src/features/checkout/components/`, `frontend/src/features/pc-builder/components/`, `frontend/src/features/ai-chat/components/`
* **Package Backend:** Không thay đổi
* **Use-Case liên quan:** `UC2` (PC Builder — `7.5.6`), `UC4` (Checkout Confirmation — `7.7.5`), và toàn bộ giao diện (dùng chung cho mọi phiếu in sau này)
* **DD Check:** `DD Check: PASS (2026-12-26) — đã đối chiếu: sdd.md, dd-uc2-add-to-cart.md, dd-uc4-order-confirmation-email.md, AGENTS.md §4 & §8, code hiện tại`

---

## 1. Tổng quan Phân hệ & Mục tiêu Kỹ thuật

### 1.1. Kết quả rà soát toàn bộ codebase

Đã quét toàn bộ các file `.tsx` / `.ts` trong `frontend/src/` và `backend/src/` cho từ khóa `window.print`, `@media print`, `print:`, `no-print`, `Printer`, `pdf`, `export`, `invoice`, `quotation`, `hóa đơn`, `báo giá`, `phiếu in`:

| Vị trí | Hiện trạng | Lỗi khi in / `Ctrl+P` |
|---|---|---|
| `OrderPrintInvoiceModal.tsx` (từ `OrderConfirmationPage.tsx`) | Modal `fixed inset-0` nằm trong `#root`, không có `@media print` cô lập | In nguyên cả `OrderConfirmationPage`, `Header`, `Footer`, `AIChatWidget` và lớp nền mờ phía sau; mất màu nền; thiếu quy tắc phân trang bảng |
| `BuilderPrintSheetModal.tsx` (từ `PCBuilderPage.tsx` qua `BuilderBottomBar.tsx`) | `<style>` inline dùng `body * { visibility: hidden !important }` và `#smartpc-print-sheet { position: fixed !important }` | Trang nền vẫn chiếm chiều cao gây trang trắng thừa; `position: fixed` cắt cụt / lặp khi danh sách dài nhiều trang; `backdrop-blur-xs` ảnh hưởng stacking context; `md:grid-cols-2` gập về 1 cột trên bề rộng vùng in A4 (~703px < 768px); `overflow-x-auto` có nguy cơ cắt cột bảng |
| `AIChatWidget.tsx` | Nút nổi mở chat và hộp thoại chat dùng `fixed bottom-6 right-6 z-50` không có `print:hidden` | Khi bấm `Ctrl+P` ở trang thường bị nút/hộp chat nổi đè lên nội dung in |
| Backend & các feature khác (`admin/orders`, `account`, `cart`, `product-catalog`) | Không tồn tại modal/endpoint in, xuất PDF hay biên lai khác | Không phát sinh sửa đổi ngoài phạm vi |

### 1.2. Mục tiêu Kỹ thuật
* Kết quả in và **Save as PDF** khớp **1:1 với khung preview A4**: chỉ in duy nhất nội dung tài liệu, không dính `Header`, `Footer`, trang nền, `AIChatWidget`, thanh công cụ hay lớp nền mờ.
* Không sinh trang trắng thừa; danh sách linh kiện dài tự động phân trang tự nhiên, lặp lại `<thead>` ở mỗi trang mới và không cắt ngang dòng `<tr>`.
* Giữ nguyên màu nền, badge, đường viền và bố cục 2 cột trên khổ giấy A4 (`@page`, `print-color-adjust: exact`, các lớp `print:` tương ứng).
* Hoạt động đồng nhất cả khi bấm nút **In** trong modal lẫn khi bấm `Ctrl+P` trong lúc modal preview đang mở.
* Tách thành component dùng chung `PrintPreviewModal` để mọi chức năng in trong tương lai tái sử dụng mà không lặp lại CSS.

### 1.3. Cấu trúc File

```text
frontend/src/
├── index.css                                                       # SỬA: thêm @page và @media print cô lập portal
├── components/
│   ├── PrintPreviewModal.tsx                                       # MỚI: modal xem trước & in A4 dùng createPortal
│   └── PrintPreviewModal.test.tsx                                  # MỚI: kiểm thử portal, body class, document.title, phím Escape, CSS & AIChatWidget
├── features/
│   ├── checkout/
│   │   ├── components/OrderPrintInvoiceModal.tsx                   # SỬA: dùng PrintPreviewModal, khóa layout A4, bổ sung phí ship & thông tin thanh toán
│   │   └── pages/OrderConfirmationPage.test.tsx                    # SỬA: kiểm chứng portal, body.smartpc-print-active và dọn dẹp khi đóng
│   ├── pc-builder/
│   │   └── components/
│   │       ├── BuilderPrintSheetModal.tsx                          # SỬA: bỏ <style> inline cũ, dùng PrintPreviewModal, khóa layout A4, dọn chữ chân trang
│   │       └── BuilderPrintSheetModal.test.tsx                     # SỬA: kiểm chứng portal, không còn <style> visibility/fixed, gọi window.print()
│   └── ai-chat/components/AIChatWidget.tsx                         # SỬA: thêm print:hidden cho launcher & popup chat
```

---

## 2. Thiết kế Sơ đồ Lớp

```mermaid
classDiagram
    class PrintPreviewModalProps {
        +boolean isOpen
        +string title
        +string printButtonLabel
        +string closeAriaLabel
        +string documentTitle
        +string sheetId
        +string titleId
        +string maxWidthClassName
        +string modalTestId
        +string printButtonTestId
        +string closeButtonTestId
        +onClose() void
        +ReactNode children
    }

    class PrintPreviewModal {
        -number activePrintModalsCount
        -syncDocumentTitle(active) void
        -handlePrint() void
        +render() ReactPortal | null
    }

    class OrderPrintInvoiceModal {
        +boolean isOpen
        +OrderResponseDTO order
        +onClose() void
    }

    class BuilderPrintSheetModal {
        +boolean isOpen
        +Record coreSlots
        +Record peripherals
        +PCBuilderEvaluateResponse evaluation
        +onClose() void
    }

    class PrintStyles {
        <<index.css>>
        +@page A4 portrait 12mm
        +body.smartpc-print-active
        +.smartpc-print-portal
        +.smartpc-print-dialog
        +.smartpc-print-sheet
        +.smartpc-print-toolbar
        +.print-avoid-break
    }

    PrintPreviewModal ..> PrintPreviewModalProps
    OrderPrintInvoiceModal --> PrintPreviewModal : wraps invoice A4
    BuilderPrintSheetModal --> PrintPreviewModal : wraps quotation A4
    PrintPreviewModal ..> PrintStyles : mounts portal under body
```

---

## 3. Thiết kế Sơ đồ Tuần tự

```mermaid
sequenceDiagram
    autonumber
    actor U as Người dùng
    participant M as OrderPrintInvoiceModal / BuilderPrintSheetModal
    participant P as PrintPreviewModal
    participant DOM as document.body & CSS @media print
    participant B as Trình duyệt (Print Engine)

    U->>M: Bấm "In hóa đơn" / "In báo giá"
    M->>P: isOpen = true, documentTitle, children
    P->>DOM: createPortal(<.smartpc-print-portal>, document.body)
    P->>DOM: activePrintModalsCount++ → add class "smartpc-print-active"
    U->>P: Bấm nút In (hoặc Ctrl+P)
    alt Bấm nút In
        P->>DOM: Lưu title gốc, đặt document.title = documentTitle
        P->>B: window.print()
    else Bấm Ctrl+P
        B->>P: Sự kiện beforeprint
        P->>DOM: Lưu title gốc, đặt document.title = documentTitle
    end
    B->>DOM: Áp dụng @page (A4 portrait, 12mm) + @media print
    Note over DOM: Ẩn mọi phần tử con trực tiếp của body khác .smartpc-print-portal (#root)<br/>Flatten .smartpc-print-portal / .smartpc-print-dialog / .smartpc-print-sheet sang position: static<br/>Ẩn .smartpc-print-toolbar và .no-print, bật print-color-adjust: exact
    B-->>U: Bản xem trước / in chỉ có đúng tờ A4, phân trang chuẩn
    B->>P: Kết thúc in (afterprint / finally)
    P->>DOM: Khôi phục document.title gốc
    U->>P: Đóng (nút Đóng / phím Escape / click backdrop)
    P->>DOM: activePrintModalsCount-- → remove class "smartpc-print-active" khi = 0
```

---

## 4. Thiết kế Chi tiết Logic & CSS Nội bộ

### 4.1. `PrintPreviewModal.tsx` (Portal & Lifecycle)
* **Render qua Portal:** Khi `isOpen === false` (hoặc `typeof document === 'undefined'`), trả về `null` và không tác động lên `document.body`. Khi mở, dùng `createPortal(..., document.body)` gắn lớp `.smartpc-print-portal` trực tiếp dưới `document.body` (tách khỏi `#root`).
* **Ref-counting class `smartpc-print-active`:** Duy trì biến đếm cấp module `activePrintModalsCount`. Trong `useEffect([isOpen])`:
  * Tăng `activePrintModalsCount` và thêm `document.body.classList.add('smartpc-print-active')`.
  * Trong cleanup (đóng hoặc unmount): giảm `activePrintModalsCount = Math.max(0, activePrintModalsCount - 1)`; chỉ khi về `0` mới gỡ class `smartpc-print-active`.
* **Quản lý `document.title` khi in / Save as PDF:**
  * Dùng `originalTitleRef` để lưu tiêu đề ban đầu một lần trước khi ghi đè (`beforeprint` hoặc ngay trước `window.print()`), và khôi phục trong `afterprint` lẫn khối `finally` (trường hợp môi trường mock/sync `window.print()` không phát sự kiện `afterprint`).
  * Khôi phục ngay nếu modal unmount trong lúc đang in.
* **Điều khiển & Accessibility:**
  * `role="dialog"`, `aria-modal="true"`, `aria-labelledby={titleId}`.
  * Phím `Escape` gọi `onClose()`.
  * Click trực tiếp lên backdrop (`e.target === e.currentTarget`) gọi `onClose()`; click bên trong `.smartpc-print-dialog` không đóng modal.
  * Giá trị mặc định cho props tùy chọn: `maxWidthClassName = 'max-w-4xl'`, `titleId = 'smartpc-print-dialog-title'`.

### 4.2. Quy tắc `@page` & `@media print` trong `frontend/src/index.css`
```css
@page {
  size: A4 portrait;
  margin: 12mm;
}

@media print {
  html,
  body {
    background: #ffffff !important;
    margin: 0 !important;
    padding: 0 !important;
    height: auto !important;
    min-height: 0 !important;
    overflow: visible !important;
    -webkit-print-color-adjust: exact !important;
    print-color-adjust: exact !important;
  }

  /* Cô lập tuyệt đối nội dung preview khi có PrintPreviewModal đang mở */
  body.smartpc-print-active > :not(.smartpc-print-portal) {
    display: none !important;
  }

  .smartpc-print-portal {
    position: static !important;
    inset: auto !important;
    display: block !important;
    width: 100% !important;
    height: auto !important;
    padding: 0 !important;
    margin: 0 !important;
    background: #ffffff !important;
    overflow: visible !important;
    backdrop-filter: none !important;
    -webkit-backdrop-filter: none !important;
  }

  .smartpc-print-dialog {
    position: static !important;
    width: 100% !important;
    max-width: none !important;
    max-height: none !important;
    overflow: visible !important;
    margin: 0 !important;
    border: none !important;
    border-radius: 0 !important;
    box-shadow: none !important;
    background: #ffffff !important;
  }

  .smartpc-print-sheet {
    padding: 0 !important;
  }

  .smartpc-print-toolbar,
  .no-print {
    display: none !important;
  }

  .smartpc-print-portal table {
    width: 100% !important;
    border-collapse: collapse !important;
  }

  .smartpc-print-portal thead {
    display: table-header-group;
  }

  .smartpc-print-portal tfoot {
    display: table-row-group;
  }

  .smartpc-print-portal tr,
  .print-avoid-break {
    break-inside: avoid;
    page-break-inside: avoid;
  }
}
```
* **Lý do dùng `display: none !important` thay vì `visibility: hidden`:** Loại bỏ hoàn toàn chiều cao của `#root` (`Header`, trang nền, `Footer`, `AIChatWidget`) khỏi layout phân trang, tránh trang trắng thừa.
* **Lý do dùng `position: static !important` thay vì `position: fixed`:** Cho phép nội dung dài tự chảy qua trang 2, 3... mà không bị cắt cụt hay lặp lại đè lên nhau.
* **Lý do giữ `tfoot` là `table-row-group`:** Dòng tổng cộng chỉ xuất hiện một lần ở cuối bảng thay vì lặp lại ở cuối mọi trang.

### 4.3. Đồng bộ từng Component
* **`BuilderPrintSheetModal.tsx`:**
  * Xóa hoàn toàn thẻ `<style>` inline cũ (`visibility: hidden` / `position: fixed`).
  * Bọc nội dung trong `PrintPreviewModal` với `sheetId="smartpc-print-sheet"`, `titleId="builder-print-sheet-title"`, `title="Xem trước Bảng Báo Giá Cấu Hình PC (Chuẩn A4)"`, `printButtonLabel="In bảng báo giá"`, `closeAriaLabel="Đóng bảng báo giá"`, `documentTitle="Bao-gia-cau-hinh-PC-SmartPC"`, giữ nguyên `data-testid`: `builder-print-sheet-modal`, `print-sheet-trigger-btn`, `print-sheet-close-btn`, `print-sheet-total-price`.
  * Khóa bố cục A4 khi in: header dùng `print:flex-row print:items-start`, cột tiêu đề phải dùng `print:text-right`, cụm trạng thái & công suất đổi `md:grid-cols-2` → `sm:grid-cols-2 print:grid-cols-2`, wrapper bảng thêm `print:overflow-visible print:rounded-lg`, các khối header/summary/tfoot/footer gắn `print-avoid-break`.
  * Giữ nguyên logic trạng thái chưa kiểm tra (`evaluation === null` hiện `Chưa đánh giá tương thích` và `—`).
  * Dọn chữ chân trang `SmartPC AI Compatibility Engine` → `SmartPC Vietnam` (tuân thủ `AGENTS.md` §8).
* **`OrderPrintInvoiceModal.tsx`:**
  * Bọc nội dung trong `PrintPreviewModal` với `maxWidthClassName="max-w-3xl"`, `title="Phiếu Xác Nhận & Hóa Đơn Đơn Hàng #<order_code>"`, `printButtonLabel="In hóa đơn"`, `closeAriaLabel="Đóng cửa sổ in"`, `documentTitle="Hoa-don-SmartPC-<order_code>"`, giữ nguyên `data-testid`: `order-print-invoice-modal`, `order-print-trigger-btn`, bổ sung `order-print-close-btn`.
  * Khóa bố cục A4 khi in: header dùng `print:flex-row print:items-center`, thông tin mã đơn dùng `print:text-right`, khung thông tin khách hàng dùng `print:grid-cols-2` & địa chỉ `print:col-span-2`, wrapper bảng (nếu có) dùng `print:overflow-visible`, các khối đầu/khách/tổng cộng gắn `print-avoid-break`.
  * Hiển thị nhất quán giữa preview và bản in: bổ sung thông tin thanh toán (`payment_method`, `payment_status`, và `vnp_transaction_no` nếu có) cùng dòng phí vận chuyển (khi `order.shipping_fee > 0`) để tổng tiền khớp tuyệt đối.
* **`AIChatWidget.tsx`:**
  * Thêm class `print:hidden` cho wrapper nút mở chat nổi và khung chat popup để khi bấm `Ctrl+P` ở trang thường không bị nút/hộp chat nổi che lên bản in.

### 4.4. Chính sách Null-safety & Fallback
* `documentTitle` tùy chọn: nếu không truyền hoặc rỗng thì không đổi `document.title`.
* `order.voucher_code` null/rỗng: không hiện dấu ngoặc trống ở dòng giảm giá.
* `order.shipping_fee` không lớn hơn `0`: không hiển thị dòng phí vận chuyển thừa.
* Trong `PrintPreviewModal`, `typeof document === 'undefined'` trả về `null` an toàn khi chạy SSR/non-DOM.

---

## 5. Đặc tả REST API

Không thay đổi endpoint, HTTP method, request/response DTO hay mã lỗi Backend.

---

## 6. Thiết kế Cơ sở Dữ liệu & Indexing

Không thay đổi bảng, cột, chỉ mục hay Flyway migration.

---

## 7. Kịch bản Kiểm thử

| Mã Test Case | File test | Đầu vào / Thao tác | Kết quả kỳ vọng |
|---|---|---|---|
| `TC-PRINT-01` | `PrintPreviewModal.test.tsx` | Mở 1 hoặc 2 `PrintPreviewModal` chồng nhau, sau đó đóng từng cái / unmount | Portal nằm trực tiếp dưới `document.body` (ngoài container render); `body.smartpc-print-active` được gắn khi còn ≥ 1 modal mở và gỡ sạch khi đóng hết |
| `TC-PRINT-02` | `PrintPreviewModal.test.tsx` | Bấm nút In; sau đó phát sự kiện `beforeprint` rồi `afterprint` (`Ctrl+P`) | `window.print()` gọi đúng 1 lần; `document.title` đổi sang `documentTitle` trong lúc in và được khôi phục về title gốc sau khi kết thúc |
| `TC-PRINT-03` | `PrintPreviewModal.test.tsx` | Nhấn `Escape`, click backdrop, click bên trong nội dung sheet | `Escape` và click backdrop gọi `onClose`; click bên trong sheet không gọi `onClose` |
| `TC-PRINT-04` | `OrderConfirmationPage.test.tsx` | Mở `OrderPrintInvoiceModal` từ trang xác nhận đơn hàng, bấm In rồi đóng (giữ `TC-UC4-30`) | Modal nằm trong `.smartpc-print-portal`, `body` có `smartpc-print-active`, nút `order-print-trigger-btn` gọi `window.print()` 1 lần, hiển thị phí vận chuyển & thông tin thanh toán đúng đơn hàng, đóng modal gỡ `smartpc-print-active` |
| `TC-PRINT-05` | `BuilderPrintSheetModal.test.tsx` | Render `BuilderPrintSheetModal` (giữ `TC-UC2-67` với `evaluation=null`), bấm In rồi đóng | Nằm trong `.smartpc-print-portal` với `#smartpc-print-sheet`, không còn `<style>` inline chứa `visibility: hidden` hay `position: fixed`, gắn/gỡ `body.smartpc-print-active`, nút `print-sheet-trigger-btn` gọi `window.print()` 1 lần, chân trang hiện `SmartPC Vietnam` |
| `TC-PRINT-06` | `PrintPreviewModal.test.tsx` | Kiểm tra nội dung `index.css` và render `AIChatWidget` | `index.css` chứa `@page`, `body.smartpc-print-active > :not(.smartpc-print-portal)`, `display: none !important`, `print-color-adjust: exact`, `break-inside: avoid`; launcher và popup của `AIChatWidget` có class `print:hidden` |
| `TC-PRINT-07` | Kiểm thử trình duyệt (Cổng 3) | Bật print media emulation trên `/builder` (In báo giá) và `/orders/:id/confirmation` (In hóa đơn) | Chỉ vùng tờ A4 hiển thị; ẩn hoàn toàn `Header`, `Footer`, trang nền, `AIChatWidget` và thanh công cụ modal; giữ màu nền và bố cục khớp preview |
