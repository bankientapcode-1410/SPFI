# ⚡ SmartPC - Nền Tảng TMĐT Linh Kiện & Build PC Tương Thích Thông Minh

[![Spring Boot 3.5](https://img.shields.io/badge/Spring_Boot-3.5.x-brightgreen.svg?logo=springboot)](https://spring.io/projects/spring-boot)
[![Java 25](https://img.shields.io/badge/Java-25_LTS-orange.svg?logo=openjdk)](https://openjdk.org/projects/jdk/25/)
[![React 18](https://img.shields.io/badge/React-18-blue.svg?logo=react)](https://react.dev/)
[![MySQL](https://img.shields.io/badge/MySQL-8.0-4479A1.svg?logo=mysql&logoColor=white)](https://www.mysql.com/)
[![Docker Compose](https://img.shields.io/badge/Docker-Compose-2496ED.svg?logo=docker)](https://www.docker.com/)

SmartPC là giải pháp thương mại điện tử chuyên sâu cho lĩnh vực phần cứng công nghệ và máy tính lắp ráp (Custom PC), tích hợp:
1. **Hardware Rule Engine:** Đánh giá tương thích phần cứng đa chiều (Socket, Chuẩn RAM, Tổng công suất nguồn TDP, Chiều dài VGA vs Vỏ Case...) song song với độ trễ `< 2ms`.
2. **AI Semantic Search & Reasoning (Google Gemini):** Trích xuất nhu cầu bằng ngôn ngữ tự nhiên, tìm kiếm theo độ tương tự vector và đóng vai trò "chuyên gia tư vấn phần cứng".
3. **PC Builder & Bản lưu cấu hình:** Ráp cấu hình, lưu tối đa 5 bản và chia sẻ bằng mã cấu hình. Phân tích điểm nghẽn và gợi ý nâng cấp bằng AI sẽ bổ sung sau.

---

## 🏛️ 1. Kiến trúc Tổng thể (High-Level Architecture)

Dự án áp dụng mô hình **Monorepo** với kiến trúc **Java Monolith (Spring Boot 3.5 + Java 25 LTS)** kết hợp **React 18 Frontend**, được tối ưu cho nhóm phát triển 2 người (loại bỏ chi phí vận hành microservices và độ trễ gọi mạng cục bộ).

```mermaid
flowchart TD
    Client["Frontend (React 18 + Vite + TailwindCSS)"]
    Client -->|"REST API / JSON (Port 8080)"| CoreBackend["Core Backend (Spring Boot Monolith)"]
    
    subgraph CoreBackend ["Core Backend (Java 25)"]
        direction TB
        AuthModule["Auth & Security (JWT, OAuth2)"]
        CatalogModule["Catalog & JSON Specs"]
        
        subgraph RuleEngine ["Hardware Rule Engine Module"]
            Evaluator["Rule Evaluator (CompletableFuture)"]
            Aggregator["Aggregate Calculator (_total_tdp, _count)"]
            Cache["In-Memory Cache (Caffeine)"]
        end

        subgraph AIModule ["AI & Search Module"]
            GeminiClient["Gemini LLM (Intent Parsing & Advisor)"]
            VectorSearch["Similarity Search"]
        end

        OrderModule["Cart & Checkout (ACID Transactions)"]
    end

    CoreBackend --> MySQL[("MySQL 8.0\n(Dữ liệu quan hệ)")]
    CoreBackend --> Redis[("Redis 7 Cache\n(Session, Hot Products)")]
    CoreBackend --> Mailhog["Mailtrap / Mailhog (SMTP Email Testing)"]
```

---

## 📂 2. Cấu trúc Thư mục Repository (Monorepo Layout)

```text
.
├── .github/
│   └── workflows/
│       ├── backend-ci.yml           # CI: Build, Unit test Spring Boot với JDK 25
│       └── frontend-ci.yml          # CI: Lint, Type-check, Build React Vite
├── backend/                         # Core Monolith (Spring Boot 3.5.x, Java 25)
│   ├── src/main/java/com/smartpc/
│   │   ├── SmartPcApplication.java  # Main Application Entry Point
│   │   ├── common/                  # Global exceptions, ApiResponse, BaseEntity
│   │   ├── config/                  # SecurityConfig, CacheConfig, AsyncConfig
│   │   └── modules/
│   │       ├── auth/                # UC0: Đăng ký, Đăng nhập, OAuth2
│   │       ├── product/             # UC1a, UC5: Sản phẩm, Danh mục, JSON Specs
│   │       ├── ruleengine/          # UC6: Hardware Rule Engine, Caffeine Cache
│   │       ├── pcbuilder/           # UC2: PC Builder, Real-time Rule Check & Bản lưu cấu hình
│   │       ├── ai/                  # UC1: Semantic Search, Gemini LLM Client
│   │       ├── cart/                # UC4: Quản lý giỏ hàng & kiểm tra chéo
│   │       ├── order/               # UC4, UC7: Checkout ACID, Quản lý đơn hàng
│   │       └── dashboard/           # UC8: Thống kê KPI, Doanh thu, Báo cáo
│   ├── src/main/resources/
│   │   ├── application.yml          # Cấu hình chung
│   │   ├── application-dev.yml      # Cấu hình môi trường dev
│   │   └── db/migration/            # Flyway Migrations (V1 Schema, V2 Rules Seed)
│   ├── pom.xml                      # Maven Dependencies
│   └── Dockerfile                   # Multi-stage Java 25 Container Build
├── frontend/                        # Web Client (React 18, Vite, TypeScript, TailwindCSS)
│   ├── src/
│   │   ├── components/              # Reusable UI (Button, Modal, Badges, QuickChips)
│   │   ├── features/                # Domain Modules: auth, catalog, pc-builder, profile
│   │   ├── services/                # Axios API Service Clients
│   │   ├── stores/                  # Zustand Global State (builderStore, cartStore)
│   │   ├── types/                   # TypeScript DTOs & Entity Types
│   │   ├── App.tsx                  # Root Application Component
│   │   └── main.tsx                 # Entry Point
│   ├── package.json
│   ├── vite.config.ts
│   ├── tailwind.config.js           # Bảng màu thiết kế SmartPC: Navy, Blue, Cyan, Red
│   ├── nginx.conf                   # Reverse proxy routing /api -> Backend
│   └── Dockerfile                   # Multi-stage Nginx Container Build
├── docker/
│   └── mysql/
│       └── init.sql                 # Khởi tạo database smartpc_db
├── docs/
│   ├── detail-design/               # Tài liệu Thiết kế chi tiết (Detailed Design - DD)
│   │   ├── dd-uc6-core-rule-engine.md # DD Core Rule Engine & Quản lý Tập luật (UC6)
│   │   ├── dd-uc5-product-catalog.md  # DD Quản lý Sản phẩm & Danh mục (UC1a, UC5)
│   │   ├── dd-java-runtime-upgrade.md # DD Nâng cấp Java Runtime lên Java 25 LTS
│   │   └── dd-local-dev-automation.md # DD Kịch bản tự động hóa Local Dev / Demo
│   ├── screens/                     # Toàn bộ ảnh mockup giao diện (screen0.png -> screen6.png)
│   ├── stitch_prompts.md            # Bộ prompt UI Stitch tương ứng screen0 -> screen6
│   └── REPO_DESIGN.md               # Bản thiết kế chi tiết kiến trúc repository
├── scripts/
│   ├── dev.ps1                      # Kịch bản điều phối Local Dev / Demo (PowerShell)
│   └── seed-compat-rules.sql        # 10 tập luật tương thích phần cứng mẫu
├── dev.cmd                          # 1-Click Local Dev & Demo Launcher trên Windows
├── docker-compose.yml               # Khởi chạy full-stack 1-click
├── .gitignore
├── AGENTS.md                        # Quy định bắt buộc cho AI Agent (DD-First Rule)
├── GEMINI.md                        # Cấu hình chỉ dẫn AI Agent
├── README.md                        # Hướng dẫn dự án & khởi chạy
└── sdd.md                           # Tài liệu thiết kế kiến trúc toàn diện hệ thống
```

---

## 🚀 3. Hướng dẫn Cài đặt & Khởi chạy Nhanh (Quickstart)

### Cách 0: Khởi chạy tự động bằng 1-Click Script trên Windows (Nhanh nhất)
Sử dụng công cụ điều phối `dev.cmd` / `scripts/dev.ps1` để tự động kiểm tra môi trường và bật Demo:

```powershell
# Mở Menu tương tác + Bảng chẩn đoán môi trường:
.\dev.cmd

# Hoặc chạy trực tiếp từng chế độ:
.\dev.cmd ui         # Bật ngay giao diện Frontend Demo (http://localhost:3000)
.\dev.cmd full       # Bật đồng thời Backend (8080) + Frontend (3000)
.\dev.cmd setup-db   # Tự động khởi tạo smartpc_db trên MySQL 8.0 cài sẵn trên máy
.\dev.cmd check      # Kiểm tra trạng thái Node, Java, Maven, MySQL, Docker & Ports
.\dev.cmd stop       # Dừng toàn bộ tiến trình dev trên port 3000 / 8080
```

### Cách 1: Khởi chạy bằng Docker Compose (Khuyến nghị)
Yêu cầu: Đã cài đặt [Docker Desktop](https://www.docker.com/products/docker-desktop).

```bash
# 1. Clone repository
git clone <repo_url>
cd project1

# 2. Khởi chạy toàn bộ hệ thống (MySQL, Redis, Mailhog, Backend, Frontend)
docker compose up -d

# 3. Truy cập các dịch vụ:
# - Frontend:        http://localhost:3000
# - Backend API:     http://localhost:8080/api/v1
# - Swagger UI:      http://localhost:8080/swagger-ui.html
# - Mailhog Web UI:  http://localhost:8025
```

### Cách 2: Khởi chạy thủ công cho Môi trường Phát triển (Local Dev)
Yêu cầu: Đã cài đặt **JDK 25 LTS**, **Maven 3.9+**, và **Node.js 20+**.

#### Bước 1: Chạy Database & Redis qua Docker
```bash
docker compose up -d mysql redis mailhog
```

#### Bước 2: Chạy Backend (Spring Boot 3.5 + Java 25 LTS)
```bash
cd backend
mvn clean spring-boot:run
```

#### Bước 3: Chạy Frontend (React + Vite)
```bash
cd frontend
npm install
npm run dev
# Truy cập giao diện tại: http://localhost:3000
```

### Cấu hình Email (Mailtrap hoặc Mailhog)
Hệ thống gửi email OTP đăng ký, OTP quên mật khẩu, thông báo tài khoản và xác nhận đơn hàng. Cả hai hộp thư thử dưới đây đều giữ lại mọi email, không gửi tới người nhận thật, nên có thể đăng ký bằng địa chỉ bất kỳ.

* **Mailhog (mặc định):** không cần cấu hình. Chạy container `mailhog` rồi xem email tại http://localhost:8025.
* **Mailtrap (online):**
  1. Đăng ký miễn phí tại https://mailtrap.io, mở **Sandboxes** (giao diện cũ: **Email Testing → Inboxes**), chọn sandbox rồi mở **SMTP Settings**.
  2. Copy `.env.example` thành `.env` nếu chưa có, rồi điền:
     ```env
     MAIL_HOST=sandbox.smtp.mailtrap.io
     MAIL_PORT=2525
     MAIL_USERNAME=<username của sandbox>
     MAIL_PASSWORD=<password của sandbox>
     ```
  3. Khởi động lại backend bằng `.\dev.cmd full` hoặc `docker compose up -d backend`.

> **Lưu ý:** chỉ `dev.cmd` và Docker Compose tự đọc `.env`. Khi chạy bằng `mvn spring-boot:run` hoặc nút Run của IDE, phải tự khai báo các biến `MAIL_*`, nếu không email sẽ đi về Mailhog ở `localhost:1025`.

**Lỗi thường gặp** (xem lý do trong log backend, dòng `[AuthEmailService] Không gửi được email`):

| Lỗi | Nguyên nhân | Cách xử lý |
| :--- | :--- | :--- |
| `535` / `Authentication failed` | Sai username hoặc password | Copy lại từ **SMTP Settings**, khởi động lại backend |
| `Mail server connection failed` | Chưa chạy Mailhog, `.env` chưa được nạp, hoặc mạng chặn cổng | Chạy `docker compose up -d mailhog`, kiểm tra lưu ý ở trên, hoặc thử `MAIL_PORT=587` |
| `550 Too many emails per second` | Mailtrap miễn phí giới hạn tốc độ gửi | Chờ khoảng 10 giây rồi gửi lại |
| Gửi được nhưng không thấy email | Đang mở nhầm sandbox, hoặc email đã về Mailhog | Mở đúng sandbox có username trong `.env`, kiểm tra http://localhost:8025 |

**Gửi email thật qua Gmail:** bật xác minh 2 bước, tạo **App password** trong tài khoản Google, rồi đổi `.env`, không cần sửa code:
```env
MAIL_HOST=smtp.gmail.com
MAIL_PORT=587
MAIL_USERNAME=<địa chỉ Gmail>
MAIL_PASSWORD=<app password 16 ký tự, bỏ dấu cách>
MAIL_FROM=<cùng địa chỉ Gmail>
```

**Bảo mật:** không commit `.env`. Nếu lỡ đẩy password lên GitHub, vào Mailtrap reset credentials ngay. `EXPOSE_DEV_OTP=true` làm API quên mật khẩu trả luôn mã OTP để thử nhanh, chỉ dùng trên máy cá nhân.

---

## 🛠️ 4. Bộ Quy tắc Tương thích Phần cứng (Hardware Rule Engine)

Dự án cài đặt sẵn **10 quy tắc cốt lõi** trong `scripts/seed-compat-rules.sql` và Flyway `V2__seed_rules.sql`:

| Tên Quy Tắc | Cặp Linh Kiện | Thuộc Tính Nguồn | Toán Tử | Thuộc Tính Đích | Mức Độ |
| :--- | :--- | :--- | :---: | :--- | :---: |
| **CPU-Motherboard Socket Match** | CPU → Motherboard | `socket_type` | `IN` | `supported_sockets` | `ERROR` |
| **RAM Type Compatibility** | RAM → Motherboard | `memory_type` | `IN` | `supported_memory_types` | `ERROR` |
| **RAM Slot Count** | RAM (số lượng) → Motherboard | `_count` | `LTE` | `ram_slots` | `ERROR` |
| **Max RAM Capacity** | RAM (tổng GB) → Motherboard | `_sum_capacity_gb` | `LTE` | `max_ram_gb` | `ERROR` |
| **GPU Length vs Case** | GPU → Case | `length_mm` | `LTE` | `max_gpu_length_mm` | `ERROR` |
| **CPU Cooler Socket Support** | CPU → CPU_Cooler | `socket_type` | `IN` | `supported_sockets` | `ERROR` |
| **PSU Wattage Sufficiency** | Hệ thống (TDP) → PSU | `_total_tdp_w` | `LTE` | `rated_wattage_w` | `WARNING` |
| **Mainboard Form Factor vs Case** | Motherboard → Case | `form_factor` | `IN` | `supported_form_factors` | `ERROR` |
| **M.2 Slot Count** | SSD_M2 (số lượng) → Motherboard | `_count` | `LTE` | `m2_slots` | `WARNING` |
| **PCIe Generation** | GPU → Motherboard | `pcie_gen` | `LTE` | `max_pcie_gen` | `INFO` |

> *Ghi chú:* Các trường có tiền tố `_` là trường tính toán động (aggregate values) được `AggregateCalculator` tính toán trong bộ nhớ runtime trước khi evaluate rules song song bằng `CompletableFuture`.

---