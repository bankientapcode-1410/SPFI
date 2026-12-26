# SUB-DD `7.5.8` (UC3): Phân tích Điểm nghẽn & Đề xuất Nâng cấp trong PC Builder

> **Agent Context Card (Đọc nhanh phạm vi trước khi code)**
> * **Parent DD:** [dd-uc2-pc-builder.md](../dd-uc2-pc-builder.md) *(chỉ đọc Mục 2 Shared Contracts & Mục 3.1 Write Lock khi cần)*
> * **Use-Case & WBS:** `UC3` / `7.5.8` — Phân tích điểm nghẽn (Bottleneck), tìm linh kiện / combo nâng cấp trong ngân sách được Rule Engine xác thực và giải thích bằng AI ngay trong PC Builder
> * **Owned Files (Backend):** `pcbuilder/model/{UpgradeGoal,BottleneckType,BottleneckSeverity,UpgradeOutcomeStatus,UpgradeActionType}.java`, `pcbuilder/dto/request/UpgradeSuggestionRequest.java`, `pcbuilder/dto/response/{UpgradeSuggestionResponse,BottleneckAnalysisDTO,ComponentAssessmentDTO,UpgradeOptionDTO,UpgradeActionItemDTO,UpgradeMetricsSnapshotDTO}.java`, `pcbuilder/service/{BuildBottleneckAnalyzer,PCBuilderUpgradeService,UpgradeAdviceAiNarrator}.java`
> * **Owned Files (Frontend):** `features/pc-builder/components/{UpgradeAdvisorModal,BottleneckSummaryPanel,UpgradeOptionCard}.tsx`, `features/pc-builder/utils/upgradeOfflineAnalyzer.ts`
> * **File dùng chung được phép sửa (Write Lock Master §3.1):** `ErrorCode.java` (`BUILDER_UPGRADE_BUDGET_INVALID`), `PCBuilderController.java` (`/upgrade-suggestions`), `builder.types.ts`, `pcBuilderService.ts`, `PCBuilderPage.tsx`, `RuleDiagnosticsSidebar.tsx`
> * **Shared / Read-only Dependencies:** `PCBuilderEvaluationService`, `PCBuilderRequestValidator`, `CompatibilityService` (`UC6`), `AggregateCalculator` (`UC6`), `ProductRepository` & `ProductMapper` (`UC5`), `LlmClient` (`UC1`), `usePCBuilderStore`, `useCartStore` (`UC4`)
> * **Test Target:** `BuildBottleneckAnalyzerTest`, `PCBuilderUpgradeServiceTest`, `UpgradeAdviceAiNarratorTest`, `UpgradeAdvisorModal.test.tsx`, `upgradeOfflineAnalyzer.test.ts` (`TC-UC3-01` $\rightarrow$ `TC-UC3-15`, `TC-UC3-17`)
> * **Trạng thái:** Đã triển khai. Riêng phần thay DeepSeek bằng FPT AI Factory (Mục 3.4, `TC-UC3-17`): **TẠM HOÃN, chưa code** (User chốt 2026-12-26: chỉ dùng Gemini). Code hiện tại vẫn để `deepseek-flash` (6s) ở vị trí cuối, bị bỏ qua khi `DEEPSEEK_API_KEY` trống
> * **DD Check:** PASS (2026-12-26), chỉ cho phần đổi sang FPT — đã đối chiếu: `sdd.md`, `dd-uc2-pc-builder`, `dd-uc1-ai-chat`, code Backend

---

## 1. Mục tiêu & Phạm vi

Hoàn thiện phần còn lại của **UC3** trực tiếp bên trong **PC Builder (`/builder`)** (sau khi `PC Profile` đã được gộp thành 5 bản lưu ở `7.5.7`). Người dùng (cả khách vãng lai lẫn thành viên đăng nhập) có thể mở cấu hình đang ráp hoặc bất kỳ bản lưu nào, bấm **"Tư vấn nâng cấp"**, nhập **ngân sách nâng cấp** và **mục tiêu sử dụng** để nhận:

