# THIẾT KẾ CHI TIẾT (DETAILED DESIGN)
## Phân hệ: Dashboard & Thống kê Admin (UC8 & WBS 7.8.5)

* **Mã tài liệu:** `DD-UC8-DASHBOARD-ANALYTICS` — **Phiên bản:** `v1.0`
* **Trạng thái:** Đã triển khai (2026-12-28), User đã xác nhận (2026-12-28)
* **Package Backend:** `com.smartpc.modules.dashboard` (mới), `com.smartpc.modules.ruleengine` (ghi nhận lượt kiểm tra tương thích)
* **Thư mục Frontend:** `frontend/src/features/admin/dashboard/`, `frontend/src/services/dashboardService.ts`
* **Use-Case & WBS:** `UC8`, `7.8.5`. Đọc dữ liệu của `UC4`/`UC7` (`orders`, `order_details`, `payment_transactions`), `UC5` (`products`), `UC2`/`UC6` (kết quả kiểm tra cấu hình)
* **Hình thức DD:** DD đơn vì chỉ có 1 Work Package và 1 màn hình; không cần Wave Plan
* **DD Check:** PASS (2026-12-28) — đã đối chiếu: `sdd.md` (UC8, ERD, cây thư mục), `AGENTS.md`, `dd-uc0-auth-security`, `dd-uc2-compatibility-eval`, `dd-uc5-product-catalog`, `dd-uc6-core-rule-engine`, `dd-uc7-order-user-admin`, `dd-uc7-admin-orders-ui`, `dd-frontend-print-preview`, code Backend / Frontend liên quan, Flyway `V1`–`V21`; có reviewer độc lập (1 `BLOCKER`, 11 `MINOR`, đã sửa)

---

## 1. Tổng quan & Mục tiêu

### 1.1. Yêu cầu và chỗ đặc tả

| Yêu cầu trong `sdd.md` UC8 | Đặc tả | Test |
|---|---|---|
| Admin vào trang quản trị thì mở Dashboard đầu tiên | §5.8 | `TC-UC8-20`, `21` |
| Doanh thu và tỷ lệ tăng trưởng so với kỳ trước; mặc định tháng hiện tại | §5.1, §5.2 | `TC-UC8-01..04` |
| Số đơn theo 5 trạng thái, biểu đồ tròn | §5.3, §5.7 | `TC-UC8-05`, `16` |
| Top 5 linh kiện bán chạy, cảnh báo sắp hết hàng | §5.3 | `TC-UC8-06`, `07` |
| Tỷ lệ cấu hình tương thích, lỗi phần cứng thường gặp | §5.4 | `TC-UC8-08..11` |
| Đổi mốc thời gian, biểu đồ đường doanh thu cập nhật theo | §5.1, §5.7 | `TC-UC8-15` |
| Xem chi tiết sản phẩm / đơn hàng ở module quản lý | §5.8 | `TC-UC8-17`, `22`, `23` |
| Xuất báo cáo Excel / PDF | §5.5, §5.6 | `TC-UC8-12`, `13`, `18`, `19` |
| 8a: kỳ chưa có dữ liệu | §5.7 | `TC-UC8-14` |

**Ngoài phạm vi:** khoảng ngày tùy chọn, báo cáo lợi nhuận (hệ thống chưa có giá nhập), dữ liệu mẫu khi mất kết nối.

### 1.2. Mục tiêu kỹ thuật
* `GET /api/v1/admin/dashboard` trả trong 500 ms với 100.000 đơn; mọi truy vấn đơn hàng đi qua chỉ mục.
* Ghi nhận lượt kiểm tra tương thích không làm chậm và không làm hỏng `POST /api/v1/pc-builder/evaluate`.
* Số trên Dashboard, Excel và PDF dùng chung một cách tính.

### 1.3. Cấu trúc file

