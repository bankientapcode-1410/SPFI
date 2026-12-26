import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useSearchModeStore, type SearchMode } from '@/stores/useSearchModeStore';

/** Bằng giới hạn của `search` ở `GET /products`. */
const MAX_KEYWORD_LENGTH = 200;
const MAX_QUESTION_LENGTH = 2000;

export const KEYWORD_PLACEHOLDER = 'Nhập tên linh kiện, hãng hoặc mức giá';

/** Đi kèm URL khi AI không trả lời được và hệ thống tự chuyển sang tìm thường. */
export interface AiFallbackState {
  /** Câu hỏi gốc, vì từ khóa trên URL có thể đã bị cắt ngắn. */
  failedQuestion: string;
}

export function searchPath(mode: SearchMode, query: string): string {
  const text = query.trim();
  if (mode === 'ai') {
    return text ? `/ai-search?q=${encodeURIComponent(text)}` : '/ai-search';
  }
  // Cắt giữa một emoji thì còn lại nửa ký tự, `encodeURIComponent` sẽ báo lỗi
  const keyword = text.slice(0, MAX_KEYWORD_LENGTH).replace(/[\uD800-\uDBFF]$/, '').trim();
  return keyword ? `/products?search=${encodeURIComponent(keyword)}` : '/products';
}

/** Chế độ tìm kiếm dùng chung cho mọi ô tìm kiếm (DD-UC1-SEARCH-MODE Mục 5.1). */
export function useSearchMode() {
  const { pathname, state } = useLocation();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const savedMode = useSearchModeStore((s) => s.mode);
  const setMode = useSearchModeStore((s) => s.setMode);

  const question = (pathname === '/ai-search' && searchParams.get('q')?.trim()) || '';
  const keyword = (pathname === '/products' && searchParams.get('search')?.trim()) || '';
  const failedQuestion = keyword && (state as Partial<AiFallbackState> | null)?.failedQuestion;

  // Lấy theo kết quả đang xem, để công tắc vẫn đúng khi khách bấm Back hoặc mở liên kết được chia sẻ
  let mode = savedMode;
  if (question) mode = 'ai';
  else if (keyword && !failedQuestion) mode = 'keyword';

  const search = (query: string, inMode: SearchMode = mode) => navigate(searchPath(inMode, query));

  /** Đang xem kết quả thì tìm lại ngay ở chế độ mới, ô trống thì dùng câu tìm hiện tại. */
  const changeMode = (next: SearchMode, typedText: string) => {
    setMode(next);
    const currentQuery = question || keyword;
    if (next !== mode && currentQuery) {
      search(typedText.trim() || currentQuery, next);
    }
  };

  return {
    mode,
    failedQuestion,
    maxLength: mode === 'keyword' ? MAX_KEYWORD_LENGTH : MAX_QUESTION_LENGTH,
    search,
    changeMode,
  };
}
