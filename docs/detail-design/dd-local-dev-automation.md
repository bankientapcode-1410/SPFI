# Thiết kế Chi tiết: Kịch bản Tự động hóa Môi trường Phát triển Cục bộ & Khởi tạo Kho hàng (Local Dev Automation & Product Inventory Seeding)

## 1. Header / Metadata

| Thuộc tính | Giá trị Chi tiết |
| :--- | :--- |
| **Mã tài liệu (Document ID)** | `DD-LOCAL-DEV-AUTOMATION` |
| **Phiên bản (Version)** | `v1.7` (Tách cấu hình Docker Compose thành `docker-compose.yml` base + `docker-compose.override.yml` dev + `docker-compose.prod.yml` prod, bổ sung `application-prod.yml`, bỏ `spring.profiles.active: dev` và bỏ khóa `JWT_SECRET` mặc định; `v1.6`: tối ưu BuildKit cache mount & `.dockerignore`) |
| **Trạng thái** | Đã triển khai (`v1.7` 2026-12-31; `v1.6` 2026-12-26) |
| **DD Check** | PASS (2026-12-31, `v1.7`) — đã đối chiếu (có Reviewer độc lập): `sdd.md`, `dd-uc0-auth-security.md`, `dd-uc0-forgot-password-otp.md`, `docker-compose.yml`, `application.yml`, `application-dev.yml`, `docker/mysql/init.sql`, `scripts/dev.ps1`, `scripts/seed-inventory.ps1`, `ElasticsearchProductClient`, `DEV-TC-21..25` |
| **Package Backend liên quan** | `com.smartpc.common.config` (`CacheConfig`), `com.smartpc.modules.product` & `com.smartpc` (Cross-cutting Developer Tooling, Migration & Seed) |
| **Thư mục Script & Migrations** | `docker-compose.yml`, `docker-compose.override.yml`, `docker-compose.prod.yml`, `.env.example`, `backend/Dockerfile`, `backend/.dockerignore`, `frontend/Dockerfile`, `frontend/.dockerignore`, `scripts/dev.ps1`, `scripts/seed-inventory.ps1`, `scripts/seed-products.sql`, `frontend/vite.config.ts`, `backend/src/main/java/com/smartpc/common/config/CacheConfig.java`, `backend/src/main/java/com/smartpc/modules/product/cache/ProductListCacheManager.java`, `backend/src/main/resources/application.yml`, `backend/src/main/resources/application-dev.yml`, `backend/src/main/resources/application-prod.yml`, `backend/src/main/resources/db/migration/V5__seed_product_inventory.sql`, `dev.cmd`, `.vscode/launch.json`, `.vscode/tasks.json` |
| **Use-Case liên quan** | Cross-cutting Local Development, Demo, Infrastructure Bootstrap, UC1a (Catalog), UC2 (PC Builder), UC4 (Kho hàng & Giỏ hàng), UC5 (Specs) |
| **Mã phân rã WBS** | `7.0` (Developer Experience, Localhost Demo & Runtime Orchestration) & `7.2.2` (Kho hàng & Sản phẩm mẫu) |
| **Nền tảng mục tiêu** | Windows PowerShell 5.1+ / PowerShell 7+, Docker Compose, Node.js 20+, Java 25 LTS, MySQL 8.0 |

---

## 2. Tổng quan Phân hệ & Mục tiêu Kỹ thuật (Module Overview & Objectives)

### 2.1. Phạm vi Nghiệp vụ & Vấn đề Giải quyết
Dự án **MTPC** là hệ thống Monorepo gồm nhiều thành phần (React 18 Vite Frontend, Spring Boot 3.5 Java 25 Backend, MySQL 8.0, Redis 7, Mailhog). 
Khi lập trình viên hoặc người kiểm thử khởi động hệ thống qua **Docker Compose (`docker compose up`)** hoặc **Dev Run (`.\dev.cmd` / `.\scripts\dev.ps1`)**, cơ sở dữ liệu mặc định chỉ chứa bảng rỗng và 8 danh mục gốc từ migration `V1..V3`. Kho hàng (`products`) hoàn toàn chưa có dữ liệu sản phẩm, khiến cho:
* Trang danh mục sản phẩm Storefront (`/products`) và trang quản trị Admin (`/admin/products`) bị trống rỗng.
* Công cụ PC Builder (`/#builder` - UC2) không có linh kiện để chọn và kiểm tra quy tắc tương thích phần cứng.
* Chức năng Giỏ hàng và Checkout (UC4) không thể kiểm tra trừ tồn kho (`stock_quantity`) hoặc xử lý đơn hàng.
* Chức năng AI Semantic Search (UC1) không có vector embedding để truy vấn độ tương đồng.

Phân hệ **Local Dev Automation & Product Inventory Seeding** giải quyết triệt để vấn đề này bằng cách cung cấp:
1. **Khởi tạo kho hàng tự động 100% khi khởi động Docker hoặc Spring Boot (`V5__seed_product_inventory.sql`):** Sử dụng Flyway Migration tự động thực thi khi Spring Boot backend boot up trong container Docker hoặc chạy cục bộ. Dữ liệu nạp có tính idempotent (`INSERT IGNORE`), chứa đầy đủ 8 danh mục phần cứng chuẩn với thông số JSON Specs khớp 100% với Rule Engine (UC6).
2. **Kịch bản điều phối và sinh dữ liệu kho hàng tùy biến (`scripts/seed-inventory.ps1` & `scripts/dev.ps1 -Mode seed`):** Cho phép lập trình viên nạp nhanh catalog mẫu, hoặc sinh ngẫu nhiên $N$ sản phẩm kho hàng tùy biến (tùy chỉnh số lượng tồn kho, giá, thương hiệu) vào MySQL cục bộ hoặc MySQL Docker container.
3. **Chẩn đoán môi trường tự động (Pre-flight Check):** Kiểm tra phiên bản Node.js, npm, Java JDK, Maven, Docker và cổng mạng (`3000`, `8080`, `3306`, `6379`).
4. **Đa chế độ khởi chạy linh hoạt:** `ui`, `backend`, `full`, `docker`, `infra`, `setup-db`, `seed`, `stop`.