```text
backend/pom.xml                                       # SỬA: thêm org.dhatim:fastexcel 0.20.4
backend/src/main/resources/
├── application.yml                                   # SỬA: smartpc.dashboard.*
└── db/migration/V22__dashboard_analytics.sql         # MỚI
backend/src/main/java/com/smartpc/modules/
├── dashboard/
│   ├── controller/DashboardController.java           # MỚI
│   ├── service/DashboardService.java                 # MỚI: gom số liệu, tính tăng trưởng, chia mốc
│   ├── service/DashboardReportService.java           # MỚI: dựng file .xlsx
│   ├── repository/DashboardReadRepository.java       # MỚI: JPQL chỉ đọc (EntityManager)
│   ├── model/{DashboardPeriod,PeriodRange,SeriesGranularity}.java
│   └── dto/DashboardDTO.java                         # MỚI: gồm các DTO con dạng static class
├── ruleengine/{service/CompatCheckStatsRecorder,repository/CompatCheckStatsRepository}.java  # MỚI: cộng dồn trong RAM, upsert và đọc bằng JdbcTemplate
├── pcbuilder/controller/PCBuilderController.java     # SỬA: gọi recorder sau evaluateBuild
├── product/{controller/ProductAdminController,dto/request/ProductFilterCriteria,repository/ProductSpecifications}.java  # SỬA: product_id
└── auth/service/AuthService.java                     # SỬA: redirect_to của Admin
frontend/src/
├── services/dashboardService.ts                      # MỚI
├── features/admin/dashboard/
│   ├── types/dashboard.types.ts, utils/{dashboardFormat,dashboardReportPdf}.ts
│   ├── components/{DashboardCard,RevenueLineChart,OrderStatusDonut,TopProductsCard,LowStockCard,CompatibilityCard,ExportReportMenu,DashboardReportModal}.tsx
│   └── pages/AdminDashboardPage.tsx
├── utils/pdf/smartPcPdf.ts                           # SỬA: thêm sections (tương thích ngược)
├── features/admin/orders/pages/AdminOrderListPage.tsx     # SỬA: đọc status, from_date, to_date từ URL
├── features/admin/products/pages/AdminProductListPage.tsx # SỬA: đọc product_id từ URL
├── services/{productAdminService,mockAuthDb}.ts, features/auth/pages/AuthPage.tsx, App.tsx  # SỬA
AGENTS.md, GEMINI.md, .agents/rules/frontend-header-design.md  # SỬA: thanh điều hướng quản trị 6 mục
```

---

## 2. Sơ đồ Lớp

```mermaid
classDiagram
    class DashboardController {
        +getDashboard(DashboardPeriod period) ApiResponse~DashboardDTO~
        +exportReport(DashboardPeriod period) ResponseEntity~byte[]~
    }
    class DashboardService {
        +getDashboard(DashboardPeriod period) DashboardDTO
        ~build(DashboardPeriod period, PeriodRange range, int lowStockLimit) DashboardDTO
    }
    class DashboardReportService {
        +buildWorkbook(DashboardPeriod period) ReportFile
    }
    class DashboardReadRepository {
        +sumRevenue(from, to) RevenueTotal
        +sumRevenueByHour(from, to) List~RevenueSlice~
        +countOrdersByStatus(from, to) Map~OrderStatus, Long~
        +findTopProducts(from, to, limit) List~TopProduct~
        +countLowStock(threshold) long
        +findLowStock(threshold, limit) List~LowStockProduct~
        +findPaidOrders(from, to) List~PaidOrderRow~
        +findVnpayTransactionNos(from, to) Map~String, String~
    }
    class DashboardPeriod {
        <<enum>>
        +resolve(LocalDateTime now) PeriodRange
    }
    class PeriodRange {
        <<record>>
        from, to, previousFrom, previousTo, granularity
    }
    class CompatCheckStatsRecorder {
        +record(CompatibilityResult result, int selectedCoreSlots) void
        +flush() void
    }
    class CompatCheckStatsRepository {
        +addAll(Map~LocalDate, DayStats~ stats) void
        +sumChecks(LocalDate from, LocalDate to) CheckTotal
        +findTopViolations(from, to, limit) List~ViolationTotal~
    }
    DashboardController --> DashboardService
    DashboardController --> DashboardReportService
    DashboardReportService --> DashboardService
    DashboardReportService --> DashboardReadRepository
    DashboardService --> DashboardReadRepository
    DashboardService --> CompatCheckStatsRepository
    DashboardService ..> DashboardPeriod
    PCBuilderController --> CompatCheckStatsRecorder
    CompatCheckStatsRecorder --> CompatCheckStatsRepository
```

---

## 3. Sơ đồ Tuần tự

```mermaid
sequenceDiagram
    autonumber
    participant UI as AdminDashboardPage
    participant Ctrl as DashboardController
    participant Svc as DashboardService
    participant DB as MySQL
    UI->>Ctrl: GET /api/v1/admin/dashboard?period=THIS_MONTH
    alt Thiếu token / không phải ADMIN / period lạ
        Ctrl-->>UI: 401 UNAUTHORIZED / 403 FORBIDDEN / 400 BAD_REQUEST
    else Hợp lệ
        Ctrl->>Svc: getDashboard(period)
        Svc->>DB: period.resolve(now), rồi các truy vấn tổng hợp (1 transaction chỉ đọc)
        Svc-->>UI: 200 DashboardDTO (kỳ trống vẫn 200, số liệu bằng 0)
    end
    UI->>Ctrl: GET /api/v1/admin/dashboard/export?period=THIS_MONTH
    Ctrl-->>UI: 200 file .xlsx
```

