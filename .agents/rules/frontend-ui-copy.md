# Frontend UI Copy Rule

Mọi AI Agent khi thêm hoặc sửa chữ hiển thị trên Frontend **SmartPC** (Storefront và Admin) **không được** đưa lên giao diện các đoạn miêu tả tính năng hay cách hệ thống hoạt động. Phần đó thuộc về tài liệu `docs/`, không thuộc về web.

## Cấm hiển thị
1. **Câu giới thiệu tính năng của trang / modal**, thường nằm ngay dưới tiêu đề. VD: "Quản lý thông số JSON Specs, kiểm soát phiên bản đồng thời...", "Kiểm chứng tương thích phần cứng tự động qua Rule Engine...".
2. **Huy hiệu, thẻ, dòng chân khoe cơ chế nội bộ.** VD: "Rule Engine Real-time", "Caffeine Cache < 2 ms", nhãn thời gian xử lý "2ms", "Phân tích kỹ thuật nội bộ", "Đối soát tự động qua Rule Engine".
3. **Mã nội bộ và thuật ngữ kỹ thuật:** `UCx`, `WBS`, `TC-...`, Rule Engine, JSON Specs, Schema, Cache, JWT, Refresh Token, HMAC, Optimistic Locking, Adjacency List, `is_active = true`, tên biến môi trường, `.env`.
4. **Lời hứa về phần chưa làm.** VD: "sẽ được bổ sung sau", "sẽ kích hoạt ở bước...".

## Được giữ
* Tiêu đề, nhãn ô, nút, số liệu, trạng thái, thông báo kết quả.
* Câu người dùng cần để thao tác đúng: định dạng phải nhập, hạn dùng mã OTP, hậu quả của thao tác (xóa, khóa, ghi đè), việc cần làm ở trạng thái trống.
* Thông tin mua hàng: giá, bảo hành, giao hàng, thanh toán, quy đổi điểm.
* Nhãn chế độ thử nghiệm để không gây hiểu nhầm: "VNPAY Sandbox", "Demo offline".
* Các nhãn mà `AGENTS.md` Mục 4 chỉ định đích danh cho Header.

## Cách xử lý
1. Trước khi thêm một câu phụ dưới tiêu đề, tự hỏi: bỏ câu này thì người dùng có thao tác sai hoặc thiếu thông tin để quyết định không? Nếu không thì bỏ.
2. Câu vừa có ích vừa lẫn thuật ngữ thì viết lại bằng lời thường. VD: "Khóa tài khoản sẽ đăng xuất người dùng khỏi mọi thiết bị."
3. Bỏ chữ thì bỏ luôn khung, icon và khoảng trống chỉ phục vụ cho chữ đó.

Thiết kế chi tiết và danh sách rà soát: `docs/detail-design/dd-frontend-ui-standards.md`.
