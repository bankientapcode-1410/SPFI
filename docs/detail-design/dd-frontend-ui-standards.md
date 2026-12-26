# THIẾT KẾ CHI TIẾT: BÁO LỖI NGAY KHI NHẬP XONG & DỌN CHỮ MIÊU TẢ TRÊN GIAO DIỆN

* **Mã tài liệu:** `DD-FRONTEND-UI-STANDARDS` — **Phiên bản:** `v1.0`
* **Trạng thái:** User đã xác nhận (2026-12-26)
* **Thư mục Frontend:** `frontend/src/` — **Package Backend:** chỉ sửa 1 chuỗi hiển thị trong `com.smartpc.modules.pcbuilder.service`
* **Use-Case liên quan:** cắt ngang UC0, UC1, UC2, UC3, UC4, UC5, UC6, UC7
* **Rule gốc:** `AGENTS.md` Mục 7, Mục 8; `.agents/rules/frontend-form-validation.md`, `.agents/rules/frontend-ui-copy.md`

---

## 1. Tổng quan & Mục tiêu

1. **Báo lỗi ngay:** ô nào có ràng buộc thì lỗi hiện dưới ô đó khi người dùng vừa nhập xong, không đợi bấm nộp.
2. **Giao diện gọn:** bỏ các đoạn miêu tả tính năng, cơ chế nội bộ và mã nội bộ trên web.

**Ngoài phạm vi:** không đổi REST API, CSDL, quy tắc nghiệp vụ ở Backend, bố cục Header.

### 1.1. Kết quả rà soát form

| Form | Hiện tại | Việc cần làm |
|---|---|---|
| Đăng nhập, Đăng ký (`AuthPage`) | Đạt, cơ chế viết riêng trong trang | Chuyển sang hook chung, giữ nguyên hành vi |
| OTP đăng ký (`RegisterOtpStep`) | Đạt: chỉ nhận số, nút khóa tới khi đủ 6 số | Không đổi |
| Hồ sơ `/account` | Chỉ SĐT báo ngay; họ tên và địa chỉ đợi bấm Lưu | Sửa |
| Đổi mật khẩu `/account` | Không kiểm tra ở Frontend, đợi server trả lỗi | Sửa |
| Quên mật khẩu (`ForgotPasswordModal`) | Không kiểm tra ở Frontend, đợi server trả lỗi | Sửa |
| Thanh toán (`CheckoutPage`, `ShippingInfoForm`) | Kiểm tra khi bấm Đặt hàng | Sửa |
| Sản phẩm admin (`ProductFormModal`, `DynamicSpecsEditor`) | Kiểm tra khi bấm Lưu; lỗi giá, tồn kho, benchmark không hiện dưới ô; URL gallery sai bị **bỏ âm thầm** | Sửa |
| Danh mục admin (`CategoryTreeEditor`) | Kiểm tra khi bấm Lưu, lỗi dồn ở đầu form | Sửa |
| Luật tương thích admin (`RuleFormModal`) | Kiểm tra khi bấm Lưu, lỗi dồn ở đầu form | Sửa |
| Lưu cấu hình (`SaveBuildModal`) | Tên trống báo khi bấm Lưu | Sửa |
| Nhập mã cấu hình (`ImportBuildCodeModal`) | Mã sai báo khi bấm Mở | Sửa |
| Tư vấn nâng cấp (`UpgradeAdvisorModal`) | Ngân sách báo khi bấm Phân tích | Sửa |
| Chat, tìm kiếm AI | Không chặn quá 2000 ký tự, server từ chối | Thêm `maxLength={2000}` |
| Mã giảm giá, tìm kiếm, bộ lọc, nhảy trang | Không có ràng buộc biết trước ở client | Không đổi |

### 1.2. Cấu trúc File

```text
frontend/src/
├── hooks/useFieldErrors.ts                            # MỚI: trạng thái "đã nhập xong", lỗi server, keepFocus
├── components/FieldError.tsx                          # MỚI: dòng lỗi dưới ô
├── components/DeliveryAddressFields.tsx               # Thêm onFieldBlur, aria-invalid
├── utils/authValidation.ts                            # Thêm validateOtpCode, validateCurrentPassword
├── features/checkout/utils/checkoutValidation.ts      # MỚI
├── features/admin/products/utils/productValidation.ts # MỚI: thông tin chung + specs theo schema
├── features/admin/categories/utils/categoryValidation.ts # MỚI
└── features/admin/rules/utils/ruleValidation.ts       # MỚI
```