```mermaid
sequenceDiagram
    autonumber
    participant B as PC Builder (khách)
    participant Ctrl as PCBuilderController
    participant Rec as CompatCheckStatsRecorder
    participant DB as MySQL
    B->>Ctrl: POST /api/v1/pc-builder/evaluate
    Ctrl->>Ctrl: evaluationService.evaluateBuild(items)
    Ctrl->>Rec: record(compatibility, selectedCoreSlots): chỉ cộng trong RAM, nuốt mọi lỗi
    Ctrl-->>B: 200 (nội dung không đổi)
    loop mỗi 30 giây và khi tắt ứng dụng
        Rec->>DB: INSERT ... ON DUPLICATE KEY UPDATE (ghi lỗi thì giữ lại, lần sau ghi tiếp)
    end
```

---

## 4. Định nghĩa Số liệu

| Chỉ số | Cách tính |
|---|---|
| **Doanh thu, đơn đã thanh toán** | Tổng tiền và số đơn của cùng một tập đơn: `SUM(orders.total_amount)` của đơn `payment_status = 'PAID'`, xếp theo `paid_at`. Đã trừ giảm giá, đã gồm phí vận chuyển. Đơn COD vào doanh thu khi giao thành công (lúc `UC7` chuyển sang `PAID`), đơn VNPAY khi thanh toán xong. |
| **Đơn hoàn tiền (`REFUNDED`)** | Không tính vào doanh thu, kể cả khi VNPAY chưa hoàn xong. Đơn trả tiền tháng 11, hủy tháng 12 thì doanh thu tháng 11 giảm đi. |
| **Đơn hàng mới, phân bổ trạng thái** | Đơn có `created_at` trong kỳ, đếm theo trạng thái **hiện tại**. |
| **Top 5 bán chạy** | Cùng tập đơn với doanh thu, nhóm theo `product_id`, xếp theo số lượng giảm dần, rồi tiền hàng giảm dần, rồi `product_id`. `amount` là tổng `line_total`, chưa trừ giảm giá của đơn. |
| **Sắp hết hàng** | Sản phẩm `is_active = true`, `deleted_at IS NULL`, `stock_quantity <= 5` (cấu hình được), gồm cả hàng đã hết. Là tồn kho hiện tại, không theo kỳ. |
| **Tỷ lệ cấu hình tương thích** | Số lượt kiểm tra không có lỗi mức `ERROR` / tổng lượt kiểm tra trong PC Builder. Có `WARNING` vẫn tính là tương thích, giống `is_compatible` của `UC6`. |

---

## 5. Thiết kế Chi tiết

### 5.1. Mốc thời gian (`DashboardPeriod.resolve`)

| `period` | Nhãn | `from` | `previousFrom` | Mốc biểu đồ |
|---|---|---|---|---|
| `TODAY` | Hôm nay | 00:00 hôm nay | 00:00 hôm qua | `HOUR` |
| `LAST_7_DAYS` | 7 ngày qua | 00:00 của 6 ngày trước | `from` − 7 ngày | `DAY` |
| `LAST_30_DAYS` | 30 ngày qua | 00:00 của 29 ngày trước | `from` − 30 ngày | `DAY` |
| `THIS_MONTH` *(mặc định)* | Tháng này | Ngày 1 của tháng | Ngày 1 tháng trước | `DAY` |
| `THIS_QUARTER` | Quý này | Ngày đầu quý | Ngày đầu quý trước | `DAY` |
| `THIS_YEAR` | Năm nay | 01/01 | 01/01 năm trước | `MONTH` |

* `to = now`. Mọi khoảng là nửa mở `[from, to)`.
* `previousTo = min(previousFrom + (to − from), from)`: kỳ trước lấy đúng bằng thời gian đã trôi qua của kỳ này, để ngày 5 của tháng không bị so với cả tháng trước.
* `now` lấy một lần bằng `LocalDateTime.now()` ở Service (cùng cách với `paid_at`, `created_at`) rồi truyền xuống, nên hàm `resolve` kiểm thử được. `resolve` chỉ chạy một lần cho mỗi báo cáo: `buildWorkbook` truyền cùng một `PeriodRange` cho `build`, `findPaidOrders` và `findVnpayTransactionNos`.

### 5.2. Doanh thu, tăng trưởng & chuỗi biểu đồ
* `growth_percent = (total − previous) / previous × 100`, làm tròn 1 chữ số; `null` khi `previous = 0`.
* **Múi giờ:** kết nối dùng `serverTimezone=UTC` còn ứng dụng chạy giờ Việt Nam, nên `DATE(paid_at)` trong SQL lệch 7 tiếng. Vì vậy SQL chỉ gom theo **giờ** và trả `MIN(paid_at)`; Hibernate đổi giá trị này về giờ địa phương, sau đó Java mới xếp vào giờ / ngày / tháng:
  ```sql
  SELECT MIN(o.paidAt), SUM(o.totalAmount), COUNT(o) FROM Order o
  WHERE o.paymentStatus = PAID AND o.paidAt >= :from AND o.paidAt < :to
  GROUP BY FUNCTION('DATE_FORMAT', o.paidAt, '%Y-%m-%d %H')
  ```
  Tối đa 8.784 dòng cho một năm. Mốc không có đơn được điền 0; chuỗi dừng ở mốc chứa `now`.