1. **Phân tích Điểm nghẽn (Bottleneck) & Phân khúc Linh kiện:** Chấm điểm từng linh kiện (`benchmark_score`), tính chỉ số cân bằng, tải nguồn PSU, tiềm năng nâng cấp nền tảng (`0..100`) và xác định chính xác nút thắt cổ chai (`GPU_BOUND`, `CPU_BOUND`, `RAM_LIMITED`, `STORAGE_LIMITED`, `PSU_HEADROOM_LOW`, `MISSING_GPU`, `BALANCED`).
2. **Đề xuất Nâng cấp Xác thực bởi Rule Engine (Zero-Code):** Tìm linh kiện nâng cấp trong kho hàng (`is_active = true`, `stock_quantity > 0`) phù hợp ngân sách, chạy **mô phỏng trực tiếp qua `CompatibilityService` (`UC6`)** cho từng phương án; tự động ghép **combo đi kèm PSU** (nếu nguồn cũ không đủ tải) hoặc **combo nền tảng CPU + Mainboard (+ RAM)** (nếu đổi socket/chuẩn RAM).
3. **Suy luận & Giải thích từ AI (Gemini $\rightarrow$ FPT AI Factory $\rightarrow$ Fallback):** Tái sử dụng `LlmClient` (`UC1`) với giới hạn cứng **12 giây** để sinh chẩn đoán tổng quan và giải thích lý do đề xuất từng phương án chỉ từ danh sách đã xác thực (không bịa sản phẩm); tự động chuyển sang giải thích kỹ thuật nội bộ khi không có API key hoặc timeout (`ai_fallback = true`).
4. **Thao tác 1 chạm:** Áp dụng phương án lên bản nháp PC Builder, hoặc **thêm riêng các món nâng cấp vào Giỏ hàng** (đúng luồng UC3 bước 8).

**Ngoài phạm vi:** Không tạo bảng DB mới, không tạo trang `/profile` riêng, không ép đăng nhập (tuân thủ `Guest-First` của `UC2` & `UC9`).

---

## 2. Sơ đồ Lớp & Sơ đồ Tuần tự Cục bộ

### 2.1. Class Diagram
```mermaid
classDiagram
    class PCBuilderController {
        +suggestUpgrades(UpgradeSuggestionRequest) ApiResponse~UpgradeSuggestionResponse~
    }
    class PCBuilderUpgradeService {
        +suggestUpgrades(UpgradeSuggestionRequest) UpgradeSuggestionResponse
        -evaluateSingleOrPsuCombo(...)
        -evaluatePlatformCombo(...)
        -classifyOutcome(...)
    }
    class BuildBottleneckAnalyzer {
        +analyze(List~Product~, Map~String,Integer~, PCBuilderEvaluateResponse, UpgradeGoal) BottleneckAnalysisDTO
        -computeUpgradePotential(...)
        -buildComponentAssessments(...)
    }
    class UpgradeAdviceAiNarrator {
        +narrate(BottleneckAnalysisDTO, List~UpgradeOptionDTO~, UpgradeSuggestionRequest, UpgradeOutcomeStatus, Long) NarrationResult
        -buildDeterministicFallback(...)
    }
    PCBuilderController --> PCBuilderUpgradeService
    PCBuilderUpgradeService --> PCBuilderRequestValidator
    PCBuilderUpgradeService --> PCBuilderEvaluationService
    PCBuilderUpgradeService --> BuildBottleneckAnalyzer
    PCBuilderUpgradeService --> CompatibilityService : UC6 Zero-Code
    PCBuilderUpgradeService --> ProductRepository : UC5 Catalog
    PCBuilderUpgradeService --> UpgradeAdviceAiNarrator
    UpgradeAdviceAiNarrator --> LlmClient : UC1 Gemini/FPT
```

