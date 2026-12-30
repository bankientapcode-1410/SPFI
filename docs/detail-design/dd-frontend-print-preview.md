# THIẾT KẾ CHI TIẾT: CHUẨN HÓA XEM TRƯỚC A4 & XUẤT PDF VECTOR DÙNG CHUNG

* **Mã tài liệu:** `DD-FRONTEND-PRINT-PREVIEW` — **Phiên bản:** `v2.0`
* **Trạng thái:** Đã triển khai (2026-12-27)
* **Thư mục Frontend:** `frontend/src/utils/pdf/`, `frontend/src/components/`, `frontend/src/features/checkout/`, `frontend/src/features/pc-builder/`, `frontend/src/features/ai-chat/components/`, `frontend/src/index.css`
* **Package Backend:** Không thay đổi
* **Use-Case liên quan:** `UC2` (PC Builder — `7.5.6`), `UC4` (Checkout Confirmation — `7.7.5`), và quy chuẩn bắt buộc cho mọi tính năng in/xuất phiếu về sau (`.agents/rules/pdf-print-export-standard.md`, `AGENTS.md` §10)
* **Mở rộng:** `SmartPcPdfDocumentConfig` có thêm `tableTitle`, `sections` (tùy chọn, nhiều bảng trong một PDF) theo [DD-UC8](dd-uc8-dashboard-analytics.md) §5.6; cấu hình cũ không đổi
* **DD Check:** `DD Check: PASS (2026-12-27) — đã đối chiếu: sdd.md, dd-uc2-add-to-cart.md, dd-uc4-order-confirmation-email.md, dd-frontend-ui-standards.md, AGENTS.md §4/§8/§10/§11, code hiện tại`

---

## 1. Tổng quan Phân hệ & Mục tiêu Kỹ thuật

### 1.1. Hiện trạng & Lý do nâng cấp `v1.0` → `v2.0`

| Vị trí | Hiện trạng (`v1.0`) | Nâng cấp (`v2.0`) |
|---|---|---|
| `PrintPreviewModal.tsx` | Nút hành động chính gọi `window.print()` và dựa vào hộp thoại in của trình duyệt | Đổi thành `onDownloadPdf`: bấm mở modal xem trước từ trang nghiệp vụ → bấm `"Tải xuống PDF"` trong modal sinh & tải ngay file `.pdf` vector; giữ `@media print` portal chỉ làm fallback `Ctrl+P` |
| `OrderPrintInvoiceModal.tsx` (từ `OrderConfirmationPage.tsx`) | Hiển thị raw enum `${order.payment_method} (${order.payment_status})`; nút in gọi `window.print()` | Dùng nhãn tiếng Việt từ `orderLabels.ts` đồng nhất cả Preview lẫn PDF; tải ngay `Hoa-don-MTPC-<order_code>.pdf` |
| `BuilderPrintSheetModal.tsx` (từ `PCBuilderPage.tsx` qua `BuilderBottomBar.tsx`) | Nút in gọi `window.print()` | Giữ nguyên logic `evaluation === null` (`Chưa đánh giá tương thích`, `—`) và chân trang `MTPC Vietnam`; tải ngay `Bao-gia-cau-hinh-PC-MTPC.pdf` |
| `AIChatWidget.tsx` & `index.css` | Có `print:hidden` và `@media print` portal isolation | Giữ nguyên làm dự phòng khi người dùng nhấn `Ctrl+P` thủ công |
| Backend & màn hình khác | Chưa có API/modal PDF khác (`Account`, `Admin Orders` ngoài phạm vi đợt này theo quyết định User `3.A`) | Không thay đổi Backend |

