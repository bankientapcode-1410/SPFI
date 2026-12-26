# SUB-DD `7.5.7`: Bản lưu Cấu hình & Mã Cấu hình (gộp PC Profile vào PC Builder)

> **Agent Context Card (Đọc nhanh phạm vi trước khi code)**
> * **Parent DD:** [dd-uc2-pc-builder.md](../dd-uc2-pc-builder.md) *(chỉ đọc Mục 2 Shared Contracts & Mục 3.1 Write Lock khi cần)*
> * **WBS:** `7.5.7` — 5 bản lưu cấu hình (Guest: trình duyệt, User: tài khoản), sao chép & nhập mã cấu hình, gỡ mục `PC Profile`
> * **Owned Files (Backend):** `V16__saved_pc_builds.sql`, `pcbuilder/controller/SavedBuildController.java`, `service/SavedBuildService.java`, `model/StockIssueType.java`, `repository/{SavedBuildRepository,SavedBuildComponentRepository}.java`, `entity/{SavedBuild,SavedBuildComponent}.java`, `dto/request/SaveBuildRequest.java`, `dto/response/SavedBuildDTO.java`
> * **Owned Files (Frontend):** `features/pc-builder/utils/{buildCode,savedBuildFormat}.ts`, `features/pc-builder/hooks/useDraftSources.ts` (mở bản lưu / mã / link và hỏi trước khi thay nháp), `utils/clipboard.ts`, `stores/useSavedBuildsStore.ts`, `services/savedBuildService.ts`, `features/pc-builder/components/{SavedBuildsPanel,SaveBuildModal,ImportBuildCodeModal,ReplaceDraftModal,BuilderDialog,BuildCodeField}.tsx`
> * **File dùng chung được phép sửa (Write Lock Master §3.1):** `ErrorCode.java`, `builder.types.ts`, `usePCBuilderStore.ts`, `PCBuilderPage.tsx`, `BuilderBottomBar.tsx`, `App.tsx`; riêng cho §3.7: `ProductRepository.java`, `StockIssueDTO.java`, `PCBuilderEvaluationService.java`, `PCBuilderCartService.java`, `PCBuilderCandidateService.java`, `PCBuilderQuickFixService.java`, `BuilderSlotList.tsx`, `BuilderSlotRow.tsx`, `CartCompatibilityBanner.tsx`
> * **Shared / Read-only Dependencies:** `PCBuilderRequestValidator`, `POST /pc-builder/resolve` (`7.5.6`), `CurrentUserResolver` (`UC4`), `UserRepository` & `useAuthStore` (`UC0`)
> * **Test Target:** `SavedBuildServiceTest`, `SavedBuildControllerTest`, `buildCode.test.ts`, `useSavedBuildsStore.test.ts`, `PCBuilderPage.savedBuilds.test.tsx`, `App.header.test.tsx`, `PCBuilderEvaluationServiceTest`, `PCBuilderCartServiceTest`, `CartPage.test.tsx` (`TC-UC2-35` $\rightarrow$ `TC-UC2-57`)

---

## 1. Mục tiêu & Phạm vi

`PC Profile` (UC3) chưa từng được code: menu trỏ tới `/#profile` không có trang, hai bảng `pc_profiles` và `profile_components` (`V1`) không có code nào đọc hoặc ghi. Phần "lưu cấu hình" của nó được chuyển thành bản lưu ngay trong PC Builder.

### 1.1. Quyết định đã chốt với User (2026-12-24)