### 2.2. Sequence Diagram
```mermaid
sequenceDiagram
    autonumber
    actor U as Người dùng
    participant UI as UpgradeAdvisorModal
    participant Ctrl as PCBuilderController
    participant Svc as PCBuilderUpgradeService
    participant An as BuildBottleneckAnalyzer
    participant RE as CompatibilityService (UC6)
    participant AI as UpgradeAdviceAiNarrator (LlmClient)

    U->>UI: Mở "Tư vấn nâng cấp", nhập Ngân sách & Mục tiêu
    UI->>Ctrl: POST /api/v1/pc-builder/upgrade-suggestions
    Ctrl->>Svc: suggestUpgrades(request)
    Svc->>Svc: Validate items & budget_vnd (500k..500M)
    Svc->>An: analyze(currentProducts, baseEval, goal)
    An-->>Svc: BottleneckAnalysisDTO (type, %, tier bars, potential)
    loop Ứng viên nâng cấp trong kho (active & in_stock)
        Svc->>RE: evaluateContexts(hypotheticalBuild)
        RE-->>Svc: CompatibilityResult (errors, warnings)
        alt Thiếu công suất PSU (WARNING)
            Svc->>RE: Thử ghép thêm PSU đủ tải trong ngân sách
        else Lỗi Socket CPU ↔ Mainboard (ERROR)
            Svc->>RE: Thử ghép combo CPU + Mainboard (+ RAM)
        end
    end
    Svc->>Svc: Xếp hạng top phương án & phân loại OutcomeStatus
    Svc->>AI: Sinh tóm tắt & giải thích (timeout 12s, cache 5p)
    alt LLM phản hồi JSON hợp lệ
        AI-->>Svc: ai_summary, option_explanations, ai_guidance (ai_fallback=false)
    else Không có key / Timeout / Lỗi
        AI-->>Svc: Giải thích kỹ thuật nội bộ (ai_fallback=true)
    end
    Svc-->>Ctrl: UpgradeSuggestionResponse
    Ctrl-->>UI: 200 OK ApiResponse
    UI-->>U: Hiển thị chẩn đoán + Lộ trình nâng cấp (Áp dụng / Thêm giỏ)
```

---

## 3. Logic Phân tích, Xếp hạng & Xử lý Ngoại lệ

### 3.1. Validation & Error Codes
* `current_items`: Kiểm tra qua `PCBuilderRequestValidator.validateEvaluateItems(items, true)` $\rightarrow$ rỗng ném `400 BUILDER_EMPTY_CONFIG`, vượt ngưỡng ném `RULE_CHECK_*` / `BUILDER_*`.
* `budget_vnd`: Bắt buộc nằm trong `[500_000, 500_000_000]` VNĐ $\rightarrow$ sai ném `400 BUILDER_UPGRADE_BUDGET_INVALID`.
* `goal`: `GAMING` | `CREATOR_WORKSTATION` | `OFFICE_MULTITASK` | `STREAMING` (mặc định `GAMING`).
* `goal_note`: Chuỗi tùy chọn tối đa 200 ký tự (cắt gọn & lọc ký tự điều khiển trước khi đưa vào prompt AI).
* `max_options`: Mặc định `3`, kẹp trong `[1, 5]`.

### 3.2. Thuật toán Chẩn đoán Điểm nghẽn (`BuildBottleneckAnalyzer`)
Sử dụng `benchmark_score` (`0..100`) và `specs` của linh kiện hiện có kết hợp kết quả `PCBuilderEvaluationService`:

