import { useState, useRef, useEffect } from 'react';
import {
  Bot,
  X,
  Send,
  RefreshCw,
} from 'lucide-react';
import { aiChatService } from '../../../services/aiChatService';
import { ChatAdvice, ChatMessage } from '../types/chat.types';
import { resolveChatAdvice } from '../utils/resolveChatAdvice';
import { ChatAdviceRenderer } from './ChatAdviceRenderer';
import { RetryNotice } from './RetryNotice';
import type { AskAIBuildEventDetail } from '../../pc-builder/types/builder.types';

const INITIAL_MESSAGE: ChatMessage = {
  id: 'welcome',
  role: 'assistant',
  content: `Chào bạn, mình là trợ lý cấu hình phần cứng **SmartPC**.

Mình có thể hỗ trợ:
* **Tư vấn build PC trọn gói:** Theo ngân sách từ 10 – 100 triệu (Gaming, Đồ họa 3D, Văn phòng).
* **Kiểm tra tương thích phần cứng:** Socket CPU vs Mainboard, công suất nguồn TDP, chuẩn RAM.
* **So sánh linh kiện:** Giữa Intel vs AMD, NVIDIA vs Radeon.
* **Gợi ý nâng cấp PC:** Phát hiện và xử lý nghẽn cổ chai hiệu năng.

Bạn đang cần tư vấn theo nhu cầu hay ngân sách nào?`,
  timestamp: new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }),
};

/** Tin nhắn chỉ có chữ, như lời chào. */
const textOnlyAdvice = (reply: string): ChatAdvice => ({
  reply,
  products: [],
  hasProductError: false,
  warnings: [],
  isTruncated: false,
  isBuildVerified: false,
});

const DEFAULT_SUGGESTIONS = [
  'Build PC gaming 15 triệu',
  'Card đồ họa dưới 8 triệu',
  'Nâng cấp từ i3 10100 lên gì?',
  'Nguồn 550W kéo được RTX 4060 không?',
];