### 2.2. Cấu trúc File Layout
```text
project1/
├── .vscode/
│   ├── launch.json                                         # Cấu hình F5 / Fn+F5 Debug & Launch Chrome/Edge
│   ├── tasks.json                                          # Background tasks tự động chạy Vite dev server & dev.cmd
│   └── settings.json                                       # Cài đặt trình biên dịch Java & môi trường
├── dev.cmd                                                # Batch wrapper tại thư mục gốc (cho phép gõ .\dev.cmd hoặc double-click)
├── scripts/
│   ├── dev.ps1                                            # Kịch bản PowerShell điều phối chính (hỗ trợ Mode seed)
│   ├── seed-inventory.ps1                                 # Script sinh & nạp sản phẩm kho hàng linh hoạt (Local / Docker)
│   ├── seed-products.sql                                  # SQL seed độc lập chứa 24+ linh kiện chuẩn có tồn kho
│   └── seed-compat-rules.sql                              # SQL seed 10 quy tắc tương thích UC6
├── backend/
│   ├── Dockerfile                                         # Multi-stage Maven + JRE 25 với BuildKit cache mount /root/.m2
│   ├── .dockerignore                                      # Loại target/, logs, IDE files khỏi build context
│   └── src/main/resources/db/migration/
│       ├── V1__init_schema.sql                            # Khởi tạo bảng DDL gốc
│       ├── V2__seed_rules.sql                             # Seed 8 danh mục gốc & 10 luật ban đầu
│       ├── V3__product_catalog.sql                        # Virtual columns, audit fields, indexes
│       ├── V4__compat_rules_enhancements.sql              # Nâng cấp bảng compat_rules
│       └── V5__seed_product_inventory.sql                 # Seed tự động 24+ sản phẩm kho hàng khi khởi động Backend/Docker
├── frontend/
│   ├── Dockerfile                                         # Multi-stage Node 20 + Nginx với BuildKit cache mount /root/.npm
│   └── .dockerignore                                      # Loại node_modules/, dist/, .env* khỏi build context
└── docs/
    └── detail-design/
        └── dd-local-dev-automation.md                     # Bản thiết kế chi tiết này (v1.7)
```

---

## 3. Thiết kế Sơ đồ Lớp / Thành phần (Component Class Diagram)

```mermaid
classDiagram
    class DevCmdWrapper {
        +String scriptPath
        +invokePowerShell(args)
    }

    class DevOrchestratorPs1 {
        +String Mode
        +Boolean NoBrowser
        +Int FrontendPort = 3000
        +Int BackendPort = 8080
        +Int MySqlPort = 3306
        +startInteractiveMenu()
        +dispatchMode(mode: String)
        +seedWarehouseInventory()
    }

    class EnvironmentDetector {
        +detectNode() ToolStatus
        +detectJava() ToolStatus
        +detectMaven() ToolStatus
        +detectDocker() ToolStatus
        +detectMySqlService() ServiceStatus
        +testPortInUse(port: Int) Boolean
        +autoResolveJavaHome() String
    }

    class ServiceRunner {
        +startFrontend(openBrowser: Boolean)
        +startBackend(dbUser: String, dbPass: String)
        +startFullStack()
        +startDockerStack(infraOnly: Boolean)
        +stopAllServices()
    }

    class InventorySeedGenerator {
        +String TargetEnv: "local" | "docker"
        +Int Count = 28
        +Boolean Reset = false
        +String SeedSqlPath
        +executeSeedSql()
        +generateRandomBatch(count: Int)
    }

    class FlywayMigrationV5 {
        +String version = "V5"
        +String description = "seed_product_inventory"
        +Boolean idempotent = true
        +applyMigration(Connection conn)
    }

    DevCmdWrapper --> DevOrchestratorPs1 : delegates CLI args
    DevOrchestratorPs1 --> EnvironmentDetector : pre-flight diagnostics
    DevOrchestratorPs1 --> ServiceRunner : executes selected mode
    DevOrchestratorPs1 --> InventorySeedGenerator : runs seed mode / setup-db
    ServiceRunner ..> FlywayMigrationV5 : auto-runs on backend / docker startup
```

---

## 4. Thiết kế Sơ đồ Tuần tự (Sequence Diagram)

### 4.1. Luồng Khởi động Tự động với Docker (`docker compose up` hoặc `.\dev.cmd docker`)

```mermaid
sequenceDiagram
    actor Dev as Developer / Tester
    participant Cmd as dev.cmd docker
    participant Docker as Docker Compose Engine
    participant MySql as Container: smartpc-mysql
    participant Backend as Container: smartpc-backend
    participant Flyway as Flyway Engine (Backend Boot)
    participant DB as smartpc_db

    Dev->>Cmd: Chạy .\dev.cmd docker
    Cmd->>Docker: docker compose up -d
    Docker->>MySql: Khởi động container MySQL 8.0 (Port 3306)
    MySql->>DB: Thực thi docker/mysql/init.sql (Tạo smartpc_db & user)
    MySql-->>Docker: MySQL container HEALTHY (ping OK)
    
    Docker->>Backend: Khởi động container smartpc-backend
    Backend->>Flyway: Kích hoạt Flyway Migration khi nạp Spring Context
    Flyway->>DB: Kiểm tra bảng flyway_schema_history
    Flyway->>DB: Thực thi V1, V2, V3, V4 (nếu chưa nạp)
    Flyway->>DB: Thực thi V5__seed_product_inventory.sql (INSERT IGNORE)
    DB-->>Flyway: Nạp 24+ linh kiện kho hàng (8 danh mục, specs, tồn kho > 0)
    Flyway-->>Backend: Migration V5 áp dụng thành công
    Backend-->>Docker: Backend lắng nghe tại http://localhost:8080
    Docker-->>Dev: Toàn bộ stack sẵn sàng (UI: 3000, API: 8080, DB có sẵn kho hàng)
```

### 4.2. Luồng Khởi động Dev Cục bộ & Nạp Kho hàng (`dev.cmd full` hoặc `dev.cmd seed`)

```mermaid
sequenceDiagram
    actor Dev as Developer / Tester
    participant Cmd as dev.cmd / scripts/dev.ps1
    participant SeedScript as scripts/seed-inventory.ps1
    participant MySql as MySQL Local / Docker Client
    participant DB as smartpc_db

    alt Chạy chế độ nạp kho trực tiếp: .\dev.cmd seed
        Dev->>Cmd: .\dev.cmd seed [-Count 50] [-Reset]
        Cmd->>SeedScript: Điều phối tham số (-Target local/docker, -Count, -Reset)
        SeedScript->>MySql: Kiểm tra kết nối port 3306 (local) hoặc 3307 (docker)
        alt Có cờ -Reset
            SeedScript->>DB: Xóa sạch dữ liệu bảng products (FOREIGN_KEY_CHECKS=0)
        end
        SeedScript->>DB: Nạp scripts/seed-products.sql (hoặc sinh N sản phẩm ngẫu nhiên)
        DB-->>SeedScript: Hoàn tất chèn linh kiện kho hàng
        SeedScript-->>Dev: Báo cáo số lượng sản phẩm theo từng danh mục
    else Chạy chế độ setup-db: .\dev.cmd setup-db
        Dev->>Cmd: .\dev.cmd setup-db
        Cmd->>DB: Tạo smartpc_db, smartpc_user
        Cmd->>DB: Tự động nạp seed-compat-rules.sql và seed-products.sql
        DB-->>Dev: Cơ sở dữ liệu và kho hàng đã sẵn sàng 100%
    end
```