| # | Vấn đề | Quyết định |
| :---: | :--- | :--- |
| 1 | Phân tích nghẽn cổ chai & gợi ý nâng cấp bằng AI (UC3) | Để lại làm sau, ghi nhận là chức năng tương lai của PC Builder |
| 2 | Mô hình lưu | 1 bản nháp tự lưu + 5 ô lưu có đặt tên |
| 3 | Nơi lưu | Guest: `localStorage`. User: theo tài khoản (DB). Mỗi bên tối đa 5 bản |
| 4 | Khi Guest đăng nhập | Tách riêng hoàn toàn, không gộp. Đăng xuất thì thấy lại bản của Guest |
| 5 | Bản nháp khi đăng nhập / đăng xuất | Giữ chung trên trình duyệt, không đổi |
| 6 | Bấm "Lưu cấu hình" | Chọn 1 trong 5 ô; ô đã có thì xác nhận rồi ghi đè |
| 7 | Copy | Chép mã vào bộ nhớ tạm. Nhập mã thì cấu hình được đưa lên bản nháp |
| 8 | Dạng mã | Chuỗi dài tự chứa dữ liệu, không cần bảng DB |
| 9 | Chỗ đặt nút "Sao chép mã" | Trên từng bản lưu và trên thanh dưới (bản nháp) |
| 10 | Nút "Chia sẻ" tạo link | Bỏ. Link `/builder?items=` đã có vẫn mở được |
| 11 | Mở bản lưu / nhập mã khi nháp chưa lưu | Hỏi: lưu nháp rồi thay / thay luôn / hủy |
| 12 | Menu header | Bỏ `PC Profile`, còn 4 mục |
| 13 | Món ngừng bán / hết hàng | Vẫn nằm trong Builder, có thông báo, bị chặn khi thêm vào giỏ (§3.7) |
| 14 | Thay đổi từ Giỏ hàng | Không tác động đến bản nháp hay bản lưu trong Builder (§3.8) |
| 15 | Nút ở trang Xác nhận đơn hàng & link `?items=` cũ | Hỏi trước khi thay nháp, giống mục 11 |

### 1.2. Ngoài phạm vi
Tab bản lưu trong trang Tài khoản, đổi tên riêng lẻ (đổi được khi ghi đè), đồng bộ bản nháp lên server, link công khai cho bản lưu.

---

## 2. Sơ đồ Cục bộ

### 2.1. Class Diagram
```mermaid
classDiagram
    class SavedBuildController {
        +listMyBuilds(Authentication) ApiResponse~List~SavedBuildDTO~~
        +saveBuild(int slotNo, SaveBuildRequest, Authentication) ApiResponse~SavedBuildDTO~
        +deleteBuild(int slotNo, Authentication) ApiResponse~Void~
    }
    class SavedBuildService {
        +int MAX_SLOTS = 5
        +list(String userId) List~SavedBuildDTO~
        +save(String userId, int slotNo, SaveBuildRequest) SavedBuildDTO
        +delete(String userId, int slotNo) void
    }
    class SavedBuild {
        <<Entity pc_profiles>>
        String profileId
        String userId
        Integer slotNo
        String profileName
        Long savedTotalPrice
        LocalDateTime updatedAt
    }
    class SavedBuildComponent {
        <<Entity profile_components>>
        String componentId
        String profileId
        String productId
        Integer quantity
    }
    class useSavedBuildsStore {
        +SavedBuild[] builds
        +status idle|loading|ready|error
        +load() Promise
        +save(slotNo, name, items, overwrite) Promise
        +remove(slotNo) Promise
    }
    class buildCode {
        +encodeBuildCode(BuildItemInput[]) string
        +decodeBuildCode(string) DecodeResult
    }
    SavedBuildController --> SavedBuildService
    SavedBuildService --> PCBuilderRequestValidator
    SavedBuildService --> ProductRepository
    SavedBuildService --> UserRepository : findByIdForUpdate
    SavedBuildService --> SavedBuild
    SavedBuild "1" --> "1..30" SavedBuildComponent
    useSavedBuildsStore ..> SavedBuildController : User
    useSavedBuildsStore ..> localStorage : Guest
```

### 2.2. Sequence Diagram: Lưu cấu hình
```mermaid
sequenceDiagram
    autonumber
    actor U as Khách
    participant M as SaveBuildModal
    participant S as useSavedBuildsStore
    participant LS as localStorage
    participant API as SavedBuildController / Service
    participant DB as MySQL

    U->>M: Nhập tên, chọn ô (ô có sẵn thì xác nhận ghi đè)
    M->>S: save(slotNo, name, items, overwrite)
    alt Guest
        S->>LS: Đọc lại danh sách mới nhất rồi ghi ô slotNo
        LS-->>S: OK / lỗi hết dung lượng
    else User
        S->>API: PUT /api/v1/users/me/pc-builds/{slotNo}
        API->>API: Validate tên, ô 1..5, linh kiện
        API->>DB: Khóa dòng users của người lưu, rồi đọc ô (user_id, slot_no)
        alt Ô đã có và overwrite = false
            API-->>S: 409 SAVED_BUILD_SLOT_OCCUPIED
            S->>API: Tải lại danh sách để khách chọn lại
        else Ghi được
            API->>DB: Ghi pc_profiles + thay toàn bộ profile_components
            API-->>S: 200 SavedBuildDTO
        end
    end
    S-->>M: Cập nhật panel, đánh dấu nháp "đã lưu"
```