### 1.2. Mục tiêu Kỹ thuật (theo quyết định User: `1.A`, `2.A`, `3.A`)
* **Luồng UX 2 bước đồng nhất:** Bấm nút `"In ..."` trên trang → mở modal xem trước A4 (`PrintPreviewModal`) → bấm `"Tải xuống PDF"` sinh và tải ngay `.pdf`, **không gọi `window.print()`** từ nút hành động.
* **PDF vector sắc nét, có tiếng Việt chuẩn offline:** Dùng `jsPDF` + `jspdf-autotable` kèm font TrueType Apache-2.0 `Roboto` Regular & Bold (hỗ trợ đầy đủ dấu tiếng Việt và ký hiệu `₫`), nhúng dưới dạng module lazy-load — không gọi CDN ngoài, không làm nặng bundle khởi đầu.
* **Tái sử dụng toàn cục:** Mọi chức năng in trong tương lai chỉ cần viết 1 mapper nhỏ sang `SmartPcPdfDocumentConfig` và truyền `onDownloadPdf` vào `PrintPreviewModal`.
* **Chịu lỗi & an toàn tên file:** Trạng thái loading `"Đang tạo PDF..."`, báo lỗi inline `role="alert"` mà không đóng modal, chuẩn hóa `\u00A0` trong tiền tệ và làm sạch tên file chống ký tự đặc biệt / path traversal.

### 1.3. Cấu trúc File

```text
frontend/
├── package.json                                                      # SỬA: thêm jspdf, jspdf-autotable
└── src/
    ├── index.css                                                     # GIỮ: @page & @media print fallback Ctrl+P
    ├── components/
    │   ├── PrintPreviewModal.tsx                                     # SỬA: thay window.print() bằng onDownloadPdf, loading & lỗi inline
    │   └── PrintPreviewModal.test.tsx                                # SỬA: kiểm chứng onDownloadPdf, không gọi window.print(), loading, lỗi, Ctrl+P fallback
    ├── utils/pdf/
    │   ├── smartPcPdf.ts                                             # MỚI: engine xuất A4 vector dùng chung (sanitizePdfFilename, formatPdfVnd, generateAndDownloadSmartPcPdf)
    │   ├── vietnameseFont.ts                                         # MỚI: đăng ký font Roboto Regular & Bold vào jsPDF instance
    │   ├── fonts/
    │   │   ├── robotoRegularBase64.ts                                # MỚI: dữ liệu base64 TTF Roboto-Regular (Apache-2.0, lazy-chunked)
    │   │   └── robotoBoldBase64.ts                                   # MỚI: dữ liệu base64 TTF Roboto-Bold (Apache-2.0, lazy-chunked)
    │   └── smartPcPdf.test.ts                                        # MỚI: unit test font tiếng Việt, bảng nhiều trang, sanitize tên file, %PDF-
    └── features/
        ├── checkout/
        │   ├── utils/orderInvoicePdf.ts                              # MỚI: mapper OrderResponseDTO → SmartPcPdfDocumentConfig
        │   ├── components/OrderPrintInvoiceModal.tsx                 # SỬA: gắn onDownloadPdf, nhãn "Tải xuống PDF", nhãn thanh toán tiếng Việt
        │   └── pages/OrderConfirmationPage.test.tsx                  # SỬA: kiểm chứng tải PDF thay vì window.print(), cập nhật nhãn tiếng Việt
        └── pc-builder/
            ├── utils/builderQuotePdf.ts                              # MỚI: mapper coreSlots/peripherals/evaluation → SmartPcPdfDocumentConfig
            ├── components/BuilderPrintSheetModal.tsx                 # SỬA: gắn onDownloadPdf, nhãn "Tải xuống PDF"
            └── components/BuilderPrintSheetModal.test.tsx            # SỬA: kiểm chứng tải PDF thay vì window.print(), giữ TC-UC2-67
```

---

## 2. Thiết kế Sơ đồ Lớp

