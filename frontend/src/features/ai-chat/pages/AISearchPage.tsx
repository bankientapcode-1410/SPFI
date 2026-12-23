import { useState, useEffect } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import {
  Bot,
  Search,
  ArrowRight,
  ShieldCheck,
  Cpu,
  Loader2,
} from 'lucide-react';
import { aiChatService, extractProductsFromAiReply } from '../../../services/aiChatService';
import { productService } from '../../../services/productService';
import { ProductSummaryDTO, AdminProductDTO } from '../../product-catalog/types/product.types';
import { MOCK_PRODUCTS } from '../../../services/mockData';
import { ChatResponse } from '../types/chat.types';
import { ProductCard } from '../../product-catalog/components/ProductCard';
import { ChatAdviceRenderer } from '../components/ChatAdviceRenderer';

const SAMPLE_PROMPTS = [
  'Card màn hình dưới 8 triệu chơi game mượt',
  'Build PC gaming 15 triệu chiến mọi game eSports',
  'Cấu hình làm đồ họa 3D và render Premiere tầm 25 triệu',
  'Nâng cấp RAM và SSD cho máy tính văn phòng',
];

export function AISearchPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialQuery = searchParams.get('q') || '';

  const [inputQuery, setInputQuery] = useState(initialQuery);
  const [activeQuery, setActiveQuery] = useState(initialQuery);
  const [aiData, setAiData] = useState<ChatResponse | null>(null);
  const [chatRecommendedProducts, setChatRecommendedProducts] = useState<AdminProductDTO[]>([]);
  const [products, setProducts] = useState<ProductSummaryDTO[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  // Đếm giây thời gian phân tích thực tế để người dùng thấy hệ thống đang làm việc
  useEffect(() => {
    let interval: NodeJS.Timeout;
    if (isLoading) {
      setElapsedSeconds(0);
      interval = setInterval(() => {
        setElapsedSeconds((prev) => prev + 1);
      }, 1000);
    }
    return () => clearInterval(interval);
  }, [isLoading]);

  useEffect(() => {
    const q = searchParams.get('q') || '';
    setInputQuery(q);
    setActiveQuery(q);
    if (q.trim()) {
      executeAISearch(q);
    }
  }, [searchParams]);

  const executeAISearch = async (queryText: string) => {
    setIsLoading(true);
    try {
      // 1. Gọi Chat AI Gemini để phân tích và tư vấn
      const aiRes = await aiChatService.sendMessage({ message: queryText });

      // 2. Trích xuất sản phẩm trực tiếp từ AI đề xuất ("AI đề xuất gì thì kèm theo sản phẩm đó trên đoạn chat")
      // Ưu tiên danh sách recommended_product_ids mà AI trả về, kết hợp trích xuất từ nội dung phản hồi
      const { cleanReply, recommendedProducts: extractedProducts } = extractProductsFromAiReply(
        aiRes?.reply,
        MOCK_PRODUCTS
      );

      const recommendedProducts: AdminProductDTO[] = [];
      const seenIds = new Set<string>();

      if (Array.isArray(aiRes?.recommended_product_ids)) {
        for (const id of aiRes.recommended_product_ids) {
          const matched = MOCK_PRODUCTS.find((p) => p.product_id === id);
          if (matched && !seenIds.has(matched.product_id)) {
            seenIds.add(matched.product_id);
            recommendedProducts.push(matched);
          }
        }
      }

      for (const p of extractedProducts) {
        if (!seenIds.has(p.product_id)) {
          seenIds.add(p.product_id);
          recommendedProducts.push(p);
        }
      }

      setAiData({
        ...aiRes,
        reply: cleanReply || aiRes?.reply || '',
      });
      setChatRecommendedProducts(recommendedProducts);

      // 3. Lấy danh sách "Các sản phẩm đề xuất khác" (phù hợp nhu cầu nhưng KHÔNG trùng với sản phẩm trên chat)
      const chatProductIds = recommendedProducts.map((p) => p.product_id);
      const otherRes = await productService.getOtherRecommendedProducts(queryText, chatProductIds);
      if (otherRes && otherRes.data && otherRes.data.content) {
        setProducts(otherRes.data.content);
      }
    } catch (err) {
      console.error('Lỗi khi gọi tìm kiếm AI:', err);
    } finally {
      setIsLoading(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputQuery.trim()) return;
    setSearchParams({ q: inputQuery.trim() });
  };

  const handlePromptClick = (prompt: string) => {
    setInputQuery(prompt);
    setSearchParams({ q: prompt });
  };

  return (
    <div className="max-w-7xl mx-auto px-4 py-8 space-y-8">
      {/* Search Header Panel */}
      <div className="bg-white rounded-2xl p-6 sm:p-8 shadow-ink-xs border border-slate-900/[0.08]">
        <div className="max-w-3xl space-y-4">
          <h1 className="text-2xl sm:text-[32px] font-medium tracking-[-0.02em] text-ink-primary leading-[1.15]">
            Tìm kiếm &amp; tư vấn cấu hình phần cứng
          </h1>

          <p className="text-sm text-ink-secondary leading-relaxed">
            Nhập mục đích sử dụng, ngân sách dự kiến hoặc tựa game muốn chơi. Hệ thống phân tích thông số kho hàng và đối soát tương thích trực tiếp.
          </p>

          <form onSubmit={handleSubmit} className="flex flex-col sm:flex-row gap-2.5 pt-1">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-ink-muted absolute left-3.5 top-1/2 -translate-y-1/2" strokeWidth={1.5} />
              <input
                type="text"
                value={inputQuery}
                onChange={(e) => setInputQuery(e.target.value)}
                placeholder="VD: Card đồ họa dưới 8 triệu, CPU dựng video Premiere"
                className="w-full h-11 bg-ink-bg focus:bg-white text-ink-primary placeholder:text-ink-muted text-sm rounded-[10px] pl-10 pr-4 border border-slate-900/[0.1] focus:border-smart-blue focus:outline-none transition-colors duration-150 ease-smooth"
              />
            </div>
            <button
              type="submit"
              disabled={isLoading || !inputQuery.trim()}
              className="h-11 bg-smart-blue hover:bg-smart-blue-hover active:scale-[0.98] disabled:opacity-50 text-white font-medium text-sm px-5 rounded-[10px] transition-[background-color,transform] duration-150 ease-smooth flex items-center justify-center gap-2 flex-shrink-0"
            >
              {isLoading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" strokeWidth={1.75} />
                  <span>Đang phân tích</span>
                </>
              ) : (
                <span>Phân tích cấu hình</span>
              )}
            </button>
          </form>

          {/* Quick Prompts */}
          <div className="pt-1 flex flex-wrap items-center gap-2">
            <span className="text-xs text-ink-muted">Gợi ý:</span>
            {SAMPLE_PROMPTS.map((p, idx) => (
              <button
                key={idx}
                onClick={() => handlePromptClick(p)}
                className="text-xs px-2.5 py-1 rounded-[6px] bg-ink-bg hover:bg-ink-raised text-ink-secondary hover:text-ink-primary border border-slate-900/[0.08] transition-colors duration-150 ease-smooth"
              >
                {p}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Clean Analyzing Status Box */}
      {isLoading && (
        <div className="rounded-2xl bg-white border border-slate-900/[0.08] p-6 shadow-ink-xs space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-900/[0.06] pb-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-ink-raised border border-slate-900/[0.06] flex items-center justify-center text-smart-blue">
                <Loader2 className="w-5 h-5 animate-spin" strokeWidth={1.75} />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="font-medium text-base text-ink-primary">
                    Đang phân tích cấu hình
                  </h3>
                  <span className="spec-tag">{elapsedSeconds}s</span>
                </div>
                <p className="text-xs text-ink-muted mt-0.5">
                  Truy vấn: <span className="text-ink-primary font-mono">&quot;{activeQuery}&quot;</span>
                </p>
              </div>
            </div>

            <div className="inline-flex items-center gap-1.5 text-xs text-ink-secondary self-start sm:self-auto">
              <ShieldCheck className="w-4 h-4 text-[#16A34A]" strokeWidth={1.5} />
              <span>Đối soát quy tắc tương thích</span>
            </div>
          </div>

          <div className="bg-ink-bg rounded-lg px-4 py-3 border border-slate-900/[0.06] text-xs text-ink-secondary">
            {elapsedSeconds < 3 && 'Đang gửi truy vấn và ngữ cảnh phần cứng tới hệ thống phân tích...'}
            {elapsedSeconds >= 3 && elapsedSeconds < 7 && 'Đang tính toán cấu hình cân bằng hiệu năng và ngân sách...'}
            {elapsedSeconds >= 7 && elapsedSeconds < 12 && 'Đang rà soát giá niêm yết và tồn kho thực tế tại SmartPC...'}
            {elapsedSeconds >= 12 && 'Đang hoàn tất danh sách linh kiện đề xuất...'}
          </div>
        </div>
      )}

      {/* AI Analysis Panel */}
      {!isLoading && aiData && (
        <div className="bg-white border border-slate-900/[0.08] rounded-2xl p-6 sm:p-8 shadow-ink-xs space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-900/[0.06] pb-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-smart-blue/[0.08] text-smart-blue flex items-center justify-center">
                <Bot className="w-5 h-5" strokeWidth={1.5} />
              </div>
              <div>
                <h3 className="font-medium text-base text-ink-primary">
                  Phân tích &amp; đề xuất phần cứng
                </h3>
                <p className="text-xs text-ink-muted">
                  Truy vấn: &quot;{activeQuery}&quot;
                </p>
              </div>
            </div>

            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[6px] bg-emerald-50 border border-emerald-200 text-[#16A34A] text-xs font-medium self-start sm:self-auto">
              <ShieldCheck className="w-4 h-4" strokeWidth={1.5} />
              <span>Đã đối soát tương thích</span>
            </div>
          </div>

          {/* AI Advice with Inline ChatProductCards */}
          <ChatAdviceRenderer
            reply={aiData.reply}
            recommendedProducts={chatRecommendedProducts}
          />

          {/* Suggestions */}
          {aiData.suggestions && aiData.suggestions.length > 0 && (
            <div className="pt-4 border-t border-slate-900/[0.06] flex flex-wrap items-center gap-2">
              <span className="text-xs text-ink-muted">Câu hỏi tiếp theo:</span>
              {aiData.suggestions.map((sug, idx) => (
                <button
                  key={idx}
                  onClick={() => handlePromptClick(sug)}
                  className="px-2.5 py-1 rounded-[6px] bg-ink-bg hover:bg-ink-raised text-ink-secondary hover:text-ink-primary text-xs font-medium transition-colors duration-150 ease-smooth border border-slate-900/[0.08]"
                >
                  {sug}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Matching Products Grid */}
      {!isLoading && (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-4">
            <h2 className="text-base font-medium text-ink-primary flex items-center gap-2">
              <Cpu className="w-4 h-4 text-ink-muted" strokeWidth={1.5} />
              <span>{activeQuery ? `Sản phẩm đề xuất khác cho "${activeQuery}"` : 'Sản phẩm đề xuất khác'}</span>
              {products.length > 0 && (
                <span className="spec-tag">{products.length}</span>
              )}
            </h2>

            <Link
              to="/products"
              className="text-xs font-medium text-smart-blue hover:underline flex items-center gap-1 flex-shrink-0"
            >
              <span>Xem toàn bộ danh mục</span>
              <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.5} />
            </Link>
          </div>

          {products.length > 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-5">
              {products.map((product) => (
                <ProductCard key={product.product_id} product={product} />
              ))}
            </div>
          ) : (
            <div className="bg-white rounded-xl p-10 text-center border border-slate-900/[0.08] text-sm text-ink-muted">
              <p>Nhập câu hỏi phía trên để nhận phân tích cấu hình và danh sách linh kiện phù hợp.</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
