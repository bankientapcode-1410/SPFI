import { useState, useEffect } from 'react';
import { useNavigate, useSearchParams, Link } from 'react-router-dom';
import {
  Bot,
  Search,
  ArrowRight,
  ShieldCheck,
  Cpu,
  Loader2,
} from 'lucide-react';
import { SearchModeToggle } from '@/components/SearchModeToggle';
import { KEYWORD_PLACEHOLDER, searchPath, useSearchMode, type AiFallbackState } from '@/hooks/useSearchMode';
import { aiChatService } from '../../../services/aiChatService';
import { productService } from '../../../services/productService';
import { ProductSummaryDTO } from '../../product-catalog/types/product.types';
import { ChatAdvice, ChatResponse } from '../types/chat.types';
import { resolveChatAdvice } from '../utils/resolveChatAdvice';
import { ProductCard } from '../../product-catalog/components/ProductCard';
import { ChatAdviceRenderer } from '../components/ChatAdviceRenderer';
import { RetryNotice } from '../components/RetryNotice';

const SAMPLE_PROMPTS = [
  'Card màn hình dưới 8 triệu chơi game mượt',
  'Build PC gaming 15 triệu chiến mọi game eSports',
  'Cấu hình làm đồ họa 3D và render Premiere tầm 25 triệu',
  'Nâng cấp RAM và SSD cho máy tính văn phòng',
];

interface SearchProducts {
  advice: ChatAdvice;
  otherProducts: ProductSummaryDTO[];
  hasOthersError: boolean;
}

interface SearchResult extends SearchProducts {
  response: ChatResponse;
}

/**
 * Tải thẻ sản phẩm trong câu tư vấn và các sản phẩm khác hợp với câu hỏi.
 * Có `previous` là tải lại: lỗi tiếp thì giữ những gì đã tải được.
 */
async function loadProducts(
  query: string,
  response: ChatResponse,
  previous?: SearchProducts
): Promise<SearchProducts> {
  const advice =
    previous && !previous.advice.hasProductError
      ? previous.advice
      : await resolveChatAdvice(response, previous?.advice);
  try {
    const otherProducts = await productService.getOtherRecommendedProducts(query, advice.products);
    return { advice, otherProducts, hasOthersError: false };
  } catch {
    return {
      advice,
      otherProducts: previous?.otherProducts ?? [],
      hasOthersError: previous?.hasOthersError ?? true,
    };
  }
}