```mermaid
classDiagram
    class PrintPreviewModal {
        +boolean isOpen
        +string title
        +string printButtonLabel
        +string closeAriaLabel
        +string documentTitle
        +onDownloadPdf() Promise~void~ | void
        +onClose() void
        -boolean isDownloading
        -string downloadError
        -handleDownloadClick() Promise~void~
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

    class OrderInvoicePdf {
        <<orderInvoicePdf.ts>>
        +buildOrderInvoicePdfConfig(order) SmartPcPdfDocumentConfig
        +downloadOrderInvoicePdf(order) Promise~void~
    }

    class BuilderQuotePdf {
        <<builderQuotePdf.ts>>
        +buildBuilderQuotePdfConfig(input) SmartPcPdfDocumentConfig
        +downloadBuilderQuotePdf(input) Promise~void~
    }

    class SmartPcPdfEngine {
        <<smartPcPdf.ts>>
        +sanitizePdfFilename(name) string
        +formatPdfVnd(amount) string
        +buildSmartPcPdf(config) Promise~jsPDF~
        +generateAndDownloadSmartPcPdf(config) Promise~void~
    }

    class VietnameseFontLoader {
        <<vietnameseFont.ts>>
        +FONT_FAMILY = "Roboto"
        +registerVietnameseFonts(doc) Promise~void~
    }

    class JsPdfLib {
        <<jsPDF + jspdf-autotable>>
        +autoTable(doc, options)
        +save(filename)
        +output(type)
    }

    OrderPrintInvoiceModal --> PrintPreviewModal : wraps invoice A4
    OrderPrintInvoiceModal ..> OrderInvoicePdf : onDownloadPdf
    BuilderPrintSheetModal --> PrintPreviewModal : wraps quote A4
    BuilderPrintSheetModal ..> BuilderQuotePdf : onDownloadPdf
    OrderInvoicePdf ..> SmartPcPdfEngine : uses
    BuilderQuotePdf ..> SmartPcPdfEngine : uses
    SmartPcPdfEngine ..> VietnameseFontLoader : dynamic import
    SmartPcPdfEngine ..> JsPdfLib : dynamic import
```

---

## 3. Thiết kế Sơ đồ Tuần tự

```mermaid
sequenceDiagram
    autonumber
    actor U as Người dùng
    participant Page as OrderConfirmationPage / PCBuilderPage
    participant M as OrderPrintInvoiceModal / BuilderPrintSheetModal
    participant P as PrintPreviewModal
    participant Mapper as orderInvoicePdf / builderQuotePdf
    participant Engine as smartPcPdf.ts
    participant Lib as jsPDF + autoTable + Roboto TTF

    U->>Page: Bấm "In hóa đơn / Đơn hàng" hoặc "In báo giá"
    Page->>M: isOpen = true
    M->>P: Mount portal A4 preview (body.smartpc-print-active)
    U->>P: Bấm "Tải xuống PDF"
    P->>P: setIsDownloading(true), setDownloadError(null)
    P->>Mapper: await onDownloadPdf()
    Mapper->>Engine: generateAndDownloadSmartPcPdf(config)
    Engine->>Lib: Dynamic import("jspdf"), import("jspdf-autotable"), registerVietnameseFonts()
    Lib-->>Engine: Vector PDF engine sẵn sàng (font Roboto Regular/Bold)
    alt Sinh PDF thành công
        Engine->>Engine: Vẽ header MTPC Vietnam, info box, autoTable, totals & footer Trang X/Y
        Engine->>Lib: doc.save(sanitizePdfFilename(config.filename))
        Lib-->>U: Trình duyệt tải ngay file .pdf về máy
        P->>P: setIsDownloading(false) (modal vẫn mở để xem lại)
    else Lỗi sinh PDF
        Engine-->>P: Throw Error
        P->>P: setDownloadError("Không thể tạo file PDF. Vui lòng thử lại.")
        P->>P: setIsDownloading(false) (giữ modal mở, hiện banner role="alert")
    end
```

---

## 4. Thiết kế Chi tiết Logic & Thuật toán Nội bộ