Các file form ở bảng 1.1 và file chữ ở Mục 4.4 được sửa tại chỗ.

---

## 2. Sơ đồ Lớp

```mermaid
classDiagram
    class useFieldErrors {
        +errorOf(field) string
        +fieldProps(field) InputProps
        +touch(fields) void
        +revealAll(form, order) boolean
        +showServerErrors(err, form, order, alias) boolean
        +clearServerError(field) void
        +reset(fields) void
    }
    class FieldError {
        +id: string
        +message: string
    }
    class Validators {
        <<pure functions>>
        +validateCheckout(form) FieldErrorMap
        +validateProduct(form, schema) FieldErrorMap
        +validateCategory(form, isEdit) FieldErrorMap
        +validateRule(form, metadata) FieldErrorMap
    }
    class FormComponent {
        -values
        +handleSubmit()
    }
    FormComponent --> Validators : tính lỗi từ values mỗi lần render
    FormComponent --> useFieldErrors : truyền lỗi vào, hỏi ô nào được hiện
    FormComponent --> FieldError : hiển thị
```

Hàm kiểm tra là hàm thuần: nhận giá trị form, trả `Partial<Record<Field, string>>`. Lỗi luôn được tính lại từ giá trị hiện tại nên tự mất khi sửa đúng, và ô phụ thuộc nhau (xác nhận mật khẩu, danh mục nguồn / đích) tự cập nhật.

---

## 3. Sơ đồ Tuần tự

```mermaid
sequenceDiagram
    autonumber
    actor U as Người dùng
    participant F as Form
    participant H as useFieldErrors
    participant A as API

    U->>F: Gõ lần đầu
    Note over F: Chưa hiện lỗi
    U->>F: Rời ô / chọn xong / dán xong
    F->>H: touch(field)
    alt Giá trị sai
        H-->>F: Viền đỏ + lý do dưới ô
        U->>F: Sửa lại
        H-->>F: Lỗi mất khi giá trị hợp lệ
    end
    U->>F: Bấm nộp
    F->>H: revealAll(form, order)
    alt Còn lỗi
        H-->>F: Hiện mọi lỗi, focus ô sai đầu tiên
        Note over F,A: Không gọi API
    else Hợp lệ
        F->>A: Gửi request
        A-->>F: 400 kèm errors[].field
        F->>H: showServerErrors(err, form, order)
        H-->>F: Hiện lỗi dưới đúng ô, mất khi ô đó được sửa
    end
```

---

## 4. Thiết kế Chi tiết

### 4.1. `useFieldErrors`
* `errorOf(field)` = lỗi server của ô, nếu không có thì lỗi client khi ô đã `touch`.
* `fieldProps(field)` trả `name`, `onBlur`, `aria-invalid`, `aria-describedby`. `select` và nút chọn gọi thêm `touch(field)` trong `onChange`; ô dán mã gọi trong `onPaste`.
* `revealAll(form, order)` đánh dấu mọi ô, focus ô sai đầu tiên theo `order`, trả `true` khi còn lỗi.
* `keepFocus` (`onMouseDown` + `preventDefault`) chuyển từ `AuthPage` sang file này, gắn cho mọi nút trong form. Không có nó, dòng lỗi hiện ra khi nhấn chuột sẽ đẩy nút đi và làm hụt click.
* `showServerErrors(err, form, order, alias)` đưa `errors[]` của phản hồi về đúng ô và focus ô đầu tiên. Tên trường được đổi từ kiểu Java (`recipientName`, `galleryUrls[0]`, do Bean Validation trả) sang tên ô (`recipient_name`, `gallery_urls`); `alias` dùng khi tên ô khác hẳn (`shipping_address` → `street_address`). Trả `false` khi còn lỗi không thuộc ô nào, lúc đó form hiện khung lỗi chung.
* `reset(...fields)` đưa các ô đã nêu về trạng thái chưa nhập, không truyền gì là cả form. `reset()` gọi khi mở lại modal, đổi tab, hoặc lưu thành công.

### 4.2. Quy tắc kiểm tra (khớp Backend)

