# Ask, Don't Guess Rule (Hỏi rõ khi Chưa chắc chắn)

> **Áp dụng cho mọi AI Agent làm việc trên dự án này.**

Khi nhận được yêu cầu từ User mà có bất kỳ điểm nào **chưa rõ ràng, còn mơ hồ, thiếu thông tin hoặc có nhiều hướng hiểu / triển khai hợp lý**:

1. **Dừng lại và hỏi ngắn gọn, cụ thể trước khi làm.** Không tự suy đoán, không âm thầm giả định ý User để viết code, sửa cấu hình, hay thay đổi thiết kế.
2. **Đưa ra các lựa chọn rõ ràng** (đánh dấu `(Recommended)` cho phương án khuyên dùng khi phù hợp) để User dễ chốt nhanh.
3. **Chờ User xác nhận** rồi mới triển khai hoặc sửa mã nguồn / tài liệu theo quyết định đó.
4. **Chỉ làm thẳng không cần hỏi** khi yêu cầu đã rõ ràng tuyệt đối hoặc đã được chốt trong cuộc hội thoại / tài liệu thiết kế (DD) đã duyệt.
5. **Nếu phát hiện mâu thuẫn giữa yêu cầu, DD và codebase** mà cách giải quyết làm đổi hành vi hoặc phạm vi: dừng lại và hỏi User, không tự chọn.