### 4.1. Hợp đồng `smartPcPdf.ts` (Shared PDF Toolkit)
```ts
export interface PdfKeyValueItem {
  label: string;
  value: string;
  fullWidth?: boolean;
}

export interface PdfTableColumn {
  header: string;
  width?: number; // mm
  align?: 'left' | 'center' | 'right';
}

export interface PdfSummaryLine {
  label: string;
  value: string;
  emphasis?: 'normal' | 'success' | 'total';
}

export interface PdfBannerNote {
  text: string;
  tone: 'info' | 'warning' | 'danger' | 'success';
}

export interface SmartPcPdfDocumentConfig {
  filename: string;
  documentTitle: string;
  subtitleLines: string[];
  infoItems: PdfKeyValueItem[];
  banners?: PdfBannerNote[];
  columns: PdfTableColumn[];
  rows: Array<Array<string | number>>;
  summaryLines: PdfSummaryLine[];
  footerNote?: string;
}
```
* **Thông số trang A4:** `orientation: 'portrait'`, `unit: 'mm'`, `format: 'a4'` (210 × 297 mm), lề trái/phải `14mm` (`contentWidth = 182mm`), lề trên `14mm`, lề dưới dành cho footer `16mm`.
* **Thứ tự vẽ:**
  1. **Brand Header:** Chữ `MT` (`#1a2332`, Bold 18pt) + `PC` (`#1a44d8`, Bold 18pt) + `Vietnam` (`#1a2332`, Bold 14pt), dòng phụ `Hotline: 1900 8899 • Bảo hành 36T 1 đổi 1 tận nơi` (`#64748b`, 8.5pt). Bên phải (căn phải): `documentTitle` (Bold 12pt, `#1a2332`) và `subtitleLines` (8.5pt, `#475569`). Đường kẻ ngang `#e2e8f0` dưới header.
  2. **Info Box 2 cột:** Nền `#f8fafc`, viền `#e2e8f0`, bo góc nhẹ `2mm`. Item có `fullWidth: true` chiếm trọn 2 cột; tự động tính chiều cao dòng bằng `splitTextToSize` cho địa chỉ dài.
  3. **Banners (tùy chọn):** Hộp màu theo `tone` (`info`: `#eff6ff`/`#1e3a8a`, `warning`: `#fffbeb`/`#92400e`, `danger`: `#fef2f2`/`#991b1b`, `success`: `#ecfdf5`/`#065f46`), dùng cho trạng thái tương thích PC Builder, cảnh báo mua lẻ, v.v.
  4. **Bảng `autoTable`:** `headStyles` nền `#f1f5f9`, chữ `#334155`, Bold 8.5pt; `bodyStyles` 8.5pt, `rowPageBreak: 'avoid'`, `showHead: 'everyPage'`, viền `#e2e8f0`, `margin: { left: 14, right: 14, bottom: 20 }`.
  5. **Khối Summary:** Đặt dưới `lastAutoTable.finalY + 6`. Nếu `y + summaryHeight > pageHeight - 20`, tự gọi `doc.addPage()` để không bao giờ đè lên footer. Dòng `total` dùng Bold 11pt màu `#dc2626` (`smart-red`).
  6. **Footer mọi trang:** Lặp từ trang `1..totalPages`: đường kẻ mảnh `#e2e8f0`, bên trái là `footerNote || 'MTPC Vietnam'`, bên phải là `Trang {i} / {totalPages}` (8pt, `#64748b`).