| Form | Ô | Quy tắc | Nguồn Backend |
|---|---|---|---|
| Quên mật khẩu | Email | `validateEmail` | `ForgotPasswordRequest` |
| | OTP | Đúng 6 chữ số | `ResetPasswordRequest` |
| | Mật khẩu mới, xác nhận | `validateNewPassword`, `validateConfirmPassword` | `ResetPasswordRequest` |
| Hồ sơ | Họ tên | 2–255 ký tự | `UpdateProfileRequest` |
| | SĐT | Để trống được; nếu nhập phải đúng số di động VN | `UpdateProfileRequest` |
| | Cụm địa chỉ | Trống cả 3 hoặc đủ cả 3; kiểm tra khi rời cả cụm | `UpdateProfileRequest` |
| Đổi mật khẩu | Mật khẩu hiện tại | Bắt buộc nếu tài khoản đã có mật khẩu | `ChangePasswordRequest` |
| | Mật khẩu mới, xác nhận | Như Quên mật khẩu | `ChangePasswordRequest` |
| Thanh toán | Họ tên | 2–100 ký tự | `CheckoutRequest` |
| | SĐT, email | Bắt buộc, đúng định dạng | `CheckoutRequest` |
| | Tỉnh, huyện, địa chỉ | Bắt buộc; địa chỉ chi tiết 5–255 ký tự | `CheckoutRequest` |
| | Ghi chú | Tối đa 500 ký tự | `CheckoutRequest` |
| Sản phẩm | Tên / thương hiệu | 3–255 / 1–100 ký tự | `CreateProductRequest` |
| | Giá | Số nguyên 1 – 2.000.000.000 | `CreateProductRequest` |
| | Tồn kho | Bắt buộc, số nguyên ≥ 0 | `CreateProductRequest` |
| | Benchmark | 0–100 | `CreateProductRequest` |
| | Ảnh đại diện | Tối đa 2048 ký tự | `CreateProductRequest` |
| | Gallery | Tối đa 10 dòng, mỗi dòng ≤ 2048 ký tự và bắt đầu bằng `/` hoặc `http(s)://`; báo rõ dòng sai | `CreateProductRequest` + quy ước đường dẫn ảnh |
| | Thông số (`specs.*`) | Bắt buộc, kiểu số / số nguyên, `minValue` theo `FieldDefinitionDTO` | `SpecSchemaValidator` |
| | Khóa bổ sung | `^[a-z][a-z0-9_]{0,63}$`, không trùng khóa đã có | `SpecSchemaValidator` |
| Danh mục | Mã | `^[A-Z][A-Z0-9_]{1,49}$` (chỉ khi tạo) | `CreateCategoryRequest` |
| | Tên | 1–255 ký tự | `CreateCategoryRequest` |
| Luật tương thích | Tên | 1–255 ký tự | `CreateCompatRuleRequest` |
| | Độ ưu tiên | Số nguyên 0–999 | Giới hạn sẵn có của form |
| | Danh mục nguồn, đích | Bắt buộc, không trùng nhau | `RuleValidator` |
| | Khóa nguồn, đích | snake_case 2–100 ký tự; khóa đích không bắt đầu bằng `_` | `RuleValidator` |
| | Toán tử | `IN` / `NOT_IN` cần đích kiểu mảng và không dùng với khóa tổng hợp; `LTE` / `GTE` cần hai vế kiểu số; `RANGE` cần nguồn kiểu số | `RuleValidator` |
| | Mẫu thông báo | 10–500 ký tự, ngoặc `{}` đóng đủ, chỉ dùng biến cho phép | `RuleValidator` |
| | Số lượng chạy thử | Số nguyên 1–10 | Giới hạn sẵn có của form |
| Lưu cấu hình | Tên | Không trống, tối đa 60 ký tự | `SaveBuildRequest` |
| Nhập mã | Mã `SPC1.` | `decodeBuildCode`; kiểm tra ngay khi dán | — |
| Tư vấn nâng cấp | Ngân sách | 500.000 – 500.000.000 | `PCBuilderUpgradeService` |