### 2.3. Luồng: Mở bản lưu / Nhập mã
```mermaid
flowchart TD
    A(["Mở bản lưu / Dán mã / Link ?items="]) --> B{"Là mã?"}
    B -- "Có" --> C{"Giải mã hợp lệ?"}
    C -- "Không" --> C1["Báo lỗi ngay trong hộp thoại, nháp giữ nguyên"]
    C -- "Có" --> D
    B -- "Không" --> D{"Nháp có linh kiện chưa lưu?"}
    D -- "Có" --> E["ReplaceDraftModal"]
    E -- "Hủy" --> Z(["Giữ nguyên nháp"])
    E -- "Lưu nháp rồi thay" --> F["SaveBuildModal"] --> G
    E -- "Thay luôn" --> G
    D -- "Không" --> G["POST /pc-builder/resolve"]
    G --> H{"Có linh kiện nào tồn tại trong DB?"}
    H -- "Không / mất mạng" --> Z
    H -- "Có" --> I["loadFromResolved vào nháp, giữ cả món ngừng bán / hết hàng và gắn thông báo"]
```

---

## 3. Thiết kế Logic

### 3.1. Mã cấu hình (`buildCode.ts`)

Mã chỉ chứa `product_id` và số lượng. **Không** chứa tên bản lưu, giá hay thông tin người dùng.

* **Dạng chuỗi:** `SPC1.` + Base64URL (không padding) của mảng byte. `SPC1` là phiên bản định dạng.
* **Bố cục byte:**

| Phần | Kích thước | Nội dung |
| :--- | :--- | :--- |
| Số linh kiện | 1 byte | `1..30` |
| Mỗi linh kiện: byte cờ | 1 byte | bit 0–3 = `quantity - 1`; bit 7 = `1` nếu ID không phải UUID hex chữ thường; bit 4–6 = `0` |
| Mỗi linh kiện: ID dạng UUID | 16 byte | UUID bỏ dấu `-` |
| Mỗi linh kiện: ID dạng khác | 1 byte độ dài (`1..64`) + ASCII | Cần vì dữ liệu mẫu có ID như `g0000001-...` không phải hex |
| Checksum | 2 byte | CRC-16/CCITT-FALSE của toàn bộ byte đứng trước, big-endian |

* **Độ dài đo được trên bản thử:** 8 linh kiện 191 ký tự (UUID) đến 415 ký tự (ID không phải hex); tối đa lý thuyết 2.649 ký tự. Giới hạn ô nhập: 4.096 ký tự.
* **Vector kiểm thử:** `[e0000001-0000-0000-0000-000000000001 ×1, g0000001-0000-0000-0000-000000000001 ×2]` $\rightarrow$ `SPC1.AgDgAAABAAAAAAAAAAAAAAABgSRnMDAwMDAwMS0wMDAwLTAwMDAtMDAwMC0wMDAwMDAwMDAwMDH-Rw`
* **Giải mã:** bỏ mọi khoảng trắng và xuống dòng, rồi kiểm tra lần lượt tiền tố, Base64URL, checksum, số lượng linh kiện, độ dài khớp tuyệt đối, ID không trùng.

| Lỗi (`DecodeResult.reason`) | Thông báo |
| :--- | :--- |
| `EMPTY` | "Vui lòng dán mã cấu hình" |
| `UNSUPPORTED_VERSION` (`SPC` + số khác `1`) | "Mã này được tạo từ phiên bản mới hơn, vui lòng tải lại trang" |
| `INVALID_FORMAT` | "Đây không phải mã cấu hình SmartPC" |
| `CORRUPTED` (đúng tiền tố nhưng sai ký tự, checksum hoặc độ dài) | "Mã bị thiếu hoặc sai ký tự, vui lòng sao chép lại toàn bộ mã" |

Checksum chỉ để phát hiện chép thiếu hoặc sai, không phải chữ ký bảo mật. Mọi linh kiện đọc từ mã đều đi qua `/resolve` để server kiểm tra lại, giá luôn lấy từ DB.