| Ưu tiên | `BottleneckType` | Điều kiện kích hoạt | `bottleneck_slot` | Mức độ (`severity`) |
| :---: | :--- | :--- | :---: | :---: |
| 1 | `MISSING_GPU` | Không có GPU khi mục tiêu là `GAMING`/`CREATOR_WORKSTATION`/`STREAMING`, hoặc CPU không có đồ họa tích hợp (`integrated_graphics == false`) | `GPU` | `HIGH` |
| 2 | `PSU_HEADROOM_LOW` | Có PSU và (`psu_load_percent > 85%` hoặc `rated_wattage_w < recommended_psu_w` hoặc có cảnh báo PSU từ UC6) | `PSU` | `HIGH` |
| 3 | `GPU_BOUND` | Có CPU & GPU và `(cpu_score - gpu_score >= 6.0)` hoặc (`goal == GAMING` và `gpu_score < 82.0` và `gpu_score <= cpu_score`) | `GPU` | `HIGH` ($\Delta \ge 12$) / `MEDIUM` |
| 4 | `CPU_BOUND` | Có CPU & GPU và `(gpu_score - cpu_score >= 6.0)` hoặc (`goal == CREATOR_WORKSTATION` và `cpu_score < 84.0` và `cpu_score < gpu_score`) | `CPU` | `HIGH` ($\Delta \ge 12$) / `MEDIUM` |
| 5 | `RAM_LIMITED` | Tổng RAM `< 16GB` (mọi mục tiêu) hoặc `< 32GB` (`CREATOR_WORKSTATION`/`STREAMING`) | `RAM` | `HIGH` ($<16$GB) / `MEDIUM` |
| 6 | `STORAGE_LIMITED` | Thiếu SSD hoặc tổng dung lượng SSD `< 500GB` hoặc chỉ có `SSD_SATA` khi Mainboard còn khe `m2_slots` | `SSD_M2` | `MEDIUM` / `LOW` |
| 7 | `BALANCED` | Không rơi vào các điều kiện trên | `null` | `NONE` |

* **`bottleneck_percent` (`0..60`):**
  * `MISSING_GPU`: `45.0`.
  * `GPU_BOUND` / `CPU_BOUND`: `min(60.0, max(10.0, round(|cpu_score - gpu_score| * 2.2)))`.
  * `PSU_HEADROOM_LOW`: `min(50.0, max(15.0, round(max(0, psu_load_percent - 75) * 1.5)))`.
  * `RAM_LIMITED` / `STORAGE_LIMITED`: `20.0` (nếu `HIGH`: `30.0`).
  * `BALANCED`: `min(12.0, round(|cpu_score - gpu_score| * 1.0))` (hoặc `0.0` nếu chưa đủ CPU+GPU).
* **`upgrade_potential_score` (`0..100`):** Khởi điểm `50`; cộng điểm nếu Mainboard hỗ trợ `DDR5` (`+15`), `max_pcie_gen >= 4` (`+10`), `ram_slots >= 4` hoặc còn khe trống (`+8`), `m2_slots >= 2` (`+7`), PSU còn dư $\ge 25\%$ (`+10`), Case hỗ trợ `max_gpu_length_mm >= 320` (`+10`); trừ `20` nếu Mainboard dùng socket đã không còn CPU mạnh hơn trong kho.

### 3.3. Thuật toán Tìm & Xác thực Phương án Nâng cấp (`PCBuilderUpgradeService`)
1. **Xác định khe mục tiêu theo `BottleneckType` & `UpgradeGoal`:**
   * Khe chính = `bottleneck_slot` (nếu có); khe phụ = top 2 khe có thể tạo nâng cấp rõ rệt theo mục tiêu (VD: `GAMING` $\rightarrow$ `GPU`, `CPU`, `RAM`, `SSD_M2`; `CREATOR_WORKSTATION` $\rightarrow$ `CPU`, `RAM`, `GPU`, `SSD_M2`; `OFFICE_MULTITASK` $\rightarrow$ `RAM`, `SSD_M2`, `CPU`).
   * Mỗi khe chỉ xét ứng viên đang bán & còn hàng (`is_active = true`, `deleted_at IS NULL`, `stock_quantity > 0`) có điểm/dung lượng **vượt trội rõ rệt** so với linh kiện hiện tại (`benchmark_score >= current + 2.0`, hoặc RAM/SSD dung lượng lớn hơn, hoặc bổ sung khe đang trống).