---

## 5. Thiết kế Chi tiết Logic / Thuật toán Nội bộ (Component Internal Design)

### 5.1. Danh mục Linh kiện Kho hàng Chuẩn (Seed Catalog Specs Matrix)
Để phục vụ việc kiểm thử toàn diện các tính năng của MTPC (Duyệt sản phẩm UC1a, PC Builder UC2, Giỏ hàng/Tồn kho UC4, Specs động UC5, Rule Engine UC6), bộ dữ liệu khởi động kho hàng chứa tối thiểu 24 linh kiện bao phủ trọn vẹn 8 danh mục:

| Danh mục (`category_code`) | Mã Danh mục ID | Số lượng SP Mẫu | Thông số Kỹ thuật Cốt lõi (JSON Specs) | Ràng buộc Tồn kho (`stock_quantity`) & Tương thích |
| :--- | :--- | :---: | :--- | :--- |
| **CPU** | `c0000001-...0001` | 4 | `socket_type` (LGA1700, AM5, AM4, LGA1851), `tdp_w` (65-170W), `core_count`, `thread_count`, `integrated_graphics` | Tồn kho từ 10-30 cái; 1 mã tồn kho = 0 để test hết hàng; khớp socket với Mainboard và Cooler |
| **MOTHERBOARD** | `c0000001-...0002` | 4 | `supported_sockets` (mảng), `form_factor` (ATX, Micro-ATX, Mini-ITX), `supported_memory_types` (DDR4, DDR5), `ram_slots` (2, 4), `max_ram_gb`, `m2_slots`, `chipset` | Đa dạng kích cỡ để kiểm tra quy tắc Form Factor vs Case; hỗ trợ cả DDR4 lẫn DDR5 |
| **RAM** | `c0000001-...0003` | 4 | `memory_type` (DDR4, DDR5), `capacity_gb` (16, 32, 64), `bus_speed_mhz` (3200, 3600, 5600, 6000), `modules_per_kit` (1, 2) | Kiểm tra quy tắc `RAM Type Compatibility`, `RAM Slot Count`, `Max RAM Capacity` |
| **GPU** | `c0000001-...0004` | 4 | `vram_gb` (8, 12, 16, 24), `length_mm` (227mm - 336mm), `tdp_w` (115W - 450W), `recommended_psu_w` (550W - 1000W), `pcie_gen` (4.0) | Kiểm tra quy tắc `GPU Length vs Case` và `GPU vs PSU Wattage Warning` |
| **SSD_M2** | `c0000001-...0005` | 3 | `interface_type` (NVMe PCIe 3.0, 4.0, 5.0), `capacity_gb` (500, 1000, 2000), `read_speed_mbps` (3500 - 7450), `tdp_w` (5-10W) | Phục vụ kiểm tra khe M.2 và tốc độ đọc ghi |
| **PSU** | `c0000001-...0006` | 3 | `rated_wattage_w` (550, 750, 850, 1000W), `efficiency_rating` (80 Plus Bronze/Gold), `form_factor` (ATX) | Kiểm tra công suất tổng hệ thống vs công suất nguồn |
| **CASE** | `c0000001-...0007` | 3 | `supported_form_factors` (['ATX', 'Micro-ATX', 'Mini-ITX']), `max_gpu_length_mm` (330 - 400mm), `max_cooler_height_mm` (160 - 185mm) | Kiểm tra giới hạn kích thước linh kiện lắp vào vỏ |
| **CPU_COOLER** | `c0000001-...0008` | 3 | `supported_sockets` (['LGA1700', 'AM5', 'AM4']), `cooler_type` (AIR, AIO_240, AIO_360), `height_mm` (52 - 160mm) | Kiểm tra chiều cao tản khí vs Case và socket tản nhiệt |

### 5.2. Thuật toán Idempotent & Chống Trùng lặp
1. **Khóa chính tiền định (Deterministic UUIDs):** Mỗi sản phẩm mẫu mang một UUID cố định dạng `e0000001-0000-0000-0000-0000000000XX` tương ứng với từng danh mục.
2. **Cú pháp `INSERT IGNORE`:** Nếu sản phẩm đã tồn tại trong cơ sở dữ liệu (đã nạp từ trước hoặc đã chỉnh sửa), câu lệnh sẽ bỏ qua mà không làm hỏng dữ liệu hiện tại, không gây lỗi Rollback cho Flyway hoặc script.
3. **Đồng bộ Virtual Columns:** Các trường `v_socket_type`, `v_form_factor`, `v_memory_type`, `v_vram_gb` là cột ảo tự động sinh bởi MySQL 8.0 từ JSON specs, tuyệt đối không được chèn tường minh trong câu lệnh `INSERT`.
4. **Trạng thái Vector Sync:** Đặt `sync_status = 'PENDING'` và `sync_requested_at = NOW()` để `ProductSyncRecoveryJob` tự động vector hóa khi hệ thống bật Spring AI, hoặc đặt sẵn trạng thái `'SYNCED'` cho môi trường demo không có AI key.

### 5.3. Bảng Quy tắc Kiểm tra & Mã Lỗi Mới (Validation Rules & Exit Codes)