* `total` và `paid_order_count` của kỳ này là tổng của các dòng trên, nên thẻ số và biểu đồ luôn khớp nhau.
* Cả `getDashboard` và `buildWorkbook` chạy trong `@Transactional(readOnly = true, isolation = REPEATABLE_READ)`: mọi truy vấn trong một báo cáo thấy cùng một thời điểm dữ liệu.

### 5.3. Đơn hàng, sản phẩm & tồn kho
* `countOrdersByStatus` điền 0 cho trạng thái không có đơn, luôn trả đủ 5 trạng thái theo thứ tự enum.
* Top sản phẩm lấy tên, ảnh, danh mục từ `products` hiện tại (`order_details.product_id` là khóa ngoại `RESTRICT`, sản phẩm chỉ bị xóa mềm nên luôn còn dòng).
* Dashboard hiện tối đa 10 sản phẩm sắp hết hàng, xếp theo tồn kho tăng dần rồi `name`, kèm tổng số; file Excel ghi đủ danh sách.

### 5.4. Ghi nhận lượt kiểm tra tương thích
Hiện hệ thống không lưu kết quả kiểm tra của PC Builder, nên số liệu chỉ có **từ ngày triển khai**.

* **Điều kiện tính một lượt:** gọi `POST /pc-builder/evaluate`, `telemetry.selected_core_slots >= 2`, và `unresolved_product_ids` rỗng. Các lần Rule Engine chạy mô phỏng (chọn linh kiện, Quick Fix, đề xuất nâng cấp) không tính, vì gọi `record` ở Controller chứ không ở Service. `record` nhận `CompatibilityResult` của chính `ruleengine`, để `ruleengine` không phụ thuộc ngược vào `pcbuilder`.
* **Lỗi thường gặp** chỉ đếm `CompatibilityResult.errors`, mỗi luật tính 1 lần cho mỗi lượt dù báo cho nhiều sản phẩm; lấy 5 luật nhiều nhất. Không đếm `warnings`: `RuleEvaluator` cũng trả `WARNING` cùng `rule_id` khi sản phẩm **thiếu thông số** ("Không thể xác minh..."), đó là thiếu dữ liệu chứ không phải lỗi phần cứng.
* Mỗi lần khách đổi linh kiện hoặc mở lại trang PC Builder khi đang có cấu hình là một lượt. Vì vậy web luôn ghi "lượt kiểm tra", không ghi "cấu hình" hay "khách".
* **Lưu gộp theo ngày**, không lưu từng lượt: endpoint này công khai, lưu từng lượt thì ai cũng có thể làm phình DB. Số dòng tối đa mỗi ngày bằng số luật + 1. Không lưu thông tin người dùng.
* **`CompatCheckStatsRecorder`:** giữ `Map<LocalDate, DayStats>` trong khối `synchronized`. `flush()` (`@Scheduled(fixedDelayString = "${smartpc.dashboard.compat-flush-ms:30000}")` và `@PreDestroy`) lấy map ra rồi ghi trong 1 transaction, theo thứ tự `stat_date`, `rule_id` để tránh khóa chéo. Ghi lỗi thì cộng trả lại và ghi log `WARN`. Ứng dụng tắt đột ngột mất tối đa 30 giây số liệu, chấp nhận được với thống kê.
* `record` bọc `try/catch`: lỗi thống kê không bao giờ làm hỏng việc kiểm tra cấu hình.
* Tên luật lưu kèm (`rule_name`), vì luật có thể bị xóa hẳn ở `UC6`; khi đọc lấy tên của ngày gần nhất.

### 5.5. File Excel (`DashboardReportService`)
Thư viện `org.dhatim:fastexcel` 0.20.4 (khoảng 130 KB, 1 phụ thuộc nhỏ), nhẹ hơn nhiều so với Apache POI vì ở đây chỉ cần ghi. Sáu trang tính:

| Trang | Nội dung |
|---|---|
| `Tổng quan` | Kỳ báo cáo, thời điểm lập, doanh thu, doanh thu kỳ trước, tăng trưởng, số đơn đã thanh toán, đơn mới theo từng trạng thái, lượt kiểm tra và tỷ lệ tương thích |
| `Doanh thu` | Mốc thời gian, số đơn, doanh thu; dòng tổng |
| `Đơn đã thanh toán` | Mã đơn, ngày đặt, ngày thanh toán, trạng thái, phương thức, mã giao dịch VNPAY, tạm tính, giảm giá, phí vận chuyển, tổng tiền; dòng tổng **bằng** doanh thu ở `Tổng quan` |
| `Bán chạy` | Tên, danh mục, số lượng, tiền hàng |
| `Sắp hết hàng` | Tên, danh mục, tồn kho |
| `Lỗi tương thích` | Tên luật, số lượt |

