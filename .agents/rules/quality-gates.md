# Quality Gates Rule

Mọi AI Agent khi phát triển **MTPC** phải đi qua 3 cổng kiểm tra, đúng thứ tự:

`DD` → **Cổng 1: kiểm tra & đối chiếu chéo DD** → User xác nhận → `Code` → **Cổng 2: kiểm tra code & verify** → **Cổng 3: tích hợp với phần khác** → Hoàn thành

Chưa PASS cổng trước thì không sang bước sau.

## Mức kiểm tra

Chọn mức **cao nhất** mà thay đổi chạm tới:

| Mức | Khi nào | Cổng 1 | Cổng 2 | Cổng 3 |
|---|---|---|---|---|
| **Nhỏ** | Sửa chữ, style, lỗi cục bộ; không đổi API, DB, `ErrorCode`, quyền | Tự kiểm phần DD vừa sửa | Test của phần bị sửa + tự đọc lại diff | Chạy toàn bộ test & build |
| **Thường** | DD đơn hoặc 1 Sub-DD | Tự kiểm (A) + đối chiếu chéo (B) | Đủ các bước, `/code-review medium` | Đủ các bước |
| **Lớn / Rủi ro** | Master DD + Sub-DD, hoặc chạm tới tiền, tồn kho, đăng nhập / phân quyền, migration đổi dữ liệu có sẵn | Như trên + **người kiểm tra độc lập** | Đủ các bước, `/code-review high`, thêm `/security-review` nếu chạm tiền hoặc đăng nhập / phân quyền | Đủ các bước, chạy cả luồng thật từ đầu đến cuối |

**Người kiểm tra độc lập** là một Subagent ngữ cảnh sạch (giữ nguyên model hiện tại / flagship, không hạ bậc model), chỉ đọc và báo cáo, không sửa file. Giao cho nó đường dẫn DD, yêu cầu gốc của User và checklist bên dưới; không kể trước kết luận của người viết. Công cụ không có Subagent thì mở phiên mới để kiểm tra.

## Cổng 1 — Kiểm tra & đối chiếu chéo DD (trước khi code)

**A. Tự kiểm trong DD**
1. Mỗi yêu cầu của User / Use-Case có chỗ đặc tả trong DD và có ít nhất 1 `TC-*`.
2. Đủ các mục theo `AGENTS.md` Mục 2, không còn `TBD` hay câu mơ hồ khiến người code phải tự đoán.
3. Tên class, DTO, trường, endpoint, `ErrorCode` giống nhau ở mọi sơ đồ, bảng, JSON mẫu và DDL.
4. Mỗi nhánh lỗi có HTTP status, `ErrorCode` và `TC-*`.

**B. Đối chiếu chéo với bên ngoài**

| Đối chiếu với | Phải khớp |
|---|---|
| `sdd.md` | Use-Case, WBS, thiết kế dữ liệu, liên kết DD |
| Master DD ↔ Sub-DD ↔ Wave Plan | `Shared Contracts`, `Owned Files`, `Depends on`, `Test Target`, mã `TC-*` không trùng |
| DD của các UC liên quan | Bảng, endpoint, enum, event và file dùng chung; hai DD không quy định khác nhau về cùng một thứ |
| Code đang có | Class, method, cột mà DD ghi là "đã có" thì có thật và đúng chữ ký; số Flyway chưa dùng; endpoint và `ErrorCode` mới không trùng; phân quyền trong cấu hình bảo mật |
| `AGENTS.md` Mục 4, 6, 7, 8, 9, 10, 11 | Header, bộ sắp xếp, báo lỗi ô nhập, chữ hiển thị (nếu DD có giao diện), mẫu email HTML (nếu có gửi email), chuẩn in/xuất PDF vector (nếu có in/xuất phiếu) và quy tắc hỏi rõ khi chưa chắc chắn |

**Kết quả**
* Mỗi phát hiện ghi: mức (`BLOCKER` / `MINOR`), vị trí (`file:dòng` hoặc mục DD), vấn đề, cách sửa. `BLOCKER` là lỗi khiến code sai, thiếu yêu cầu hoặc xung đột với phần khác.
* Kết luận "khớp" phải dựa trên file đã mở ra đọc, không dựa trên trí nhớ.
* **PASS** khi không còn `BLOCKER`. Sửa DD xong chỉ kiểm lại phần đã sửa và phần phụ thuộc vào nó.
* Điều chỉ User quyết được thì không tự chọn: đưa vào phần hỏi ở bước xác nhận.
* Ghi 1 dòng vào Header của DD (với Sub-DD: vào `Agent Context Card`):
  `DD Check: PASS (YYYY-MM-DD) — đã đối chiếu: sdd.md, dd-uc4, dd-uc9, code`
* DD đã PASS nhưng sau đó DD hoặc phần code liên quan có thay đổi thì phải kiểm lại phần bị ảnh hưởng.