### 4.3. Lưu ý xử lý
* **Ô số ở form sản phẩm:** xóa trắng là "chưa nhập" (`undefined`), không tự đổi thành `0`. Ô số nguyên nhận `3.5` thì báo lỗi, không tự cắt thành `3`.
* **Gallery:** bỏ đoạn lọc `startsWith('http')` đang làm mất dòng sai và cả đường dẫn `/images/...` khi lưu.
* **Khóa bổ sung:** khóa sai định dạng thì báo lỗi, không tự đổi ký tự thành `_`.
* **Ô danh sách không có lựa chọn sẵn** (VD "Socket hỗ trợ"): giữ nguyên chữ đang gõ, chỉ tách theo dấu phẩy khi lấy giá trị. Tách rồi ghép lại ở mỗi phím làm mất dấu phẩy vừa gõ.
* **Biến của mẫu thông báo:** API trả tên không ngoặc (`source_name`), dữ liệu giả lập trả có ngoặc; `toPlaceholder` đưa về cùng dạng `{source_name}` cho cả nút chèn và hàm kiểm tra.
* **Thông báo của specs** dùng nhãn tiếng Việt (`field.label`), không dùng tên khóa.
* **Bỏ `step={1000}` và `min={1000}`** ở ô giá vì chặt hơn Backend và không còn tác dụng khi form có `noValidate`.
* **Lỗi server ở form admin:** `productAdminService` và `ruleAdminService` đang bắt mọi lỗi rồi trả kết quả giả lập, nên `400` / `409` bị báo thành "đã lưu". Sáu hàm tạo / sửa (sản phẩm, danh mục, luật) chỉ dùng dữ liệu giả lập khi `isBackendOfflineError(error)`, còn lại ném lỗi để form hiển thị. Các hàm đọc, xóa, đổi trạng thái, đồng bộ và chạy thử: [dd-uc5-admin-api-errors.md](uc5-product-catalog/dd-uc5-admin-api-errors.md).
* **Trùng luật, trùng mã danh mục, mã giảm giá, email đã đăng ký:** chỉ server biết, giữ cách báo khi server trả lời.

### 4.4. Chữ cần bỏ hoặc viết lại

**Bỏ hẳn:**

| Màn hình | Nội dung bỏ |
|---|---|
| `/products` (`CategoryBrowsePage`) | Đoạn "Mọi linh kiện đều chuẩn hóa..." và cột phải 3 mục ("Đối soát tương thích tự động", "Rule Engine < 2 ms"...) |
| Chi tiết sản phẩm | Ô "Rule < 2ms" (còn 3 ô cam kết) |
| `/ai-search` | Đoạn dưới tiêu đề |
| `/login`, `/register` | Câu phụ dưới "Đăng nhập tài khoản" và "Tạo tài khoản SmartPC" |
| `/cart` | Câu phụ dưới "Giỏ hàng SmartPC" |
| `/builder` | Huy hiệu "Rule Engine Real-time", câu phụ dưới tiêu đề, "• Kiểm tra tương thích tự động bởi Rule Engine", "Đối soát tự động qua Rule Engine", câu phụ của hộp chọn linh kiện, nhãn thời gian xử lý (`ms`) ở thẻ Tương thích và khung gợi ý sửa lỗi |
| Tư vấn nâng cấp | Câu phụ dưới tiêu đề, dòng "Mọi đề xuất đều kiểm chứng...", "Thời gian phân tích: n ms", huy hiệu "Phân tích kỹ thuật nội bộ" |
| Khung chat AI | Dòng chân "SmartPC Hardware Advisor / Đối soát Rule Engine"; "· Đối soát tương thích" cạnh "Trực tuyến" |
| `/account` tab Bảo mật | Hai dòng về Brute-force và Refresh Token Rotation |
| Admin: sản phẩm, danh mục, luật, tài khoản | Câu phụ dưới tiêu đề; thẻ "Caffeine Cache Ready"; câu phụ trong modal sản phẩm và modal luật; tiêu đề lặp "JSON Specs (...)"; "Đồng bộ trực tiếp với quy tắc đang thao tác"; "Đối chiếu thông số trực tiếp theo quy tắc" |
| Footer | "MySQL 8.0 JSON Specs · Compatibility Rule Engine" |

**Viết lại:**