| Mã Kiểm tra | Thành phần | Logic Kiểm tra | Xử lý Fallback / Tự phục hồi | Mã Exit |
| :--- | :--- | :--- | :--- | :---: |
| `ENV-SEED-01` | Seed SQL Script | Kiểm tra sự tồn tại của `scripts/seed-products.sql` hoặc `V5__seed_product_inventory.sql` | Thông báo thiếu file seed, fallback sang tạo file mẫu | `31` |
| `ENV-SEED-02` | MySQL Connection | Kiểm tra khả năng kết nối tới MySQL host/port | Thử cổng 3306 (local) rồi fallback sang cổng 3307 (docker) | `32` |
| `ENV-SEED-03` | Foreign Key Check | Kiểm tra 8 danh mục cha đã tồn tại trong bảng `categories` | Tự động chạy nạp `V2__seed_rules.sql` trước khi nạp sản phẩm | `33` |
| `ENV-DEV-01` | `.env` Loader (`Import-DotEnv`) | Đọc file `.env` tại gốc dự án trước khi chạy `backend` / `full` | Chỉ nạp biến chưa có trong môi trường shell hiện tại; cập nhật `$MySqlPort` theo `DB_PORT` nếu có | `0` |
| `ENV-DEV-02` | Service Control Manager (`Get-Service`/`Start-Service`) | Kiểm tra / khởi động dịch vụ Windows `MySQL*` | Bọc `try/catch` để không làm vỡ kịch bản dưới `$ErrorActionPreference = "Stop"` khi chạy không có quyền quản trị SCM | `0` |
| `ENV-DEV-03` | Frontend Readiness & Port Conflict | Kiểm tra cổng `3000` trước khi khởi động Vite và poll cổng sẵn sàng trước khi mở trình duyệt | Nếu cổng `3000` đã chiếm dụng thì cảnh báo rõ PID/cách dừng (`.\dev.cmd stop`); khi khởi chạy mới, background job poll cổng `3000` (tối đa 20s) trước khi gọi `Start-Process` thay vì `Start-Sleep 2` cố định | `0` |
| `ENV-DEV-04` | Redis Offline Resilience (`dev full`) | Chạy `dev.cmd full` không bật Redis (`localhost:6379`) | `CacheConfig` cung cấp `CacheErrorHandler` (log WARN & fallback truy vấn DB, không trả HTTP 500 trên `/api/v1/categories`), đồng thời `ProductListCacheManager` kích hoạt circuit-breaker cooldown 30s chuyển sang `inMemoryCache` | `0` |
| `ENV-JWT-01` | Kiểm tra `JWT_SECRET` (`Assert-JwtSecretConfigured`) | `Start-BackendService`, `Start-FullStackLocal` và `Start-DockerEnvironment` (cả `docker` lẫn `infra`) kiểm tra biến `JWT_SECRET` đã nạp từ `.env`/môi trường trước khi khởi chạy | Thiếu, rỗng hoặc độ dài UTF-8 `< 32` byte → in lỗi kèm lệnh sinh khóa và **thoát sớm** | `23` |

### 5.4. Tối ưu Docker Build Cache (BuildKit Cache Mount & `.dockerignore`)
Để tránh tải lại toàn bộ thư viện Maven/npm mỗi lần rebuild container sau khi sửa code hoặc cập nhật `pom.xml`/`package.json`:
1. **Backend (`backend/Dockerfile` + `backend/.dockerignore`):**
   * Bỏ bước `mvn dependency:go-offline -B` (vốn hủy toàn bộ cache khi sửa `pom.xml` và gọi lặp tới repo milestone).
   * Dùng BuildKit cache mount bền vững: `RUN --mount=type=cache,id=smartpc-m2,target=/root/.m2 mvn package -DskipTests -B`. Toàn bộ `.jar`/`.pom` trong `/root/.m2` được giữ lại giữa các lần build; khi thêm dependency mới chỉ tải đúng artifact mới.
   * Tạo `backend/.dockerignore` loại bỏ `target/`, `*.log`, `.git/`, `.idea/`, `.vscode/`, `.DS_Store`, `Thumbs.db`.
2. **Frontend (`frontend/Dockerfile` + `frontend/.dockerignore`):**
   * Giữ thứ tự `COPY package*.json ./` trước `COPY . .`, nâng cấp bước cài đặt thành `RUN --mount=type=cache,id=smartpc-npm,target=/root/.npm npm ci` (dựa trên `frontend/package-lock.json` để cài chính xác và tái sử dụng tarball từ `/root/.npm`).
   * Tạo `frontend/.dockerignore` loại bỏ `node_modules/`, `dist/`, `build/`, `coverage/`, `.env`, `.env.*`, `!.env.example`, `*.log`, `.git/`, `.vscode/`, `.DS_Store`, `Thumbs.db` để giảm dung lượng build context (từ ~55 MB xuống < 2 MB), tránh ghi đè `node_modules` Linux bằng bản Windows và không đóng gói file `.env` cục bộ vào image.
3. **Yêu cầu tương thích:** Không dùng chỉ thị `# syntax=...` trỏ ra image ngoài để tránh lệ thuộc mạng khi kéo frontend BuildKit; Docker Desktop / Docker Engine hỗ trợ sẵn `--mount=type=cache` trong BuildKit mặc định. Giữ nguyên stage runtime (`eclipse-temurin:25-jre-alpine`, `nginx:alpine`), user non-root `spring`, cổng (`8080`, `80`) và cấu hình `docker-compose.yml`.

### 5.5. Múi giờ của Backend Docker

Image JRE mặc định chạy giờ GMT, nên giờ trả về API sớm hơn giờ Việt Nam 7 tiếng và bộ lọc theo ngày của trang quản lý đơn hàng tính sai ngày. Service `backend` trong `docker-compose.yml` đặt `TZ: Asia/Ho_Chi_Minh`; Java nhận biến này trực tiếp, image không cần cài `tzdata`.

Không cần sửa dữ liệu cũ: URL JDBC có `serverTimezone=UTC` nên driver luôn lưu giờ UTC và đổi về giờ của JVM khi đọc.

### 5.6. Tách Cấu hình Docker Compose (`base` / `override` / `prod`) & Spring Profiles (`v1.7`)

Trước `v1.7`, `docker-compose.yml` cố định `SPRING_PROFILES_ACTIVE: dev`, mở cổng DB/Redis/ES/Mailhog ra host, để mật khẩu DB và khóa `JWT_SECRET` mặc định; đồng thời `application.yml` đặt `spring.profiles.active: dev`. Để an toàn trước khi release:

