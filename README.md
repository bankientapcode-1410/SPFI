# ⚡ MTPC - Nền Tảng TMĐT Linh Kiện & Build PC Tương Thích Thông Minh

[![Spring Boot 3.5](https://img.shields.io/badge/Spring_Boot-3.5.x-brightgreen.svg?logo=springboot)](https://spring.io/projects/spring-boot)
[![Java 25](https://img.shields.io/badge/Java-25_LTS-orange.svg?logo=openjdk)](https://openjdk.org/projects/jdk/25/)
[![React 18](https://img.shields.io/badge/React-18-blue.svg?logo=react)](https://react.dev/)
[![MySQL](https://img.shields.io/badge/MySQL-8.0-4479A1.svg?logo=mysql&logoColor=white)](https://www.mysql.com/)
[![Docker Compose](https://img.shields.io/badge/Docker-Compose-2496ED.svg?logo=docker)](https://www.docker.com/)

MTPC là giải pháp thương mại điện tử chuyên sâu cho lĩnh vực phần cứng công nghệ và máy tính lắp ráp (Custom PC), tích hợp:
1. **Hardware Rule Engine:** Đánh giá tương thích phần cứng đa chiều (Socket, Chuẩn RAM, Tổng công suất nguồn TDP, Chiều dài VGA vs Vỏ Case...) trong bộ nhớ (pre-indexed Caffeine Cache) với độ trễ `< 2ms`.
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
        AuthModule["Auth & Security (JWT, OTP)"]
        CatalogModule["Catalog & JSON Specs"]
        
        subgraph RuleEngine ["Hardware Rule Engine Module"]
            Evaluator["Rule Evaluator (Sequential, Priority-Ordered)"]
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
│   │       ├── auth/                # UC0: Đăng ký (OTP), Đăng nhập, JWT
│   │       ├── product/             # UC1a, UC5: Sản phẩm, Danh mục, JSON Specs
│   │       ├── ruleengine/          # UC6: Hardware Rule Engine, Caffeine Cache
│   │       ├── pcbuilder/           # UC2: PC Builder, Real-time Rule Check & Bản lưu cấu hình
│   │       ├── ai/                  # UC1: Semantic Search, Gemini LLM Client
│   │       ├── cart/                # UC4: Quản lý giỏ hàng & kiểm tra chéo
│   │       ├── order/               # UC4, UC7: Checkout ACID, Quản lý đơn hàng
│   │       └── dashboard/           # UC8: Thống kê KPI, Doanh thu, Báo cáo
│   ├── src/main/resources/
│   │   ├── application.yml          # Cấu hình chung (không mặc định dev/JWT_SECRET)
│   │   ├── application-dev.yml      # Cấu hình môi trường dev
│   │   ├── application-prod.yml     # Cấu hình môi trường production
│   │   └── db/migration/            # Flyway Migrations (V1–V22)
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
│   ├── tailwind.config.js           # Bảng màu thiết kế MTPC: Navy, Blue, Cyan, Red
│   ├── nginx.conf                   # Reverse proxy routing /api -> Backend
│   └── Dockerfile                   # Multi-stage Nginx Container Build
├── docker/
│   └── mysql/
│       └── init.sql                 # Khởi tạo database smartpc_db
├── docs/
│   ├── detail-design/               # Tài liệu Thiết kế chi tiết (Detailed Design - DD)
│   │   ├── dd-uc0-auth-security.md  # DD Tài khoản, Xác thực JWT & Phân quyền (UC0, UC7)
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
├── docker-compose.yml               # Cấu hình gốc (không ép dev, bắt buộc JWT_SECRET)
├── docker-compose.override.yml      # Ghi đè dev local (tự gộp khi chạy docker compose up)
├── docker-compose.prod.yml          # Ghi đè production (cô lập mạng nội bộ, bắt buộc secrets)
├── .gitignore
├── AGENTS.md                        # Quy định bắt buộc cho AI Agent (DD-First Rule)
├── GEMINI.md                        # Cấu hình chỉ dẫn AI Agent
├── README.md                        # Hướng dẫn dự án & khởi chạy
└── sdd.md                           # Tài liệu thiết kế kiến trúc toàn diện hệ thống
```

---

## 🚀 3. Hướng dẫn Cài đặt & Khởi chạy (Docker)

### 3.1. Yêu cầu tiên quyết
* [Docker Desktop](https://www.docker.com/products/docker-desktop) (bật Docker Engine, Compose v2 & BuildKit).
* *(Tùy chọn)* PowerShell (có sẵn trên Windows) nếu chạy wrapper `.\dev.cmd` hoặc `.\scripts\seed-inventory.ps1`.

### 3.2. Cấu hình môi trường (`.env`)
1. Clone repository và tạo file `.env` từ file mẫu:
   ```bash
   git clone <repo_url>
   cd project1
   cp .env.example .env        # PowerShell: Copy-Item .env.example .env
   ```
2. Điền các biến cần dùng trong `.env` (không commit file này):
   * **JWT (bắt buộc ở cả dev lẫn prod):** `JWT_SECRET` tối thiểu 32 byte (tạo bằng `openssl rand -hex 32` hoặc lệnh PowerShell trong `.env.example`). Backend và Docker Compose sẽ từ chối khởi động nếu thiếu hoặc quá ngắn.
   * **Email (Mailtrap):** cấu hình để nhận OTP đăng ký, OTP quên mật khẩu, cảnh báo bảo mật và email đơn hàng (xem [Mục 3.5](#35-cấu-hình-email-mailtrap)).
   * **AI & Tìm kiếm ngữ nghĩa:** `GEMINI_API_KEY` (bắt buộc để tạo embedding thật `gemini-embedding-001` 768 chiều và chạy AI Chatbot/RAG). Có thể thêm `DEEPSEEK_API_KEY` làm phương án dự phòng khi Gemini không khả dụng. Các biến `ELASTICSEARCH_*` đã có mặc định trỏ tới container `smartpc-elasticsearch`.
   * **Thanh toán VNPAY Sandbox (tùy chọn):** `VNPAY_TMN_CODE`, `VNPAY_HASH_SECRET`, `VNPAY_PAY_URL`, `VNPAY_RETURN_URL` (để trống nếu chỉ demo COD/trả góp). Chỉ đặt `VNPAY_ALLOW_RETURN_CONFIRM=true` khi test trên localhost không có tunnel IPN.
   * **Khác (tùy chọn):** `MYSQL_HOST_PORT` (mặc định `3307`), `EXPOSE_DEV_OTP` (mặc định `false`).

### 3.3. Khởi chạy & Các lệnh Docker thường dùng

#### Khởi chạy local / dev (tự động gộp `docker-compose.yml` + `docker-compose.override.yml`)
```bash
docker compose up -d --build
```
> `backend/Dockerfile` và `frontend/Dockerfile` sử dụng **BuildKit cache mount** (`smartpc-m2`, `smartpc-npm`) cùng `.dockerignore`, giúp các lần rebuild sau nhanh hơn đáng kể. Container `smartpc-backend` chạy múi giờ `Asia/Ho_Chi_Minh` và tự động chạy Flyway migrations `V1`–`V22` (schema, luật tương thích, danh mục, kho sản phẩm và thống kê Dashboard).

#### Khởi chạy production (không nạp `docker-compose.override.yml`)
Cần khai báo đầy đủ `JWT_SECRET`, `DB_PASSWORD`, `DB_ROOT_PASSWORD`, `REDIS_PASSWORD`, `MAIL_HOST`, `MAIL_USERNAME`, `MAIL_PASSWORD`, `VNPAY_RETURN_URL` (và tùy chọn `DB_NAME`, `DB_USER`, `FRONTEND_PORT`, `DB_USE_SSL`, `DB_ALLOW_PUBLIC_KEY_RETRIEVAL`, `VNPAY_API_URL` khi cần hoàn tiền prod) trong `.env` hoặc biến môi trường server, sau đó chạy:
```bash
docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d --build
```
> Chế độ production chạy `SPRING_PROFILES_ACTIVE=prod`, không khởi động `mailhog`, không mở cổng host cho MySQL/Redis/Elasticsearch/Backend (chỉ mở cổng `frontend` `${FRONTEND_PORT:-80}:80`), bật `--requirepass` cho Redis và khóa `EXPOSE_DEV_OTP=false`, `VNPAY_ALLOW_RETURN_CONFIRM=false`.

#### Tạo tài khoản Admin (bắt buộc với DB mới)
Flyway **không** tạo sẵn tài khoản Admin. Sau khi `smartpc-backend` khởi động xong lần đầu, hoặc sau khi reset dữ liệu bằng `docker compose down -v`, chọn một trong hai cách:

* **Local / demo:** chạy `.\dev.cmd seed-users`, rồi đăng nhập bằng `admin` / `admin123`. Lệnh cho macOS / Linux và danh sách tài khoản nằm ở [Mục 3.4](#34-script--dữ-liệu-phục-vụ-demo). Không dùng cách này trên production vì mật khẩu công khai.
* **Production:** đăng ký một tài khoản tại `/register` với mật khẩu mạnh và xác thực OTP, rồi chạy câu SQL sau trên DB (thay email của bạn):
  ```sql
  UPDATE users SET role = 'ADMIN' WHERE email = 'email-cua-ban@example.com';
  ```
  Kết quả phải là `1 row affected`. Đăng xuất rồi đăng nhập lại để vào Portal Quản Trị. Các Admin tiếp theo cấp quyền tại `/admin/users`, không cần SQL.

#### Các lệnh Docker theo tình huống
| Nhu cầu | Lệnh |
| :--- | :--- |
| Khởi chạy stack khi image đã build sẵn | `docker compose up -d` |
| Rebuild riêng `backend` (sau khi sửa Java/SQL) | `docker compose up -d --build backend` |
| Rebuild riêng `frontend` (sau khi sửa React) | `docker compose up -d --build frontend` |
| Nạp lại `.env` cho Backend (sau khi sửa `MAIL_*`, `GEMINI_API_KEY`...) | `docker compose up -d --force-recreate backend` |
| Chỉ build lại image, chưa khởi động container | `docker compose build backend frontend` |
| Xem trạng thái container & healthcheck | `docker compose ps` |
| Theo dõi log Backend / Elasticsearch | `docker compose logs -f backend` / `docker compose logs -f elasticsearch` |
| Kiểm tra cụm Elasticsearch & số document đã đánh chỉ mục | `curl http://localhost:9200/_cluster/health` · `curl http://localhost:9200/smartpc_products/_count` |
| Dừng toàn bộ stack (giữ nguyên dữ liệu) | `docker compose stop` hoặc `docker compose down` |
| **Reset toàn bộ dữ liệu** (xóa volumes DB, Redis, ES) | Chạy lần lượt 2 lệnh bên dưới |

```bash
docker compose down -v
docker compose up -d --build
```

#### Địa chỉ truy cập & cổng dịch vụ
| Dịch vụ | URL / Cổng host | Ghi chú |
| :--- | :--- | :--- |
| **Frontend (React 18 + Nginx)** | http://localhost:3000 | Proxy `/api/` sang `backend:8080` |
| **Backend API** | http://localhost:8080/api/v1 | Spring Boot 3.5 + Java 25 |
| **Swagger UI** | http://localhost:8080/swagger-ui.html | Tài liệu & kiểm thử REST API |
| **Elasticsearch 8.17** | http://localhost:9200 | Index `smartpc_products` (tự fallback MySQL nếu offline) |
| **MySQL 8.0** | `localhost:3307` (container `3306`) | Đổi cổng host qua `MYSQL_HOST_PORT` |
| **Redis 7** | `localhost:6379` | Cache phiên & sản phẩm |

*(Lưu ý: dịch vụ `mailhog` chỉ nằm trong `docker-compose.override.yml` cho môi trường dev local; quy trình cài đặt/demo chỉ dùng Mailtrap theo Mục 3.5.)*

### 3.4. Script & Dữ liệu phục vụ Demo

> Chạy các script dưới đây **sau khi** `smartpc-backend` đã khởi động xong lần đầu (để Flyway tạo đầy đủ bảng `V1`–`V22`).

#### a) Seed sinh tài khoản demo (UC0 / UC7)
Nạp 7 tài khoản `@demo.smartpc.vn` từ `scripts/seed-demo-users.sql`. Chạy lại sẽ đưa các tài khoản demo về trạng thái ban đầu và không ảnh hưởng tài khoản khác.

* **Windows (PowerShell / CMD):**
  ```powershell
  .\dev.cmd seed-users
  ```
* **macOS / Linux / Git Bash (trực tiếp qua Docker):**
  ```bash
  docker exec -i smartpc-mysql sh -c 'MYSQL_PWD=$MYSQL_PASSWORD exec mysql --default-character-set=utf8mb4 --table -u$MYSQL_USER $MYSQL_DATABASE' < scripts/seed-demo-users.sql
  ```

| Tài khoản đăng nhập | Mật khẩu | Vai trò | Trạng thái |
| :--- | :--- | :---: | :--- |
| `admin` *(tên tắt của `admin@demo.smartpc.vn`)* | `admin123` | `ADMIN` | Đang hoạt động |
| `ha.le@demo.smartpc.vn` | `User@123` | `ADMIN` | Đang hoạt động |
| `huy.pham@demo.smartpc.vn`, `mai.vo@demo.smartpc.vn`, `long.dang@demo.smartpc.vn` | `User@123` | `USER` | Đang hoạt động |
| `tung.bui@demo.smartpc.vn` | `User@123` | `USER` | Đã khóa (vĩnh viễn) |
| `anh.ngo@demo.smartpc.vn` | `User@123` | `USER` | Tạm khóa (sai mật khẩu 5 lần) |

> **Cảnh báo:** mật khẩu demo yếu và công khai — chỉ dùng cho môi trường demo, tuyệt đối không chạy trên production.

#### b) Nạp / bổ sung kho hàng & luật tương thích
Flyway (`V2`–`V12`) đã tự động nạp dữ liệu gốc khi Backend khởi chạy. Khi cần nạp lại hoặc sinh thêm sản phẩm mẫu vào container `smartpc-mysql`:

```powershell
# Tự phát hiện container smartpc-mysql và nạp rules + sản phẩm mẫu (INSERT IGNORE, an toàn khi chạy lại)
.\dev.cmd seed

# Gọi trực tiếp script với tùy chọn nâng cao (PowerShell)
.\scripts\seed-inventory.ps1 -Target docker
.\scripts\seed-inventory.ps1 -Target docker -GenerateRandom -Count 50   # Sinh thêm 22 sản phẩm ngẫu nhiên (Count - 28)
.\scripts\seed-inventory.ps1 -Target docker -Reset                      # Xóa sạch products, product_embeddings, cart_items, order_details rồi nạp lại
```
*(Lưu ý: tùy chọn `-Reset` xóa dữ liệu embedding vector, giỏ hàng và chi tiết đơn hàng liên quan — chỉ dùng khi cần làm sạch kho hàng.)*

#### c) Đồng bộ Vector Embedding & Elasticsearch (AI Search / RAG)
Sau khi điền `GEMINI_API_KEY` và đảm bảo container `smartpc-elasticsearch` đã healthy:
1. Đăng nhập bằng tài khoản Admin (`admin` / `admin123`), mở http://localhost:3000/admin/products.
2. Nhấn **Đồng bộ tất cả** (hoặc gọi `POST /api/v1/admin/products/reindex-search` với JWT của `ADMIN`).
3. Kiểm tra số document đã đánh chỉ mục tại http://localhost:9200/smartpc_products/_count.

#### d) Đường dẫn nhanh cho buổi Demo
| Phân hệ | Đường dẫn |
| :--- | :--- |
| Storefront & Danh mục (UC1a) | http://localhost:3000/products |
| Tìm kiếm AI / Từ khóa (UC1) | http://localhost:3000/ai-search |
| PC Builder & Bản lưu cấu hình (UC2/UC3) | http://localhost:3000/builder |
| Giỏ hàng & Thanh toán (UC4) | http://localhost:3000/cart · http://localhost:3000/checkout |
| Đăng nhập / Đăng ký / Hồ sơ (UC0/UC9) | http://localhost:3000/login · http://localhost:3000/register · http://localhost:3000/account |
| Quản trị Sản phẩm / Danh mục (UC5) | http://localhost:3000/admin/products · http://localhost:3000/admin/categories |
| Quản trị Luật tương thích (UC6) | http://localhost:3000/admin/rules |
| Quản trị Đơn hàng & Người dùng (UC7) | http://localhost:3000/admin/orders · http://localhost:3000/admin/users |

### 3.5. Cấu hình Email (Mailtrap)
Hệ thống gửi email OTP đăng ký, OTP quên mật khẩu, cảnh báo bảo mật / khóa tài khoản và xác nhận / cập nhật trạng thái đơn hàng. Hướng dẫn sử dụng **Mailtrap Sandbox** để giữ lại mọi email thử nghiệm (không gửi tới người nhận thật), nên có thể test bằng địa chỉ email bất kỳ.

1. Đăng ký miễn phí tại https://mailtrap.io, mở **Sandboxes** *(giao diện cũ: **Email Testing → Inboxes**)*, chọn sandbox rồi mở **SMTP Settings**.
2. Điền thông tin SMTP vào file `.env`:
   ```env
   MAIL_HOST=sandbox.smtp.mailtrap.io
   MAIL_PORT=2525
   MAIL_USERNAME=<username của sandbox>
   MAIL_PASSWORD=<password của sandbox>
   MAIL_FROM=no-reply@smartpc.vn
   EXPOSE_DEV_OTP=false
   ```
3. Nạp lại cấu hình cho container Backend:
   ```bash
   docker compose up -d --force-recreate backend
   ```
4. Thực hiện đăng ký / quên mật khẩu / đặt hàng trên web rồi kiểm tra email trong sandbox Mailtrap.

**Lỗi thường gặp** (xem log bằng `docker compose logs backend`, tìm `[AuthEmailService]`, `confirmation email` hoặc `status email`):

| Lỗi | Nguyên nhân | Cách xử lý |
| :--- | :--- | :--- |
| `535` / `Authentication failed` | Sai `MAIL_USERNAME` hoặc `MAIL_PASSWORD` | Copy lại từ **SMTP Settings** trên Mailtrap rồi chạy `docker compose up -d --force-recreate backend` |
| `Mail server connection failed` | Thiếu biến `MAIL_*`, container chưa recreate, hoặc mạng chặn cổng `2525` | Kiểm tra `.env`, recreate `backend`, hoặc thử `MAIL_PORT=587` |
| `550 Too many emails per second` | Gói Mailtrap miễn phí giới hạn tốc độ gửi | Chờ khoảng 10 giây rồi gửi lại |
| Gửi được nhưng không thấy email trên Mailtrap | Mở nhầm sandbox hoặc chưa khai báo `MAIL_HOST` trong `.env` (container dev sẽ rơi về `mailhog` trong `docker-compose.override.yml`) | Mở đúng sandbox khớp `MAIL_USERNAME` và xác nhận `MAIL_HOST=sandbox.smtp.mailtrap.io` trong `.env` |

> **Bảo mật:** không commit `.env`. Nếu lỡ đẩy `MAIL_PASSWORD` lên Git, reset credentials ngay trên Mailtrap. `EXPOSE_DEV_OTP=true` khiến API quên mật khẩu trả thẳng mã OTP để test nhanh — chỉ dùng trên máy cá nhân.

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

> *Ghi chú:* Các trường có tiền tố `_` là trường tính toán động (aggregate values) được `AggregateCalculator` tính toán trong bộ nhớ runtime trước khi đánh giá tuần tự các luật đang hoạt động theo thứ tự `priority ASC`.

---