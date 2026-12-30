# Frontend Global Header Design Rule

Mọi AI Agent khi phát triển hoặc chỉnh sửa giao diện Frontend của dự án **MTPC** (`frontend/src/App.tsx` hoặc các component layout liên quan) bắt buộc phải tuân thủ thiết kế **Bright Global Header 3 tầng**:

## Cấu trúc 3 tầng bắt buộc:
1. **Tầng 1 — Main Top Bar (`bg-white border-b border-slate-100`, `h-16`):**
   - **Trái:** Logo `MTPC` (icon `Cpu` trên nền `bg-smart-blue p-2 rounded-xl text-white` + chữ `MT` màu `text-smart-navy` và `PC` màu `text-smart-blue`, favicon `/favicon.svg`).
   - **Giữa:** Thanh tìm kiếm toàn cục (`rounded-full bg-slate-50 border border-slate-200`) đồng bộ với tham số `?search=` trên URL, có công tắc 2 chế độ `AI | Thường` ở đầu ô (component `SearchModeToggle`, hiện từ `md`; `AI` mở `/ai-search?q=`, `Thường` mở `/products?search=`), kèm nút submit `Tìm kiếm` (`bg-smart-blue text-white rounded-full`).
   - **Phải:** Cụm tiện ích gồm Tổng đài tư vấn (`1900 8899`), bộ chọn ngôn ngữ (`VN`), bộ chuyển đổi chế độ `Store` / `Admin`, nút Giỏ hàng có badge số lượng (`bg-smart-red`), và nút `Đăng nhập`.

2. **Tầng 2 — Secondary Navigation Bar (`bg-white border-b border-slate-200/70`, `h-11`):**
   - **Menu bên trái:** Gồm đúng 4 mục theo thứ tự (`PC Profile` đã gộp vào `PC Builder`, không thêm lại):
     1. `Sản phẩm` (`/products`)
     2. `Danh mục linh kiện` (`/products?category=CPU`)
     3. `PC Builder` (`/#builder`, kèm icon `Wrench` màu `text-smart-blue` — **chỉ để tên `PC Builder`, tuyệt đối KHÔNG thêm `(AI)` và KHÔNG thêm badge/icon `PRO` bên cạnh**)
     4. `Hỗ trợ kỹ thuật` (`/#support`, kèm icon `Headphones` màu `text-slate-500`)
   - **Bên phải:** Huy hiệu cam kết `Chính hãng 100%` và `Giao nhanh 2h`.

3. **Tầng 3 — Context Bar (Storefront vs Admin):**
   - **Storefront (Khách vãng lai & `USER`):** Thanh `Phổ biến:` (`bg-slate-50/90`) liệt kê 8 danh mục chuẩn (`CPU`, `GPU`, `MOTHERBOARD`, `RAM`, `SSD_M2`, `PSU`, `CASE`, `CPU_COOLER`), kèm `Bảo hành 36T 1 đổi 1 tận nơi` (đã bỏ badge `AI Compatibility Engine`, không thêm lại).
   - **Tách riêng giao diện tài khoản `ADMIN` (Portal Quản Trị):** Bright Global Header 3 tầng trên áp dụng cho **Storefront (Khách vãng lai & `USER`)**. Khi đăng nhập tài khoản **`ADMIN`**, **chỉ hiển thị Header Portal Quản Trị** gồm Tầng trên (Logo `MTPC` dẫn `/admin/dashboard`, nhãn `Portal Quản Trị`, nút tài khoản Admin với dropdown chỉ gồm thông tin Admin & `Đăng xuất`) và thanh điều hướng 6 mục quản trị (`Dashboard & Thống kê`, `Linh kiện & Vector Specs`, `Cây danh mục`, `Tập Luật Tương Thích`, `Quản lý đơn hàng`, `Quản lý tài khoản`); **ẩn** toàn bộ thành phần Storefront (thanh tìm kiếm, hotline, ngôn ngữ, giỏ hàng, thanh điều hướng Tầng 2, Footer Storefront, AI Chat Widget) — **không hiển thị mã nội bộ (`UCx`, `WBS`) trên giao diện web**.