* Tiền và số lượng ghi dạng số (`#,##0`), ngày ghi dạng ngày, để tính toán được trong Excel. Chuỗi ghi dạng chữ, nên tên bắt đầu bằng `=` không chạy thành công thức.
* **Không** đưa tên, số điện thoại, email, địa chỉ khách vào file; tra theo mã đơn ở `/admin/orders`.
* Đơn có nhiều giao dịch VNPAY thành công thì các mã nối bằng `, `, không nhân đôi dòng.

### 5.6. File PDF
Theo `AGENTS.md` §10: chọn `PDF` mở `DashboardReportModal` (dùng `PrintPreviewModal`), bấm `Tải xuống PDF` thì sinh và tải ngay, không gọi `window.print()`. PDF dựng từ dữ liệu **chụp lại lúc mở modal**, nên bản xem trước không đổi khi trang tự tải lại. PDF không có danh sách từng đơn (phần đó ở Excel).

Toolkit `smartPcPdf.ts` hiện chỉ vẽ được 1 bảng, nên thêm 2 trường **tùy chọn**; hóa đơn và báo giá đang có không đổi:
```ts
export interface PdfTableSection { title: string; columns: PdfTableColumn[]; rows: Array<Array<string | number>>; }
// SmartPcPdfDocumentConfig:
tableTitle?: string;           // tiêu đề của bảng đầu
sections?: PdfTableSection[];  // vẽ sau bảng đầu và trước summaryLines, tự sang trang khi thiếu chỗ
```
Các thẻ số nằm ở `infoItems`, bảng đầu là doanh thu theo mốc, tổng doanh thu ở `summaryLines`; `sections` gồm trạng thái đơn, bán chạy, sắp hết hàng, lỗi tương thích (phần rỗng thì bỏ). Tên file: `Bao-cao-MTPC-<from>_<to>.pdf` và `.xlsx`, ngày dạng `YYYY-MM-DD`.

### 5.7. Giao diện `/admin/dashboard`
Tiêu đề `Dashboard & Thống kê`. Bố cục từ trên xuống, cùng kiểu thẻ với `/admin/orders`:

1. **Một hàng điều khiển:** 6 nút chọn kỳ (`aria-pressed`), khoảng ngày `dd/MM/yyyy – dd/MM/yyyy`, `Cập nhật lúc HH:mm`, nút `Làm mới`, nút `Xuất báo cáo` (menu `Excel (.xlsx)`, `PDF`). Kỳ lưu ở URL `?period=`; giá trị lạ thì dùng `THIS_MONTH`.
2. **4 thẻ số:** `Doanh thu` (kèm tăng trưởng), `Đơn đã thanh toán`, `Đơn hàng mới`, `Tỷ lệ tương thích` (`92,5%`, kèm `370/400 lượt kiểm tra`; chưa có lượt nào thì `—`).
   * Tăng trưởng hiện icon mũi tên + phần trăm + câu so sánh theo kỳ (`so với cùng kỳ tháng trước`, `so với cùng giờ hôm qua`, `so với 7 ngày trước đó`...); `null` thì ghi `Kỳ trước chưa có doanh thu`.
3. **`Doanh thu theo thời gian`** (2/3 chiều rộng) và **`Trạng thái đơn hàng`** (1/3).
4. **`Linh kiện bán chạy`** và **`Sắp hết hàng`**.
5. **`Lỗi tương thích thường gặp`:** thanh ngang theo số lượt, kèm tên luật.

**Biểu đồ** vẽ bằng SVG trong React, không thêm thư viện (chỉ có 2 hình):
* *Đường doanh thu:* 1 đường 2px màu `#1A44D8`, nền tô 10%, lưới 1px, trục dọc 1 trục duy nhất từ 0, bước tròn và tối đa 5 khoảng, nhãn gọn (`20 Tr`, `1,2 Tỷ`). Rê chuột hoặc phím `←` `→` hiện vạch dọc và ô chú thích (mốc, doanh thu, số đơn). Một điểm duy nhất thì vẽ chấm. Có nút `Xem bảng số liệu`.
* *Vòng tròn trạng thái:* giữa vòng ghi tổng đơn, khe hở 2px giữa các phần. Màu cố định theo trạng thái: `PENDING #eda100`, `CONFIRMED #1A44D8`, `SHIPPING #0891B2`, `DELIVERED #15803D`, `CANCELLED #DC2626` (đã chạy bộ kiểm tra màu: qua hết, trừ cảnh báo tương phản của màu vàng nên chú giải luôn ghi tên và số). Màu xanh tím `SHIPPING` của huy hiệu hiện có không dùng ở đây vì quá giống màu `CONFIRMED`.