1. **Spring Boot Profiles:**
   * `application.yml`: **gỡ** `spring.profiles.active: dev` (ứng dụng không bao giờ tự rơi vào `dev`), đặt `smartpc.jwt.secret: ${JWT_SECRET}` (không mặc định — xem `DD-UC0-AUTH-SECURITY` Mục 4.3), giữ `smartpc.checkout.allow-demo-user-fallback: false` *(cờ cũ giữ tương thích cấu hình, hiện không còn mã Java đọc)* và `expose-dev-otp: ${EXPOSE_DEV_OTP:false}`.
   * `application-dev.yml`: giữ cấu hình dev local (`datasource`, `jpa`, `flyway`, `redis`, `mail`, `allow-demo-user-fallback: ${CHECKOUT_ALLOW_DEMO_FALLBACK:true}`, `logging.level.com.smartpc: DEBUG`), **không** đặt `JWT_SECRET`.
   * `application-prod.yml` *(tạo mới)*: cấu hình production gồm:
     * `spring.datasource`: `url: jdbc:mysql://${DB_HOST}:${DB_PORT:3306}/${DB_NAME:smartpc_db}?useUnicode=true&characterEncoding=UTF-8&useSSL=${DB_USE_SSL:false}&allowPublicKeyRetrieval=${DB_ALLOW_PUBLIC_KEY_RETRIEVAL:false}&serverTimezone=UTC` *(không có `createDatabaseIfNotExist=true`)*, `username: ${DB_USER:smartpc_user}`, `password: ${DB_PASSWORD}` *(không mặc định)*, `driver-class-name: com.mysql.cj.jdbc.Driver`, Hikari (`maximum-pool-size: 20`, `minimum-idle: 5`).
     * `spring.jpa`: `hibernate.ddl-auto: validate`, `show-sql: false`, `format_sql: false`, `dialect: org.hibernate.dialect.MySQLDialect`.
     * `spring.flyway`: `enabled: true`, `baseline-on-migrate: true`, `locations: classpath:db/migration`, `encoding: UTF-8`.
     * `spring.data.redis`: `host: ${REDIS_HOST}`, `port: ${REDIS_PORT:6379}`, `password: ${REDIS_PASSWORD:}`, `timeout: 1s`, `connect-timeout: 1s`.
     * `spring.mail`: `host: ${MAIL_HOST}`, `port: ${MAIL_PORT:587}`, `username: ${MAIL_USERNAME:}`, `password: ${MAIL_PASSWORD:}`, `connectiontimeout/timeout/writetimeout: 5000`, `starttls.enable: true` — **không** đặt cứng `mail.smtp.auth: true` để nhất quán với [Sub-DD 7.1.6](uc0-auth-security/dd-uc0-forgot-password-otp.md) (JavaMail tự đăng nhập khi có username/password).
     * `smartpc.checkout.allow-demo-user-fallback: false`, `smartpc.auth.expose-dev-otp: false`, `logging.level.com.smartpc: INFO`, `org.springframework.security: WARN`.
     * *(Lưu ý `spring-ai-vertex-ai-gemini-spring-boot-starter`: `backend` chạy không cần `project-id` Vertex AI — cần smoke-test khi khởi động context `prod`.)*
2. **Ba file Docker Compose (lưu ý Compose v2 nối mảng `ports`, giữ key `environment` từ `base` nếu `prod` không ghi đè, và nội suy `${VAR:?...}` trên từng file trước khi merge):**
   * `docker-compose.yml` *(base)*: khai báo `mysql`, `redis`, `elasticsearch`, `backend`, `frontend` và các volume.
     * **Không có `ports`** trên **cả 5 service** (kể cả `frontend`) để `prod` không bị nối cổng dev.
     * **Không** đặt `SPRING_PROFILES_ACTIVE`, **không** khai báo `mailhog`, **không** mount `./docker/mysql/init.sql`, **không** dùng `:?` cho biến DB/Redis/Mail (chỉ dùng `:?` cho `JWT_SECRET` để dev và prod đều fail-fast), **không** để mật khẩu DB cứng hay giá trị dev (`GEMINI_API_KEY:-dummy_key_for_dev`, `MAIL_HOST:-mailhog`, `MAIL_PORT:-1025`, `VNPAY_RETURN_URL:-http://localhost:3000/...`).
     * `mysql`: thêm `command: ["--character-set-server=utf8mb4", "--collation-server=utf8mb4_unicode_ci"]`; healthcheck dùng `CMD-SHELL` với `MYSQL_PWD="$$MYSQL_PASSWORD" mysqladmin ping -h 127.0.0.1 -u "$$MYSQL_USER" || exit 1` (không truyền `-p$$MYSQL_PASSWORD` trần trên dòng lệnh).
     * `backend`: đặt `DB_HOST: mysql`, `DB_PORT: 3306`, `REDIS_HOST: redis`, `REDIS_PORT: 6379`, `JWT_SECRET: ${JWT_SECRET:?JWT_SECRET must be set (>= 32 bytes)}`, `TZ: Asia/Ho_Chi_Minh`, cùng các biến AI/ES/VNPAY không chứa default dev nguy hiểm (`GEMINI_API_KEY: ${GEMINI_API_KEY:-}`, `MAIL_USERNAME: ${MAIL_USERNAME:-}`, `MAIL_PASSWORD: ${MAIL_PASSWORD:-}`, `VNPAY_RETURN_URL: ${VNPAY_RETURN_URL:-}`).
   * `docker-compose.override.yml` *(dev local — tự động gộp khi chạy `docker compose up -d` nên `.\dev.cmd docker` không đổi cách dùng)*:
     * Thêm service `mailhog` (cổng `1025:1025`, `8025:8025`).
     * Mở cổng dev cho cả 5 service: `mysql` (`${MYSQL_HOST_PORT:-3307}:3306`), `redis` (`6379:6379`), `elasticsearch` (`9200:9200`), `backend` (`8080:8080`), `frontend` (`3000:80`).
     * `mysql`: cung cấp dev default (`MYSQL_DATABASE: ${DB_NAME:-smartpc_db}`, `MYSQL_USER: ${DB_USER:-smartpc_user}`, `MYSQL_PASSWORD: ${DB_PASSWORD:-smartpc_password}`, `MYSQL_ROOT_PASSWORD: ${DB_ROOT_PASSWORD:-smartpc_root_password}`) và gắn `./docker/mysql/init.sql:/docker-entrypoint-initdb.d/init.sql`.
     * `elasticsearch`: `xpack.security.enabled=false`, `xpack.ml.enabled=false`, `ES_JAVA_OPTS=-Xms512m -Xmx512m`.
     * `backend`: `SPRING_PROFILES_ACTIVE: dev`, `DB_NAME: ${DB_NAME:-smartpc_db}`, `DB_USER: ${DB_USER:-smartpc_user}`, `DB_PASSWORD: ${DB_PASSWORD:-smartpc_password}`, `MAIL_HOST: ${MAIL_HOST:-mailhog}`, `MAIL_PORT: ${MAIL_PORT:-1025}`, `VNPAY_RETURN_URL: ${VNPAY_RETURN_URL:-http://localhost:3000/payments/vnpay/return}`, `GEMINI_API_KEY: ${GEMINI_API_KEY:-dummy_key_for_dev}`.
   * `docker-compose.prod.yml` *(prod overlay — chạy bằng `docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d`)*:
     * `restart: always` cho toàn bộ service; **không** có `mailhog`; **không** mở cổng host cho `mysql`, `redis`, `elasticsearch`, `backend`; chỉ mở `frontend` trên `${FRONTEND_PORT:-80}:80` (Nginx proxy `/api/` sang `backend:8080`).
     * `mysql`: `MYSQL_DATABASE: ${DB_NAME:-smartpc_db}`, `MYSQL_USER: ${DB_USER:-smartpc_user}`, `MYSQL_PASSWORD: ${DB_PASSWORD:?DB_PASSWORD must be set}`, `MYSQL_ROOT_PASSWORD: ${DB_ROOT_PASSWORD:?DB_ROOT_PASSWORD must be set}`.
     * `redis`: truyền `REDIS_PASSWORD: ${REDIS_PASSWORD:?REDIS_PASSWORD must be set}` vào **`redis.environment`**, chạy `command: ["sh", "-c", "exec redis-server --requirepass \"$$REDIS_PASSWORD\""]`, và ghi đè `healthcheck` dùng `["CMD-SHELL", "REDISCLI_AUTH=\"$$REDIS_PASSWORD\" redis-cli ping | grep -q PONG"]`.
     * `elasticsearch`: giữ `xpack.security.enabled=false`, `xpack.ml.enabled=false`, `ES_JAVA_OPTS=-Xms512m -Xmx512m` nhưng **chỉ nằm trong mạng nội bộ Docker** (không mở cổng host `9200`), do `ElasticsearchProductClient.java` (`java.net.http.HttpClient`) chưa gắn header xác thực ES — nếu cần bật auth hoặc mở ra ngoài phải thiết kế riêng.
     * `backend`: `SPRING_PROFILES_ACTIVE: prod`, `DB_HOST: mysql`, `DB_PORT: 3306`, `DB_NAME: ${DB_NAME:-smartpc_db}`, `DB_USER: ${DB_USER:-smartpc_user}`, `DB_PASSWORD: ${DB_PASSWORD:?DB_PASSWORD must be set}`, `DB_USE_SSL: ${DB_USE_SSL:-false}`, `DB_ALLOW_PUBLIC_KEY_RETRIEVAL: ${DB_ALLOW_PUBLIC_KEY_RETRIEVAL:-true}` *(an toàn trong mạng nội bộ Docker khi chưa bật TLS cho MySQL)*, `REDIS_HOST: redis`, `REDIS_PORT: 6379`, `REDIS_PASSWORD: ${REDIS_PASSWORD:?REDIS_PASSWORD must be set}`, `MAIL_HOST: ${MAIL_HOST:?MAIL_HOST must be set}`, `MAIL_PORT: ${MAIL_PORT:-587}`, `MAIL_USERNAME: ${MAIL_USERNAME:?MAIL_USERNAME must be set}`, `MAIL_PASSWORD: ${MAIL_PASSWORD:?MAIL_PASSWORD must be set}`, `GEMINI_API_KEY: ${GEMINI_API_KEY:-}`, `VNPAY_RETURN_URL: ${VNPAY_RETURN_URL:?VNPAY_RETURN_URL must be set}`, `EXPOSE_DEV_OTP: "false"`, `VNPAY_ALLOW_RETURN_CONFIRM: "false"`. *(Ghi chú: `SecurityConfig` CORS mặc định chỉ cho `localhost`/`127.0.0.1` — phù hợp khi Nginx proxy `/api/` cùng origin; nếu tách domain FE/BE ở prod phải bổ sung cấu hình CORS.)*