### 3.2. Bản nháp & trạng thái "đã lưu" (`usePCBuilderStore`)
* Thêm vào phần persist của `smartpc_builder_v1`:
  * `activeBuild: { owner: string; slot_no: number; name: string; signature: string } | null` — ô đang mở. `owner` là `'guest'` hoặc `user_id`; `signature` là chuỗi `product_id:qty` sắp xếp theo ID của bản lưu tại lần lưu hoặc mở gần nhất.
* **Nháp chưa lưu** = có linh kiện và chữ ký hiện tại khác `activeBuild.signature`. Cấu hình vừa nạp từ mã hoặc link chưa gắn với ô nào nên cũng là chưa lưu. Trạng thái này được tính ra khi cần, không lưu riêng.
* Đăng nhập, đăng xuất hoặc đổi tài khoản: giữ nguyên linh kiện, đặt `activeBuild = null`, vì ô đó thuộc về chủ khác. Nháp khi đó được coi là chưa lưu nên không bị thay âm thầm.
* Xóa bản lưu đang mở: linh kiện trên nháp giữ nguyên, `activeBuild` về `null`. `clearBuild()` cũng vậy.
* Mỗi lần danh sách bản lưu được tải lại: ô đang mở không còn, hoặc nội dung đã bị thay từ tab hay máy khác, thì `activeBuild` về `null`.

### 3.3. Kho bản lưu (`useSavedBuildsStore`)
* **Guest:** khóa `smartpc_saved_builds_v1`, nội dung `{ version: 1, builds: SavedBuild[] }`.
  * Trước mỗi lần ghi phải đọc lại `localStorage`, và nghe sự kiện `storage`, để hai tab không ghi đè lẫn nhau.
  * Dữ liệu hỏng thì bỏ phần tử sai cấu trúc, giữ phần tử hợp lệ. Ghi thất bại (hết dung lượng, bị chặn) thì báo lỗi và không báo "đã lưu".
* **User:** chỉ dùng API, không ghi bản sao xuống `localStorage`. API lỗi thì hiện lỗi kèm nút "Thử lại", **không** tự chuyển sang lưu như Guest.
* **Chuyển phiên:** theo dõi `user_id` của `useAuthStore`; khi đổi thì xóa danh sách trong bộ nhớ rồi tải theo chủ mới. Phản hồi API về trễ của chủ cũ bị bỏ qua.
* Tuyệt đối không xóa `smartpc_saved_builds_v1` khi đăng nhập hay đăng xuất.
* **Kiểu dùng chung** cho cả hai nguồn: `{ slot_no, name, items: BuildItemInput[], items_count, saved_total_price, updated_at }`. `saved_total_price` là giá lúc lưu; giá hiện hành chỉ có sau khi mở. `updated_at` là thời điểm ISO-8601 dạng UTC (có `Z`) ở cả hai nguồn, để giờ hiển thị đúng dù backend chạy ở múi giờ khác (container Docker chạy UTC).

### 3.4. Quy tắc Backend (`SavedBuildService.save`, `@Transactional`)
1. `slotNo` ngoài `1..5` $\rightarrow$ `400 SAVED_BUILD_INVALID_SLOT`. Tên sau khi trim dài `1..60` ký tự, sai $\rightarrow$ `400 VALIDATION_ERROR`.
2. `PCBuilderRequestValidator.validateEvaluateItems(items, true)`: rỗng, quá 30 sản phẩm, số lượng ngoài `1..16` hoặc sai khe đều dùng lại mã lỗi hiện có.
3. `ProductRepository.findAllWithCategoryByIds(ids)` (§3.7): có ID không tồn tại $\rightarrow$ `409 BUILDER_PRODUCT_UNAVAILABLE`. Sản phẩm đã ngừng bán **vẫn lưu được**, khi mở lại vẫn còn trong Builder kèm thông báo (§3.7).
4. Cấu hình đang có xung đột hoặc hết hàng vẫn lưu được. Việc chặn chỉ áp dụng khi thêm vào giỏ (`7.5.4`).
5. `saved_total_price` do server tính từ giá DB, không nhận từ client.
6. Câu lệnh đầu tiên của transaction là khóa dòng `users` của người lưu (`UserRepository.findByIdForUpdate`), sau đó mới đọc ô. Không dùng `FOR UPDATE` trên ô, vì ô trống chưa có dòng nào để khóa: InnoDB chỉ đặt gap lock, hai request cùng lưu sẽ deadlock và trả `500`. Ô đã có mà `overwrite = false` $\rightarrow$ `409 SAVED_BUILD_SLOT_OCCUPIED`. Trường hợp này xảy ra khi khách vừa lưu ở máy khác.
7. Ghi đè: xóa `profile_components` cũ bằng `@Modifying(flushAutomatically = true, clearAutomatically = true)` rồi chèn mới, đồng thời đặt lại `updated_at` tường minh vì đổi linh kiện không làm đổi dòng cha.
8. Hai request cùng lưu vào một ô trống: request sau chờ khóa ở mục 6 rồi thấy ô đã có, trả `409 SAVED_BUILD_SLOT_OCCUPIED`. Ràng buộc `UNIQUE` là lớp chặn cuối, vi phạm cũng đổi thành mã lỗi này.
9. `items_count` là số linh kiện khác nhau (số dòng trong `items`), không cộng số lượng. Guest tính giống vậy.