2. **Mô phỏng & Tự động ghép linh kiện phụ trợ (Rule Engine Verified):**
   * **Đơn lẻ:** Thay/thêm ứng viên `C` vào bản sao cấu hình $\rightarrow$ gọi `CompatibilityService.evaluateContexts(...)` và `PCBuilderEvaluationService.evaluateFetchedProducts(...)`. Chấp nhận khi `errors.isEmpty()` và không phát sinh thiếu công suất nguồn (`psu_load_percent <= 85%` & không thêm cảnh báo PSU).
   * **Tự động ghép PSU (`UC3` bước 7):** Nếu `errors.isEmpty()` nhưng thiếu công suất PSU $\rightarrow$ tìm PSU rẻ nhất đang còn hàng có `rated_wattage_w >= new_recommended_psu_w` sao cho `C.price + PSU.price <= budget_vnd`, kiểm chứng lại qua Rule Engine (`errors.isEmpty()` và hết cảnh báo PSU) $\rightarrow$ xuất thành phương án **Combo 2 món (VD: VGA + Nguồn)**.
   * **Tự động ghép Nền tảng (`UC3` ngoại lệ 3b):** Nếu nâng `CPU` bị lỗi `ERROR` với `MOTHERBOARD` (khác socket) $\rightarrow$ tìm `MOTHERBOARD` tương thích rẻ nhất trong kho (ưu tiên giữ `memory_type` của RAM cũ; nếu không có thì ghép thêm bộ `RAM` rẻ nhất $\ge 16$GB cùng chuẩn) $\rightarrow$ kiểm chứng lại toàn cấu hình qua Rule Engine. Nếu tổng giá $\le$ `budget_vnd` thì đưa vào phương án **Combo Nâng cấp Nền tảng**; nếu vượt ngân sách thì ghi nhận `cheapest_platform_combo_vnd`.
3. **Phân loại kết quả (`UpgradeOutcomeStatus`) & Xử lý Ngoại lệ `3a` / `3b`:**
   * **`UPGRADE_AVAILABLE`:** Có $\ge 1$ phương án xác thực nằm trong `budget_vnd`. Xếp hạng theo: giảm nghẽn chính $\rightarrow$ cải thiện `balance_index` & `benchmark_gain` $\rightarrow$ không còn `WARNING` $\rightarrow$ hiệu năng/chi phí, trả về tối đa `max_options` phương án (khác nhau về tập sản phẩm).
   * **`ALREADY_BALANCED`:** `bottleneck_type == BALANCED` và không có nâng cấp cốt lõi nào tạo cải thiện rõ rệt (hoặc linh kiện đã ở nhóm đầu kho).
   * **`PLATFORM_END_OF_LIFE` (`3b`):** Có điểm nghẽn ở `CPU`/`GPU`, **không** có ứng viên đơn lẻ nào tương thích nền tảng hiện tại (Mainboard/Case), và combo nền tảng vượt `budget_vnd` (hoặc kho không đủ). Trả `minimum_recommended_budget_vnd` và gợi ý build cấu hình mới.
   * **`BUDGET_TOO_LOW` (`3a`):** Có phương án hợp lệ trong kho khi bỏ trần ngân sách, nhưng phương án rẻ nhất vượt `budget_vnd`. Trả `minimum_recommended_budget_vnd` và `additional_budget_needed_vnd = minCost - budget_vnd`.

### 3.4. Lớp Suy luận AI (`UpgradeAdviceAiNarrator`)
* Tái sử dụng `LlmClient` (chỉ phụ thuộc `LlmClient`, không tạo vòng phụ thuộc với `GeminiChatService`).
* Chuỗi model nhanh: `gemini-3.5-flash-lite` (5s) $\rightarrow$ `gemini-3.1-flash-lite` (5s) $\rightarrow$ FPT AI Factory (10s, model lấy từ `LlmClient.fptModel()`, cấu hình ở [dd-uc1-ai-chat.md](../dd-uc1-ai-chat.md) Mục 4.5); giới hạn tổng **12 giây** không đổi, nên FPT chỉ đủ giờ khi các model Gemini lỗi ngay chứ không treo; Caffeine cache 5 phút theo chữ ký `(build_signature, budget_vnd, goal, goal_note)`.
* Prompt yêu cầu trả về **duy nhất 1 khối JSON** (`summary`, `option_explanations`, `guidance`), ràng buộc AI chỉ giải thích đúng các `option_id` và tên sản phẩm đã được Rule Engine xác thực.
* Khi thiếu API key, timeout, lỗi HTTP hoặc JSON không hợp lệ $\rightarrow$ `ai_fallback = true` và trả văn bản giải thích kỹ thuật tiếng Việt sinh từ dữ liệu thực (`BuildBottleneckAnalyzer` + `CompatibilityResult`), **không bao giờ trả 500**.