| Vị trí | Chữ mới |
|---|---|
| `UserTable` chân bảng (đang có "UC0 & UC7") | "Khóa tài khoản sẽ đăng xuất người dùng khỏi mọi thiết bị." |
| `BuilderTelemetryBar` thẻ 3 | "Tương thích" |
| `BuilderTelemetryBar` chú thích thẻ 4 | "Ước lượng từ điểm hiệu năng của CPU và GPU" |
| `BuilderSlotList` trạng thái trống | "Hãy chọn Bộ vi xử lý (CPU) trước." |
| `RuleDiagnosticsSidebar` trạng thái trống | "Hãy bắt đầu bằng cách chọn CPU hoặc Bo mạch chủ." |
| `BuilderBottomBar` chú thích nút In khi chưa dùng được | "Chưa thể in báo giá" |
| `RiskConfirmationModal` | "Danh sách cảnh báo (n)" |
| `UpgradeOptionCard` | "Đã kiểm tra tương thích" |
| `upgradeOfflineAnalyzer`, `PCBuilderUpgradeService` | "Không có xung đột phần cứng" |
| `UpgradeAdviceAiNarrator` (câu dự phòng và prompt gửi AI) | Bỏ "Rule Engine"; "hệ thống đã kiểm chứng n phương án tương thích." |
| `BuilderPrintSheetModal` | "Tương thích 100%" |
| `CartCompatibilityBanner` | "Các linh kiện đã chọn tương thích với nhau." |
| `CompatibilityBlockerModal` | "Giỏ hàng có linh kiện xung đột phần cứng. Bạn có chắc chắn muốn mua lẻ không?" |
| `PaymentMethodSelector` lỗi cổng (đang lộ `.env`) | "Vui lòng thử lại sau hoặc chọn thanh toán khi nhận hàng (COD)." |
| `VNPayReturnPage` đang tải | "Vui lòng chờ trong giây lát." |
| `/account` tab Bảo mật | Tiêu đề "Bảo mật tài khoản"; "Thiết lập mật khẩu" |
| Cụm địa chỉ `/register`, `/account` | "Tùy chọn" |
| `AdminRouteGuard` | Bỏ "(ROLE_ADMIN)"; "Vui lòng đăng nhập bằng tài khoản quản trị viên." |
| Footer | Liên kết "PC Builder"; "Phân phối linh kiện PC chính hãng tại Việt Nam." |
| `ProductFormModal`, `DynamicSpecsEditor` | "2. Thông số kỹ thuật"; "Thông số bổ sung"; "Đang bán"; "Danh mục này chưa có biểu mẫu thông số kỹ thuật." |
| `RuleFormModal` | "Kích hoạt quy tắc ngay sau khi lưu" |
| Tin nhắn soạn sẵn gửi trợ lý AI từ `/builder` | "Kết quả kiểm tra tương thích: n LỖI và n CẢNH BÁO" |
| Admin: trạng thái `SYNCED` / `PENDING` / `FAILED` | "Đã đồng bộ" / "Chờ đồng bộ" / "Lỗi đồng bộ" |
| Khu chạy thử luật | "Chạy thử quy tắc"; "Kết quả so sánh"; "Chưa có thông số ..." |
| Admin: nhãn "Schema Specs", "Vector AI", "Soft Delete" | "Có / Chưa có biểu mẫu thông số"; "Đồng bộ AI"; bỏ "(Soft Delete)" và câu về embedding |

**Giữ:** hướng dẫn nhập OTP, hạn dùng mã, nhãn "VNPAY Sandbox" và "Demo offline", `VNPaySandboxGuideCard` (chỉ hiện khi dev), thông tin bảo hành / giao hàng / thanh toán, quy đổi điểm.

### 4.5. Quyết định đã chốt (User xác nhận 2026-12-26)

| # | Điểm | Quyết định |
|---|---|---|
| 1 | Cột trái `/login`, `/register` giới thiệu 3 tính năng, làm theo mockup `screen0.png` và `dd-uc0-auth-security.md` Mục 6 | Bỏ 3 thẻ tính năng và đoạn giới thiệu, giữ tiêu đề và dòng cam kết |
| 2 | Huy hiệu Header "AI Compatibility Engine V4.2 Sẵn sàng" do `AGENTS.md` Mục 4 bắt buộc | Bỏ, đồng thời sửa Mục 4 và rule Header |

---

## 5. REST API & Cơ sở Dữ liệu