`user_id` luôn lấy từ `CurrentUserResolver`, không nhận từ request, nên không thể đọc hay ghi bản lưu của người khác.

### 3.5. Giao diện
* **Khối đầu trang `/builder`:** thêm nút `Lưu cấu hình` và `Nhập mã`. Khi nháp gắn với một ô, hiện `Đang mở: <tên>` kèm nhãn `Chưa lưu thay đổi` nếu nháp đã khác bản lưu.
* **`SavedBuildsPanel`** nằm dưới khối đầu trang, tiêu đề `Cấu hình đã lưu (n/5)`, thu gọn được, luôn hiện đủ 5 ô. Ô có dữ liệu gồm tên, số món, `Giá lúc lưu`, ngày lưu và nút `Mở`, `Sao chép mã`, `Xóa` (xóa phải xác nhận).
  * Guest: *"Bản lưu nằm trên trình duyệt này. Xóa dữ liệu trình duyệt sẽ mất bản lưu."*
  * User mà trình duyệt đang có bản của Guest: *"Bản lưu khi chưa đăng nhập vẫn còn trên trình duyệt này, đăng xuất để xem lại."*
* **`SaveBuildModal`:** ô nhập tên và 5 ô chọn. Chọn sẵn ô đang mở, nếu không có thì ô trống đầu tiên. Đủ 5 bản và không có ô đang mở thì khách phải tự chọn ô để ghi đè. Khi mở từ "Lưu nháp rồi thay", ô chứa bản sắp mở bị khóa để không ghi đè lên chính bản đó.
* **`BuilderBottomBar`:** thay nút `Chia sẻ` bằng `Sao chép mã` (`data-testid="builder-copy-code-btn"`), bỏ prop `onShareBuild`. Nếu trình duyệt chặn bộ nhớ tạm thì hiện mã trong ô chỉ đọc để khách tự chép.
* **`PCBuilderPage`:** xóa `handleShareBuild`. **Giữ** phần đọc `?items=` cho trang Xác nhận đơn hàng và link cũ, nhưng đi qua `ReplaceDraftModal` khi nháp chưa lưu. Khách chọn hủy thì giữ nguyên nháp và xóa `?items=` khỏi URL.
* **`App.tsx`:** bỏ mục `PC Profile` ở Tầng 2, dòng `Phân tích nghẽn cổ chai PC Profile` ở footer và import `Bot`.
* **Sửa chữ có nhắc `PC Profile`:** tooltip `BuilderTelemetryBar.tsx`, `AuthPage.tsx`, `AdminRuleListPage.tsx`.

### 3.6. Xử lý khi không nạp được linh kiện
* `dropped_product_ids` từ nay chỉ chứa ID **không tồn tại trong DB** (mã bị sửa hoặc dữ liệu từ môi trường khác). Món ngừng bán không còn nằm ở đây.
* `resolved_items` rỗng $\rightarrow$ giữ nguyên nháp và báo lỗi, không thay bằng cấu hình trống.
* `evaluation.is_offline_mock = true` và có `dropped_product_ids` $\rightarrow$ báo "Không kết nối được máy chủ", giữ nguyên nháp.
* `/resolve` trả lỗi $\rightarrow$ báo `Không thể mở <nguồn>.` kèm lý do của server, giữ nguyên nháp ([dd-uc2-api-errors.md](dd-uc2-api-errors.md) Mục 4.3).