export function AISearchPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { mode: searchMode, maxLength, search, changeMode } = useSearchMode();
  const initialQuery = searchParams.get('q') || '';

  const [inputQuery, setInputQuery] = useState(initialQuery);
  const [activeQuery, setActiveQuery] = useState(initialQuery);
  const [result, setResult] = useState<SearchResult | null>(null);
  const [retryCount, setRetryCount] = useState(0);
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
    if (!q.trim()) {
      setResult(null);
      setIsLoading(false);
      return;
    }

    // Người dùng đã tìm câu khác hoặc rời trang thì bỏ kết quả của câu cũ
    let isCurrent = true;
    const executeAISearch = async () => {
      setIsLoading(true);
      let response: ChatResponse | null = null;
      try {
        response = await aiChatService.sendMessage({ message: q });
      } catch (err) {
        console.warn('[AISearchPage] AI không trả lời được, chuyển sang tìm kiếm thường:', err);
      }
      if (!isCurrent) return;
      if (!response || response.is_fallback) {
        // Thay URL để bấm Back không phải chờ AI lần nữa
        const state: AiFallbackState = { failedQuestion: q };
        navigate(searchPath('keyword', q), { replace: true, state });
        return;
      }
      const products = await loadProducts(q, response);
      if (!isCurrent) return;
      setResult({ response, ...products });
      setIsLoading(false);
    };
    void executeAISearch();
    return () => {
      isCurrent = false;
    };
  }, [searchParams, retryCount, navigate]);

  const retrySearch = () => setRetryCount((count) => count + 1);

  const reloadProducts = async () => {
    if (!result) return;
    const products = await loadProducts(activeQuery, result.response, result);
    // Đã có kết quả mới hơn thì bỏ lần tải lại này
    setResult((current) => (current === result ? { ...current, ...products } : current));
  };

  const advice = result?.advice;
  const suggestions = result?.response.suggestions ?? [];
  const otherProducts = result?.otherProducts ?? [];

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputQuery.trim()) return;
    search(inputQuery);
  };

  const handlePromptClick = (prompt: string) => {
    setInputQuery(prompt);
    search(prompt, 'ai');
  };

  return (
    <div className="max-w-7xl mx-auto px-4 py-8 space-y-8">
      {/* Search Header Panel */}
      <div className="bg-white rounded-2xl p-6 sm:p-8 shadow-ink-xs border border-slate-900/[0.08]">
        <div className="max-w-3xl space-y-4">
          <h1 className="text-2xl sm:text-[32px] font-medium tracking-[-0.02em] text-ink-primary leading-[1.15]">
            Tìm kiếm &amp; tư vấn cấu hình phần cứng
          </h1>

          <SearchModeToggle mode={searchMode} onChange={(next) => changeMode(next, inputQuery)} />

          <form onSubmit={handleSubmit} className="flex flex-col sm:flex-row gap-2.5 pt-1">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-ink-muted absolute left-3.5 top-1/2 -translate-y-1/2" strokeWidth={1.5} />
              <input
                type="text"
                value={inputQuery}
                onChange={(e) => setInputQuery(e.target.value)}
                maxLength={maxLength}
                placeholder={
                  searchMode === 'keyword'
                    ? KEYWORD_PLACEHOLDER
                    : 'VD: Card đồ họa dưới 8 triệu, CPU dựng video Premiere'
                }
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
                <span>{searchMode === 'keyword' ? 'Tìm kiếm' : 'Phân tích cấu hình'}</span>
              )}
            </button>
          </form>

          {/* Quick Prompts */}
          {searchMode === 'ai' && (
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
          )}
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
      {!isLoading && advice && (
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

            {advice.isBuildVerified && (
              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[6px] bg-emerald-50 border border-emerald-200 text-[#16A34A] text-xs font-medium self-start sm:self-auto">
                <ShieldCheck className="w-4 h-4" strokeWidth={1.5} />
                <span>Đã đối soát tương thích</span>
              </div>
            )}
          </div>

          {/* AI Advice with Inline ChatProductCards */}
          <ChatAdviceRenderer
            advice={advice}
            onRetry={retrySearch}
            onReloadProducts={() => void reloadProducts()}
          />

          {/* Suggestions */}
          {suggestions.length > 0 && (
            <div className="pt-4 border-t border-slate-900/[0.06] flex flex-wrap items-center gap-2">
              <span className="text-xs text-ink-muted">Câu hỏi tiếp theo:</span>
              {suggestions.map((sug, idx) => (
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

      {!isLoading && (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-4">
            <h2 className="text-base font-medium text-ink-primary flex items-center gap-2">
              <Cpu className="w-4 h-4 text-ink-muted" strokeWidth={1.5} />
              <span>{activeQuery ? `Sản phẩm đề xuất khác cho "${activeQuery}"` : 'Sản phẩm đề xuất khác'}</span>
              {otherProducts.length > 0 && (
                <span className="spec-tag">{otherProducts.length}</span>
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

          {result?.hasOthersError ? (
            <RetryNotice
              role="alert"
              message="Không tải được sản phẩm đề xuất khác."
              onRetry={() => void reloadProducts()}
            />
          ) : otherProducts.length > 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-5">
              {otherProducts.map((product) => (
                <ProductCard key={product.product_id} product={product} />
              ))}
            </div>
          ) : (
            <div className="bg-white rounded-xl p-10 text-center border border-slate-900/[0.08] text-sm text-ink-muted">
              <p>
                {result
                  ? 'Chưa có sản phẩm khác phù hợp.'
                  : 'Nhập câu hỏi phía trên để nhận phân tích cấu hình và danh sách linh kiện phù hợp.'}
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