* **`sanitizePdfFilename(rawName: string): string`:** Loại bỏ ký tự đường dẫn (`..`, `/`, `\`) và ký tự cấm trên Windows (`: * ? " < > |`), thay khoảng trắng bằng `-`, cắt gọn còn ≤ 100 ký tự, đảm bảo kết thúc bằng `.pdf` (fallback `'MTPC-document.pdf'` nếu rỗng).
* **`formatPdfVnd(amount: number): string`:** Dùng `new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(Number(amount ?? 0))` và **luôn `.replace(/\u00A0|\u202F/g, ' ')`** để tránh lỗi glyph khoảng trắng hẹp/không ngắt trong PDF.

### 4.2. Font Unicode Tiếng Việt (`vietnameseFont.ts`)
* Dùng **Roboto Regular & Bold (TTF, giấy phép Apache-2.0)** chuyển sang base64 và lưu tại `frontend/src/utils/pdf/fonts/robotoRegularBase64.ts` và `robotoBoldBase64.ts`.
* `registerVietnameseFonts(doc)` nạp động hai file base64 bằng `Promise.all([import('./fonts/robotoRegularBase64'), import('./fonts/robotoBoldBase64')])`, gọi `doc.addFileToVFS('Roboto-Regular.ttf', ...)`, `doc.addFont('Roboto-Regular.ttf', 'Roboto', 'normal')` và tương tự cho `Roboto-Bold.ttf` (`'bold'`), rồi đặt `doc.setFont('Roboto', 'normal')`.
* Đảm bảo hiển thị đầy đủ nguyên âm tiếng Việt có dấu (`ă â đ ê ô ơ ư` + 5 thanh điệu) và ký hiệu `₫`, hoạt động offline cả trên trình duyệt và môi trường kiểm thử Vitest.

### 4.3. `PrintPreviewModal.tsx` (Chuyển sang `onDownloadPdf`)
* **Thay đổi props:** Bổ sung `onDownloadPdf: () => Promise<void> | void` (bắt buộc). Giữ nguyên toàn bộ props hiện có (`isOpen`, `title`, `printButtonLabel`, `closeAriaLabel`, `documentTitle`, `sheetId`, `titleId`, `maxWidthClassName`, `modalTestId`, `printButtonTestId`, `closeButtonTestId`, `onClose`, `children`).
* **Click nút hành động chính (`handleDownloadClick`):**
  * Không gọi `window.print()`. Chặn double-click khi `isDownloading === true`.
  * Bật `isDownloading = true`, xóa `downloadError`, `await onDownloadPdf()`.
  * Khi lỗi: bắt exception và đặt `downloadError = 'Không thể tạo file PDF. Vui lòng thử lại.'`, giữ modal mở và hiển thị thanh báo lỗi `role="alert"` ngay dưới toolbar (gắn `no-print`).
  * Reset `downloadError` và `isDownloading` khi modal đóng (`isOpen === false`).
* **Icon & Nhãn trạng thái:** Icon `Download` (khi chờ) / `Loader2 animate-spin` + `"Đang tạo PDF..."` (khi đang xuất).
* **Fallback `Ctrl+P`:** Giữ nguyên `createPortal(..., document.body)`, ref-counting `body.smartpc-print-active`, listener `beforeprint`/`afterprint` đổi/khôi phục `document.title`, phím `Escape`, click backdrop và CSS `@media print` trong `frontend/src/index.css`.

### 4.4. Mapper Hóa đơn Đơn hàng (`orderInvoicePdf.ts` & `OrderPrintInvoiceModal.tsx`)
* **Tên file:** `Hoa-don-MTPC-${order.order_code}.pdf` (qua `sanitizePdfFilename`).
* **Nhãn thanh toán tiếng Việt thống nhất Preview & PDF:** Tái sử dụng `getPaymentMethodLabel(order.payment_method)` và `getPaymentStatusMeta(order.payment_status).label` từ `@/utils/orderLabels` (VD: `Thẻ ngân hàng (Đã thanh toán)` thay vì raw enum `CARD (PAID)` — tuân thủ `AGENTS.md` §8). Lưu ý cập nhật assertion trong `TC-UC4-30` tương ứng.
* **Thông tin gồm có:** Mã đơn `#<order_code>`, ngày đặt, khách hàng, SĐT, địa chỉ (`fullWidth`), phương thức + trạng thái thanh toán, mã GD VNPAY (nếu có), vận chuyển (`shipping_carrier — tracking_code` nếu có), banner cảnh báo nếu `order.compatibility_bypassed === true`, bảng `Linh kiện | SL | Đơn giá | Thành tiền`, tổng kết (Tạm tính, Phí vận chuyển nếu `> 0`, Giảm giá kèm `voucher_code` nếu `> 0`, Tổng cộng).
* **Nút hành động chính trong modal:** `printButtonLabel="Tải xuống PDF"`, giữ `data-testid="order-print-trigger-btn"`.

### 4.5. Mapper Báo giá PC Builder (`builderQuotePdf.ts` & `BuilderPrintSheetModal.tsx`)
* **Tên file:** `Bao-gia-cau-hinh-PC-MTPC.pdf`.
* **Nội dung giữ nguyên quy tắc `TC-UC2-67`:** Khi `evaluation === null`, badge hiển thị `Chưa đánh giá tương thích` và công suất hiển thị `—` (tuyệt đối không hiện `0W`). Khi có `evaluation`, hiển thị `estimated_tdp_w` và `recommended_psu_w` (nếu `> 0`).
* **Bảng linh kiện:** `STT | Khe linh kiện | Tên linh kiện (+ thương hiệu nếu có) | SL | Đơn giá | Thành tiền`.
* **Footer:** `* Báo giá có hiệu lực tại thời điểm xuất và được đối soát tồn kho tự động khi đặt hàng. • MTPC Vietnam`.
* **Nút hành động chính trong modal:** `printButtonLabel="Tải xuống PDF"`, giữ `data-testid="print-sheet-trigger-btn"`.

### 4.6. Quy tắc Null-safety & Fallback
* `order.voucher_code` null/rỗng: không hiện dấu ngoặc trống.
* `order.shipping_fee <= 0`: không hiện dòng phí vận chuyển.
* `order.vnp_transaction_no`, `shipping_carrier`, `tracking_code` rỗng: ẩn dòng tương ứng.
* `item.brand` rỗng trong báo giá PC Builder: chỉ hiển thị tên linh kiện, không thêm dòng trống.
* `typeof document === 'undefined'` trong `PrintPreviewModal`: trả `null` an toàn.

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
| `TC-PRINT-01` | `PrintPreviewModal.test.tsx` | Mở 1 hoặc 2 `PrintPreviewModal` chồng nhau rồi đóng/unmount | Portal gắn trực tiếp dưới `document.body`; `body.smartpc-print-active` ref-count đúng |
| `TC-PRINT-02` | `PrintPreviewModal.test.tsx` | Bấm nút `"Tải xuống PDF"` với `onDownloadPdf` async; sau đó phát `beforeprint`/`afterprint` (`Ctrl+P`) | `onDownloadPdf` gọi đúng 1 lần, **`window.print()` không được gọi**; nút khóa & hiện `"Đang tạo PDF..."` khi đang pending; `beforeprint`/`afterprint` vẫn đổi/khôi phục `document.title` |
| `TC-PRINT-03` | `PrintPreviewModal.test.tsx` | Nhấn `Escape`, click backdrop, click nội dung; `onDownloadPdf` ném lỗi | `Escape`/backdrop gọi `onClose`; click nội dung không đóng; khi lỗi, modal giữ nguyên và hiện `role="alert"` |
| `TC-PRINT-04` | `OrderConfirmationPage.test.tsx` | Mở `OrderPrintInvoiceModal` từ trang xác nhận đơn hàng (`TC-UC4-30`), bấm `"Tải xuống PDF"` rồi đóng | Hiển thị nhãn tiếng Việt `Thẻ ngân hàng (Đã thanh toán)`, phí vận chuyển, mã GD VNPAY; bấm nút tải xuống gọi `downloadOrderInvoicePdf(order)` 1 lần và không gọi `window.print()`; đóng modal gỡ `body.smartpc-print-active` |
| `TC-PRINT-05` | `BuilderPrintSheetModal.test.tsx` | Render `BuilderPrintSheetModal` (`TC-UC2-67` với `evaluation=null`), bấm `"Tải xuống PDF"` rồi đóng | Giữ `Chưa đánh giá tương thích` & `—`, không có `<style>` inline cũ, chân trang `MTPC Vietnam`; bấm nút gọi `downloadBuilderQuotePdf(...)` 1 lần và không gọi `window.print()` |
| `TC-PRINT-06` | `PrintPreviewModal.test.tsx` | Kiểm tra `index.css` và render `AIChatWidget` | Giữ nguyên `@page`, portal isolation CSS và `print:hidden` trên launcher/popup chat (fallback `Ctrl+P`) |
| `TC-PRINT-07` | `smartPcPdf.test.ts` | Gọi `sanitizePdfFilename`, `formatPdfVnd`, `buildSmartPcPdf` (có tiếng Việt & > 35 dòng bảng để kiểm nhiều trang) | Tên file bỏ `.. / \ :` và thêm `.pdf`; `formatPdfVnd` không chứa `\u00A0`; đăng ký font `Roboto` Regular/Bold; PDF sinh ra có ≥ 2 trang và chuỗi nhị phân bắt đầu bằng `%PDF-` |
| `TC-PRINT-08` | `smartPcPdf.test.ts` | Test `buildOrderInvoicePdfConfig` & `buildBuilderQuotePdfConfig` với các trường null/0/cảnh báo | Không xuất hiện `()`, `0W`, hoặc dòng phí ship khi `shipping_fee=0`; hiện đúng cảnh báo `compatibility_bypassed` và `evaluation=null` |
| `TC-PRINT-09` | Kiểm thử trình duyệt (Cổng 3) | Mở `/builder` và `/orders/:id/confirmation` trên trình duyệt thật | Bấm `"In ..."` mở modal xem trước A4; bấm `"Tải xuống PDF"` tải về file `.pdf` thật, mở lên hiển thị rõ tiếng Việt có dấu, bảng và tổng tiền đúng |