### 3.7. Giữ món ngừng bán / hết hàng trong Builder
**Hiện trạng:** món hết hàng đã được giữ lại và chặn (`BLOCKED_OUT_OF_STOCK`) nhưng từng dòng chưa nêu lý do. Món ngừng bán (`is_active = false` hoặc `deleted_at` có giá trị) bị `/resolve` gỡ khỏi cấu hình, còn `/evaluate` thì bỏ qua khi tính giá và tương thích.

**Thiết kế:** xử lý món ngừng bán giống món hết hàng.
1. `ProductRepository` thêm `findAllWithCategoryByIds(ids)`, giống query hiện có nhưng không lọc `is_active` và `deleted_at`.
2. `/evaluate`, `/resolve`, và phần nạp **các món đang có trong cấu hình** của `/candidates`, `/quick-fix` chuyển sang query này, để kiểm tra tương thích giống nhau ở mọi nơi. Danh sách **ứng viên** để chọn mới hoặc thay thế vẫn chỉ gồm món đang bán.
3. `StockIssueDTO` thêm `issue_type`: `OUT_OF_STOCK` | `INSUFFICIENT_STOCK` | `DISCONTINUED`. Món ngừng bán có `available_stock = 0`, `reason = "Sản phẩm đã ngừng kinh doanh"`, bất kể số tồn trong DB.
4. Có `stock_issues` thì `gate_status = BLOCKED_OUT_OF_STOCK` như hiện nay. Giá và tương thích vẫn tính cả món này, để khách thấy đúng cấu hình đã ráp.
5. `/add-to-cart` **không đổi**: vẫn chỉ nạp món đang bán và trả `409 BUILDER_PRODUCT_UNAVAILABLE` hoặc `409 PROD_OUT_OF_STOCK`, nên không thể lách qua giao diện.

**Giao diện:**
* `BuilderSlotRow`: nhãn và dòng thông báo lấy từ `stock_issues` của lần đánh giá mới nhất: `Ngừng kinh doanh`, `Hết hàng`, hoặc `Chỉ còn n sản phẩm`. Chỉ dùng `product.in_stock` khi chưa có kết quả đánh giá. Món ngừng bán không gắn link sang trang chi tiết. Nút đổi và xóa món vẫn dùng bình thường.
* `BuilderBottomBar`: nút thêm vào giỏ bị khóa, nhãn đổi thành `Có n linh kiện hết hàng / ngừng bán`.
* Mở bản lưu, nhập mã hoặc mở link có món loại này: hiện một thông báo đầu trang nêu số món cần thay.

### 3.8. Giỏ hàng không tác động đến Builder
* Đổi số lượng, bỏ chọn, xóa món trong giỏ và thanh toán không ghi vào `usePCBuilderStore` hay `useSavedBuildsStore`. Hiện nay đã đúng như vậy, `TC-UC2-56` giữ cho không bị phá vỡ.
* Nút `Mở PC Builder` ở đầu trang Giỏ hàng: giữ nguyên, chỉ mở `/builder`.
* Hai nút trong khung cảnh báo xung đột (`Chỉnh sửa trong PC Builder`, `Tối ưu trong PC Builder`, chỉ hiện khi giỏ có xung đột): hiện mở `builder_fix_url` dạng `/builder?items=...` và ghi đè nháp. Đổi thành mở `/builder` giống nút trên. Trường `builder_fix_url` vẫn còn trong response để không đổi hợp đồng API của UC4, Frontend không dùng nữa.

---

## 4. Đặc tả REST API

Đặt dưới `/api/v1/users/me/**` để được `SecurityConfig` bắt buộc đăng nhập sẵn; `/api/v1/pc-builder/**` đang là `permitAll` nên không dùng. `SecurityConfig` không cần sửa.

