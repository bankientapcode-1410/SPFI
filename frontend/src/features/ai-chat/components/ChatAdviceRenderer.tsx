import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import { AdminProductDTO } from '../../product-catalog/types/product.types';
import { ChatAdvice } from '../types/chat.types';
import { ChatProductCard } from './ChatProductCard';

interface ChatAdviceRendererProps {
  advice: ChatAdvice;
  /** `compact` dành cho khung chat hẹp. */
  variant?: 'page' | 'compact';
  /** Gửi lại câu hỏi khi câu trả lời bị ngắt giữa chừng. */
  onRetry?: () => void;
}

interface Segment {
  text: string;
  product: AdminProductDTO | null;
}

export const ChatAdviceRenderer: React.FC<ChatAdviceRendererProps> = ({
  advice,
  variant = 'page',
  onRetry,
}) => {
  const { reply, products: recommendedProducts, warnings, isTruncated } = advice;

  // Bóc tách nội dung tư vấn thành các phân đoạn tương ứng với từng sản phẩm được đề xuất
  const { segments, unassignedProducts } = React.useMemo(() => {
    if (!reply) return { segments: [], unassignedProducts: [] };

    const lines = reply.split('\n');
    const segs: Segment[] = [];
    let currentTextLines: string[] = [];
    const assignedIds = new Set<string>();

    const flushText = () => {
      if (currentTextLines.length > 0) {
        segs.push({
          text: currentTextLines.join('\n').trim(),
          product: null,
        });
        currentTextLines = [];
      }
    };

    // Tìm kiếm xem dòng text có đề cập tới sản phẩm nào trong danh sách đề xuất
    const findMatchingProduct = (str: string): AdminProductDTO | null => {
      const lower = str.toLowerCase();
      const normalizedLine = lower.replace(/[\[\]()*`]/g, ' ').replace(/\s+/g, ' ').trim();
      const isProductHeadingOrBullet = /^\s*(?:[\*\-•]|\d+\.|#{1,4})\s+/.test(str);

      for (const p of recommendedProducts) {
        if (assignedIds.has(p.product_id)) continue;

        // Khớp theo tên đầy đủ
        if (lower.includes(p.name.toLowerCase())) return p;

        // Khớp theo tên rút gọn (loại bỏ tiền tố danh mục)
        const shortName = p.name
          .toLowerCase()
          .replace(
            /^(card màn hình|bộ vi xử lý|bo mạch chủ|bộ nhớ ram|ram|ổ cứng ssd|nguồn máy tính|vỏ máy tính|vỏ case|tản nhiệt cpu|tản nhiệt nước aio|màn hình gaming|màn hình máy tính|bàn phím cơ không dây|bàn phím cơ|chuột gaming không dây|chuột gaming)\s*/i,
            ''
          )
          .trim();

        if (shortName.length >= 8 && normalizedLine.includes(shortName)) return p;

        // Khớp theo mã model đặc trưng (VD: 24G2SE, VG249Q3A, 24GN65R-B, i5-13600K) trên dòng tiêu đề/bullet
        if (isProductHeadingOrBullet) {
          const modelTokens = shortName.match(/\b[a-z0-9]+(?:-[a-z0-9]+)+\b|\b(?=.*\d)(?=.*[a-z])[a-z0-9]{5,}\b/gi) || [];
          const strongTokens = modelTokens.filter(
            (t) => !/^(144hz|165hz|180hz|240hz|1080p|1440p|2160p|ddr4|ddr5|5600mhz|6000mhz|3200mhz|500gb|1000gb|2000gb|16gb|32gb|24gb|12gb|8gb|1tb|2tb|360mm|240mm|550w|650w|750w|850w|1000w|pcie|nvme|gddr6x?|1000r)$/i.test(t)
          );
          if (strongTokens.some((token) => normalizedLine.includes(token.toLowerCase()))) {
            return p;
          }
        }
      }
      return null;
    };

    let i = 0;
    while (i < lines.length) {
      const line = lines[i];
      const matched = findMatchingProduct(line);

      if (matched) {
        flushText();
        assignedIds.add(matched.product_id);

        const prodLines = [line];
        i++;
        while (i < lines.length) {
          const nextLine = lines[i];
          if (/^\s*(#{1,4}\s+|-{3,}\s*$)/.test(nextLine)) break;
          const nextMatch = findMatchingProduct(nextLine);
          if (nextMatch) break;

          // Nếu là dòng thụt lề, bullet con (* hoặc -) hoặc mô tả chi tiết thì gộp vào
          if (
            /^\s*[\*\-]\s+/.test(nextLine) ||
            /^\s{2,}/.test(nextLine) ||
            (nextLine.trim() &&
              !/^\*\s+\*\*/.test(nextLine) &&
              !/^\d+\.\s+\*\*/.test(nextLine) &&
              !/^\*\s+[🔹🏆🟢🔸💾⚡📦❄️]/.test(nextLine))
          ) {
            prodLines.push(nextLine);
            i++;
          } else {
            break;
          }
        }

        segs.push({
          text: prodLines.join('\n').trim(),
          product: matched,
        });
        continue;
      }

      currentTextLines.push(line);
      i++;
    }

    flushText();

    const unassigned = recommendedProducts.filter((p) => !assignedIds.has(p.product_id));
    return { segments: segs, unassignedProducts: unassigned };
  }, [reply, recommendedProducts]);

  // Render đoạn text markdown cơ bản sang các thẻ HTML đẹp mắt
  const renderFormattedBlock = (textBlock: string, keyPrefix: string) => {
    if (!textBlock) return null;
    const lines = textBlock.split('\n');

    return (
      <div key={keyPrefix} className="space-y-1.5 text-slate-700 leading-relaxed text-xs sm:text-sm">
        {lines.map((line, idx) => {
          const trimmed = line.trim();
          if (!trimmed) return <div key={idx} className="h-1" />;

          if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
            return <hr key={idx} className="my-2 border-slate-900/[0.08]" />;
          }

          // Header # đến ####
          if (/^#{1,4}\s+/.test(trimmed)) {
            return (
              <h4 key={idx} className="font-extrabold text-sm sm:text-base text-smart-navy pt-2 pb-1 border-b border-blue-200/50">
                {parseInlineFormatting(trimmed.replace(/^#{1,4}\s+/, ''))}
              </h4>
            );
          }

          // Bullet list items (phân biệt bullet chính và sub-bullet giải thích)
          const isSubBullet = /^\s{2,}[\*\-]\s+/.test(line);
          const isBullet = /^\s*[\*\-]\s+/.test(line);
          const cleanLine = isBullet ? line.replace(/^\s*[\*\-]\s+/, '') : line;

          const parsedContent = parseInlineFormatting(cleanLine);

          if (isSubBullet) {
            return (
              <div key={idx} className="flex items-start gap-2 pl-6 my-0.5 text-slate-600">
                <span className="text-smart-blue/80 font-bold text-xs mt-0.5">↳</span>
                <div className="flex-1">{parsedContent}</div>
              </div>
            );
          }

          if (isBullet) {
            return (
              <div key={idx} className="flex items-start gap-2 pl-2 my-0.5">
                <span className="text-smart-blue font-bold text-xs mt-0.5">•</span>
                <div className="flex-1">{parsedContent}</div>
              </div>
            );
          }

          return (
            <p key={idx} className="my-1">
              {parsedContent}
            </p>
          );
        })}
      </div>
    );
  };

  const parseInlineFormatting = (text: string) => {
    const parts = text.split(/(\*\*[^*]+\*\*|\*[^*\s][^*]*\*)/g);
    return parts.map((part, pIdx) => {
      if (part.startsWith('**') && part.endsWith('**')) {
        return (
          <strong key={pIdx} className="font-bold text-smart-navy">
            {part.slice(2, -2)}
          </strong>
        );
      }
      if (part.length > 2 && part.startsWith('*') && part.endsWith('*')) {
        return <em key={pIdx}>{part.slice(1, -1)}</em>;
      }
      return part;
    });
  };

  return (
    <div className="space-y-3">
      {warnings.length > 0 && (
        <div role="alert" className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
          <div className="flex items-center gap-1.5 font-medium">
            <AlertTriangle className="w-4 h-4 flex-shrink-0" strokeWidth={1.5} />
            <span>Cấu hình này cần xem lại</span>
          </div>
          <ul className="mt-1.5 list-disc pl-5 space-y-0.5">
            {warnings.map((warning) => (
              <li key={warning}>{warning}</li>
            ))}
          </ul>
        </div>
      )}

      {segments.map((seg, idx) => (
        <React.Fragment key={idx}>
          {renderFormattedBlock(seg.text, `seg-text-${idx}`)}
          {seg.product && <ChatProductCard product={seg.product} variant={variant} />}
        </React.Fragment>
      ))}

      {/* Hiển thị các sản phẩm đề xuất còn lại chưa gán được inline */}
      {unassignedProducts.length > 0 && (
        <div className="pt-4 border-t border-blue-200/60 space-y-3">
          <h4 className="text-xs font-bold text-smart-navy uppercase tracking-wider flex items-center gap-1.5">
            <span>Linh kiện đề xuất trong phản hồi ({unassignedProducts.length})</span>
          </h4>
          <div className="grid grid-cols-1 gap-2.5">
            {unassignedProducts.map((p) => (
              <ChatProductCard key={p.product_id} product={p} variant={variant} />
            ))}
          </div>
        </div>
      )}

      {isTruncated && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-900/[0.08] bg-ink-bg px-3 py-2 text-xs text-ink-secondary">
          <span>Câu trả lời bị ngắt giữa chừng.</span>
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="inline-flex items-center gap-1 font-medium text-smart-blue hover:underline"
            >
              <RefreshCw className="w-3.5 h-3.5" strokeWidth={1.5} />
              Thử lại
            </button>
          )}
        </div>
      )}
    </div>
  );
};

