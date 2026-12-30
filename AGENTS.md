# AI AGENT GUIDELINES & PROJECT RULES: MTPC

> **Quy định Dự án bắt buộc cho AI Agent khi hoạt động trong codebase MTPC**
> Mọi AI Agent tham gia phát triển, bảo trì hoặc refactor dự án này phải tuân thủ nghiêm ngặt các quy tắc dưới đây.

---

## 🚨 QUY TẮC CỐT LÕI: DETAILED DESIGN FIRST (DD-FIRST)

> [!IMPORTANT]
> **TUYỆT ĐỐI KHÔNG VIẾT CODE TRƯỚC KHI CÓ THIẾT KẾ CHI TIẾT.**
> Trước khi viết bất kỳ dòng mã nguồn nào (Backend Java Spring Boot, Frontend React, SQL Migration Flyway, Scripts, Config...), AI Agent **BẮT BUỘC PHẢI TẠO HOẶC CẬP NHẬT TÀI LIỆU THIẾT KẾ CHI TIẾT (DETAILED DESIGN - DD)** và lưu trong thư mục `docs/detail-design/`.

> [!IMPORTANT]
> **HỎI RÕ THAY VÌ TỰ ĐOÁN (ASK, DON'T GUESS):**
> Nếu yêu cầu, luồng UX, cách làm kỹ thuật, edge case hoặc phạm vi chưa rõ / có nhiều hướng hiểu hợp lý, **dừng lại và hỏi ngắn gọn kèm lựa chọn rõ ràng** — không tự suy đoán. Xem Mục 11 và `.agents/rules/ask-before-guessing.md`.

---

## 1. Quy chuẩn Lưu trữ, Đặt tên & Phân tách Tài liệu DD

* **Thư mục lưu trữ duy nhất:** `docs/detail-design/`
* **Quy ước đặt tên file chuẩn:** `dd-<ma-usecase-hoac-ten-module>.md`
  * Ví dụ đã có: `docs/detail-design/dd-uc6-core-rule-engine.md`
  * Ví dụ chuẩn cho các module tiếp theo:
    * `docs/detail-design/dd-uc0-auth-security.md` (Xác thực, JWT, OTP)
    * `docs/detail-design/dd-uc1-semantic-search.md` (Tìm kiếm ngữ nghĩa & AI Chatbot)
    * `docs/detail-design/dd-uc2-pc-builder.md` (PC Builder & Kiểm tra tương thích real-time)
    * `docs/detail-design/uc2-pc-builder/dd-uc2-saved-builds.md` (UC3 PC Profile đã gộp vào PC Builder dưới dạng bản lưu cấu hình; phần AI phân tích nghẽn & gợi ý nâng cấp để làm sau)
    * `docs/detail-design/dd-uc4-cart-checkout.md` (Giỏ hàng & Thanh toán ACID)
    * `docs/detail-design/dd-uc5-product-catalog.md` (Quản lý sản phẩm & JSON Specs)
    * `docs/detail-design/dd-uc7-order-user-admin.md` (Quản lý đơn hàng & người dùng)
    * `docs/detail-design/dd-uc8-dashboard-analytics.md` (Thống kê & KPI)
* **Quy tắc Ngưỡng kích thước & Phân tách (Hub-and-Spoke DD):**
  * **DD Đơn (Single-file DD):** Áp dụng khi toàn bộ phân hệ gọn trong **$\le$ 400 dòng** (hoặc $\le$ ~20 KB) và có dưới 3 chức năng độc lập (VD: `dd-uc1-ai-chat.md`).
  * **Master DD + Sub-DD (Bắt buộc tách):** Áp dụng khi tài liệu vượt quá **400 dòng** (hoặc **$\ge$ 3 chức năng / Work Package `7.x.y` độc lập**):
    * **Master DD (`docs/detail-design/dd-ucX-<module>.md`):** Mục tiêu **150–250 dòng**. Giữ nguyên tên file để không vỡ liên kết từ `sdd.md`. Chỉ chứa tổng quan kiến trúc, **Shared Contracts** dùng chung và **Bảng Điều phối Chức năng** trỏ (`refer`) sang các Sub-DD.
    * **Sub-DD theo chức năng (`docs/detail-design/ucX-<module>/dd-ucX-<chuc-nang>.md`):** Mục tiêu **150–350 dòng/file**. Mỗi Sub-DD đặc tả trọn vẹn **1 chức năng / 1 Work Package (`7.x.y`)** (VD: `uc5-product-catalog/dd-uc5-category-tree.md`, `dd-uc5-dynamic-specs.md`, `dd-uc5-vector-sync.md`, `dd-uc5-media-assets.md`).
    * **Khi mở rộng tính năng cho UC đã có:** Tạo thêm 1 Sub-DD mới và bổ sung 1 dòng tham chiếu ở Master DD; **không nhồi nối đuôi vào file DD lớn**.

---

## 2. Cấu trúc Chuẩn của một Bản Thiết kế Chi tiết (DD Template)

### 2.1. Đối với DD Đơn (Single-file DD $\le$ 400 dòng)

Mỗi tài liệu DD đơn trong `docs/detail-design/` phải bao gồm tối thiểu các mục sau:

1. **Header / Metadata:**
   * Mã tài liệu (VD: `DD-UC1-AI-CHAT`)
   * Package Backend (`com.smartpc.modules.<domain>`) & Thư mục Frontend tương ứng
   * Use-Case liên quan (`UCx`) & Mã phân rã WBS (`7.x`)
   * `DD Check:` kết quả Cổng 1, ngày kiểm tra và các nguồn đã đối chiếu (Mục 3.3)
2. **Tổng quan Phân hệ & Mục tiêu Kỹ thuật (Module Overview & Objectives):**
   * Phạm vi nghiệp vụ, mục tiêu độ trễ/hiệu năng, nguyên tắc thiết kế (SOLID, Zero-Code, ACID...)
   * Cấu trúc Package / File Layout chi tiết
3. **Thiết kế Sơ đồ Lớp (Class Diagram - Mermaid):**
   * Đầy đủ Controller, Service, Validator, Strategy, Repository, Entity, DTO
   * Quan hệ kế thừa, implement interface, dependency injection
4. **Thiết kế Sơ đồ Tuần tự (Sequence Diagram - Mermaid):**
   * Luồng dữ liệu qua từng tầng (Client $\rightarrow$ Controller $\rightarrow$ Service $\rightarrow$ DB/Cache/AI)
   * Các nhánh xử lý thành công, ngoại lệ (Validation error, Not found, Conflict...)
5. **Thiết kế Chi tiết Logic / Thuật toán Nội bộ (Component Internal Design):**
   * Bảng quy tắc kiểm tra (Validation Rules & Error Codes)
   * Thuật toán, Strategy Pattern, Cache Invalidation, Concurrency / Thread-safety
   * Chính sách Null-safety & Fallback
6. **Đặc tả REST API (REST API Specification):**
   * Bảng tổng hợp Endpoint, HTTP Method, Role phân quyền
   * Mẫu Request Body JSON & Response Body JSON (kèm mã HTTP status)
7. **Thiết kế Cơ sở Dữ liệu & Indexing (Database Design & DDL):**
   * DDL script tạo bảng / cập nhật cột
   * Chỉ mục (Index, Unique Constraint, Foreign Key) tối ưu hóa truy vấn
8. **Kịch bản Kiểm thử (Test Cases & Scenarios):**
   * Danh sách Test Case Unit Test & Integration Test (Mã test, input, expected output)

### 2.2. Đối với Mô hình Master DD + Sub-DD (Phân hệ lớn > 400 dòng)

1. **Cấu trúc Master DD (`dd-ucX-<module>.md`, 150–250 dòng):**
   * **Header / Metadata & Phạm vi Phân hệ** (gồm dòng `DD Check:`)
   * **Kiến trúc Tổng thể & Package Layout:** Sơ đồ thành phần/lớp mức module và luồng giao tiếp giữa các chức năng con.
   * **Shared Contracts (Hợp đồng Dùng chung):** Bảng DB cốt lõi, `ErrorCode` dùng chung, Base Entity/DTO/Interface, chính sách Auth/Cache chung.
   * **Bảng Điều phối Chức năng (Feature Index & Refer Table):**

     | WBS | Chức năng | Sub-DD | Owned Files (Phạm vi code) | Depends on | Test Targets |
     |---|---|---|---|---|---|
     | `7.x.1` | Tên chức năng 1 | [dd-ucX-func1.md](ucX-module/dd-ucX-func1.md) | `FooService.java`, `FooPage.tsx` | — | `FooServiceTest` (`TC-...`) |

2. **Cấu trúc Sub-DD (`ucX-<module>/dd-ucX-<chuc-nang>.md`, 150–350 dòng):**
   * **Agent Context Card (bắt buộc ở đầu file, ~8–10 dòng):**
     * `Parent DD:` link về Master DD (kèm lưu ý chỉ đọc mục Shared Contracts khi cần)
     * `WBS:` `7.x.y`
     * `Owned Files:` danh sách file/class được phép tạo hoặc sửa
     * `Shared / Read-only Dependencies:` các thành phần dùng chung chỉ đọc (nếu cần sửa file chung phải qua Coordinator)
     * `Test Target:` class test và mã `TC-...` cần pass
     * `DD Check:` kết quả Cổng 1 của Sub-DD này (Mục 3.3)
   * **Nội dung đặc tả riêng của chức năng:** (1) Mục tiêu & Phạm vi, (2) Class/Sequence Diagram cục bộ, (3) Logic/Thuật toán/Validation nội bộ, (4) REST API Spec của chức năng, (5) Delta DDL/Index (nếu có), (6) Test Cases riêng của chức năng.

---

## 3. Quy trình Làm việc Bắt buộc của AI Agent (Standard Workflow)

Khi nhận được bất kỳ yêu cầu lập trình hay phát triển tính năng nào từ User:

> **Chạy trọn quy trình trong một phiên:** dùng skill `feature-flow` (Claude Code: gõ `/feature-flow <yêu cầu>`). Skill đi hết các bước dưới đây, chỉ dừng chờ User ở Bước 5, và tự làm tiếp từ chỗ dở nếu phiên trước bị ngắt.

```mermaid
flowchart TD
    Req(["1. Nhận yêu cầu & phân tích"]) --> HasDD{"Đã có DD trong<br/>docs/detail-design/ và<br/>còn khớp yêu cầu?"}

    HasDD -- "Chưa có / Cần sửa" --> WriteDD["2. Soạn / cập nhật DD<br/>(DD Đơn hoặc Master DD + Sub-DD)"]
    WriteDD --> Plan["3. Lập Wave Plan (nếu là Master DD + Sub-DD)<br/>& cập nhật liên kết trong sdd.md"]
    Plan --> G1{"4. CỔNG 1<br/>Kiểm tra & đối chiếu chéo DD"}
    HasDD -- "Đã có" --> G1

    G1 -- "Còn BLOCKER" --> WriteDD
    G1 -- "PASS" --> Confirm{"5. User xác nhận"}
    Confirm -- "Cần sửa" --> WriteDD
    Confirm -- "Đồng ý" --> Impl["6. Code theo từng Wave / Sub-DD<br/>Bám sát DD & Write Lock"]

    Impl --> G2{"7. CỔNG 2<br/>Kiểm tra code & verify"}
    G2 -- "Lỗi code" --> Impl
    G2 -- "DD sai / thiếu" --> WriteDD
    G2 -- "PASS" --> G3{"8. CỔNG 3<br/>Tích hợp với phần khác"}

    G3 -- "Lỗi code" --> Impl
    G3 -- "Lệch hợp đồng" --> WriteDD
    G3 -- "PASS, còn Wave" --> Impl
    G3 -- "PASS, hết Wave" --> Done(["9. Hoàn thành & báo cáo"])
```

1. **Bước 1 — Phân tích:** Đọc kỹ `sdd.md` và DD của các phần liên quan để nắm rõ bối cảnh và ràng buộc kiến trúc.
2. **Bước 2 — Lập Thiết kế Chi tiết:** Tạo mới hoặc cập nhật tài liệu DD trong `docs/detail-design/`. Nếu phân hệ lớn (> 400 dòng hoặc $\ge$ 3 chức năng), tạo **Master DD** kèm các **Sub-DD** theo từng chức năng (Mục 2.2) thay vì dồn vào một file quá dài.
3. **Bước 3 — Lập Wave Plan & Cập nhật Tham chiếu:** Với phân hệ chia Master DD + Sub-DD, lập `plan-ucX-*.md` gọn nhẹ theo Mục 3.1 để sắp xếp Wave và khóa quyền ghi file dùng chung; không cần plan nếu chỉ làm **DD Đơn ($\le$ 400 dòng)** hoặc sửa cục bộ trong 1 Sub-DD. Bổ sung liên kết DD và Wave Plan (nếu có) vào mục `4` và mục `6` của [sdd.md](sdd.md).
4. **Bước 4 — Cổng 1, Kiểm tra & đối chiếu chéo DD:** Tự kiểm DD, rồi đối chiếu với `sdd.md`, DD của các UC liên quan, Wave Plan và **code đang có** (Mục 3.3). DD có sẵn từ trước cũng phải qua cổng này nếu chưa có dòng `DD Check: PASS`, hoặc nếu DD / code liên quan đã thay đổi sau lần kiểm tra đó.
5. **Bước 5 — User xác nhận:** Trình bày tóm tắt DD, kết quả Cổng 1 và các câu hỏi cần User chốt. **Không code trước khi User đồng ý.** Nếu User đã đồng ý với DD này từ trước và Cổng 1 không làm đổi nội dung thì sang thẳng Bước 6.
6. **Bước 6 — Triển khai theo Wave:** Chỉ viết code Java / React / SQL khi đã xong Bước 5. Tuân thủ đúng tên Class, Method, DTO, Endpoint, Error Code trong DD và viết đủ Test Case (`TC-*`).
7. **Bước 7 — Cổng 2, Kiểm tra code & verify:** Chạy test và build, so code với DD, review diff bằng skill (`/code-review`, thêm `/security-review` khi chạm tiền hoặc đăng nhập / phân quyền), sửa lỗi rồi chạy lại.
8. **Bước 8 — Cổng 3, Tích hợp với phần khác:** Kiểm tra hợp đồng ở từng điểm nối (Frontend ↔ Backend, giữa các UC, file dùng chung), chạy toàn bộ test và build, chạy luồng thật trên ứng dụng.
9. **Bước 9 — Hoàn thành:** Cập nhật trạng thái Wave Plan (nếu có) và báo cáo kết quả từng cổng, nêu rõ phần nào chưa kiểm tra được và lý do.

### 3.1. Lập Kế hoạch Điều phối Wave cho Phân hệ Master DD + Sub-DD (Wave & Coordination Plan)

> [!IMPORTANT]
> **CHỈ ÁP DỤNG CHO PHÂN HỆ MASTER DD + SUB-DD (TRÁNH LẶP LẠI DD):**
> Khi triển khai toàn bộ một Use-Case / phân hệ đã tách **Master DD + Sub-DD** (`>= 3` Sub-DD), AI Agent **BẮT BUỘC** lập **Wave & Coordination Plan** sau khi DD hoàn thiện và **trước khi viết code**.
> * **BỎ QUA (Không cần tạo file plan)** đối với **DD Đơn ($\le$ 400 dòng)**, hotfix hoặc chỉnh sửa cục bộ chỉ chạm **1 Sub-DD**.

* **Vị trí lưu trữ:** `docs/implementation-plan/plan-<ma-usecase-hoac-ten-module>.md` (cùng hậu tố với Master DD, VD: `dd-uc2-pc-builder.md` $\rightarrow$ `plan-uc2-pc-builder.md`).
* **Nguyên tắc Cốt lõi (Zero Duplication):** Master DD (`§3`) và `Agent Context Card` của từng Sub-DD đã khai báo đầy đủ `WBS`, `Owned Files`, `Depends on` và `Test Target`. Do đó **KHÔNG lặp lại** danh sách file chi tiết, tham chiếu mục DD hay bẻ nhỏ từng Work Package thành micro-task `7.x.y.z` theo tầng ngang (`DB -> ENTITY/REPO -> SERVICE -> API -> FE -> TEST`). Mỗi Sub-DD đã là một **vertical slice** hoàn chỉnh; file Plan chỉ giữ đúng phần điều phối thực thi (~40–80 dòng).

#### a) Quy tắc Tổ chức Wave & Khóa Ghi (Wave & Lock Rules)

1. **Chia thành các Wave thực thi (`Wave 0` $\rightarrow$ `Wave 1..N` $\rightarrow$ `Final Wave`):**
   * **`Wave 0` (Coordinator — Shared Contracts & Skeleton):** Thực hiện trước các phần dùng chung toàn cục hoặc làm khung cho nhiều Sub-DD (`ErrorCode.java`, đặt số Flyway `V<n>__*.sql`, shared DTOs, Controller skeleton).
   * **`Wave 1..N` (Sub-DD Execution):** Gom các Work Package / Sub-DD (`7.x.y`) vào từng Wave dựa trên `Depends on` và mức độ trùng file ghi. Các Sub-DD **chỉ được chạy song song trong cùng Wave** khi không ghi đè lên cùng một file.
   * **`Final Wave` (Integration & Release Gate):** Ghép nối toàn cục (`App.tsx`, routes, cross-module smoke flow) và chạy Cổng 3 trên toàn hệ thống (Mục 3.3).
2. **Khóa Quyền ghi File Dùng chung (Shared-File Write Locks):** Mọi file dùng chung toàn cục (`ErrorCode.java`, `App.tsx`, `types/index.ts`, Flyway `V<n>__*.sql`) hoặc **file nội bộ xuất hiện ở $\ge 2$ Sub-DD** (VD: `PCBuilderController.java`, `PCBuilderCandidateService.java`) phải được gán rõ **duy nhất 1 Wave / 1 Sub-DD (hoặc Coordinator)** giữ quyền ghi tại một thời điểm (tuần tự hóa qua các Wave khác nhau).
3. **Gán Chế độ Thực thi:** Mỗi dòng chỉ định rõ `Coordinator` hay `Scoped Subagent` (theo tiêu chí Mục `3.2`).
4. **Đồng bộ DD-First:** Nếu khi lập Wave phát hiện thiếu file, thiếu `ErrorCode` hoặc sai thứ tự phụ thuộc $\rightarrow$ cập nhật **Master DD / Sub-DD** trước rồi mới cập nhật Wave Plan.

#### b) Cấu trúc Chuẩn của File Wave Plan (~40–80 dòng)

1. **Header:** Mã plan (VD: `PLAN-UC2-PC-BUILDER`), link **Master DD** tương ứng, UC & mã WBS `7.x`, trạng thái tổng.
2. **Sơ đồ Wave (Mermaid `flowchart LR`):** Vẽ luồng phụ thuộc giữa `Wave 0`, các node `7.x.y` (Sub-DD) và `Final Wave` (không vẽ chi tiết từng class hay từng tầng).
3. **Bảng Điều phối Wave & Trạng thái (1 dòng cho `Wave 0`, 1 dòng/Sub-DD, 1 dòng cho `Final Wave`):**

   | Wave | Hạng mục (`WBS` / Scope) | Chế độ | Shared-File Write Lock | Depends on | Cổng kiểm chứng (Verify Gate) | Trạng thái |
   |---|---|---|---|---|---|---|
   | `Wave 0` | Shared Contracts (`ErrorCode`, `Controller` skeleton) | `Coordinator` | `ErrorCode.java`, `PCBuilderController.java` | — | `mvn test-compile` pass | `TODO` |
   | `Wave 1` | `7.5.2` Evaluation & Telemetry (`dd-uc2-compatibility-eval.md`) | `Scoped Subagent` | `PCBuilderEvaluationService.java` | `Wave 0`, `UC6` | `PCBuilderEvaluationServiceTest` (`TC-UC2-05..10`) | `TODO` |

   * Trạng thái dùng: `TODO` / `IN_PROGRESS` / `DONE` / `BLOCKED` (ghi rõ lý do). Chỉ ghi `DONE` khi đã PASS Cổng 2 và Cổng 3 của Wave đó.
4. **Rủi ro & Câu hỏi mở:** Các điểm giao tiếp liên UC (VD: ranh giới với UC chưa hoàn thiện) hoặc quyết định cần User chốt.

#### c) Quy trình Thực thi theo Wave Plan

1. Cho Master DD, các Sub-DD và Wave Plan qua Cổng 1 (Bước 4), rồi trình bày tóm tắt cho User xác nhận trước khi code (Bước 5).
2. Thực hiện lần lượt từng Wave (các Sub-DD độc lập trong cùng Wave có thể giao song song cho Scoped Subagent theo Mục `3.2`); xong mỗi Sub-DD thì chạy Cổng 2 (gồm Verify Gate của dòng đó), xong cả Wave thì Coordinator chạy Cổng 3 với các phần đã có, rồi cập nhật cột `Trạng thái` trong file plan.
3. Nếu phát hiện sai lệch khi code $\rightarrow$ dừng, cập nhật Sub-DD / Master DD + Wave Plan, chạy lại Cổng 1 cho phần đã sửa rồi mới tiếp tục (giữ nguyên nguyên tắc DD-FIRST).
4. Kết thúc UC: mọi Wave `DONE`, toàn bộ `TC-*` và build gate pass, cập nhật liên kết plan cạnh link Master DD trong [sdd.md](sdd.md).

### 3.2. Điều phối Scoped Subagent theo Sub-DD (Context Isolation & Subagent Execution)

Khi phân hệ đã chia thành **Master DD + Sub-DD**, áp dụng mô hình **Coordinator $\leftrightarrow$ Scoped Subagent** để giữ context gọn, đọc đúng tài liệu cần thiết và tránh nhiễu giữa các chức năng:

1. **Phân vai Agent:**
   * **Agent chính (Coordinator / Architect):** Chỉ đọc `sdd.md`, **Master DD** và **Wave Plan** (`plan-ucX-*.md`) để nắm kiến trúc, quản lý `Shared Contracts`, xử lý `Wave 0` / `Final Wave`, điều phối Subagent và rà soát tích hợp; không cần nạp chi tiết toàn bộ các Sub-DD vào context chính.
   * **Agent nhỏ (Scoped Subagent):** Thực thi trong ngữ cảnh sạch cho **1 chức năng / 1 Work Package (`7.x.y`)**. Chỉ đọc:
     1. **Sub-DD được giao** (đọc `Agent Context Card` đầu file để xác định phạm vi),
     2. Mục **Shared Contracts** trong Master DD (khi cần dùng chung `ErrorCode`, Entity, Auth...),
     3. Các file nằm trong `Owned Files` (theo `Shared-File Write Lock` của Wave) và file test tương ứng.
   * **Agent kiểm tra (Reviewer):** Bắt buộc ở Cổng 1 đối với mức **Lớn / Rủi ro** (Mục 3.3). Chạy trong ngữ cảnh sạch, được đọc mọi DD và code cần đối chiếu, **chỉ báo cáo, không sửa file**; Coordinator là người sửa. Agent viết DD không tự làm vai này.
2. **Khi nào NÊN / KHÔNG NÊN gọi Subagent:**
   * **KHÔNG cần spawn Subagent** cho task nhỏ hoặc sửa lỗi cục bộ 1–2 file thuộc một chức năng khi Agent chính đã chạy trên model vừa/nhẹ — xử lý trực tiếp để tránh độ trễ khởi tạo. **Ngoại lệ:** nếu Agent chính đang chạy model nặng (flagship) và công việc đủ đơn giản, được phép giao cho Subagent chạy model rẻ hơn (xem mục 4) để tiết kiệm chi phí/quota.
   * **NÊN spawn Subagent** khi: (a) triển khai trọn vẹn một Work Package đa tầng (`DB -> Service -> API -> FE -> Test`), (b) có $\ge$ 2 Sub-DD độc lập trong cùng Wave có thể triển khai song song mà không đụng Write Lock, (c) context agent chính đã dày và cần tách luồng triển khai / kiểm thử (Implementer / Verifier) độc lập, hoặc (d) Agent chính đang chạy model nặng nhưng công việc dễ/thẳng theo DD đã duyệt nên dùng Subagent model rẻ hơn sẽ hợp lý hơn.
3. **Ranh giới Bắt buộc khi Giao việc cho Subagent:**
   * **Truyền đủ hợp đồng:** Prompt giao việc phải nêu rõ đường dẫn Sub-DD, mục `Shared Contracts` liên quan trong Master DD, danh sách `Owned Files` (kèm giới hạn `Shared-File Write Lock` từ Wave Plan) và Verify Gate (lệnh build/test cần pass).
   * **File Ownership (Chống xung đột ghi):** Các file dùng chung toàn cục (`ErrorCode.java`, `App.tsx`, `types/index.ts`, đánh số Flyway `V<n>__*.sql`) do Coordinator kiểm soát trong `Wave 0` / `Final Wave`, và file dùng chung nội bộ giữa $\ge 2$ Sub-DD phải tuân thủ `Shared-File Write Lock` trong Wave Plan; subagent khác chỉ đề xuất bổ sung chứ không sửa trực tiếp ngoài quyền ghi được cấp trong Wave đó.
   * **Kỷ luật DD-First:** Nếu subagent phát hiện thiết kế trong Sub-DD mâu thuẫn với thực tế codebase, **tuyệt đối không tự ý code sai lệch DD** — dừng và báo Coordinator để cập nhật Sub-DD/Master DD trước khi tiếp tục.
4. **Chọn Model cho Subagent (Hạ bậc Model cho Việc Dễ):**
   * **Khi nào hạ bậc model:** Khi Agent chính đang chạy model nặng (flagship) và công việc dễ, rõ ràng, ít rủi ro (mức **Nhỏ**, sửa lỗi cục bộ, cập nhật UI/copy, viết test hoặc triển khai Sub-DD thẳng theo DD đã duyệt mà dùng model hiện tại là quá dư thừa), được phép gọi Subagent với model rẻ hơn:
     * **Claude:** `Opus` $\rightarrow$ `Sonnet`
     * **Gemini (Antigravity):** `Neon` / `Carbon` $\rightarrow$ `Helium` (chọn mức thinking phù hợp như `Gemini Helium (Medium)` hoặc `Gemini Helium (High)`)
   * **Khi nào giữ nguyên model hiện tại (`inherit` / flagship):** Các việc **Lớn / Rủi ro** hoặc cần suy luận sâu — thiết kế kiến trúc / viết DD phức tạp, logic chạm tiền / tồn kho / thanh toán ACID / đăng nhập & phân quyền, migration đổi dữ liệu có sẵn, và **Reviewer độc lập** ở Cổng 1 mức **Lớn / Rủi ro**.
   * **Leo thang lại khi gặp khó:** Nếu Subagent chạy model rẻ hơn bị kẹt hoặc sửa lặp lại không qua verify, không tiếp tục cố ép trên model rẻ — quay lại model hiện tại để xử lý.

### 3.3. Ba Cổng Kiểm tra (Quality Gates)

> [!IMPORTANT]
> Chưa PASS cổng trước thì **không** sang bước sau. Checklist đầy đủ, lệnh chạy và bảng skill nằm ở `.agents/rules/quality-gates.md`, **phải đọc file này trước khi chạy mỗi cổng**.

| Cổng | Thời điểm | Kiểm tra gì | PASS khi |
|---|---|---|---|
| **Cổng 1 — DD** | Trước khi User xác nhận và trước khi code | DD đủ yêu cầu và nhất quán; khớp `sdd.md`, DD của UC liên quan, Wave Plan và code đang có | Không còn `BLOCKER`, đã ghi dòng `DD Check: PASS` |
| **Cổng 2 — Code** | Sau mỗi Sub-DD hoặc DD đơn | Test, build, code khớp DD, review diff bằng `/code-review` (thêm `/security-review` khi chạm tiền hoặc đăng nhập / phân quyền) | Test và build qua, không còn lỗi đã xác nhận mà chưa sửa |
| **Cổng 3 — Tích hợp** | Cuối mỗi Wave và ở `Final Wave` | Hợp đồng giữa các phần, toàn bộ test, luồng thật trên ứng dụng | Mọi điểm nối khớp, toàn bộ test và build qua, luồng thật chạy đúng |

* **Kiểm tra theo mức:** thay đổi **Nhỏ** kiểm tra nhẹ; **Thường** (DD đơn hoặc 1 Sub-DD) chạy đủ; **Lớn / Rủi ro** (Master DD + Sub-DD, hoặc chạm tới tiền, tồn kho, đăng nhập / phân quyền, migration đổi dữ liệu có sẵn) phải có thêm Reviewer độc lập ở Cổng 1.
* **Báo cáo trung thực:** test bị `Skipped` hoặc bước chưa chạy được thì ghi là **chưa kiểm tra**, không ghi là PASS.
* Công cụ không có các skill trên (VD: Gemini) thì làm theo checklist thay thế trong `.agents/rules/quality-gates.md`.

---

## 4. Quy chuẩn Thiết kế Giao diện Header Toàn Cục (Frontend Header Design Rule)

> [!IMPORTANT]
> Mọi AI Agent khi phát triển, chỉnh sửa hoặc thêm route/trang mới trên Frontend (`frontend/src/App.tsx` hoặc các layout liên quan) **BẮT BUỘC PHẢI GIỮ NGUYÊN VÀ TUÂN THỦ** thiết kế **Bright Global Header 3 tầng** dưới đây:

1. **Tổng thể Header (`<header>`):**
   * Sticky top (`sticky top-0 z-50 bg-white text-slate-800 shadow-sm border-b border-slate-200`), sử dụng tông màu **Sáng (Bright White `#FFFFFF` & Light Slate `#F8F9FA`)**.
2. **Tầng 1 — Thanh Công cụ Chính (`bg-white border-b border-slate-100`, chiều cao `h-16`):**
   * **Logo MTPC (Trái):** Icon `Cpu` trong hộp bo góc xanh (`bg-smart-blue p-2 rounded-xl text-white`) + chữ `MT` (`text-smart-navy font-black`) và `PC` (`text-smart-blue font-black`), favicon `/favicon.svg`.
   * **Thanh Tìm kiếm Toàn cục (Giữa):** Form bo tròn (`rounded-full bg-slate-50 border border-slate-200`), công tắc 2 chế độ `AI | Thường` ở đầu ô (component `SearchModeToggle`, hiện từ `md`; `AI` mở `/ai-search?q=`, `Thường` mở `/products?search=`), icon `Search`, input placeholder `"Tìm kiếm linh kiện, VGA, CPU, PC Gaming..."` đồng bộ với query param `?search=`, và nút submit `Tìm kiếm` (`bg-smart-blue text-white rounded-full`).
   * **Cụm Tiện ích & Chuyển đổi Chế độ (Phải):**
     * **Tổng đài tư vấn:** Icon `Phone` (`bg-blue-50 text-smart-blue`) + `"Tổng đài tư vấn"` / `"1900 8899"`.
     * **Bộ chọn ngôn ngữ:** Pill `VN` kèm icon `ChevronDown`.
     * **Chuyển đổi `Store` / `Admin`:** Hộp pill (`bg-slate-100 p-1 rounded-xl border border-slate-200`), nút `Store` (`/products`, active `bg-smart-blue text-white`), nút `Admin` (`/admin/products`, kèm icon `ShieldAlert`, active `bg-amber-500 text-white`).
     * **Giỏ hàng & Đăng nhập:** Icon `ShoppingCart` kèm badge số lượng đỏ (`bg-smart-red`) và nút `Đăng nhập` kèm icon `User` (`bg-blue-50 text-smart-blue border border-blue-200/80`).
3. **Tầng 2 — Thanh Điều hướng Nghiệp vụ (`bg-white border-b border-slate-200/70`, chiều cao `h-11`):**
   * **Menu điều hướng bên trái (`font-semibold text-slate-700`):** Hiển thị đúng 4 mục theo thứ tự (`PC Profile` đã gộp vào `PC Builder`, **không** thêm lại):
     1. `Sản phẩm` (`/products`)
     2. `Danh mục linh kiện` (`/products?category=CPU`)
     3. `PC Builder` (`/#builder`, kèm icon `Wrench` màu `text-smart-blue` — **TUYỆT ĐỐI chỉ hiển thị nhãn `PC Builder`, KHÔNG ghi `PC Builder (AI)` và KHÔNG gắn badge/icon `PRO` bên cạnh**)
     4. `Hỗ trợ kỹ thuật` (`/#support`, kèm icon `Headphones` màu `text-slate-500`)
   * **Huy hiệu cam kết bên phải:** `Chính hãng 100%` (icon `CheckCircle2` màu `text-emerald-600`) | `Giao nhanh 2h` (icon `Zap` màu `text-amber-500`, chữ `text-smart-blue`).
4. **Tầng 3 — Thanh Ngữ cảnh theo Route (Storefront vs Admin):**
   * **Trên các route Storefront:** Thanh danh mục phổ biến (`bg-slate-50/90 px-4 py-2`) hiển thị nhãn `Phổ biến:` kèm danh sách 8 danh mục chuẩn (`CPU`, `GPU`, `MOTHERBOARD`, `RAM`, `SSD_M2`, `PSU`, `CASE`, `CPU_COOLER`) dẫn tới `/products?category=<code>`, bên phải là `Bảo hành 36T 1 đổi 1 tận nơi` (đã bỏ badge `AI Compatibility Engine`, không thêm lại).
   * **Tách riêng giao diện tài khoản `ADMIN` (Portal Quản Trị):** Bright Global Header 3 tầng trên áp dụng cho **Storefront (Khách vãng lai & `USER`)**. Khi đăng nhập tài khoản **`ADMIN`**, **chỉ hiển thị Header Portal Quản Trị** gồm Tầng trên (Logo `MTPC` dẫn `/admin/dashboard` + nhãn `Portal Quản Trị`, nút tài khoản Admin với dropdown chỉ gồm thông tin Admin & `Đăng xuất`) và thanh điều hướng 6 mục (`Dashboard & Thống kê` `/admin/dashboard`, `Linh kiện & Vector Specs` `/admin/products`, `Cây danh mục` `/admin/categories`, `Tập Luật Tương Thích` `/admin/rules`, `Quản lý đơn hàng` `/admin/orders`, `Quản lý tài khoản` `/admin/users`); **ẩn** toàn bộ thành phần Storefront (tìm kiếm, hotline, ngôn ngữ, giỏ hàng, thanh điều hướng Tầng 2, Footer Storefront, AI Chat Widget) — **tuyệt đối không gắn mã nội bộ (`UCx`, `WBS ...`) lên nhãn/mô tả hiển thị trên web**.

---

## 5. Quy chuẩn Phát triển Cục bộ & Triển khai Docker (Local Dev First & Docker Release Rule)

> [!IMPORTANT]
> **ƯU TIÊN LOCAL DEV TRONG QUÁ TRÌNH PHÁT TRIỂN (LOCAL DEV FIRST):**
> Trong giai đoạn phát triển, dự án ưu tiên chạy trực tiếp ở máy trạm (Localhost) để tận dụng Hot Module Replacement (HMR) phản hồi tức thì, **chỉ đóng gói và chạy Docker khi hoàn thiện tính năng hoặc release**.
> 
> 1. **Đối với Frontend (`frontend/`):**
>    * Chạy trực tiếp qua Vite dev server: `npm --prefix frontend run dev` hoặc lệnh wrapper `dev.cmd ui` trên cổng `3000`.
>    * Nhờ cơ chế Vite HMR, mọi thay đổi trong file React/TypeScript/CSS sẽ cập nhật ngay lập tức trên trình duyệt mà không cần build lại hay khởi động lại server.
>    * **Tuyệt đối không ép buộc build bundle hay copy file vào Docker container Nginx sau mỗi lần sửa nhỏ**, tránh gây độ trễ không cần thiết cho quá trình dev.
>    * Lưu ý: Đảm bảo container `smartpc-frontend` đã dừng (`docker stop smartpc-frontend`) để giải phóng cổng `3000` cho Vite dev server.
> 2. **Đối với Backend & Hạ tầng Dữ liệu:**
>    * Mô hình phát triển khuyên dùng (Hybrid Local Dev): Backend API (port 8080), MySQL (port 3307) và Redis (port 6379) chạy nền qua Docker (`docker compose up -d backend mysql redis`), trong khi Frontend chạy `npm run dev` ở máy host và tự động proxy `/api` sang `http://localhost:8080`.
>    * Nếu chạy thuần Localhost không dùng Docker: Có thể chạy Spring Boot backend qua Maven/Java nếu máy đã cài JDK 21+, hoặc Frontend có thể chạy độc lập với cơ chế Mock Data Fallback tích hợp sẵn.
> 3. **Đóng gói & Kiểm thử Docker (Release / Complete Phase):**
>    * Chỉ khi hoàn thiện tính năng hoặc chuẩn bị bàn giao/triển khai production, mới tiến hành kiểm tra đóng gói Docker toàn diện:
>      ```bash
>      npm --prefix frontend run build
>      docker compose build
>      docker compose up -d
>      ```

---

## 6. Quy chuẩn Bộ Sắp xếp (Product Sort Rule)

Mọi bộ `sort` (UI & API: Catalog, PC Builder...) chỉ gồm **4 lựa chọn đúng thứ tự**:
1. `newest` — Mới nhất (mặc định)
2. `oldest` — Cũ nhất
3. `price_asc` — Giá tăng dần
4. `price_desc` — Giá giảm dần

Cấm thêm tiêu chí khác (`benchmark_desc`, `popular_desc`, `AI Phù hợp nhất`...). Xem `.agents/rules/product-sort-standard.md`.

---

## 7. Quy chuẩn Báo lỗi Ô nhập liệu (Form Validation Rule)

Mọi ô nhập có ràng buộc (Storefront & Admin) phải báo lỗi **ngay khi người dùng vừa nhập xong ô đó**, không chờ tới lúc bấm Nộp / Lưu / Gửi:
1. Ô gõ chữ kiểm tra khi rời ô (`onBlur`); `select` / radio kiểm tra khi vừa chọn; ô dán mã kiểm tra khi vừa dán. Không báo lỗi lúc đang gõ lần đầu; lỗi đã hiện thì mất ngay khi sửa đúng.
2. Lỗi hiện viền đỏ và lý do cụ thể **ngay dưới ô sai** (`aria-invalid`, `role="alert"`), form dùng `noValidate`.
3. Bấm nộp khi còn lỗi: hiện hết lỗi, focus ô sai đầu tiên, không gọi API.
4. Dùng chung hook `useFieldErrors` và component `FieldError`; quy tắc và câu báo lỗi khớp Request DTO / Validator ở Backend.

Không áp dụng cho ô tìm kiếm, bộ lọc, chat và điều kiện chỉ server mới biết. Xem `.agents/rules/frontend-form-validation.md`.

---

## 8. Quy chuẩn Nội dung Hiển thị trên Web (UI Copy Rule)

Giao diện **không hiển thị đoạn miêu tả tính năng của UC / trang / modal** hay cách hệ thống hoạt động:
1. Cấm câu giới thiệu tính năng dưới tiêu đề, huy hiệu khoe cơ chế nội bộ, mã nội bộ (`UCx`, `WBS`) và thuật ngữ kỹ thuật (Rule Engine, JSON Specs, Cache, JWT, `is_active`...).
2. Chỉ giữ tiêu đề, nhãn, số liệu, trạng thái, thông tin mua hàng, nhãn chế độ thử nghiệm và câu người dùng cần để thao tác đúng.
3. Bỏ chữ thì bỏ luôn khung và icon chỉ phục vụ cho chữ đó.

Ngoại lệ duy nhất: các nhãn Header chỉ định ở Mục 4. Xem `.agents/rules/frontend-ui-copy.md`.

---

## 9. Quy chuẩn Mẫu Email HTML (Email Template Rule)

Mọi email gửi tới người dùng / khách hàng (tài khoản, bảo mật, OTP, đơn hàng...) **bắt buộc gửi bằng HTML UTF-8 (`MimeMessage`)**, **cấm** dùng `SimpleMailMessage` hay văn bản thuần:
1. Tái sử dụng `com.smartpc.common.mail.SmartPcEmailTemplate`: nền `#f8fafc`, thẻ `#ffffff` bo `16px` (`520px` mặc định, `640px` cho bảng đơn hàng), header Navy `#1a2332` (`MTPC` + nhãn ngữ cảnh), callout theo ngữ nghĩa (`INFO`/`SUCCESS`/`WARNING`/`DANGER`), chân trang có chữ ký `Đội ngũ MTPC` và hotline `1900 8899`.
2. Người gửi lấy từ `smartpc.mail.from`, kiểm tra `!mailEnabled || mailSender == null` trước khi gửi; tiêu đề có tiền tố `[MTPC] ` và không chứa OTP/thông tin nhạy cảm.
3. Escape HTML (`SmartPcEmailTemplate.escape` / `escapeMultiline`) cho 100% dữ liệu động; không đưa ghi chú nội bộ (`admin_note`) hay chi tiết kỹ thuật vào email.

Xem `.agents/rules/email-template-standard.md` và `docs/detail-design/dd-email-html-template-standard.md`.

---

## 10. Quy chuẩn In ấn & Xuất PDF (PDF Print & Export Rule)

Mọi tính năng in ấn / xuất hóa đơn / báo giá / phiếu trong MTPC (Xác nhận đơn hàng, PC Builder và mọi chức năng in mới) **bắt buộc** dùng luồng **Xem trước A4 → Tải xuống PDF ngay**:
1. Bấm nút in ở trang nghiệp vụ mở `PrintPreviewModal` (trong trang); bấm nút hành động chính trong modal (`"Tải xuống PDF"`) **sinh và tải ngay file `.pdf`** — **cấm** gọi `window.print()` từ nút hành động.
2. Dùng chung toolkit Frontend vector PDF (`frontend/src/utils/pdf/smartPcPdf.ts`, `jsPDF` + `jspdf-autotable` + font Unicode tiếng Việt `Roboto` Regular/Bold nhúng sẵn offline, lazy-load qua dynamic `import()`). Áp dụng đồng nhất cho chứng từ từ Backend, client state và chế độ mock/offline.
3. Khổ A4 dọc, header `MTPC Vietnam` (hotline `1900 8899`), `autoTable` nhiều trang lặp `<thead>`, chân trang có số trang `Trang X / Y`, làm sạch tên file `.pdf`, chuẩn hóa `\u00A0`, có trạng thái loading và lỗi inline `role="alert"`. Giữ `@media print` portal & `AIChatWidget` `print:hidden` chỉ làm dự phòng khi nhấn `Ctrl+P` thủ công.

Xem `.agents/rules/pdf-print-export-standard.md` và `docs/detail-design/dd-frontend-print-preview.md`.

---

## 11. Quy chuẩn Hỏi rõ khi Chưa chắc chắn (Ask, Don't Guess Rule)

Mọi AI Agent khi gặp yêu cầu **chưa rõ ràng, mơ hồ, thiếu thông tin hoặc có nhiều hướng hiểu / triển khai hợp lý**:
1. **Dừng lại và hỏi ngắn gọn, cụ thể** thay vì tự suy đoán hay âm thầm giả định để viết code / sửa thiết kế.
2. **Đưa ra các lựa chọn rõ ràng** (gắn `(Recommended)` cho phương án khuyên dùng khi phù hợp) và chờ User xác nhận trước khi thực hiện.
3. Chỉ triển khai thẳng khi yêu cầu đã rõ ràng tuyệt đối hoặc đã được chốt trong cuộc hội thoại / DD đã duyệt.

Xem `.agents/rules/ask-before-guessing.md`.
