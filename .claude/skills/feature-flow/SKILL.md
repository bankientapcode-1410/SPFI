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

Đưa một yêu cầu đi từ DD tới tích hợp trong **một phiên**. Bình thường User chỉ phải trả lời một lần, ở Bước 5. Số bước dưới đây trùng với `AGENTS.md` Mục 3.

Skill này chỉ điều phối. Nội dung chuẩn nằm ở hai file sau; đọc trước khi bắt đầu, và nếu skill này nói khác thì làm theo chúng:

* `AGENTS.md` Mục 1–3: cấu trúc DD, Wave Plan, phân vai Agent. Mục 4–8: quy chuẩn giao diện và chạy local.
* `.agents/rules/quality-gates.md`: mức kiểm tra, checklist và lệnh chạy của 3 cổng.

## Bước 1 — Phân tích & xác định điểm bắt đầu

1. **Yêu cầu** là phần User viết sau `/feature-flow`. Nếu để trống, tìm các Wave Plan còn `TODO` / `IN_PROGRESS` và các DD đang chờ xác nhận, rồi hỏi User chọn việc nào.
2. **Ghi lại `git status --short`.** File đã thay đổi từ trước là việc của User hoặc của phiên khác: giữ nguyên các thay đổi đó, và không tính chúng vào phần review ở Cổng 2.
3. **Chọn mức** Nhỏ / Thường / Lớn theo `quality-gates.md`.
4. **Tìm DD và Wave Plan của yêu cầu**, rồi bắt đầu từ dòng đầu tiên khớp:

| Hiện trạng | Bắt đầu từ |
|---|---|
| Mọi việc trong yêu cầu đã triển khai xong (`DONE` / đã triển khai) | Báo User và hỏi muốn đổi gì |
| Chưa có DD, hoặc DD không còn khớp yêu cầu | Bước 2 |
| DD chưa có `DD Check: PASS`, hoặc DD / code liên quan đã đổi sau lần kiểm tra đó | Bước 4 |
| `DD Check: PASS` nhưng `Trạng thái` chưa ghi User đã xác nhận | Bước 5 |
| Đã xác nhận, còn việc chưa `DONE` | Bước 6, từ Wave đầu tiên chưa `DONE` |

5. Báo User một dòng: mức đã chọn và bắt đầu từ bước nào. Lập danh sách việc cho các bước còn lại nếu có công cụ todo.

## Bước 2–3 — DD, Wave Plan & liên kết `sdd.md`

Viết hoặc cập nhật DD theo `AGENTS.md` Mục 1, 2. Là Master DD + Sub-DD thì lập thêm Wave Plan (Mục 3.1). Cập nhật liên kết trong `sdd.md`. Đặt `Trạng thái: Chờ User xác nhận`.

Đọc code đang có trước khi viết, để DD mô tả đúng những gì đã tồn tại: Cổng 1 sẽ đối chiếu từng class, cột và endpoint mà DD ghi là "đã có" với code thật.

## Bước 4 — Cổng 1: kiểm tra & đối chiếu chéo DD

Làm phần A và B của Cổng 1. Mức **Lớn / Rủi ro** thì giao thêm cho một Subagent kiểm tra độc lập (chạy song song với phần tự kiểm được; giữ nguyên model hiện tại / flagship, không hạ bậc model), với nội dung:

```
Kiểm tra DD trước khi code. Chỉ đọc và báo cáo, không sửa file nào.
Yêu cầu gốc của User: <chép nguyên văn>
DD cần kiểm tra: <đường dẫn Master DD, Sub-DD, Wave Plan>
Làm theo mục "Cổng 1" trong .agents/rules/quality-gates.md, cả phần A và B.
Mở file thật để đối chiếu. Mỗi phát hiện ghi: BLOCKER / MINOR, vị trí file:dòng, vấn đề, cách sửa.
Cuối cùng liệt kê những gì đã đối chiếu và những gì chưa đối chiếu được.
```

Tự xác minh từng phát hiện trước khi sửa DD, vì người kiểm tra cũng có thể sai. Sửa hết `BLOCKER`, kiểm lại phần đã sửa, rồi ghi dòng `DD Check: PASS`.

## Bước 5 — User xác nhận