3. **`scripts/dev.ps1` & `.env.example`:**
   * `scripts/dev.ps1`: bổ sung `Assert-JwtSecretConfigured` kiểm tra `$env:JWT_SECRET` (không rỗng và độ dài UTF-8 `>= 32` byte; thoát mã `23` nếu sai). Gọi trong `Start-BackendService`, `Start-FullStackLocal` và `Start-DockerEnvironment` (cả `docker` lẫn `infra`, vì Compose v2 nội suy `${JWT_SECRET:?...}` trên toàn bộ file). `Start-BackendService` & `Start-FullStackLocal` tự gán `$env:SPRING_PROFILES_ACTIVE = "dev"` nếu chưa được đặt.
   * `.env.example`: bổ sung mục `JWT_SECRET=` (bắt buộc ≥ 32 byte kèm lệnh sinh khóa `openssl rand -hex 32` và PowerShell) và nhóm biến production (`DB_NAME`, `DB_USER`, `DB_PASSWORD`, `DB_ROOT_PASSWORD`, `DB_USE_SSL`, `DB_ALLOW_PUBLIC_KEY_RETRIEVAL`, `REDIS_PASSWORD`, `FRONTEND_PORT`).

---

## 6. Đặc tả Giao diện CLI & Tham số Kịch bản (CLI Specification)

### 6.1. Bổ sung Lệnh trong `scripts/dev.ps1` & `dev.cmd`

| Lệnh gọi | Chế độ (`Mode`) | Tham số Bổ sung | Mô tả Hành vi |
| :--- | :---: | :--- | :--- |
| `.\dev.cmd full` | `full` | `[-NoBrowser]` | Khởi chạy Backend (`8080`) ẩn cùng phiên (ghi log `logs/backend-dev.log`, stream log khởi động tại chỗ) rồi chạy Frontend Vite (`3000`) ngay trong terminal hiện tại; tự động dọn process tree Backend khi thoát |
| `.\dev.cmd seed` | `seed` | `[-Count <n>] [-Reset]` | Nạp hoặc sinh mới linh kiện kho hàng vào MySQL (tự động nhận diện local hay Docker) |
| `.\dev.cmd seed-users` | `seed-users` | Không | Nạp `scripts/seed-demo-users.sql`: tài khoản demo cho trang quản lý tài khoản (UC7), chỉ dùng cho local/demo. Ưu tiên container `smartpc-mysql` nếu đang chạy, ngược lại dùng MySQL theo `DB_HOST/DB_PORT/DB_NAME/DB_USER/DB_PASSWORD` (`.env`). Chạy lại sẽ đưa các tài khoản demo về trạng thái ban đầu, không đụng tài khoản khác |
| `.\dev.cmd setup-db` | `setup-db` | `[-NoSeed]` | Tạo database, user, cấp quyền và nạp ngay cả rule engine lẫn sản phẩm kho hàng |
| `.\dev.cmd docker` | `docker` | Không | Chạy Docker Compose, backend tự động chạy Flyway `V5` sinh kho hàng ngay khi khởi động |

### 6.2. Đặc tả Kịch bản Độc lập `scripts/seed-inventory.ps1`
```powershell
param(
    [Parameter(Position = 0)]
    [ValidateSet("auto", "local", "docker")]
    [string]$Target = "auto",

    [Parameter(Position = 1)]
    [int]$Count = 28,

    [switch]$Reset,
    [switch]$GenerateRandom
)
```
* **Cơ chế hoạt động:**
  1. Nếu `$Target = "auto"`: Kiểm tra cổng `3306` (Local MySQL). Nếu mở, kết nối tới Local MySQL; nếu cổng `3306` đóng nhưng cổng `3307` mở (Docker MySQL), tự động chuyển sang Docker.
  2. Nếu có cờ `-Reset`: Thực thi lệnh dọn dẹp an toàn:
     `SET FOREIGN_KEY_CHECKS = 0; TRUNCATE TABLE product_embeddings; TRUNCATE TABLE cart_items; TRUNCATE TABLE order_details; TRUNCATE TABLE products; SET FOREIGN_KEY_CHECKS = 1;`
  3. Nếu không có `-GenerateRandom`: Thực thi file `scripts/seed-products.sql` chứa 24 linh kiện chuẩn.
  4. Nếu có `-GenerateRandom`: Sinh thêm $N$ sản phẩm ngẫu nhiên với tên thương hiệu, dải giá và tồn kho đa dạng.

