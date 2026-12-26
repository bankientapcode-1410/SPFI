---
name: feature-flow
description: >-
  Chạy trọn quy trình phát triển SmartPC trong một phiên: viết hoặc cập nhật DD,
  kiểm tra và đối chiếu chéo DD, chờ User xác nhận, code, kiểm tra code, tích hợp
  với phần khác, rồi báo cáo. Dùng khi User muốn làm, sửa hoặc làm tiếp một tính
  năng, Use-Case, Wave hay lỗi cần đổi code (VD "làm UC7", "thêm bộ lọc đơn hàng",
  "code tiếp wave sau", "build this feature", "implement UC7", "fix this bug"),
  kể cả khi User không nhắc tới DD hay quy trình. Không dùng cho câu hỏi, giải
  thích code, hoặc khi User chỉ muốn review, chạy thử hay commit.
---

# Feature Flow

Đọc toàn bộ `.claude/skills/feature-flow/SKILL.md` (tính từ thư mục gốc của repo) và làm theo từng bước trong đó. Nội dung chỉ được sửa ở file đó, để mọi công cụ AI dùng chung một bản.

Skill nào được nhắc tới mà công cụ đang dùng không có (`/code-review`, `/security-review`, `/run`) thì làm theo cột "Công cụ không có skill này" trong `.agents/rules/quality-gates.md`.