## Cổng 2 — Kiểm tra code & verify (sau mỗi Sub-DD hoặc DD đơn)

1. **Chạy test và build.** Backend và Frontend độc lập nên chạy song song được:
   * Backend: `mvn -f backend/pom.xml test "-Dtest=<TênTest>"`
   * Frontend: `npm --prefix frontend test -- <đường-dẫn-test>` và `npm --prefix frontend run build`
2. **So code với DD:** endpoint, DTO, `ErrorCode`, DDL, quy tắc kiểm tra và mọi `TC-*` đều có trong code đúng như DD; không sửa file ngoài `Owned Files`.
3. **Review diff bằng skill** theo bảng dưới. Working tree đang có thay đổi khác thì truyền đường dẫn các file của task.
4. **Sửa lỗi đã xác nhận, rồi chạy lại** bước 1. Phát hiện nào không sửa thì ghi lý do.

| Việc | Claude Code | Công cụ không có skill này |
|---|---|---|
| Tìm lỗi trong diff | `/code-review` | Đọc diff theo từng file: null, biên, transaction, đồng thời, xử lý lỗi, phân quyền |
| Bảo mật | `/security-review` | Kiểm tra quyền từng endpoint, dữ liệu của người dùng khác, thông tin nhạy cảm trong log / response |
| Dọn code (tùy chọn) | `/simplify`, xong phải chạy lại test | Tự rà code trùng lặp |
| Chạy thử ứng dụng | `/run` | `dev.cmd full` rồi thao tác trên trình duyệt |

Không tự dùng mức `max` hoặc `ultra` của `/code-review`; chỉ dùng khi User yêu cầu.

**PASS** khi test và build đều qua, không còn lỗi đã xác nhận mà chưa sửa, code không lệch DD.

## Cổng 3 — Tích hợp với phần khác (cuối mỗi Wave và ở Final Wave)

1. **Liệt kê điểm nối:** phần nào gọi tới code vừa đổi, code vừa đổi gọi tới phần nào (lấy từ `Depends on` và tìm trong code).
2. **Kiểm tra hợp đồng ở từng điểm nối:**
   * Service và type ở Frontend khớp endpoint, DTO, enum thật của Backend.
   * `ErrorCode` mới được Frontend xử lý và hiện đúng câu báo lỗi.
   * Event có listener; migration chạy được trên dữ liệu đã có.
   * Route, menu, phân quyền đã gắn vào file dùng chung theo đúng `Shared-File Write Lock`.
3. **Chạy toàn bộ**, không chỉ test của phần mới: `mvn -f backend/pom.xml test`, `npm --prefix frontend test`, `npm --prefix frontend run build`.
4. **Chạy luồng thật** qua các phần liên quan trên ứng dụng đang chạy, gồm 1 luồng thành công và 1 luồng lỗi. Bắt buộc ở `Final Wave` và khi thay đổi nối Frontend với Backend. Không cần build Docker (theo `AGENTS.md` Mục 5).

**PASS** khi mọi điểm nối khớp, toàn bộ test và build qua, luồng thật chạy đúng.

## Khi không PASS

| Nguyên nhân | Quay về |
|---|---|
| Code sai so với DD | Sửa code, chạy lại Cổng 2 |
| DD sai hoặc thiếu, hai phần lệch hợp đồng | Sửa DD (cả hai phía nếu cần), chạy lại Cổng 1 cho phần đã sửa, rồi mới sửa code |
| Thay đổi DD làm khác điều User đã xác nhận | Hỏi lại User trước khi code tiếp |

## Những chỗ dễ báo PASS nhầm trong dự án này

* `mvn test` **không chạy** các class tên `*IT`. Khi chạm tới checkout, tồn kho hoặc đơn hàng, phải chạy riêng `mvn -f backend/pom.xml test "-Dtest=CheckoutConcurrencyIT"`. Test này cần Docker đang chạy, nếu không nó tự bỏ qua mà Maven vẫn báo `BUILD SUCCESS`.
* `Skipped` không phải là pass. Phải đọc số `Skipped` trong kết quả.
* Nhiều service ở Frontend tự dùng dữ liệu mẫu khi gọi API lỗi, nên màn hình vẫn có dữ liệu dù Backend hỏng. Khi chạy luồng thật phải xem tab Network hoặc log Backend để chắc chắn request đã thành công.
* `npm run lint` hiện chưa dùng được vì dự án chưa cài ESLint; không tính là một bước kiểm tra.

## Báo cáo

Sau mỗi cổng, báo cho User: PASS hay chưa, lệnh đã chạy kèm số test pass / fail / skipped, lỗi đã sửa, và **việc chưa kiểm tra được cùng lý do**. Không tạo file báo cáo riêng. Wave Plan chỉ được ghi `DONE` khi đã PASS cả Cổng 2 và Cổng 3 của Wave đó.