### 6.3. Cấu hình Khởi chạy IDE một chạm (F5 / Fn+F5 Launch Configurations & Background Tasks)

Nhằm tối ưu hóa trải nghiệm nhà phát triển (Developer Experience - DX) trên IDE (VS Code / Antigravity), dự án cung cấp cấu hình chuẩn hóa tại `.vscode/`:

#### 6.3.1. Đặc tả Tasks (`.vscode/tasks.json`)
* **Task `npm: dev (frontend)`:** Khởi chạy Vite Dev Server tại cổng `3000` dưới dạng background task (`isBackground: true`).
  * `command`: `npm --prefix frontend run dev`
  * `problemMatcher.background`: Nhận diện chuỗi ready của Vite (`beginsPattern: ".*VITE.*ready in.*"`, `endsPattern: ".*Local:\\s+http://localhost:.*"`).
* **Task `MTPC: Start Full Stack`:** Chạy lệnh wrapper `.\dev.cmd full`.
* **Task `MTPC: Start Backend`:** Chạy Maven Spring Boot backend `.\mvnw.cmd spring-boot:run`.

#### 6.3.2. Đặc tả Launch Configuration (`.vscode/launch.json`)
* Cấu hình mặc định khi nhấn `F5` / `Fn+F5`: **"MTPC: Khởi chạy Frontend (Chrome)"** và **"MTPC: Khởi chạy Frontend (Edge)"**.
  * `type`: `"chrome"` / `"msedge"`
  * `request`: `"launch"`
  * `url`: `"http://localhost:3000"`
  * `webRoot`: `"${workspaceFolder}/frontend/src"`
  * `preLaunchTask`: `"npm: dev (frontend)"`
  * **Cơ chế hoạt động:** Khi nhấn F5, IDE kích hoạt `preLaunchTask` để bật server Vite (nếu chưa chạy), đợi server sẵn sàng tại cổng 3000, sau đó tự động khởi chạy trình duyệt trỏ đến `http://localhost:3000` và gắn debugger JavaScript.

---

## 7. Thiết kế Cơ sở Dữ liệu & DDL Seed Data (Database Design & Flyway V5)

### 7.1. Cấu trúc Flyway Migration `V5__seed_product_inventory.sql`
* **Vị trí lưu trữ:** `backend/src/main/resources/db/migration/V5__seed_product_inventory.sql`
* **Mẫu câu lệnh DDL/DML Idempotent:**

```sql
-- ============================================================================
-- V5__seed_product_inventory.sql
-- Seed dữ liệu linh kiện kho hàng khởi tạo (UC1a, UC2, UC4, UC5)
-- Tự động chạy khi khởi động Docker backend hoặc Spring Boot dev run
-- ============================================================================

INSERT IGNORE INTO products (
    product_id, name, brand, description, specs, image_url, gallery_urls,
    price, stock_quantity, benchmark_score, sync_status, is_active, category_id,
    version, created_at, updated_at
) VALUES
-- 1. CPU Intel & AMD
(
    'e0000001-0000-0000-0000-000000000001',
    'Bộ vi xử lý Intel Core i5-13600K (Up to 5.1GHz, 14 Cores 20 Threads, 24MB Cache)',
    'INTEL',
    'Vi xử lý Raptor Lake socket LGA1700, 14 nhân 20 luồng, hiệu năng gaming và render vượt trội.',
    JSON_OBJECT('socket_type', 'LGA1700', 'tdp_w', 125, 'core_count', 14, 'thread_count', 20, 'integrated_graphics', true),
    'https://images.unsplash.com/photo-1555680202-c86f0e12f086?auto=format&fit=crop&w=600&q=80',
    JSON_ARRAY(),
    7490000, 25, 88.0, 'SYNCED', true, 'c0000001-0000-0000-0000-000000000001', 0, NOW(), NOW()
),
(
    'e0000001-0000-0000-0000-000000000002',
    'Bộ vi xử lý AMD Ryzen 7 7800X3D (4.2GHz~5.0GHz, 8 Cores 16 Threads, Socket AM5)',
    'AMD',
    'Vua vi xử lý Gaming với công nghệ 3D V-Cache độc quyền, tối ưu tuyệt đối cho game thủ.',
    JSON_OBJECT('socket_type', 'AM5', 'tdp_w', 120, 'core_count', 8, 'thread_count', 16, 'integrated_graphics', true),
    'https://images.unsplash.com/photo-1591799264318-7e6ef8ddb7ea?auto=format&fit=crop&w=600&q=80',
    JSON_ARRAY(),
    10490000, 15, 96.5, 'SYNCED', true, 'c0000001-0000-0000-0000-000000000001', 0, NOW(), NOW()
),
-- [Các linh kiện khác tiếp tục cho đủ 8 danh mục]
;
```

---

## 8. Kịch bản Kiểm thử (Test Cases & Scenarios)