**Trạng thái màn hình:**
* Tải lần đầu: khung chờ. Đổi kỳ: giữ số cũ, làm mờ, không nhảy bố cục. Kết quả của lần gọi cũ về trễ bị bỏ.
* Tự tải lại mỗi 60 giây khi tab đang mở (`document.visibilityState === 'visible'`).
* Lỗi khi chưa có dữ liệu hoặc khi vừa đổi kỳ: `LoadErrorNotice` kèm nút thử lại, không hiện số của kỳ khác. Lỗi khi tự tải lại: giữ số cũ, hiện dòng báo lỗi.
* **8a:** kỳ không có đơn và không có doanh thu thì khung biểu đồ và danh sách bán chạy ghi `Không có dữ liệu trong khoảng thời gian đã chọn`, HTTP vẫn 200. Khối tương thích và tồn kho hiện theo dữ liệu riêng của chúng.
* Xuất Excel: nút khóa và ghi `Đang tạo file...`; lỗi hiện `role="alert"`. API trả `Blob` nên `dashboardService` phải đọc `Blob` lỗi thành JSON để lấy `message` của Backend.
* `dashboardService` không dùng dữ liệu mẫu khi mất kết nối, giống `orderAdminService`.

### 5.8. Điều hướng & liên kết với phần khác

| Phần | Thay đổi | DD liên quan |
|---|---|---|
| Thanh điều hướng quản trị | Thêm mục **đầu tiên** `Dashboard & Thống kê` (`/admin/dashboard`, icon `BarChart3`), tổng 6 mục; logo của Admin và liên kết `Portal quản trị hệ thống` ở Footer dẫn về `/admin/dashboard` | `AGENTS.md` §4, `dd-uc7-admin-orders-ui` |
| `/admin` | Chuyển hướng (`replace`) tới `/admin/dashboard` | — |
| Đăng nhập Admin | `redirect_to` và giá trị dự phòng ở `AuthPage`, `mockAuthDb` đổi thành `/admin/dashboard`; tham số `?redirect=` vẫn được ưu tiên | `dd-uc0-auth-security` |
| Trạng thái đơn → `UC7` | Bấm một trạng thái mở `/admin/orders?status=<S>&from_date=<from>&to_date=<to>`. Trang đơn hàng lọc theo `created_at`, cùng cách đếm, nên số đơn khớp nhau. URL đổi khi trang đang mở thì bộ lọc đổi theo, như `user_id` hiện có. Tham số sai thì bỏ qua; `Đặt lại` xóa các tham số này; bấm dải báo hoàn tiền thì bỏ lọc trạng thái và ngày, vì số trên dải tính mọi đơn | `dd-uc7-admin-orders-ui` |
| Sản phẩm → `UC5` | Bấm sản phẩm mở `/admin/products?product_id=<id>`, chỉ hiện sản phẩm đó và nút `Bỏ lọc`. Khi có `product_id`, trang gửi kèm `include_deleted=true` và không gửi bộ lọc khác, để vẫn ra sản phẩm đã ẩn / xóa mềm. Không dùng `search=<tên>` vì ô tìm kiếm tự đoán danh mục và hãng từ câu chữ, có thể không ra đúng món | `dd-uc5-product-catalog` |

---

## 6. REST API

| Method | Endpoint | Quyền | Mô tả |
|---|---|---|---|
| `GET` | `/api/v1/admin/dashboard?period=` | `ROLE_ADMIN` | Toàn bộ số liệu của một kỳ (mặc định `THIS_MONTH`) |
| `GET` | `/api/v1/admin/dashboard/export?period=` | `ROLE_ADMIN` | Tải `.xlsx`, `Content-Disposition: attachment`, `Cache-Control: no-store` |
| `GET` | `/api/v1/admin/products` *(đã có)* | `ROLE_ADMIN` | Thêm tham số `product_id` (lọc đúng một mã) |

Quyền do luật `/api/v1/admin/**` có sẵn trong `SecurityConfig` và `@PreAuthorize("hasRole('ADMIN')")` ở Controller. Không thêm `ErrorCode`:

| Tình huống | HTTP | `error_code` | Test |
|---|---|---|---|
| Thiếu token | `401` | `UNAUTHORIZED` | `TC-UC8-12` |
| Không phải Admin | `403` | `FORBIDDEN` | `TC-UC8-12` |
| `period` không có trong enum | `400` | `BAD_REQUEST` (`GlobalExceptionHandler` có sẵn) | `TC-UC8-12` |
| Lỗi không lường trước, gồm lỗi dựng file | `500` | `INTERNAL_SERVER_ERROR` | `TC-UC8-18` (Frontend) |