| Method | Endpoint | Phân quyền | Kết quả |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/users/me/pc-builds` | User / Admin | `200` danh sách `0..5` bản, sắp theo `slot_no` |
| `PUT` | `/api/v1/users/me/pc-builds/{slotNo}` | User / Admin | `200` bản vừa lưu; `400`, `409` theo §3.4 |
| `DELETE` | `/api/v1/users/me/pc-builds/{slotNo}` | User / Admin | `200`; ô trống $\rightarrow$ `404 SAVED_BUILD_NOT_FOUND` |

```json
// PUT /api/v1/users/me/pc-builds/1 — SaveBuildRequest
{
  "name": "PC Gaming 25tr",
  "overwrite": false,
  "items": [
    { "product_id": "e0000001-0000-0000-0000-000000000001", "quantity": 1, "slot_code": "CPU" }
  ]
}
```
```json
// 200 OK ApiResponse<SavedBuildDTO>
{
  "success": true,
  "data": {
    "slot_no": 1,
    "name": "PC Gaming 25tr",
    "items_count": 1,
    "saved_total_price": 7990000,
    "updated_at": "2026-12-24T03:15:00Z",
    "items": [
      { "product_id": "e0000001-0000-0000-0000-000000000001", "quantity": 1, "slot_code": "CPU" }
    ]
  }
}
```

**`ErrorCode` bổ sung:**

| Mã lỗi | HTTP | Thông điệp mặc định |
| :--- | :---: | :--- |
| `SAVED_BUILD_INVALID_SLOT` | `400` | `"Ô lưu cấu hình phải từ 1 đến 5"` |
| `SAVED_BUILD_NOT_FOUND` | `404` | `"Không tìm thấy bản lưu cấu hình"` |
| `SAVED_BUILD_SLOT_OCCUPIED` | `409` | `"Ô lưu này đã có cấu hình. Vui lòng xác nhận ghi đè hoặc chọn ô khác"` |

---

## 5. Cơ sở Dữ liệu (`V16__saved_pc_builds.sql`)

Dùng lại hai bảng của `V1`. Giới hạn 5 bản được chặn ngay ở DB: ô chỉ nhận `1..5` và mỗi ô của một user chỉ có một dòng.

```sql
ALTER TABLE pc_profiles
    ADD COLUMN slot_no INT NOT NULL AFTER user_id,
    ADD COLUMN saved_total_price BIGINT NOT NULL DEFAULT 0 AFTER profile_name,
    ADD CONSTRAINT uq_pc_profiles_user_slot UNIQUE (user_id, slot_no),
    ADD CONSTRAINT chk_pc_profiles_slot CHECK (slot_no BETWEEN 1 AND 5);

ALTER TABLE profile_components
    ADD CONSTRAINT uq_profile_components_product UNIQUE (profile_id, product_id);