| Mã Test Case | Kịch bản Kiểm thử | Đầu vào (Input) | Kết quả Mong đợi (Expected Output) |
| :--- | :--- | :--- | :--- |
| `DEV-TC-06` | Tự động seed kho hàng qua Flyway khi chạy Docker | `docker compose up -d` khi volume DB mới | Backend log hiển thị `Successfully applied migration V5__seed_product_inventory.sql`. Truy vấn `SELECT COUNT(*) FROM products` trả về $\ge 24$. |
| `DEV-TC-07` | Lệnh `.\dev.cmd seed` hoạt động độc lập | `.\dev.cmd seed` | Script định vị được MySQL, nạp 24 linh kiện thành công, in ra số lượng tồn kho từng danh mục, mã thoát `0`. |
| `DEV-TC-08` | Idempotent khi chạy `seed` nhiều lần | Chạy `.\dev.cmd seed` 2 lần liên tiếp | Không phát sinh lỗi Primary Key Duplicate, số lượng bản ghi giữ nguyên, mã thoát `0`. |
| `DEV-TC-09` | Reset và tái tạo kho hàng | `.\scripts\seed-inventory.ps1 -Reset` | Xóa sạch bảng products cũ và nạp lại chính xác 24 linh kiện mẫu, tất cả ràng buộc ngoại khóa đều nguyên vẹn. |
| `DEV-TC-10` | Hiển thị sản phẩm kho hàng trên Storefront UI | Mở `http://localhost:3000/products` sau khi khởi động | Giao diện hiển thị các card sản phẩm thực tế từ cơ sở dữ liệu thay vì mock rỗng. |
| `DEV-TC-11` | Nhấn F5 / Fn+F5 khởi chạy Frontend tự động | Nhấn F5 trong IDE | IDE tự khởi động background task `npm: dev (frontend)`, nhận diện port 3000 sẵn sàng, và mở trình duyệt tại `http://localhost:3000`. |
| `DEV-TC-12` | Hỗ trợ cả Chrome và Edge khi Launch F5 | Chọn cấu hình Edge hoặc Chrome | Trình duyệt tương ứng khởi động không lỗi và mở đúng Storefront. |
| `DEV-TC-13` | Khởi chạy `.\dev.cmd full` trên duy nhất 1 terminal | Chạy `.\dev.cmd full` trong PowerShell/IDE terminal | Không bật cửa sổ PowerShell mới; reset sạch `logs/backend-dev.log`, stream log khởi động tại chỗ (flush đủ dòng cuối nếu crash), sau đó Vite chạy ngay trên terminal hiện tại và chờ cổng `3000` sẵn sàng rồi mới mở trình duyệt; khi thoát (`q`/`Ctrl+C`) Backend trên cổng `8080` được dọn sạch. |
| `DEV-TC-14` | Chạy `.\dev.cmd full` khi Redis (`6379`) tắt | Mở `http://localhost:3000/`, `/admin/categories`, `/products` | `GET /api/v1/categories` và `GET /api/v1/products` đều trả `HTTP 200` (không lỗi `500 RedisConnectionFailureException`); `ProductListCacheManager` fallback sang `inMemoryCache` trong thời gian cooldown mà không spam lỗi Redis trên mỗi request. |
| `DEV-TC-15` | Khả năng truy cập Frontend qua cả `localhost` và `127.0.0.1` + nạp `.env` | `.\dev.cmd full` với `.env` chứa `DB_USER`/`DB_PASSWORD` và truy cập `http://127.0.0.1:3000` + `http://localhost:3000` | Backend nhận đúng biến từ `.env`, kết nối MySQL thành công; cả hai địa chỉ `localhost:3000` và `127.0.0.1:3000` đều phản hồi `HTTP 200`. |
| `DEV-TC-16` | Nạp tài khoản demo UC7 | Chạy `.\dev.cmd seed-users` 2 lần, giữa 2 lần khóa/đổi vai trò một tài khoản demo | Có đủ 7 tài khoản `@demo.smartpc.vn` (đã bỏ 3 tài khoản OAuth2 demo), không nhân đôi; lần 2 khôi phục trạng thái ban đầu; tài khoản khác giữ nguyên; lỗi SQL trả mã thoát khác `0`. |
| `DEV-TC-17` | Build Docker backend dùng cache mount `/root/.m2` | Chạy `docker compose build backend` lần 1 để làm ấm cache, sau đó sửa 1 comment nhỏ trong `backend/src/` (hoặc rebuild có đổi input) và chạy lại `docker compose build backend` | Lần 2 hoàn tất nhanh, log Maven không tải lại thư viện đã có trong `/root/.m2`, đóng gói thành công `app.jar` và container `smartpc-backend` khởi động `HTTP 200` trên `/api/v1/products`. |
| `DEV-TC-18` | Build Docker frontend dùng `npm ci` cache mount & `.dockerignore` | Chạy `docker compose build frontend` | Build context chuyển đi nhỏ (< 5 MB, không chứa `node_modules/`, `dist/`, `.env`), bước `npm ci` + `npm run build` thành công, container `smartpc-frontend` phục vụ `HTTP 200` trên cổng `3000` và proxy `/api/v1/products` trả `HTTP 200`. |
| `DEV-TC-19` | Tái sử dụng layer `npm ci` khi chỉ sửa source Frontend | Chạy `docker compose build frontend` lần 2 khi `package*.json` không đổi | Layer `RUN --mount=type=cache,... npm ci` đạt `CACHED`, không chạy lại `npm ci`. |
| `DEV-TC-20` | Múi giờ backend Docker | `docker compose up -d backend`, đặt 1 đơn | `created_at` của API trùng giờ Việt Nam |
| `DEV-TC-21` | Compose fail-fast khi thiếu hoặc rỗng `JWT_SECRET` | `docker compose config` khi không đặt `JWT_SECRET` và khi `JWT_SECRET=""` | Cả 2 trường hợp lỗi thoát khác `0` và báo rõ thiếu `JWT_SECRET` |
| `DEV-TC-22` | Compose dev merge (`base` + `override`) | `docker compose config` với `JWT_SECRET` giả >= 32 byte | `SPRING_PROFILES_ACTIVE: dev`, có service `mailhog`, mở cổng `3307`, `6379`, `9200`, `8080`, `3000` |
| `DEV-TC-23` | Compose prod fail-fast khi thiếu secret | `docker compose -f docker-compose.yml -f docker-compose.prod.yml config` khi thiếu `DB_PASSWORD` / `REDIS_PASSWORD` / `MAIL_*` / `VNPAY_RETURN_URL` | Lỗi thoát khác `0` và báo rõ biến bị thiếu |
| `DEV-TC-24` | Compose prod cô lập mạng nội bộ | `docker compose -f docker-compose.yml -f docker-compose.prod.yml config` với đủ biến bắt buộc | `SPRING_PROFILES_ACTIVE: prod`, không có `mailhog`, `mysql`/`redis`/`elasticsearch`/`backend` không mở cổng host, chỉ `frontend` mở duy nhất `${FRONTEND_PORT:-80}:80` (không dính `3000:80`), `redis` có `REDIS_PASSWORD` ở `environment`, `EXPOSE_DEV_OTP: "false"`, `VNPAY_ALLOW_RETURN_CONFIRM: "false"`, không còn `dummy_key_for_dev` hay `mailhog` |
| `DEV-TC-25` | `dev.ps1` kiểm `JWT_SECRET` & profile `dev` | Phân tích cú pháp `scripts/dev.ps1` + chạy `Assert-JwtSecretConfigured` với khóa rỗng / `< 32` byte / `>= 32` byte | Thiếu hoặc `< 32` byte thoát mã `23`; `>= 32` byte qua; `Start-BackendService` / `Start-FullStackLocal` tự đặt `SPRING_PROFILES_ACTIVE=dev` khi chưa có |