**`200 OK` — `GET /api/v1/admin/dashboard?period=THIS_MONTH`:**
```json
{
  "success": true, "status_code": 200, "message": "Lấy số liệu thống kê thành công",
  "data": {
    "period": "THIS_MONTH", "from_date": "2026-12-01", "to_date": "2026-12-28",
    "generated_at": "2026-12-28T14:05:00",
    "revenue": { "total": 152300000, "previous_total": 120000000, "growth_percent": 26.9, "paid_order_count": 12 },
    "revenue_series": {
      "granularity": "DAY",
      "points": [{ "bucket_start": "2026-12-01T00:00:00", "revenue": 8990000, "order_count": 1 }]
    },
    "orders": {
      "total": 20,
      "by_status": [
        { "status": "PENDING", "count": 3 }, { "status": "CONFIRMED", "count": 2 },
        { "status": "SHIPPING", "count": 3 }, { "status": "DELIVERED", "count": 10 },
        { "status": "CANCELLED", "count": 2 }
      ]
    },
    "top_products": [
      { "product_id": "p-1", "name": "Intel Core i5-14600K", "image_url": "/images/cpu.png",
        "category_code": "CPU", "category_name": "CPU / Vi xử lý", "quantity_sold": 7, "amount": 55930000 }
    ],
    "low_stock": {
      "threshold": 5, "total": 14,
      "items": [{ "product_id": "p-9", "name": "Corsair RM850e", "category_code": "PSU",
                  "category_name": "Nguồn", "stock_quantity": 0 }]
    },
    "compatibility": {
      "total_checks": 400, "compatible_checks": 370, "compatible_percent": 92.5,
      "top_violations": [{ "rule_id": "r-1", "rule_name": "CPU-Motherboard Socket Match", "count": 21 }]
    }
  }
}
```
`growth_percent` là `null` khi kỳ trước bằng 0; `compatible_percent` là `null` khi chưa có lượt nào.

---

## 7. Cơ sở Dữ liệu (`V22__dashboard_analytics.sql`)

```sql
-- Doanh thu lọc theo đơn đã thanh toán và ngày thanh toán
CREATE INDEX idx_orders_payment_status_paid ON orders (payment_status, paid_at);

-- Số lượt kiểm tra cấu hình trong PC Builder, gộp theo ngày
CREATE TABLE compat_check_daily_stats (
    stat_date DATE NOT NULL PRIMARY KEY,
    total_checks BIGINT NOT NULL DEFAULT 0,
    compatible_checks BIGINT NOT NULL DEFAULT 0
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Không đặt khóa ngoại tới compat_rules: xóa luật vẫn giữ số liệu cũ
CREATE TABLE compat_violation_daily_stats (
    stat_date DATE NOT NULL,
    rule_id VARCHAR(36) NOT NULL,
    rule_name VARCHAR(255) NOT NULL,
    violation_count BIGINT NOT NULL DEFAULT 0,
    PRIMARY KEY (stat_date, rule_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
```
Migration chỉ thêm mới, không sửa dữ liệu có sẵn. Đếm trạng thái dùng `idx_orders_created` (`V20`). `stat_date` là ngày theo giờ ứng dụng, ghi và đọc đều bằng `LocalDate` qua `JdbcTemplate`.

Cấu hình `application.yml`: `smartpc.dashboard.low-stock-threshold: 5`, `smartpc.dashboard.compat-flush-ms: 30000`.

---

## 8. Kịch bản Kiểm thử

