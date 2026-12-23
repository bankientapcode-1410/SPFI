import { useState, useRef, useEffect } from 'react';
import {
  Bot,
  X,
  Send,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { aiChatService, extractProductsFromAiReply } from '../../../services/aiChatService';
import { MOCK_PRODUCTS } from '../../../services/mockData';
import { ChatMessage } from '../types/chat.types';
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
  const inputRef = useRef<HTMLInputElement>(null);

  const messagesRef = useRef<ChatMessage[]>(messages);
  messagesRef.current = messages;
  const isLoadingRef = useRef<boolean>(isLoading);
  isLoadingRef.current = isLoading;
  const isOpenRef = useRef<boolean>(isOpen);
  isOpenRef.current = isOpen;

  const scrollToBottom = () => {
    if (typeof messagesEndRef.current?.scrollIntoView === 'function') {
      messagesEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  };

  useEffect(() => {
    if (isOpen) {
      scrollToBottom();
      setHasUnread(false);
      setTimeout(() => inputRef.current?.focus(), 150);
    }
  }, [isOpen, messages]);

  const handleSendMessage = async (textToSend?: string) => {
    const text = (textToSend ?? inputValue).trim();
    if (!text || isLoadingRef.current) return;

    const userMsg: ChatMessage = {
      id: `user-${Date.now()}`,
      role: 'user',
      content: text,
      timestamp: new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }),
    };

    const history = messagesRef.current.slice(-6).map((m) => ({
      role: m.role,
      content: m.content,
    }));

    isLoadingRef.current = true;
    setMessages((prev) => [...prev, userMsg]);
    setInputValue('');
    setIsLoading(true);

    try {
      const response = await aiChatService.sendMessage({
        message: text,
        history,
      });

      const { cleanReply } = extractProductsFromAiReply(response.reply, MOCK_PRODUCTS);

      const assistantMsg: ChatMessage = {
        id: `assistant-${Date.now()}`,
        role: 'assistant',
        content: cleanReply || response.reply,
        timestamp: new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }),
      };

      setMessages((prev) => [...prev, assistantMsg]);
      if (response.suggestions && response.suggestions.length > 0) {
        setSuggestions(response.suggestions);
      }
    } catch (err) {
      console.error('Chat error:', err);
    } finally {
      isLoadingRef.current = false;
      setIsLoading(false);
      if (!isOpenRef.current) {
        setHasUnread(true);
      }
    }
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

  const renderFormattedContent = (content: string) => {
    // Basic Markdown Parser for bold text and list bullets
    const lines = content.split('\n');
    return lines.map((line, idx) => {
      let formattedLine = line;

      // Handle bullet lists
      const isBullet = formattedLine.startsWith('* ') || formattedLine.startsWith('- ');
      if (isBullet) {
        formattedLine = formattedLine.substring(2);
      }

      // Parse **bold** parts
      const parts = formattedLine.split(/(\*\*[^*]+\*\*)/g);

      const parsedElements = parts.map((part, pIdx) => {
        if (part.startsWith('**') && part.endsWith('**')) {
          return (
            <strong key={pIdx} className="font-bold text-smart-navy">
              {part.slice(2, -2)}
            </strong>
          );
        }
        return part;
      });

      if (isBullet) {
        return (
          <div key={idx} className="flex items-start gap-1.5 my-0.5 pl-1 text-slate-700">
            <span className="text-smart-blue font-black mt-1 text-[10px]">•</span>
            <div className="flex-1">{parsedElements}</div>
          </div>
        );
      }

      if (line.trim() === '') {
        return <div key={idx} className="h-1.5" />;
      }

      return (
        <p key={idx} className="my-0.5 leading-relaxed text-slate-700">
          {parsedElements}
        </p>
      );
    });
  };

  return (
    <>
      {/* Floating Launcher Button */}
      <div className="fixed bottom-6 right-6 z-50">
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
        <div className="fixed bottom-6 right-4 sm:right-6 z-50 w-[380px] sm:w-[420px] max-w-[calc(100vw-24px)] h-[580px] max-h-[calc(100vh-100px)] bg-white rounded-2xl shadow-ink-float border border-slate-900/[0.1] flex flex-col overflow-hidden">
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
                  <span>Trực tuyến · Đối soát tương thích</span>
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
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
              >
                <div
                  className={`max-w-[88%] rounded-xl p-3 ${
                    msg.role === 'user'
                      ? 'bg-smart-blue text-white'
                      : 'bg-white text-ink-primary border border-slate-900/[0.08]'
                  }`}
                >
                  {msg.role === 'assistant' ? (
                    <div className="space-y-1 text-xs sm:text-sm">{renderFormattedContent(msg.content)}</div>
                  ) : (
                    <p className="whitespace-pre-wrap leading-relaxed text-xs sm:text-sm">{msg.content}</p>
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
            <div className="flex items-center justify-between text-[11px] text-ink-muted pt-1.5 px-0.5">
              <span>SmartPC Hardware Advisor</span>
              <span className="flex items-center gap-1 text-ink-secondary">
                <ShieldCheck className="w-3.5 h-3.5 text-[#16A34A]" strokeWidth={1.5} />
                Đối soát Rule Engine
              </span>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