Không thay đổi endpoint, request, response hay bảng. Frontend đọc `errors[].field` sẵn có trong phản hồi `400`.

---

## 6. Kịch bản Kiểm thử

| Mã | File test | Kịch bản | Kỳ vọng |
|---|---|---|---|
| `TC-UI-01` | `useFieldErrors.test.tsx` | Gõ, rời ô, sửa đúng, `revealAll`, lỗi server | Chưa hiện khi đang gõ; hiện khi rời ô; mất khi đúng; focus ô sai đầu tiên; lỗi server mất khi ô đó được sửa |
| `TC-UI-02` | `ForgotPasswordModal.test.tsx` | Email sai, OTP `12ab`, mật khẩu yếu, xác nhận lệch, mỗi ô rời đi | Lỗi dưới từng ô; bấm gửi không gọi API |
| `TC-UI-03` | `AccountProfilePage.test.tsx` | Họ tên 1 ký tự; địa chỉ dở dang; đổi mật khẩu sai | Lỗi khi rời ô / rời cụm; không gọi `updateProfile`, `changeMyPassword` |
| `TC-UI-04` | `CheckoutPage.test.tsx` | Rời từng ô khi trống hoặc sai | Lỗi hiện trước khi bấm Đặt hàng; sửa đúng thì mất |
| `TC-UI-05` | `ProductFormModal.test.tsx` | Tên 2 ký tự, giá trống, benchmark 101, số nguyên `3.5`, spec bắt buộc trống, gallery có dòng sai | Lỗi dưới từng ô khi rời ô; không gọi API; dòng gallery sai không bị bỏ âm thầm |
| `TC-UI-06` | `ProductFormModal.test.tsx` | Server trả `400` với `specs.socket_type` | Lỗi hiện dưới đúng ô thông số |
| `TC-UI-07` | `CategoryTreeEditor.test.tsx` | Mã `1ABC`, tên trống | Lỗi dưới ô khi rời ô |
| `TC-UI-08` | `ruleValidation.test.ts`, `RuleFormModal.test.tsx` | Nguồn trùng đích, khóa đích `_count`, `IN` với đích kiểu số, mẫu 5 ký tự, `{abc}`, thiếu `}` | Đúng ô báo lỗi ngay khi chọn / rời ô |
| `TC-UI-09` | `BuildCodeAndSaveModals.test.tsx`, `UpgradeAdvisorModal.test.tsx` | Tên trống; dán mã hỏng; ngân sách `100000` | Lỗi khi rời ô hoặc ngay khi dán |
| `TC-UI-10` | `uiCopy.test.ts` | Quét chữ JSX và chuỗi trong `frontend/src/**/*.{ts,tsx}` (bỏ comment, import, `console.*` và file test) | Không còn `UC<số>`, `WBS`, "Rule Engine", "JSON Specs", "Caffeine", "JWT", "HMAC", "Optimistic Locking" |

**Cổng kiểm chứng:** `npm --prefix frontend run test`, `npm --prefix frontend run build`, `PCBuilderUpgradeServiceTest`, và kiểm tra bằng mắt các trang ở Mục 4.4.

**Test hiện có đã sửa theo:** `UpgradeAdvisorModal.test.tsx` (chữ "Rule Engine Verified"), `BuilderTelemetryBar.test.tsx` (chú thích thẻ 4), `App.header.test.tsx` (tìm liên kết "PC Builder" trong Header vì Footer có liên kết cùng tên).

**DD cần đồng bộ trong cùng thay đổi:** `dd-uc0-auth-security.md` Mục 6, `dd-uc2-diagnostics-ui.md` Mục 3.2 (thẻ 3, thẻ 4), `dd-uc3-upgrade-advisor.md` (huy hiệu, `TC-UC3-13`).

---

## 7. Thứ tự Thực hiện

1. `useFieldErrors`, `FieldError`, chuyển `AuthPage` sang dùng chung (test `TC-AUTH-13` phải giữ nguyên kết quả).
2. Form phía khách: Quên mật khẩu, Hồ sơ, Thanh toán, PC Builder, chat.
3. Form admin: Sản phẩm, Danh mục, Luật.
4. Dọn chữ theo Mục 4.4, đồng bộ các DD liên quan, chạy cổng kiểm chứng.