Đây là điểm dừng duy nhất theo kế hoạch. Trình bày ngắn gọn:

* Sẽ làm gì, và người dùng thấy gì khác.
* API, bảng dữ liệu và file dùng chung bị thay đổi.
* Kết quả Cổng 1: đã sửa gì, còn `MINOR` nào.
* Các điều cần User chốt, mỗi điều kèm phương án đề xuất.

Hỏi bằng công cụ đặt câu hỏi (VD `AskUserQuestion`) để phiên chờ tại chỗ rồi chạy tiếp; câu hỏi phải tự đủ nghĩa. Không có công cụ đó thì kết thúc lượt bằng câu hỏi và làm tiếp khi User trả lời. Im lặng hoặc trả lời chưa rõ **không** phải là đồng ý.

User đồng ý thì ghi `Trạng thái: User đã xác nhận (YYYY-MM-DD)` vào DD. User muốn sửa thì quay lại Bước 2.

## Bước 6–8 — Code, Cổng 2, Cổng 3

Lặp cho từng Wave; DD đơn tính là một Wave. Xong Wave này thì tự chạy tiếp Wave sau, không hỏi lại.

1. **Code** đúng DD, viết đủ `TC-*`, chuyển Wave sang `IN_PROGRESS`. Dùng Subagent và chọn model theo `AGENTS.md` Mục 3.2 (nếu đang chạy model nặng mà việc dễ/ít rủi ro thì hạ bậc Subagent: Claude `Opus` → `Sonnet`, Gemini `Neon`/`Carbon` → `Helium`; việc **Lớn / Rủi ro** giữ nguyên model hiện tại).
2. **Cổng 2** cho từng Sub-DD: chạy test và build, so code với DD, rồi gọi skill `/code-review` (và `/security-review` khi cần) đúng mức, kèm đường dẫn các file của task. Sửa lỗi đã xác nhận rồi chạy lại.
3. **Cổng 3** khi cả Wave xong: kiểm tra các điểm nối, chạy toàn bộ test và build, chạy luồng thật bằng skill `/run`.
4. **PASS** thì ghi `DONE` vào Wave Plan và báo User một dòng kết quả.

Subagent nói "đã pass" chưa phải là bằng chứng. Coordinator tự chạy lại lệnh kiểm chứng và đọc số pass / fail / skipped.

Cổng không PASS thì quay về đúng chỗ theo bảng "Khi không PASS" trong `quality-gates.md`.

## Khi nào được dừng để hỏi

Ngoài Bước 5, chỉ dừng khi:

* Phải đổi DD khác với điều User đã xác nhận.
* Cần việc chỉ User làm được: nhập khóa hoặc mật khẩu, cho phép xóa hay ghi đè dữ liệu.
* Cùng một lỗi đã sửa 3 lần vẫn không qua. Báo đã thử gì và nguyên nhân nghi ngờ.

Thiếu môi trường (VD Docker chưa chạy) thì làm tiếp phần còn lại và ghi bước đó là **chưa kiểm tra**. Không commit hay push nếu User không yêu cầu.

## Giữ tiến độ khi phiên dài

Tiến độ nằm trong file, không nằm trong trí nhớ: dòng `DD Check`, dòng `Trạng thái` của DD và cột `Trạng thái` của Wave Plan. Cập nhật ngay khi xong từng việc. Nếu phiên bị ngắt, gọi lại `/feature-flow` với cùng yêu cầu thì Bước 1 sẽ tìm được chỗ làm tiếp.

## Bước 9 — Báo cáo cuối

| Bước | Kết quả | Bằng chứng |
|---|---|---|
| Cổng 1 — DD | PASS / chưa | Đã đối chiếu với gì, số `BLOCKER` đã sửa |
| Cổng 2 — Code | PASS / chưa | Lệnh đã chạy, số pass / fail / skipped, lỗi đã sửa |
| Cổng 3 — Tích hợp | PASS / chưa | Điểm nối đã kiểm tra, luồng đã chạy thử |

Sau bảng ghi thêm: file đã thay đổi, **phần chưa kiểm tra được và lý do**, việc User cần làm tiếp. Cập nhật `Trạng thái` của DD thành đã triển khai.