| Mã | Class | Kịch bản | Kết quả mong đợi |
|---|---|---|---|
| `TC-UC8-01` | `DashboardPeriodTest` | `resolve` của 6 kỳ tại `2026-12-28T14:05` | `from`, `previousFrom`, `previousTo`, `granularity` đúng §5.1 |
| `TC-UC8-02` | `DashboardPeriodTest` | `THIS_MONTH` ngày 31/03 | `previousTo` kẹp ở 01/03, không lấn sang tháng này |
| `TC-UC8-03` | `DashboardServiceTest` | Có / không có doanh thu kỳ trước | `growth_percent` đúng, 1 chữ số / `null` |
| `TC-UC8-04` | `DashboardAnalyticsIT` | Đơn `PAID` lúc 00:30, 23:30 giờ VN; đơn `UNPAID`; đơn `REFUNDED`; JVM +7, kết nối UTC | Đúng ngày địa phương, mốc trống bằng 0, chỉ tính `PAID`, tổng chuỗi bằng `total` |
| `TC-UC8-05` | `DashboardAnalyticsIT` | Đơn ở nhiều trạng thái, trong và ngoài kỳ | Đủ 5 trạng thái, chỉ tính `created_at` trong kỳ |
| `TC-UC8-06` | `DashboardAnalyticsIT` | 6 sản phẩm đã bán, có 2 sản phẩm bằng số lượng | 5 sản phẩm, đúng thứ tự phụ |
| `TC-UC8-07` | `DashboardAnalyticsIT` | Tồn kho 0, 5, 6; sản phẩm ẩn, xóa mềm | Chỉ có 0 và 5, tổng đúng |
| `TC-UC8-08` | `CompatCheckStatsRecorderTest` | 1 linh kiện; có mã không tìm thấy; 1 luật báo 2 sản phẩm; chỉ `WARNING`; 1 luật ra cả `ERROR` và `WARNING` thiếu thông số | 2 trường hợp đầu không tính; luật tính 1 lần; `WARNING` vẫn là tương thích và không vào lỗi thường gặp |
| `TC-UC8-09` | `CompatCheckStatsRecorderTest` | Repository lỗi khi `flush` rồi hết lỗi | Không mất, không cộng đôi |
| `TC-UC8-10` | `DashboardAnalyticsIT` | `flush` 2 lần cùng ngày; đổi tên luật; 6 luật | Số cộng dồn, tên mới nhất, chỉ 5 luật |
| `TC-UC8-11` | `PCBuilderEvaluateStatsTest` | `/evaluate` với recorder thật: kết quả bình thường / kết quả hỏng (`errors = null`) làm `record` lỗi bên trong | Đều trả 200, nội dung không đổi |
| `TC-UC8-12` | `DashboardControllerTest` | Hai endpoint: không token, `USER`, `ADMIN`, `period=ABC` | `401`, `403`, `200`, `400`; file có đúng `Content-Type` và tên |
| `TC-UC8-13` | `DashboardAnalyticsIT` | Xuất Excel, đọc lại XML trong file | 6 trang, tổng `Đơn đã thanh toán` bằng doanh thu, không có email / số điện thoại, đơn 2 giao dịch chỉ 1 dòng |
| `TC-UC8-14` | `AdminDashboardPage.test.tsx` | Kỳ trống | Câu 8a, tăng trưởng và tỷ lệ tương thích không hiện `NaN` |
| `TC-UC8-15` | `AdminDashboardPage.test.tsx` | Đổi kỳ nhanh 2 lần, lần đầu về sau | Hiện kỳ chọn sau, URL có `?period=` |
| `TC-UC8-16` | `dashboardCharts.test.tsx` | Vòng tròn 1 trạng thái / đủ 5; đường 1 điểm / nhiều điểm; phím mũi tên | Vẽ đúng, chú giải đủ tên và số, ô chú thích đúng |
| `TC-UC8-17` | `AdminDashboardPage.test.tsx` | Liên kết trạng thái và sản phẩm | Đúng URL ở §5.8 |
| `TC-UC8-18` | `AdminDashboardPage.test.tsx` | Tải lỗi; tự tải lại lỗi; xuất Excel lỗi (`Blob`) | Đúng 3 cách hiện lỗi ở §5.7 |
| `TC-UC8-19` | `dashboardReportPdf.test.ts`, `smartPcPdf.test.ts` | Dựng PDF nhiều bảng; cấu hình cũ không có `sections` | File `%PDF-` hợp lệ, bỏ phần rỗng; bản cũ không đổi |
| `TC-UC8-20` | `AuthServiceTest`, `AuthPage.test.tsx` | Admin đăng nhập, có / không có `?redirect=` | `/admin/dashboard` / đúng trang được yêu cầu |
| `TC-UC8-21` | `App.header.test.tsx` | Thanh điều hướng quản trị; mở `/admin` | Đúng 6 mục theo thứ tự; chuyển tới Dashboard |
| `TC-UC8-22` | `AdminOrderListPage.test.tsx` | Mở với `status`, `from_date`, `to_date`; URL đổi khi đang mở; giá trị sai; `Đặt lại` | Gọi API đúng bộ lọc; lọc theo URL mới; bỏ qua giá trị sai; URL sạch |
| `TC-UC8-23` | `DashboardAnalyticsIT`, `AdminProductListPage.test.tsx` | Lọc `product_id`, gồm sản phẩm đã xóa mềm; `Bỏ lọc` | Đúng 1 sản phẩm; về danh sách đầy đủ |

**Test có sẵn phải sửa theo:** `PCBuilderCartServiceTest` (dựng `PCBuilderController` bằng tay, thêm tham số), `AuthServiceTest` (`redirect_to`), `App.header.test.tsx` `TC-UC7-28` (5 → 6 mục), `AdminProductListPage.test.tsx` (bọc `MemoryRouter`).

`DashboardAnalyticsIT` cần Docker và phải chạy riêng: `mvn -f backend/pom.xml test "-Dtest=DashboardAnalyticsIT"`.