---

## 4. Đặc tả REST API

| Method | Endpoint | Phân quyền | Mục đích |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/pc-builder/upgrade-suggestions` | Public (Guest & User) | Phân tích điểm nghẽn và đề xuất lộ trình nâng cấp đã xác thực Rule Engine + AI |

**Request Body:**
```json
{
  "current_items": [
    { "product_id": "e0000001-0000-0000-0000-000000000002", "quantity": 1, "slot_code": "CPU" },
    { "product_id": "e0000001-0000-0000-0000-000000000016", "quantity": 1, "slot_code": "GPU" }
  ],
  "budget_vnd": 12000000,
  "goal": "GAMING",
  "goal_note": "Chơi mượt Cyberpunk 2077 2K",
  "max_options": 3
}
```

**Response Body (`200 OK` bọc trong `ApiResponse`):**
```json
{
  "success": true,
  "status_code": 200,
  "data": {
    "outcome_status": "UPGRADE_AVAILABLE",
    "budget_vnd": 12000000,
    "goal": "GAMING",
    "analysis": {
      "bottleneck_type": "GPU_BOUND",
      "bottleneck_severity": "MEDIUM",
      "bottleneck_slot": "GPU",
      "bottleneck_percent": 18.5,
      "balance_index": 76,
      "balance_label": "KHÁ TỐT",
      "estimated_tdp_w": 295.0,
      "recommended_psu_w": 550,
      "selected_psu_wattage_w": 550,
      "psu_load_percent": 53.6,
      "upgrade_potential_score": 85,
      "platform_aging": false,
      "headline": "Phát hiện điểm nghẽn đồ họa (GPU Bound)",
      "component_assessments": [
        {
          "slot_code": "CPU",
          "product_id": "...",
          "product_name": "Intel Core i5-13600K",
          "benchmark_score": 89.0,
          "tier_label": "TẦM TRUNG CAO",
          "is_bottleneck": false,
          "note": "Đủ sức gánh VGA tầm trung-cao"
        }
      ]
    },
    "options": [
      {
        "option_id": "OPT-1",
        "priority_rank": 1,
        "title": "Nâng cấp Card đồ họa + Nguồn công suất cao hơn",
        "badge": "ƯU TIÊN #1 · GIẢI QUYẾT NGHẼN",
        "is_combo": true,
        "total_upgrade_cost_vnd": 11480000,
        "remaining_budget_vnd": 520000,
        "rule_engine_verified": true,
        "remaining_warnings_count": 0,
        "score_gain": 11.5,
        "before_metrics": { "balance_index": 76, "estimated_tdp_w": 295.0, "recommended_psu_w": 550 },
        "after_metrics": { "balance_index": 94, "estimated_tdp_w": 390.0, "recommended_psu_w": 650 },
        "actions": [
          {
            "action_type": "REPLACE",
            "slot_code": "GPU",
            "current_product_id": "...",
            "current_product_name": "...",
            "recommended_product": { "product_id": "...", "name": "...", "price": 9990000, "benchmark_score": 91.0, "in_stock": true },
            "quantity": 1,
            "reason_tag": "Giải quyết điểm nghẽn GPU"
          }
        ],
        "compatibility_notes": ["Nguồn mới 650W đáp ứng 60% tải", "Chiều dài GPU vừa khoang Case"],
        "ai_explanation": "..."
      }
    ],
    "minimum_recommended_budget_vnd": null,
    "additional_budget_needed_vnd": null,
    "ai_summary": "...",
    "ai_guidance": null,
    "ai_fallback": false,
    "evaluation_time_ms": 420.5
  }
}
```

---

## 5. Thiết kế Giao diện Frontend (Trong `PCBuilderPage`)

* **Điểm mở (`PCBuilderPage.tsx` & `RuleDiagnosticsSidebar.tsx`):** Nút **`Tư vấn nâng cấp`** (icon `TrendingUp` / `Sparkles`), bật khi cấu hình có $\ge 1$ linh kiện; mở `UpgradeAdvisorModal`.
* **`UpgradeAdvisorModal.tsx`:**
  1. **Thanh nhập liệu:** Chọn ngân sách (input số + chip nhanh `3tr`, `5tr`, `10tr`, `15tr`, `25tr`), chọn 4 mục tiêu (`Gaming`, `Đồ họa / Render`, `Streaming`, `Văn phòng & Đa nhiệm`), ô ghi chú nhu cầu tùy chọn, nút **"Phân tích & Đề xuất"**.
  2. **`BottleneckSummaryPanel.tsx`:** 4 thẻ KPI (Chỉ số cân bằng, Điểm nghẽn hiện tại, Tải nguồn ước tính, Tiềm năng nâng cấp), thanh phân khúc từng linh kiện (đánh dấu đỏ linh kiện nghẽn), và hộp chẩn đoán (`ai_fallback` và `evaluation_time_ms` chỉ có trong API, không hiển thị).
  3. **Khu vực kết quả theo `outcome_status`:**
     * `UPGRADE_AVAILABLE`: Lưới thẻ `UpgradeOptionCard` có badge **`Đã kiểm tra tương thích`**, liệt kê các món `THAY THẾ` / `BỔ SUNG` (kèm tag `Combo đi kèm PSU` / `Combo nền tảng` khi `is_combo = true`), so sánh Trước $\rightarrow$ Sau, giải thích AI, và 2 nút:
       * **`Áp dụng vào PC Builder`:** Cập nhật thẳng bản nháp (`selectProduct` / `replaceSlotProduct`), đóng modal và hiển thị toast xác nhận.
       * **`Thêm món nâng cấp vào Giỏ hàng`:** Đưa đúng các `recommended_product` của phương án đó vào `useCartStore` (`addBuildBundle` + `syncBuildBundle`) và mở `AddToCartSuccessModal`.
     * `BUDGET_TOO_LOW`: Khung cảnh báo vàng kèm số tiền cần tích lũy thêm + nút bấm nhanh **"Thử với mức tối thiểu X₫"**.
     * `ALREADY_BALANCED`: Khung xanh thông báo cấu hình đã cân bằng tối ưu.
     * `PLATFORM_END_OF_LIFE`: Khung cảnh báo đề xuất nâng cấp trọn bộ / bắt đầu cấu hình mới + nút **"Xóa nháp để build mới"**.
* **Offline Fallback (`upgradeOfflineAnalyzer.ts`):** Khi Backend không chạy ở Local Dev, `pcBuilderService.getUpgradeSuggestions(...)` tự động phân tích điểm nghẽn và chạy mô phỏng trên `MOCK_PRODUCTS` + `evaluateBuildOffline(...)` để giao diện vẫn hoạt động đầy đủ. Server trả lỗi thì hiện câu lỗi và xóa phương án của lần phân tích trước ([dd-uc2-api-errors.md](dd-uc2-api-errors.md) Mục 4.3, `TC-UC3-16`).

---

## 6. Kịch bản Kiểm thử (`TC-UC3-01` $\rightarrow$ `TC-UC3-15`, `TC-UC3-17`)

| Mã TC | Lớp test | Kịch bản kiểm thử | Kết quả kỳ vọng |
| :--- | :--- | :--- | :--- |
| `TC-UC3-01` | `BuildBottleneckAnalyzerTest` | CPU mạnh (92) + GPU yếu (78.5), mục tiêu `GAMING` | `GPU_BOUND`, `bottleneck_slot = GPU`, `bottleneck_percent >= 20`, đánh dấu GPU `is_bottleneck = true` |
| `TC-UC3-02` | `BuildBottleneckAnalyzerTest` | GPU mạnh (96) + CPU yếu (80), mục tiêu `CREATOR_WORKSTATION` | `CPU_BOUND`, `bottleneck_slot = CPU` |
| `TC-UC3-03` | `BuildBottleneckAnalyzerTest` | Không có GPU, mục tiêu `GAMING` | `MISSING_GPU`, `severity = HIGH`, `bottleneck_slot = GPU` |
| `TC-UC3-04` | `BuildBottleneckAnalyzerTest` | PSU tải > 85% / có cảnh báo PSU | `PSU_HEADROOM_LOW`, `severity = HIGH`, `bottleneck_slot = PSU` |
| `TC-UC3-05` | `BuildBottleneckAnalyzerTest` | CPU & GPU cân bằng, RAM $\ge 16$GB, SSD $\ge 500$GB, PSU dư tải | `BALANCED`, `severity = NONE` |
| `TC-UC3-06` | `PCBuilderUpgradeServiceTest` | Budget đủ nâng cấp GPU đơn lẻ tương thích | `UPGRADE_AVAILABLE`, `options` không rỗng, `rule_engine_verified = true`, `total_upgrade_cost_vnd <= budget_vnd` |
| `TC-UC3-07` | `PCBuilderUpgradeServiceTest` | Nâng GPU mới làm vượt tải PSU cũ, ngân sách đủ mua thêm PSU mới | Trả phương án combo `is_combo = true` gồm `GPU + PSU`, `remaining_warnings_count = 0` |
| `TC-UC3-08` | `PCBuilderUpgradeServiceTest` | Nâng CPU khác socket Mainboard cũ, ngân sách đủ combo CPU + Mainboard | Trả phương án combo `CPU + MOTHERBOARD` (và `RAM` nếu đổi DDR), `rule_engine_verified = true` |
| `TC-UC3-09` | `PCBuilderUpgradeServiceTest` | Ngân sách quá thấp (`1.000.000đ`) cho dàn đang nghẽn GPU (Ngoại lệ 3a) | `BUDGET_TOO_LOW`, có `minimum_recommended_budget_vnd > budget_vnd` và `additional_budget_needed_vnd > 0` |
| `TC-UC3-10` | `PCBuilderUpgradeServiceTest` | Nền tảng cũ hết CPU tương thích, combo nền tảng vượt ngân sách (Ngoại lệ 3b) | `PLATFORM_END_OF_LIFE`, có thông điệp gợi ý build mới / mức ngân sách combo |
| `TC-UC3-11` | `PCBuilderUpgradeServiceTest` | Đầu vào rỗng hoặc `budget_vnd < 500.000` | Ném `BUILDER_EMPTY_CONFIG` (400) hoặc `BUILDER_UPGRADE_BUDGET_INVALID` (400) |
| `TC-UC3-12` | `UpgradeAdviceAiNarratorTest` | LLM trả JSON hợp lệ vs LLM không có key / timeout | Trường hợp 1: `ai_fallback = false`, điền đúng explanation; Trường hợp 2: `ai_fallback = true`, có lời giải thích dự phòng không crash |
| `TC-UC3-13` | `UpgradeAdvisorModal.test.tsx` | Nhập ngân sách & mục tiêu $\rightarrow$ hiển thị KPI nghẽn & thẻ phương án | Render đúng KPI, badge `Đã kiểm tra tương thích`, bảng so sánh Trước/Sau |
| `TC-UC3-14` | `UpgradeAdvisorModal.test.tsx` | Bấm **"Áp dụng vào PC Builder"** & **"Thêm món nâng cấp vào Giỏ hàng"** | Cập nhật đúng slot trong `usePCBuilderStore` và thêm đúng món nâng cấp vào `useCartStore` |
| `TC-UC3-15` | `UpgradeAdvisorModal.test.tsx` + `upgradeOfflineAnalyzer.test.ts` | Render trạng thái `BUDGET_TOO_LOW`, `ALREADY_BALANCED`, `PLATFORM_END_OF_LIFE` và luồng offline fallback | Hiển thị đúng banner, nút thử mức tối thiểu hoạt động, offline analyzer trả kết quả hợp lệ |
| `TC-UC3-17` | `UpgradeAdviceAiNarratorTest` | Hai model Gemini lỗi `503`, FPT trả JSON hợp lệ; sau đó FPT cũng lỗi | Lần đầu: gọi FPT với đúng model của `fptModel()`, `ai_fallback = false`; lần sau: `ai_fallback = true`, không ném lỗi |
