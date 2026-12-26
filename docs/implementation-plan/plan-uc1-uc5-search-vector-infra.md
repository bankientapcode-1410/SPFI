# KẾ HOẠCH ĐIỀU PHỐI WAVE (WAVE & COORDINATION PLAN)
## UC1 & UC5 - Hạ tầng Elasticsearch 8, Gemini EmbeddingModel & Vector RAG

* **Mã plan:** `PLAN-UC1-UC5-SEARCH-VECTOR-INFRA`
* **Master DD liên quan:**
  * [dd-uc5-product-catalog.md](../detail-design/dd-uc5-product-catalog.md) (`WBS 7.2.4`, `7.2.6`)
  * [dd-uc1-ai-chat.md](../detail-design/dd-uc1-ai-chat.md) (`WBS 7.3`)
* **Sub-DD trong phạm vi:**
  * [dd-uc5-embedding-and-es-sync.md](../detail-design/uc5-product-catalog/dd-uc5-embedding-and-es-sync.md)
  * [dd-uc1-elasticsearch-fuzzy-search.md](../detail-design/uc1-ai-chat/dd-uc1-elasticsearch-fuzzy-search.md)
  * [dd-uc1-vector-semantic-rag.md](../detail-design/uc1-ai-chat/dd-uc1-vector-semantic-rag.md)
* **Trạng thái tổng:** `DONE` (2026-12-26)
* **DD Check:** PASS (2026-12-26) — đã đối chiếu: `sdd.md`, `dd-uc1-ai-chat`, `dd-uc1-search-mode`, `dd-uc5-product-catalog`, 3 Sub-DD mới, `AGENTS.md`, code Backend/Frontend (kèm Reviewer độc lập; đã sửa đủ `BLOCKER` B1–B7)

---

## 1. Sơ đồ Phụ thuộc Wave

```mermaid
flowchart LR
    W0["Wave 0<br/>Infra, Config & V19"] --> W1["Wave 1<br/>7.2.4 & 7.2.6 Embedding + ES Sync"]
    W1 --> W2["Wave 2<br/>7.3 ES Fuzzy Search"]
    W2 --> W3["Wave 3<br/>7.3.3 & 7.3.4 Vector kNN + RAG"]
    W3 --> WF["Final Wave<br/>Integration & Gate 3"]
```

> Các Wave `1 → 2 → 3` chạy **tuần tự** vì cùng ghi vào file dùng chung `ElasticsearchProductClient.java` (mỗi lần chỉ 1 Wave giữ quyền ghi).

---

## 2. Bảng Điều phối Wave & Khóa Ghi File Dùng chung

| Wave | Hạng mục (`WBS` / Sub-DD) | Chế độ | Shared-File Write Lock | Depends on | Cổng kiểm chứng (Verify Gate) | Trạng thái |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `Wave 0` | Infra, Config & Migration (`docker-compose.yml`, `application.yml`, `.env.example`, `scripts/dev.ps1`, `V19__reset_mock_embeddings_pending.sql`) | `Coordinator` | `docker-compose.yml`, `application.yml`, `.env.example`, `scripts/dev.ps1`, `V19__*.sql` | — | `mvn -f backend/pom.xml test-compile` pass | `DONE` |
| `Wave 1` | `7.2.4`, `7.2.6` Gemini EmbeddingModel & ES Sync ([dd-uc5-embedding-and-es-sync.md](../detail-design/uc5-product-catalog/dd-uc5-embedding-and-es-sync.md)) | `Scoped Subagent` | `ElasticsearchProductClient.java`, `ProductVectorSyncService.java`, `ProductAdminService.java`, `ProductAdminController.java`, `ProductRepository.java`, `ProductEmbeddingRepository.java`, `ProductEmbedding.java`, `product.types.ts`, `productAdminService.ts`, `AdminProductListPage.tsx` | `Wave 0` | `GeminiEmbeddingModelTest`, `ProductVectorSyncServiceTest`, `ElasticsearchProductClientTest`, `ProductAdminServiceTest`, `AdminProductListPage.test.tsx`, `productAdminService.test.ts` (`TC-PROD-46..53`) | `DONE` |
| `Wave 2` | `7.3` ES Fuzzy Search ([dd-uc1-elasticsearch-fuzzy-search.md](../detail-design/uc1-ai-chat/dd-uc1-elasticsearch-fuzzy-search.md)) | `Scoped Subagent` | `ElasticsearchProductClient.java`, `ProductService.java` | `Wave 1` | `ElasticsearchProductSearchServiceTest`, `ProductServiceKeywordSearchTest` (`TC-CHAT-41..47`) | `DONE` |
| `Wave 3` | `7.3.3`, `7.3.4` Vector kNN & RAG ([dd-uc1-vector-semantic-rag.md](../detail-design/uc1-ai-chat/dd-uc1-vector-semantic-rag.md)) | `Scoped Subagent` | `ElasticsearchProductClient.java`, `BuildFeasibilityCalculator.java`, `GeminiChatService.java`, `AIChatController.java`, `productService.ts`, `aiChat.test.tsx` | `Wave 2` | `ProductSemanticSearchServiceTest`, `GeminiChatServiceRagTest`, `GeminiChatServiceTest`, `GeminiChatServiceModelChainTest`, `aiChat.test.tsx` (`TC-CHAT-48..55`, `22`, `24`) | `DONE` |
| `Final Wave` | Tích hợp & Cổng 3 toàn hệ thống | `Coordinator` | — | `Wave 3` | `mvn -f backend/pom.xml test`, `npm --prefix frontend test`, `npm --prefix frontend run build`, smoke flow thật | `DONE` |

---

## 3. Rủi ro & Ghi chú

1. **Docker chưa bật trên máy dev:** `ElasticsearchProductClient`, `ElasticsearchProductSearchService` và luồng kNN sẽ được kiểm chứng đầy đủ qua mock `HttpServer` trong unit test; luồng thật qua container Elasticsearch `8.17.3` sẽ ghi nhận rõ là *chưa kiểm tra* nếu Docker chưa chạy khi kết thúc `Final Wave`.
2. **Quota Gemini Embedding:** `processReindexAllAsync` chia lô 10 sản phẩm, nghỉ 1 giây giữa các lô và dừng sớm nếu gặp `429`. Với ~97 sản phẩm, lần reindex đầu chỉ tốn khoảng 10 giây nghỉ giữa lô.
3. **FPT AI Factory (`dd-uc1-ai-chat.md` v1.3):** tiếp tục **tạm hoãn** theo quyết định của User (2026-12-26), chỉ dùng Gemini.
4. **Không cần sửa `ErrorCode.java` và `SecurityConfig.java`:** dùng lại các mã lỗi `PROD_AI_GATEWAY_*` / `VALIDATION_ERROR` và rule `/api/v1/admin/**`, `/api/v1/ai/**` hiện có.
