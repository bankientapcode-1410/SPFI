# PDF Print & Export Standard Rule

Mọi AI Agent khi xây dựng mới hoặc chỉnh sửa bất kỳ tính năng **in ấn / xuất hóa đơn / báo giá / phiếu** nào trong dự án **MTPC** (Xác nhận đơn hàng, PC Builder và mọi chức năng in trong tương lai) **bắt buộc** tuân thủ chuẩn dưới đây.

## 1. Luồng UX 2 bước bắt buộc (Preview → Immediate PDF Download)
1. **Bước 1 — Mở cửa sổ xem trước A4:** Khi người dùng bấm nút mở in ở trang nghiệp vụ (VD: `"In hóa đơn / Đơn hàng"`, `"In báo giá"`), mở modal xem trước trong trang dùng chung `PrintPreviewModal`.
2. **Bước 2 — Tải xuống PDF ngay lập tức:** Khi người dùng bấm nút hành động chính trong modal xem trước (VD: `"Tải xuống PDF"`), **sinh và tải ngay file `.pdf` xuống máy**.
3. **Cấm gọi `window.print()`** từ nút hành động của mọi tính năng in/xuất tài liệu.

## 2. Công nghệ Sinh PDF Thống nhất (Frontend Vector PDF)
1. **Dùng chung toolkit Frontend:** Toàn bộ PDF được sinh phía Frontend qua helper dùng chung `frontend/src/utils/pdf/smartPcPdf.ts` dựa trên `jsPDF` + `jspdf-autotable` + font Unicode tiếng Việt nhúng sẵn offline (`Roboto` Regular & Bold, định dạng TTF base64).
2. **Tải lười (Lazy-load):** Dùng dynamic `import()` cho `jsPDF`, `jspdf-autotable` và dữ liệu font để không làm phình bundle tải trang ban đầu.
3. **Áp dụng đồng nhất** cho cả chứng từ từ Backend (hóa đơn đơn hàng), chứng từ chỉ có ở client (báo giá PC Builder chưa lưu) và chế độ mock/offline. Không gọi CDN ngoài khi sinh PDF.

## 3. Quy chuẩn Bố cục A4 & An toàn Hiển thị
1. **Khổ giấy:** A4 dọc (`portrait`, đơn vị `mm`), lề chuẩn.
2. **Header thương hiệu:** `MT` (Navy `#1a2332`) + `PC` (Blue `#1a44d8`) + `Vietnam`, hotline `1900 8899`, tiêu đề chứng từ và thông tin ngày lập / mã chứng từ ở bên phải.
3. **Khối thông tin 2 cột & Bảng `autoTable`:** Bảng tự động phân trang nhiều trang, lặp lại tiêu đề cột (`<thead>`), không cắt ngang dòng (`<tr>`).
4. **Tổng kết & Chân trang:** Khối tổng tiền tránh chồng lấn chân trang (tự đẩy sang trang mới nếu thiếu chỗ). Chân trang mỗi trang hiển thị `MTPC Vietnam` và số trang `Trang X / Y`.
5. **Tên file an toàn:** Làm sạch ký tự đặc biệt / path traversal (`..`, `/`, `\`, `:`) trước khi gọi `doc.save(...)`. Quy ước mẫu:
   * Hóa đơn đơn hàng: `Hoa-don-MTPC-<order_code>.pdf`
   * Báo giá cấu hình PC: `Bao-gia-cau-hinh-PC-MTPC.pdf`
6. **Chuẩn hóa tiếng Việt & tiền tệ:** Chuẩn hóa ký tự khoảng trắng không ngắt (`\u00A0` → `' '`) khi format tiền tệ bằng `Intl.NumberFormat('vi-VN')` để tránh lỗi glyph trong PDF.
7. **Trạng thái UX & Chữ hiển thị:** Nút `"Tải xuống PDF"` khóa và hiện `"Đang tạo PDF..."` khi đang xử lý; lỗi hiển thị inline `role="alert"` mà không đóng modal. Không đưa mã nội bộ (`UCx`, `WBS`) hay thuật ngữ kỹ thuật (`Rule Engine`, `JSON Specs`) lên PDF hoặc modal (theo `AGENTS.md` §8).

## 4. Fallback `Ctrl+P` Thủ công
* Giữ nguyên `@media print` cô lập portal trong `frontend/src/index.css` và lớp `print:hidden` trên các widget nổi (`AIChatWidget`) chỉ để hỗ trợ dự phòng khi người dùng tự nhấn `Ctrl+P` trên trình duyệt.

Thiết kế chi tiết: `docs/detail-design/dd-frontend-print-preview.md`.