```

* Không có code hay migration nào từng ghi vào hai bảng này nên chúng phải rỗng. Nếu ai đó đã nhập tay, `V16` sẽ dừng với lỗi thay vì tự xóa dữ liệu. Trước khi chạy cần kiểm tra `SELECT COUNT(*) FROM pc_profiles`.
* Cột `description` (`V1`) để nguyên, không dùng. `slot_code` không lưu, được suy ra từ danh mục sản phẩm.
* Nhánh khác tạo `V16` trước thì Coordinator đánh số lại khi gộp.

---

## 6. Kịch bản Kiểm thử

| Mã | Phạm vi | Đầu vào / Thao tác | Kết quả kỳ vọng |
| :--- | :--- | :--- | :--- |
| `TC-UC2-35` | BE lưu ô trống | `PUT /1` với 3 linh kiện hợp lệ | `200`, `saved_total_price` tính từ giá DB |
| `TC-UC2-36` | BE biên ô & tên | `slotNo` = `0`, `6`; tên rỗng, 61 ký tự | `400 SAVED_BUILD_INVALID_SLOT` / `VALIDATION_ERROR` |
| `TC-UC2-37` | BE ghi đè | Ô đã có, `overwrite` lần lượt `false`, `true` | `409 SAVED_BUILD_SLOT_OCCUPIED`; lần sau thay toàn bộ linh kiện và `updated_at` |
| `TC-UC2-38` | BE hai request cùng ô trống | Khóa dòng `users` trước khi đọc ô; chèn vi phạm `UNIQUE` | `409 SAVED_BUILD_SLOT_OCCUPIED`, không trả `500` |
| `TC-UC2-39` | BE sản phẩm | ID không tồn tại; sản phẩm đã ngừng bán | `409 BUILDER_PRODUCT_UNAVAILABLE`; lưu được |
| `TC-UC2-40` | BE quyền sở hữu | Chưa đăng nhập; user B đọc, xóa ô của user A | `401`; B chỉ thấy dữ liệu của B, xóa trả `404` |
| `TC-UC2-41` | Mã: mã hóa rồi giải mã | Vector §3.1; 1, 8, 30 linh kiện; số lượng `1`, `16` | Giống hệt đầu vào; chuỗi khớp vector |
| `TC-UC2-42` | Mã: lỗi | Rỗng, chữ bất kỳ, `SPC2.`, sai 1 ký tự, cắt cụt | Đúng `reason`, không ném lỗi ra ngoài |
| `TC-UC2-43` | Mã: khoảng trắng | Mã bị ngắt dòng do ứng dụng chat | Giải mã thành công |
| `TC-UC2-44` | FE Guest lưu | Lưu vào ô 2, tải lại trang | Còn nguyên bản lưu, không gọi API `/users/me/pc-builds` |
| `TC-UC2-45` | FE Guest dữ liệu hỏng / hết dung lượng | JSON sai; `setItem` ném lỗi | Giữ bản hợp lệ; báo lỗi, không báo đã lưu |
| `TC-UC2-46` | FE tách Guest / User | Guest có 2 bản, đăng nhập, đăng xuất | Đăng nhập chỉ thấy bản tài khoản; đăng xuất thấy lại đủ 2 bản |
| `TC-UC2-47` | FE bản nháp khi đổi phiên | Đang ráp dở rồi đăng nhập | Linh kiện còn nguyên, `activeBuild = null` |
| `TC-UC2-48` | FE phản hồi trễ | Đăng xuất khi đang tải danh sách | Dữ liệu của user cũ không hiện ra |
| `TC-UC2-49` | FE hỏi trước khi thay | Mở bản lưu khi nháp chưa lưu / đã lưu / trống | Chỉ hỏi ở trường hợp đầu; cả 3 lựa chọn chạy đúng |
| `TC-UC2-50` | FE nhập mã | Mã có 1 ID không tồn tại; mọi ID đều không tồn tại; mất mạng | Nạp phần còn lại kèm cảnh báo; hai trường hợp sau giữ nguyên nháp |
| `TC-UC2-51` | FE thanh dưới | Render `BuilderBottomBar`, bấm `Sao chép mã` | Không còn nút `Chia sẻ`; bộ nhớ tạm chứa chuỗi `SPC1.` |
| `TC-UC2-52` | Header & hồi quy | Render `App.tsx`; mở `/builder?items=...` | Tầng 2 có đúng 4 mục, không còn `PC Profile`; link cũ vẫn nạp cấu hình |
| `TC-UC2-53` | BE `/evaluate` & `/resolve` | Cấu hình có 1 món ngừng bán (DB còn tồn) và 1 món hết hàng | Cả hai còn trong kết quả; `issue_type` lần lượt `DISCONTINUED`, `OUT_OF_STOCK`; `gate_status = BLOCKED_OUT_OF_STOCK`; giá tính đủ |
| `TC-UC2-54` | BE chặn thật ở `/add-to-cart` | Gửi thẳng API với món ngừng bán, rồi món hết hàng | `409 BUILDER_PRODUCT_UNAVAILABLE`; `409 PROD_OUT_OF_STOCK` |
| `TC-UC2-55` | FE hiển thị | Mở bản lưu có món ngừng bán và món hết hàng | Món vẫn ở đúng khe, có thông báo từng dòng và đầu trang; nút thêm vào giỏ bị khóa |
| `TC-UC2-56` | FE Giỏ hàng tách biệt | Nháp có sẵn cấu hình; đổi số lượng, xóa món trong giỏ; bấm nút trong khung cảnh báo xung đột | Nháp và bản lưu không đổi; nút trỏ tới `/builder` |
| `TC-UC2-57` | FE link `?items=` | Mở link khi nháp chưa lưu, chọn từng lựa chọn | Hiện `ReplaceDraftModal`; hủy thì nháp giữ nguyên và URL hết `?items=` |

Test hiện có phải sửa theo: `App.header.test.tsx` (5 mục thành 4), `useCartStore.test.ts` (`builder-share-btn`), `BuilderTelemetryBar.test.tsx` (chữ `PC Profile`), `RiskConfirmationModal.test.tsx` (nhãn `Có linh kiện vượt tồn kho`), `CartPage.test.tsx` (link trong khung cảnh báo), các test Backend của `pcbuilder` đang giả lập `findAllActiveWithCategoryByIds`.
