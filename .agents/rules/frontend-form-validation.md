# Frontend Form Validation Rule

Mọi AI Agent khi thêm hoặc sửa ô nhập liệu trên Frontend **SmartPC** (Storefront và Admin) **bắt buộc** báo lỗi ngay khi người dùng **vừa nhập xong ô đó**, không chờ tới lúc bấm Nộp / Lưu / Gửi.

## Thời điểm báo lỗi

| Loại ô | Kiểm tra khi |
|---|---|
| Ô gõ chữ, số, mật khẩu, `textarea` | Rời ô (`onBlur`) |
| `select`, radio, checkbox, nút chọn giá trị | Vừa chọn xong (`onChange`) |
| Ô dán mã (mã cấu hình...) | Vừa dán xong (`onPaste`), hoặc khi rời ô |
| Cụm trường tùy chọn đi cùng nhau (địa chỉ) | Rời khỏi cả cụm |

* Không báo lỗi khi người dùng còn đang gõ lần đầu.
* Khi lỗi đã hiện, kiểm tra lại theo từng lần gõ để lỗi mất ngay khi giá trị hợp lệ.
* Ô phụ thuộc nhau (mật khẩu và xác nhận mật khẩu) phải được kiểm tra lại khi ô kia đổi.

## Cách hiển thị
1. Viền đỏ ở ô sai và lý do cụ thể **ngay dưới ô đó**. Khung lỗi chung chỉ dùng cho lỗi không thuộc ô nào (mất mạng, xung đột phiên bản...).
2. Ô sai có `aria-invalid="true"` và `aria-describedby` trỏ tới dòng lỗi; dòng lỗi có `role="alert"`.
3. Form phải có `noValidate`, không dùng bong bóng lỗi mặc định của trình duyệt.
4. Bấm nộp khi còn lỗi: hiện mọi lỗi còn lại, focus ô sai đầu tiên, **không gọi API**.
5. Lỗi theo từng ô do Backend trả về (`errors[].field`) cũng phải hiện dưới đúng ô.

## Quy định bắt buộc
1. Dùng chung hook `useFieldErrors` và component `FieldError`; không tự viết lại cơ chế này trong từng form.
2. Quy tắc và câu báo lỗi ở Frontend phải khớp ràng buộc của Request DTO / Validator ở Backend. Backend vẫn luôn kiểm tra lại.
3. Không âm thầm sửa hoặc bỏ dữ liệu người dùng nhập (VD: lọc bỏ URL sai rồi vẫn lưu). Phải báo lỗi.
4. Nút trong form có ô nhập (Hủy, Đóng, Lưu...) dùng `onMouseDown={keepFocus}`, nếu không dòng lỗi hiện ra giữa lúc nhấn chuột sẽ đẩy nút đi và làm hụt click.
5. Mỗi form có ràng buộc phải có test: rời ô khi sai thì hiện lỗi, sửa đúng thì hết lỗi, nộp khi còn lỗi thì không gọi API.

## Không áp dụng
* Ô tìm kiếm, bộ lọc, ô chat, ô nhảy trang: không có giá trị "sai" cần báo.
* Điều kiện chỉ server mới biết (mã giảm giá còn hiệu lực, email đã đăng ký, trùng mã danh mục): báo khi server trả lời, theo mục Cách hiển thị.

Thiết kế chi tiết: `docs/detail-design/dd-frontend-ui-standards.md`.