export function AIChatWidget() {
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([INITIAL_MESSAGE]);
  const [inputValue, setInputValue] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [suggestions, setSuggestions] = useState<string[]>(DEFAULT_SUGGESTIONS);
  const [hasUnread, setHasUnread] = useState(false);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const lastMessageRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const messagesRef = useRef<ChatMessage[]>(messages);
  messagesRef.current = messages;
  const isLoadingRef = useRef<boolean>(isLoading);
  isLoadingRef.current = isLoading;
  const isOpenRef = useRef<boolean>(isOpen);
  isOpenRef.current = isOpen;

  // Câu trả lời của AI thường dài hơn khung chat, nên cuộn tới đầu câu để đọc từ trên xuống
  const scrollToLatest = () => {
    const isAnswer = messagesRef.current[messagesRef.current.length - 1]?.role === 'assistant';
    const target = isAnswer ? lastMessageRef.current : messagesEndRef.current;
    if (typeof target?.scrollIntoView === 'function') {
      target.scrollIntoView({ behavior: 'smooth', block: isAnswer ? 'start' : 'end' });
    }
  };

  useEffect(() => {
    if (isOpen) {
      scrollToLatest();
      setHasUnread(false);
      setTimeout(() => inputRef.current?.focus(), 150);
    }
    // Chỉ khi có tin mới, để tải lại thẻ của câu cũ không làm khung chat nhảy xuống cuối
  }, [isOpen, messages.length]);

  const handleSendMessage = async (textToSend?: string) => {
    const text = (textToSend ?? inputValue).trim();
    if (!text || isLoadingRef.current) return;

    const userMsg: ChatMessage = {
      id: `user-${Date.now()}`,
      role: 'user',
      content: text,
      timestamp: new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }),
    };

    // Bỏ câu lỗi và câu hỏi chưa được trả lời ngay trước nó
    const history = messagesRef.current
      .filter((m, i, all) => !m.isError && !all[i + 1]?.isError)
      .slice(-6)
      .map((m) => ({ role: m.role, content: m.content }));

    isLoadingRef.current = true;
    setMessages((prev) => [...prev, userMsg]);
    setInputValue('');
    setIsLoading(true);

    try {
      const response = await aiChatService.sendMessage({
        message: text,
        history,
      });

      const advice = await resolveChatAdvice(response);

      const assistantMsg: ChatMessage = {
        id: `assistant-${Date.now()}`,
        role: 'assistant',
        content: advice.reply,
        question: text,
        advice,
        response,
        timestamp: new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }),
      };

      setMessages((prev) => [...prev, assistantMsg]);
      if (response.suggestions && response.suggestions.length > 0) {
        setSuggestions(response.suggestions);
      }
    } catch (err) {
      const errorMsg: ChatMessage = {
        id: `error-${Date.now()}`,
        role: 'assistant',
        content: (err as Error).message,
        question: text,
        isError: true,
        timestamp: new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }),
      };
      setMessages((prev) => [...prev, errorMsg]);
    } finally {
      isLoadingRef.current = false;
      setIsLoading(false);
      if (!isOpenRef.current) {
        setHasUnread(true);
      }
    }
  };

  const reloadProducts = async (message: ChatMessage) => {
    if (!message.response) return;
    const advice = await resolveChatAdvice(message.response, message.advice);
    setMessages((prev) => prev.map((m) => (m.id === message.id ? { ...m, advice } : m)));
  };

  const handleSendMessageRef = useRef(handleSendMessage);
  handleSendMessageRef.current = handleSendMessage;

  useEffect(() => {
    const handleAskAIBuild = (event: Event) => {
      const customEvent = event as CustomEvent<AskAIBuildEventDetail>;
      const detail = customEvent.detail;

      isOpenRef.current = true;
      setIsOpen(true);
      setHasUnread(false);

      const prompt = detail?.prompt?.trim();
      if (!prompt) return;

      if (detail.auto_send) {
        void handleSendMessageRef.current(prompt);
      } else {
        setInputValue(prompt);
      }
    };

    window.addEventListener('smartpc:ask-ai-build', handleAskAIBuild);
    return () => {
      window.removeEventListener('smartpc:ask-ai-build', handleAskAIBuild);
    };
  }, []);

  const handleResetChat = () => {
    setMessages([INITIAL_MESSAGE]);
    setSuggestions(DEFAULT_SUGGESTIONS);
  };

  return (
    <>
      {/* Floating Launcher Button */}
      <div className="print:hidden fixed bottom-6 right-6 z-50">
        {!isOpen && (
          <button
            onClick={() => setIsOpen(true)}
            className="relative flex items-center gap-2 bg-ink-primary hover:bg-slate-800 active:scale-[0.98] text-white h-11 px-4 rounded-xl shadow-ink-float transition-[background-color,transform] duration-150 ease-smooth border border-slate-900/[0.12]"
            title="Chat tư vấn cấu hình SmartPC"
          >
            <Bot className="w-[18px] h-[18px] text-white" strokeWidth={1.5} />
            <span className="hidden sm:inline font-medium text-sm">Tư vấn cấu hình</span>

            {hasUnread && (
              <span className="w-2 h-2 bg-[#4CC38A] rounded-full" />
            )}
          </button>
        )}
      </div>

      {/* Chat Popup Box */}
      {isOpen && (
        <div className="print:hidden fixed bottom-6 right-4 sm:right-6 z-50 w-[380px] sm:w-[420px] max-w-[calc(100vw-24px)] h-[580px] max-h-[calc(100vh-100px)] bg-white rounded-2xl shadow-ink-float border border-slate-900/[0.1] flex flex-col overflow-hidden">
          {/* Header */}
          <div className="bg-white text-ink-primary px-4 py-3 flex items-center justify-between border-b border-slate-900/[0.08] flex-shrink-0">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-smart-blue/[0.08] text-smart-blue flex items-center justify-center">
                <Bot className="w-[18px] h-[18px]" strokeWidth={1.5} />
              </div>
              <div className="leading-tight">
                <h3 className="font-medium text-sm text-ink-primary">Trợ lý phần cứng SmartPC</h3>
                <div className="flex items-center gap-1.5 text-xs text-ink-muted">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#16A34A] inline-block" />
                  <span>Trực tuyến</span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1">
              <button
                onClick={handleResetChat}
                className="p-1.5 rounded-lg text-ink-muted hover:text-ink-primary hover:bg-ink-raised transition-colors duration-150 ease-smooth"
                title="Làm mới cuộc trò chuyện"
              >
                <RefreshCw className="w-4 h-4" strokeWidth={1.5} />
              </button>
              <button
                onClick={() => setIsOpen(false)}
                className="p-1.5 rounded-lg text-ink-muted hover:text-ink-primary hover:bg-ink-raised transition-colors duration-150 ease-smooth"
                title="Đóng hộp thoại"
              >
                <X className="w-4 h-4" strokeWidth={1.5} />
              </button>
            </div>
          </div>

          {/* Messages Area */}
          <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-ink-bg text-sm">
            {messages.map((msg, idx) => (
              <div
                key={msg.id}
                ref={idx === messages.length - 1 ? lastMessageRef : undefined}
                className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
              >
                <div
                  className={`rounded-xl p-3 ${
                    msg.role === 'user'
                      ? 'max-w-[88%] bg-smart-blue text-white'
                      : 'w-full bg-white text-ink-primary border border-slate-900/[0.08]'
                  }`}
                >
                  {msg.role === 'user' ? (
                    <p className="whitespace-pre-wrap leading-relaxed text-xs sm:text-sm">{msg.content}</p>
                  ) : msg.isError ? (
                    <RetryNotice
                      role="alert"
                      message={msg.content}
                      onRetry={() => void handleSendMessage(msg.question)}
                    />
                  ) : (
                    <ChatAdviceRenderer
                      advice={msg.advice ?? textOnlyAdvice(msg.content)}
                      variant="compact"
                      onRetry={() => void handleSendMessage(msg.question)}
                      onReloadProducts={() => void reloadProducts(msg)}
                    />
                  )}
                </div>
                <span className="text-[11px] font-mono text-ink-muted mt-1 px-1 tabular-nums">{msg.timestamp}</span>
              </div>
            ))}

            {/* Loading Indicator */}
            {isLoading && (
              <div className="flex items-start gap-2">
                <div className="bg-white border border-slate-900/[0.08] rounded-xl px-3 py-2 text-xs text-ink-secondary">
                  Đang tra cứu kho hàng và kiểm tra tương thích...
                </div>
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>

          {/* Quick Suggestions */}
          {suggestions.length > 0 && !isLoading && (
            <div className="px-3.5 py-2 bg-white border-t border-slate-900/[0.06] flex items-center gap-1.5 overflow-x-auto scrollbar-none flex-shrink-0">
              <span className="text-xs text-ink-muted whitespace-nowrap">Gợi ý:</span>
              {suggestions.map((sug, idx) => (
                <button
                  key={idx}
                  onClick={() => handleSendMessage(sug.replace('💡 ', ''))}
                  className="px-2.5 py-1 rounded-[6px] bg-ink-bg hover:bg-ink-raised text-ink-secondary hover:text-ink-primary text-xs transition-colors duration-150 ease-smooth border border-slate-900/[0.08] whitespace-nowrap flex-shrink-0"
                >
                  {sug.replace('💡 ', '')}
                </button>
              ))}
            </div>
          )}

          {/* Input Box */}
          <div className="p-3 bg-white border-t border-slate-900/[0.08] flex-shrink-0">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleSendMessage();
              }}
              className="flex items-center gap-2"
            >
              <input
                ref={inputRef}
                type="text"
                value={inputValue}
                onChange={(e) => setInputValue(e.target.value)}
                maxLength={2000}
                placeholder="Hỏi về cấu hình PC, VGA, socket CPU"
                className="flex-1 h-10 bg-ink-bg border border-slate-900/[0.1] focus:border-smart-blue focus:bg-white focus:outline-none rounded-[8px] px-3 text-sm text-ink-primary placeholder:text-ink-muted transition-colors duration-150 ease-smooth"
                disabled={isLoading}
              />
              <button
                type="submit"
                disabled={!inputValue.trim() || isLoading}
                className="bg-smart-blue hover:bg-smart-blue-hover active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed text-white h-10 w-10 rounded-[8px] transition-[background-color,transform] duration-150 ease-smooth flex items-center justify-center flex-shrink-0"
                title="Gửi câu hỏi"
              >
                <Send className="w-4 h-4" strokeWidth={1.5} />
              </button>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
