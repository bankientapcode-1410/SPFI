import apiClient from './apiClient';
import { ApiResponse, AdminProductDTO } from '../features/product-catalog/types/product.types';
import { ChatRequest, ChatResponse } from '../features/ai-chat/types/chat.types';
import { MOCK_PRODUCTS } from './mockData';

const GEMINI_API_KEY = (import.meta as any).env?.VITE_GEMINI_API_KEY || '';

// Chuỗi mô hình AI từ cao xuống thấp theo yêu cầu: 3.1 pro -> 3.8 flash -> 3.5 flash-lite (kèm 3.1 flash-lite dự phòng)
// Có giới hạn probeTimeout hợp lý để tránh việc một model bị treo máy chủ (như 3.8 flash) làm đứng trang 400+ giây
const MODEL_PRIORITY_CHAIN = [
  { model: 'gemini-3.1-pro-preview', name: 'Gemini 3.1 Pro', timeout: 3000 },
  { model: 'gemini-3.8-flash',       name: 'Gemini 3.8 Flash', timeout: 3000 },
  { model: 'gemini-3.5-flash-lite',  name: 'Gemini 3.5 Flash-Lite', timeout: 20000 },
  { model: 'gemini-3.1-flash-lite',  name: 'Gemini 3.1 Flash-Lite', timeout: 20000 },
];

function isModelCoolingDown(model: string): boolean {
  try {
    const raw = sessionStorage.getItem(`smartpc_cooldown_${model}`);
    if (raw) {
      const until = parseInt(raw, 10);
      if (Date.now() < until) {
        return true;
      }
      sessionStorage.removeItem(`smartpc_cooldown_${model}`);
    }
  } catch {}
  return false;
}

function setModelCooldown(model: string, durationMs: number) {
  try {
    sessionStorage.setItem(`smartpc_cooldown_${model}`, String(Date.now() + durationMs));
  } catch {}
}

function buildStoreCatalogPrompt(): string {
  const activeProducts = MOCK_PRODUCTS.filter((p) => p.is_active && p.stock_quantity > 0);
  const items = activeProducts
    .map((p) => {
      const specsSummary = Object.entries(p.specs || {})
        .slice(0, 5)
        .map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(', ') : v}`)
        .join(', ');
      return `- [ID: ${p.product_id}] [${p.category.category_name}] ${p.name} | Thương hiệu: ${p.brand} | Giá: ${p.price.toLocaleString('vi-VN')} đ | Tồn kho: ${p.stock_quantity} | Thông số: ${specsSummary}`;
    })
    .join('\n');

  return `=== DANH SÁCH MẶT HÀNG ĐANG CÓ SẴN TRONG KHO SMARTPC ===\n${items}\n======================================================`;
}

function buildSystemInstruction(): string {
  return `Bạn là "Chuyên gia AI SmartPC" — trợ lý AI tư vấn phần cứng và máy tính chuyên nghiệp của SmartPC.

${buildStoreCatalogPrompt()}

QUY TẮC BẮT BUỘC VỀ KHO HÀNG & TƯ VẤN (GROUNDING CONSTRAINTS):
1. Bạn CHỈ ĐƯỢC đề xuất, tư vấn hoặc lên cấu hình từ NHỮNG SẢN PHẨM CÓ TRONG KHO HÀNG Ở TRÊN.
2. TUYỆT ĐỐI KHÔNG tự bịa đặt các linh kiện mà kho hàng không có.
3. Luôn trả lời trực tiếp vào trọng tâm câu hỏi của khách hàng:
   - Nếu khách hỏi về 1 linh kiện cụ thể hoặc tầm giá cụ thể: Báo giá, thông số, tồn kho và tư vấn độ tương thích của những linh kiện khớp chính xác tiêu chí đó.
   - Nếu khách hỏi về ngân sách / tựa game / build máy: Đưa ra cấu hình chi tiết (CPU, GPU, RAM, Main, Nguồn, SSD, Case) có tổng giá sát nhất với ngân sách.
   - Nếu khách hỏi so sánh: Phân tích ưu/nhược điểm hiệu năng và giá thành.
4. Khi tư vấn, luôn nêu rõ: Tên sản phẩm, Thương hiệu (Brand), Giá niêm yết chính xác để khách hàng có thể mua ngay trên web.
5. Luôn kiểm tra tính tương thích phần cứng: Socket CPU khớp Mainboard, tổng TDP hệ thống không vượt quá công suất nguồn, chuẩn RAM (DDR4/DDR5) và kích thước VGA vừa vỏ case.
6. Trả lời nhiệt tình, thân thiện, súc tích, định dạng Markdown rõ ràng (sử dụng gạch đầu dòng và in đậm tên linh kiện).
7. QUY TẮC CÔ LẬP THƯƠNG HIỆU & PHÂN KHÚC:
   - Khi người dùng hỏi về thương hiệu cụ thể (VD: "ASUS", "MSI", "Gigabyte", "Corsair", "Kingston", "Logitech",...): BẮT BUỘC CHỈ tư vấn và đề xuất sản phẩm thuộc ĐÚNG thương hiệu đó. TUYỆT ĐỐI KHÔNG đề xuất sản phẩm của hãng khác (Hỏi ASUS thì TUYỆT ĐỐI KHÔNG giới thiệu MSI hay Gigabyte, hỏi MSI thì không giới thiệu ASUS).
   - Khi người dùng hỏi về tầm giá cụ thể (VD: "card trên 30 triệu", "card dưới 10 triệu"): BẮT BUỘC CHỈ đề xuất các sản phẩm khớp đúng điều kiện giá đó (Ví dụ: "card trên 30 triệu" thì CHỈ đề xuất các card có giá >= 30 triệu từ kho hàng).
   - Khi người dùng hỏi dòng linh kiện cụ thể (VD: "RTX", "RX", "i5", "Ryzen 5", "RAM 16GB DDR5"): Chỉ tư vấn chính xác dòng đó, KHÔNG lẫn lộn (Hỏi RTX không được đề xuất RX, hỏi i5 không được đề xuất i7, hỏi RAM 16GB DDR5 không được đề xuất 32GB hay DDR4).
8. QUY TẮC BẮT BUỘC VỀ HIỂN THỊ DANH MỤC SẢN PHẨM (RECOMMENDED PRODUCTS JSON):
   - Khi bạn đề xuất bất kỳ linh kiện nào cho khách hàng (dù là 1 linh kiện hay dàn PC), ở CUỐI CÙNG CỦA PHẢN HỒI, bạn BẮT BUỘC phải đính kèm một khối JSON chứa danh sách mã ID của các sản phẩm bạn đã chọn để hệ thống hiển thị trực tiếp danh sách thẻ sản phẩm cho khách hàng:
\`\`\`json
{
  "recommended_product_ids": ["e0000001-0000-0000-0000-000000000016", "e0000001-0000-0000-0000-000000000091"]
}
\`\`\`
   (Lưu ý: Chỉ đưa đúng các ID sản phẩm thực tế có trong kho hàng mà bạn đã chọn tư vấn. Khối json này luôn đặt ở cuối cùng của phản hồi).`;
}

export const aiChatService = {
  /**
   * Gửi câu hỏi tư vấn sang Backend (/api/v1/ai/chat).
   * Nếu Backend chưa bật hoặc offline, tự động gọi trực tiếp Gemini API theo chuỗi model 3.1 pro -> 3.8 flash -> 3.5 flash-lite.
   */
  async sendMessage(request: ChatRequest): Promise<ChatResponse> {
    // 1. Thử gọi qua Backend API trước nếu backend online
    try {
      const response = await apiClient.post<ApiResponse<ChatResponse>>('/api/v1/ai/chat', request);
      if (response.data && response.data.data) {
        const resData = response.data.data;
        if (!resData.fallback && !resData.is_fallback) {
          return resData;
        }
      }
    } catch {
      // Backend offline hoặc chưa có API key, tự động chuyển sang gọi trực tiếp Gemini API
    }

    // 2. Gọi trực tiếp Gemini API theo chuỗi model từ cao xuống thấp (3.1 pro -> 3.8 flash -> 3.5 flash-lite)
    const directResult = await callDirectGeminiChain(request.message, request.history);
    if (directResult) {
      return directResult;
    }

    // 3. Fallback dự phòng thông minh dựa trên 36 sản phẩm thực tế trong kho
    return generateLocalFallback(request.message);
  },
};

/**
 * Trích xuất các sản phẩm do AI đề xuất từ nội dung phản hồi của Gemini hoặc Fallback.
 * Hỗ trợ nhận diện qua:
 * 1. Khối JSON ```json { "recommended_product_ids": [...] } ```
 * 2. Khối JSON trần { "recommended_product_ids": [...] }
 * 3. Chuỗi UUID trực tiếp trong văn bản
 * 4. Tên sản phẩm / mã linh kiện đặc trưng
 */
export function extractProductsFromAiReply(
  aiReply?: string,
  catalog: AdminProductDTO[] = MOCK_PRODUCTS
): { cleanReply: string; recommendedProducts: AdminProductDTO[] } {
  if (!aiReply) {
    return { cleanReply: '', recommendedProducts: [] };
  }

  const foundProducts: AdminProductDTO[] = [];
  const foundIds = new Set<string>();
  let cleanReply = aiReply;

  // 1. Tìm khối JSON ```json ... ``` hoặc ``` ... ```
  const jsonBlockRegex = /```(?:json)?\s*(\{[\s\S]*?"recommended_product_ids"[\s\S]*?\})\s*```/i;
  const match = aiReply.match(jsonBlockRegex);
  if (match) {
    try {
      const parsed = JSON.parse(match[1]);
      if (Array.isArray(parsed.recommended_product_ids)) {
        for (const id of parsed.recommended_product_ids) {
          const p = catalog.find((prod) => prod.product_id === id);
          if (p && !foundIds.has(p.product_id)) {
            foundIds.add(p.product_id);
            foundProducts.push(p);
          }
        }
      }
    } catch (e) {
      console.warn('[aiChatService] Lỗi parse JSON recommended_product_ids:', e);
    }
    cleanReply = cleanReply.replace(match[0], '').trim();
  }

  // 2. Khối JSON trần không có markdown fence
  if (foundProducts.length === 0) {
    const bareJsonRegex = /(\{[\s\S]*?"recommended_product_ids"\s*:\s*\[[\s\S]*?\]\s*\})/i;
    const bareMatch = cleanReply.match(bareJsonRegex);
    if (bareMatch) {
      try {
        const parsed = JSON.parse(bareMatch[1]);
        if (Array.isArray(parsed.recommended_product_ids)) {
          for (const id of parsed.recommended_product_ids) {
            const p = catalog.find((prod) => prod.product_id === id);
            if (p && !foundIds.has(p.product_id)) {
              foundIds.add(p.product_id);
              foundProducts.push(p);
            }
          }
        }
        cleanReply = cleanReply.replace(bareMatch[0], '').trim();
      } catch {}
    }
  }

  // 3. Quét các UUID trực tiếp xuất hiện trong nội dung
  const uuidRegex = /\b([a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})\b/gi;
  let uuidMatch;
  while ((uuidMatch = uuidRegex.exec(cleanReply)) !== null) {
    const id = uuidMatch[1];
    const p = catalog.find((prod) => prod.product_id.toLowerCase() === id.toLowerCase());
    if (p && !foundIds.has(p.product_id)) {
      foundIds.add(p.product_id);
      foundProducts.push(p);
    }
  }
  cleanReply = cleanReply.replace(/\[ID:\s*[a-f0-9-]+\]/gi, '').trim();

  // 4. Nếu vẫn chưa có sản phẩm qua ID, quét đối chiếu theo tên sản phẩm
  if (foundProducts.length === 0) {
    const sortedProducts = [...catalog].sort((a, b) => b.name.length - a.name.length);
    const lowerReply = cleanReply.toLowerCase();

    for (const p of sortedProducts) {
      if (foundIds.has(p.product_id)) continue;

      const pNameLower = p.name.toLowerCase();
      if (lowerReply.includes(pNameLower)) {
        foundIds.add(p.product_id);
        foundProducts.push(p);
        continue;
      }

      const shortName = pNameLower
        .replace(
          /^(bộ vi xử lý|card màn hình|bo mạch chủ|bộ nhớ ram|ram|ổ cứng ssd|nguồn máy tính|vỏ máy tính|vỏ case|tản nhiệt cpu|tản nhiệt nước aio|màn hình gaming|màn hình máy tính|bàn phím cơ không dây|bàn phím cơ|chuột gaming không dây|chuột gaming)\s*/i,
          ''
        )
        .trim();

      if (shortName.length >= 10 && lowerReply.includes(shortName)) {
        foundIds.add(p.product_id);
        foundProducts.push(p);
      }
    }
  }

  return { cleanReply, recommendedProducts: foundProducts };
}

/**
 * Chuẩn hóa lịch sử hội thoại thành danh sách lượt nói user/model luân phiên chuẩn xác theo yêu cầu Gemini API
 */
function sanitizeConversationTurns(
  userMessage: string,
  history?: Array<{ role: string; content: string }>
): Array<{ role: string; parts: Array<{ text: string }> }> {
  const rawList: Array<{ role: 'user' | 'model'; text: string }> = [];

  if (history && history.length > 0) {
    const recent = history.slice(-6);
    for (const msg of recent) {
      // Bỏ qua tin nhắn chào mừng mặc định của hệ thống
      if (!msg.content || msg.content.includes('Chào bạn! Mình là **Chuyên gia AI') || msg.content.includes('welcome')) {
        continue;
      }
      rawList.push({
        role: msg.role === 'assistant' ? 'model' : 'user',
        text: msg.content.trim(),
      });
    }
  }

  rawList.push({
    role: 'user',
    text: userMessage.trim(),
  });

  // Đảm bảo lượt đầu tiên luôn là 'user' và các lượt nói phải luân phiên xen kẽ
  const sanitized: Array<{ role: string; parts: Array<{ text: string }> }> = [];
  for (const item of rawList) {
    if (!item.text) continue;

    if (sanitized.length === 0) {
      if (item.role === 'user') {
        sanitized.push({ role: 'user', parts: [{ text: item.text }] });
      }
    } else {
      const prev = sanitized[sanitized.length - 1];
      if (prev.role === item.role) {
        // Gộp hai tin nhắn cùng role liên tiếp
        prev.parts[0].text += '\n' + item.text;
      } else {
        sanitized.push({ role: item.role, parts: [{ text: item.text }] });
      }
    }
  }

  // Dự phòng nếu danh sách rỗng
  if (sanitized.length === 0) {
    sanitized.push({ role: 'user', parts: [{ text: userMessage.trim() }] });
  }

  return sanitized;
}

async function callDirectGeminiChain(
  userMessage: string,
  history?: Array<{ role: string; content: string }>
): Promise<ChatResponse | null> {
  if (!GEMINI_API_KEY) {
    console.warn('[aiChatService] VITE_GEMINI_API_KEY chưa được cấu hình.');
    return null;
  }

  const contents = sanitizeConversationTurns(userMessage, history);

  const payload = {
    systemInstruction: {
      parts: [{ text: buildSystemInstruction() }],
    },
    contents,
    generationConfig: {
      temperature: 0.7,
      topK: 40,
      topP: 0.95,
      maxOutputTokens: 4096,
    },
  };

  // Thử lần lượt từ model mạnh nhất -> nhẹ hơn: 3.1 pro -> 3.8 flash -> 3.5 flash-lite
  for (const item of MODEL_PRIORITY_CHAIN) {
    const { model, name, timeout } = item;

    // Kiểm tra nếu model đang trong thời gian cooldown do vừa lỗi quota hoặc 503
    if (isModelCoolingDown(model)) {
      console.info(`[aiChatService] Bỏ qua ${name} (${model}) vì đang trong thời gian giãn cách (${sessionStorage.getItem(`smartpc_cooldown_${model}`)}).`);
      continue;
    }

    try {
      console.log(`[aiChatService] Đang gửi câu hỏi tới ${name} (${model})...`);

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeout);

      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${GEMINI_API_KEY}`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });

      clearTimeout(timer);

      if (res.ok) {
        const data = await res.json();
        const parts = data?.candidates?.[0]?.content?.parts;
        const reply = Array.isArray(parts)
          ? parts.map((p: any) => p?.text || '').filter(Boolean).join('')
          : '';
        if (reply && reply.trim()) {
          console.log(`[aiChatService] ✅ Thành công nhận phản hồi từ ${name} (${model})!`);
          const { cleanReply, recommendedProducts } = extractProductsFromAiReply(reply, MOCK_PRODUCTS);
          const recIds = recommendedProducts.map((p) => p.product_id);

          return {
            reply: cleanReply || reply.trim(),
            suggestions: generateDynamicSuggestions(userMessage),
            recommended_product_ids: recIds.length > 0 ? recIds : undefined,
            is_fallback: false,
          };
        }
      } else {
        const errorData = await res.json().catch(() => ({}));
        const status = res.status;
        console.warn(`[aiChatService] ⚠️ ${name} trả về lỗi HTTP ${status}:`, errorData);

        if (status === 429) {
          // Hết quota ngày hoặc phút -> giãn cách 15 phút
          setModelCooldown(model, 15 * 60 * 1000);
        } else if (status === 503 || status === 500) {
          // Quá tải máy chủ -> giãn cách 3 phút
          setModelCooldown(model, 3 * 60 * 1000);
        }
      }
    } catch (err: any) {
      if (err?.name === 'AbortError') {
        console.warn(`[aiChatService] ⏱️ ${name} (${model}) không phản hồi sau ${timeout}ms (treo kết nối), giãn cách 5 phút và chuyển ngay sang model tiếp theo...`);
        setModelCooldown(model, 5 * 60 * 1000);
      } else {
        console.warn(`[aiChatService] ❌ Lỗi kết nối ${name}:`, err);
      }
    }
  }

  return null;
}

function generateDynamicSuggestions(userMessage: string): string[] {
  const lower = userMessage.toLowerCase();
  if (lower.includes('vga') || lower.includes('card') || lower.includes('đồ họa')) {
    return [
      'Nguồn Corsair RM750e có đủ cho card này?',
      'Xem chi tiết ASUS Dual RTX 4060',
      'Thêm card này vào PC Builder',
    ];
  }
  if (lower.includes('cpu') || lower.includes('chip') || lower.includes('intel') || lower.includes('ryzen')) {
    return [
      'Mainboard ASUS B760 hay MSI B650 tương thích?',
      'Tản DeepCool AK620 có đủ mát không?',
      'So sánh i5-13600K vs Ryzen 7 7800X3D',
    ];
  }
  if (lower.includes('ram') || lower.includes('bộ nhớ')) {
    return [
      'Nên chọn RAM Kingston DDR4 hay DDR5?',
      'Mainboard B760 hỗ trợ tối đa bao nhiêu GB RAM?',
      'Thêm 32GB Corsair Vengeance vào cấu hình',
    ];
  }
  if (lower.includes('nguồn') || lower.includes('psu') || lower.includes('watt')) {
    return [
      'Nguồn Corsair 650W có đủ kéo RTX 4060 không?',
      'Chuẩn 80 Plus Gold khác Bronze như thế nào?',
      'Xem chi tiết Corsair RM750e 750W',
    ];
  }
  return [
    'Tư vấn cấu hình PC gaming 15 - 20 triệu',
    'Kiểm tra tính tương thích toàn bộ dàn máy',
    'Xem chính sách bảo hành chính hãng SmartPC',
  ];
}

/**
 * Bộ sinh phản hồi nội bộ thông minh dựa trên 36 linh kiện có sẵn trong kho SmartPC
 * Tự động gắn kèm khối JSON recommended_product_ids chuẩn để giao diện hiển thị ngay lập tức
 */
function generateLocalFallback(userMessage: string): ChatResponse {
  const lower = userMessage.toLowerCase().trim();

  // 1. Phân loại câu hỏi về Card màn hình trên 30 triệu
  const isCardWord = lower.includes('card') || lower.includes('vga') || lower.includes('gpu') || lower.includes('đồ họa');
  const isOver30M = (lower.includes('30 triệu') || lower.includes('30tr') || lower.includes('30 trieu') || lower.includes('30')) &&
    (lower.includes('trên') || lower.includes('tren') || lower.includes('hơn') || lower.includes('hon') || lower.includes('>=') || lower.includes('>'));

  if (isCardWord && isOver30M) {
    const ids = [
      'e0000001-0000-0000-0000-000000000092', // GIGABYTE AORUS RTX 4080 SUPER MASTER 16G (32.990.000)
      'e0000001-0000-0000-0000-000000000016', // ASUS ROG Strix RTX 4090 OC (52.990.000)
      'e0000001-0000-0000-0000-000000000091', // MSI RTX 4090 SUPRIM X (56.990.000)
    ];
    return {
      reply: `Chào bạn! Với nhu cầu tìm **Card màn hình (VGA) phân khúc cao cấp trên 30 triệu đồng**, SmartPC hiện có sẵn 3 mẫu card đồ họa flagship mạnh mẽ nhất:\n\n` +
        `1. 🏆 **Card màn hình GIGABYTE AORUS GeForce RTX 4080 SUPER MASTER 16G** — **32.990.000 đ**\n` +
        `   - Kiến trúc Ada Lovelace, 16GB VRAM GDDR6X, hệ thống tản nhiệt Windforce AORUS siêu mát mẻ, cân tốt mọi tựa game 4K.\n` +
        `2. 🏆 **Card màn hình ASUS ROG Strix GeForce RTX 4090 OC Edition 24GB** — **52.990.000 đ**\n` +
        `   - Dòng ROG Strix cao cấp bậc nhất của ASUS, xung nhịp OC cực cao, bộ nhớ 24GB GDDR6X đáp ứng hoàn hảo đồ họa 3D, AI training và 4K/8K gaming.\n` +
        `3. 🏆 **Card màn hình MSI GeForce RTX 4090 SUPRIM X 24G** — **56.990.000 đ**\n` +
        `   - Đỉnh cao thiết kế kim loại phay xước Tri Frozr 3S của MSI, hiệu năng xử lý đồ họa vượt trội nhất thế giới hiện nay.\n\n` +
        `💡 *Lưu ý:* Cả 3 mẫu card trên đều yêu cầu nguồn công suất từ 850W - 1000W và case có chiều dài trên 340mm.\n\n` +
        `\`\`\`json\n{\n  "recommended_product_ids": [\n    "${ids.join('",\n    "')}"\n  ]\n}\n\`\`\``,
      suggestions: [
        'Nguồn Corsair RM850e có đủ cho RTX 4080 Super?',
        'Vỏ case nào lắp vừa ASUS ROG Strix RTX 4090?',
        'So sánh RTX 4080 Super vs RTX 4090',
      ],
      recommended_product_ids: ids,
      is_fallback: true,
    };
  }

  // 2. Phân loại câu hỏi về RTX của ASUS
  if (lower.includes('asus') && (lower.includes('rtx') || lower.includes('card') || lower.includes('vga'))) {
    const ids = [
      'e0000001-0000-0000-0000-000000000013', // ASUS Dual RTX 4060 V2 OC 8GB (7.990.000)
      'e0000001-0000-0000-0000-000000000071', // ASUS Dual RTX 4070 White OC 12GB (16.890.000)
      'e0000001-0000-0000-0000-000000000016', // ASUS ROG Strix RTX 4090 OC 24GB (52.990.000)
    ];
    return {
      reply: `Chào bạn! Danh sách **Card màn hình ASUS GeForce RTX chính hãng đang có sẵn tại SmartPC**:\n\n` +
        `1. 🔹 **Card màn hình ASUS Dual GeForce RTX 4060 V2 OC 8GB GDDR6** — **7.990.000 đ**\n` +
        `   - Kiến trúc Ada Lovelace, hỗ trợ DLSS 3 Frame Generation, ăn cực ít điện (TDP 115W), chiến mượt game Full HD / 2K.\n` +
        `2. 🔹 **Card màn hình ASUS Dual GeForce RTX 4070 White OC Edition 12GB GDDR6X** — **16.890.000 đ**\n` +
        `   - Phiên bản màu trắng tuyệt đẹp, 12GB VRAM chuẩn GDDR6X tốc độ cao, hoàn hảo cho game 2K Max Setting và dựng video Premiere.\n` +
        `3. 🔹 **Card màn hình ASUS ROG Strix GeForce RTX 4090 OC Edition 24GB** — **52.990.000 đ**\n` +
        `   - Flagship mạnh nhất của ASUS, tản nhiệt buồng hơi Vapor Chamber hầm hố, cân trọn mọi tác vụ AI và đồ họa chuyên nghiệp.\n\n` +
        `\`\`\`json\n{\n  "recommended_product_ids": [\n    "${ids.join('",\n    "')}"\n  ]\n}\n\`\`\``,
      suggestions: [
        'Nguồn Corsair 650W có đủ cho ASUS RTX 4060?',
        'Xem chi tiết ASUS Dual RTX 4070 White',
        'Thêm ASUS RTX 4060 vào PC Builder',
      ],
      recommended_product_ids: ids,
      is_fallback: true,
    };
  }

  // 3. Phân loại câu hỏi về RAM 16GB DDR5
  if ((lower.includes('16gb') || lower.includes('16 gb')) && (lower.includes('ddr5') || lower.includes('ddr 5'))) {
    const ids = [
      'e0000001-0000-0000-0000-000000000086', // Kingston FURY Beast Black 16GB (2x8GB) DDR5 5600MHz (1.490.000)
      'e0000001-0000-0000-0000-000000000087', // Corsair Vengeance Black 16GB (1x16GB) DDR5 5200MHz (1.390.000)
      'e0000001-0000-0000-0000-000000000088', // ADATA XPG Lancer Blade RGB 16GB (2x8GB) DDR5 6000MHz Black (1.690.000)
    ];
    return {
      reply: `Chào bạn! Danh sách **RAM 16GB chuẩn DDR5 thế hệ mới chính hãng đang có sẵn tại SmartPC**:\n\n` +
        `1. 🔸 **Bộ nhớ RAM Kingston FURY Beast Black 16GB (2x8GB) DDR5 5600MHz** — **1.490.000 đ**\n` +
        `   - Bộ kit Dual Channel 2x8GB tối ưu băng thông, tương thích cực tốt với cả Intel XMP 3.0 và AMD EXPO.\n` +
        `2. 🔸 **RAM Corsair Vengeance Black 16GB (1x16GB) DDR5 5200MHz** — **1.390.000 đ**\n` +
        `   - Thanh đơn 16GB tiện lợi cho việc nâng cấp lên 32GB sau này, thiết kế tản nhôm tản nhiệt cực êm ái.\n` +
        `3. 🔸 **RAM ADATA XPG Lancer Blade RGB 16GB (2x8GB) DDR5 6000MHz Black** — **1.690.000 đ**\n` +
        `   - Tốc độ Bus cao vượt trội 6000MHz kèm dải LED RGB đồng bộ ấn tượng, mang lại độ trễ cực thấp cho gaming.\n\n` +
        `💡 *Lưu ý tương thích:* RAM DDR5 chỉ tương thích với bo mạch chủ hỗ trợ DDR5 (Socket LGA1700 bản D5 hoặc Socket AM5 của AMD Ryzen 7000/8000 series).\n\n` +
        `\`\`\`json\n{\n  "recommended_product_ids": [\n    "${ids.join('",\n    "')}"\n  ]\n}\n\`\`\``,
      suggestions: [
        'Mainboard B760 nào hỗ trợ RAM DDR5?',
        'Nên chọn kit 2x8GB hay thanh đơn 1x16GB?',
        'Thêm RAM Kingston DDR5 vào PC Builder',
      ],
      recommended_product_ids: ids,
      is_fallback: true,
    };
  }

  // 4. Phân loại câu hỏi về Intel Core i5
  if ((/\b(i5|core\s*i5)\b/i.test(lower)) && !/\b(i7|i9|ryzen)\b/i.test(lower)) {
    const ids = [
      'e0000001-0000-0000-0000-000000000001', // Intel Core i5-13600K (7.490.000)
      'e0000001-0000-0000-0000-000000000029', // Intel Core i5-13400F (4.890.000)
      'e0000001-0000-0000-0000-000000000030', // Intel Core i5-14600KF (7.690.000)
    ];
    return {
      reply: `Chào bạn! Dưới đây là các mã **Bộ vi xử lý Intel Core i5 thế hệ 13 và 14 chính hãng đang có sẵn tại SmartPC**:\n\n` +
        `1. 🔹 **Bộ vi xử lý Intel Core i5-13400F** (10 nhân 16 luồng, Turbo 4.6GHz, 20MB Cache) — **4.890.000 đ**\n` +
        `   - Lựa chọn P/P quốc dân tuyệt hảo cho dàn PC gaming tầm trung, ăn ít điện (TDP 65W).\n` +
        `2. 🔹 **Bộ vi xử lý Intel Core i5-13600K** (14 nhân 20 luồng, Turbo 5.1GHz, 24MB Cache) — **7.490.000 đ**\n` +
        `   - Hiệu năng đa nhân mạnh mẽ vượt trội, tích hợp nhân đồ họa UHD Graphics 770, tối ưu cho đồ họa 3D và render video.\n` +
        `3. 🔹 **Bộ vi xử lý Intel Core i5-14600KF** (14 nhân 20 luồng, Turbo 5.3GHz, 24MB Cache) — **7.690.000 đ**\n` +
        `   - Thế hệ Raptor Lake Refresh mới nhất, xung nhịp đơn nhân cực cao giúp tối đa hóa FPS trong các tựa game esports.\n\n` +
        `💡 *Lưu ý tương thích:* Cả 3 CPU trên đều sử dụng socket **LGA1700**, đi cùng hoàn hảo với các bo mạch chủ ASUS PRIME H610, MSI PRO B760 hoặc ASUS ROG STRIX B760.\n\n` +
        `\`\`\`json\n{\n  "recommended_product_ids": [\n    "${ids.join('",\n    "')}"\n  ]\n}\n\`\`\``,
      suggestions: [
        'Mainboard MSI B760 đi cùng i5-13600K có tốt không?',
        'Tản nhiệt nào làm mát tốt cho i5-14600KF?',
        'So sánh i5-13400F vs i5-13600K',
      ],
      recommended_product_ids: ids,
      is_fallback: true,
    };
  }

  // 5. Cấu hình ngân sách 50 triệu
  if (lower.includes('50 triệu') || lower.includes('50tr') || lower === '50' || /\b50\b/.test(lower)) {
    const ids = [
      'e0000001-0000-0000-0000-000000000003', // AMD Ryzen 7 7800X3D
      'e0000001-0000-0000-0000-000000000006', // MSI MAG B650 TOMAHAWK WIFI
      'e0000001-0000-0000-0000-000000000011', // Corsair Vengeance RGB 32GB DDR5
      'e0000001-0000-0000-0000-000000000014', // MSI GeForce RTX 4070 Ti SUPER 16G
      'e0000001-0000-0000-0000-000000000023', // Kingston KC3000 1TB PCIe 4.0
      'e0000001-0000-0000-0000-000000000042', // Corsair RM850e 850W Gold
      'e0000001-0000-0000-0000-000000000046', // Lian Li O11 Dynamic EVO Black
      'e0000001-0000-0000-0000-000000000050', // DeepCool LT720 360mm
    ];
    return {
      reply: `Chào bạn! Với mức ngân sách **khoảng 50 triệu đồng**, bạn hoàn toàn có thể build một dàn PC cực kỳ mạnh mẽ, chiến mượt mà tựa game PUBG ở mức thiết lập đồ họa cao nhất (Ultra Settings) trên màn hình độ phân giải 2K, đồng thời đáp ứng tốt các tác vụ nặng như livestream, đồ họa hay dựng phim.\n\n` +
        `Dưới đây là cấu hình hoàn hảo được **Chuyên gia AI SmartPC** chọn lọc kỹ lưỡng 100% từ các linh kiện chính hãng sẵn kho:\n` +
        `* **Bộ vi xử lý (CPU):** AMD Ryzen 7 7800X3D (8 nhân 16 luồng, 3D V-Cache đỉnh cao) — **10.490.000 đ**\n` +
        `* **Bo mạch chủ:** Bo mạch chủ MSI MAG B650 TOMAHAWK WIFI — **5.890.000 đ**\n` +
        `* **Bộ nhớ RAM:** RAM Corsair Vengeance RGB 32GB (2x16GB) DDR5 6000MHz Black — **3.290.000 đ**\n` +
        `* **Card màn hình (GPU):** Card màn hình MSI GeForce RTX 4070 Ti SUPER 16G GAMING X SLIM — **24.490.000 đ**\n` +
        `* **Ổ cứng SSD:** Ổ cứng SSD Kingston KC3000 1TB M.2 PCIe Gen 4.0 (Đọc 7000MB/s) — **2.390.000 đ**\n` +
        `* **Nguồn PSU:** Nguồn Corsair RM850e 850W 80 Plus Gold ATX 3.0 PCIe 5.0 — **3.390.000 đ**\n` +
        `* **Vỏ Case:** Vỏ case Lian Li O11 Dynamic EVO Black — **3.990.000 đ**\n` +
        `* **Tản nhiệt CPU:** Tản nhiệt nước AIO DeepCool LT720 360mm — **3.490.000 đ**\n\n` +
        `⚡ **Tổng chi phí ước tính:** ~ **57.420.000 đ** (Cấu hình chuẩn Master Gaming & Đồ họa đỉnh chóp)!\n\n` +
        `\`\`\`json\n{\n  "recommended_product_ids": [\n    "${ids.join('",\n    "')}"\n  ]\n}\n\`\`\``,
      suggestions: [
        'Nguồn RM850e có đủ kéo cấu hình này?',
        'Có thể hạ vỏ case để về đúng 50 triệu không?',
        'Đưa toàn bộ cấu hình này vào PC Builder',
      ],
      recommended_product_ids: ids,
      is_fallback: true,
    };
  }

  // 6. Cấu hình ngân sách 30 triệu
  if (lower.includes('30 triệu') || lower.includes('30tr') || lower === '30' || /\b30\b/.test(lower)) {
    const ids = [
      'e0000001-0000-0000-0000-000000000001', // Intel Core i5-13600K
      'e0000001-0000-0000-0000-000000000005', // ASUS ROG STRIX B760-A GAMING WIFI
      'e0000001-0000-0000-0000-000000000011', // Corsair Vengeance RGB 32GB
      'e0000001-0000-0000-0000-000000000071', // ASUS Dual RTX 4070 White OC 12GB
      'e0000001-0000-0000-0000-000000000023', // Kingston KC3000 1TB
      'e0000001-0000-0000-0000-000000000019', // Corsair RM750e 750W
      'e0000001-0000-0000-0000-000000000045', // NZXT H5 Flow RGB Black
      'e0000001-0000-0000-0000-000000000049', // DeepCool AK620 Digital
    ];
    return {
      reply: `Chào bạn! Với mức ngân sách **khoảng 30 triệu đồng**, SmartPC tư vấn cấu hình chuẩn cao cấp chơi game 2K/4K và làm đồ họa chuyên nghiệp:\n` +
        `* **Bộ vi xử lý (CPU):** Bộ vi xử lý Intel Core i5-13600K (14 nhân 20 luồng) — **7.490.000 đ**\n` +
        `* **Bo mạch chủ:** Bo mạch chủ ASUS ROG STRIX B760-A GAMING WIFI — **5.490.000 đ**\n` +
        `* **Bộ nhớ RAM:** RAM Corsair Vengeance RGB 32GB (2x16GB) DDR5 6000MHz — **3.290.000 đ**\n` +
        `* **Card màn hình (GPU):** Card màn hình ASUS Dual GeForce RTX 4070 White OC Edition 12GB — **16.890.000 đ**\n` +
        `* **Ổ cứng SSD:** Ổ cứng SSD Kingston KC3000 1TB PCIe Gen 4.0 — **2.390.000 đ**\n` +
        `* **Nguồn PSU:** Nguồn máy tính Corsair RM750e 750W 80 Plus Gold ATX 3.0 — **2.890.000 đ**\n` +
        `* **Vỏ Case:** Vỏ case NZXT H5 Flow RGB Black — **2.590.000 đ**\n` +
        `* **Tản nhiệt CPU:** Tản nhiệt khí DeepCool AK620 Digital Black — **1.690.000 đ**\n\n` +
        `⚡ **Tổng chi phí ước tính:** ~ **42.720.000 đ** (Cấu hình cao cấp chuẩn gaming 2K).\n\n` +
        `\`\`\`json\n{\n  "recommended_product_ids": [\n    "${ids.join('",\n    "')}"\n  ]\n}\n\`\`\``,
      suggestions: [
        'Nguồn 750W có đủ kéo RTX 4070 không?',
        'So sánh i5-13600K vs Ryzen 7 7800X3D',
        'Đưa toàn bộ cấu hình vào PC Builder',
      ],
      recommended_product_ids: ids,
      is_fallback: true,
    };
  }

  // 7. Cấu hình ngân sách 20 triệu
  if (lower.includes('20 triệu') || lower.includes('20tr') || lower === '20' || /\b20\b/.test(lower)) {
    const ids = [
      'e0000001-0000-0000-0000-000000000029', // Intel Core i5-13400F
      'e0000001-0000-0000-0000-000000000007', // MSI PRO B760M-A WIFI DDR4
      'e0000001-0000-0000-0000-000000000009', // RAM Kingston Fury Beast RGB 16GB DDR4
      'e0000001-0000-0000-0000-000000000013', // ASUS Dual RTX 4060 V2 OC 8GB
      'e0000001-0000-0000-0000-000000000024', // Kingston NV2 1TB PCIe 4.0
      'e0000001-0000-0000-0000-000000000017', // Corsair CV650 650W
      'e0000001-0000-0000-0000-000000000020', // Montech AIR 100 ARGB Black
      'e0000001-0000-0000-0000-000000000022', // Thermalright Assassin X 120 SE ARGB
    ];
    return {
      reply: `Chào bạn! Mình là **Chuyên gia AI SmartPC**.\n\n` +
        `Với mức ngân sách **khoảng 20 triệu đồng**, đây là tầm giá tuyệt hảo để build dàn máy chiến mượt mà **FC Online (FO4)** và **LOL (Liên Minh Huyền Thoại)** ở mức 200+ FPS max setting, đồng thời chiến tốt các game AAA với linh kiện chính hãng sẵn kho tại SmartPC:\n` +
        `* **Bộ vi xử lý (CPU):** Bộ vi xử lý Intel Core i5-13400F (10 nhân 16 luồng) — **4.890.000 đ**\n` +
        `* **Bo mạch chủ:** Bo mạch chủ MSI PRO B760M-A WIFI DDR4 — **3.390.000 đ**\n` +
        `* **Bộ nhớ RAM:** Bộ nhớ RAM Kingston FURY Beast RGB 16GB (2x8GB) DDR4 3200MHz — **1.190.000 đ**\n` +
        `* **Card màn hình (GPU):** Card màn hình ASUS Dual GeForce RTX 4060 V2 OC 8GB GDDR6 — **7.990.000 đ**\n` +
        `* **Ổ cứng SSD:** Ổ cứng SSD Kingston NV2 1TB M.2 PCIe Gen 4.0 — **1.690.000 đ**\n` +
        `* **Nguồn PSU:** Nguồn máy tính Corsair CV650 650W 80 Plus Bronze — **1.490.000 đ**\n` +
        `* **Vỏ Case:** Vỏ case Montech AIR 100 ARGB Black — **1.190.000 đ**\n` +
        `* **Tản nhiệt CPU:** Tản nhiệt khí Thermalright Assassin X 120 Refined SE ARGB — **390.000 đ**\n\n` +
        `⚡ **Tổng chi phí ước tính:** ~ **22.220.000 đ** — Linh kiện chính hãng SmartPC 100%, bảo hành 36 tháng!\n\n` +
        `\`\`\`json\n{\n  "recommended_product_ids": [\n    "${ids.join('",\n    "')}"\n  ]\n}\n\`\`\``,
      suggestions: [
        'Đưa toàn bộ cấu hình vào PC Builder',
        'Nguồn Corsair 650W có đủ cho RTX 4060?',
        'Xem chi tiết card ASUS Dual RTX 4060',
      ],
      recommended_product_ids: ids,
      is_fallback: true,
    };
  }

  // 8. Cấu hình ngân sách 15 triệu
  if (lower.includes('15 triệu') || lower.includes('15tr') || lower === '15' || /\b15\b/.test(lower)) {
    const ids = [
      'e0000001-0000-0000-0000-000000000029', // Intel Core i5-13400F
      'e0000001-0000-0000-0000-000000000008', // ASUS PRIME H610M-K D4
      'e0000001-0000-0000-0000-000000000010', // Kingston Fury Beast Black 16GB DDR4
      'e0000001-0000-0000-0000-000000000013', // ASUS Dual RTX 4060 V2 OC 8GB
      'e0000001-0000-0000-0000-000000000025', // Kingston NV2 500GB
      'e0000001-0000-0000-0000-000000000018', // MSI MAG A550BN 550W
      'e0000001-0000-0000-0000-000000000021', // Xigmatek NYX 3F
    ];
    return {
      reply: `Chào bạn! Với ngân sách **khoảng 15 triệu đồng**, SmartPC đề xuất cấu hình tối ưu hiệu năng/giá thành (P/P) tốt nhất:\n` +
        `* **Bộ vi xử lý (CPU):** Bộ vi xử lý Intel Core i5-13400F — **4.890.000 đ**\n` +
        `* **Bo mạch chủ:** Bo mạch chủ ASUS PRIME H610M-K D4 — **1.790.000 đ**\n` +
        `* **Bộ nhớ RAM:** Bộ nhớ RAM Kingston FURY Beast Black 16GB (2x8GB) DDR4 3200MHz — **1.100.000 đ**\n` +
        `* **Card màn hình (GPU):** Card màn hình ASUS Dual GeForce RTX 4060 V2 OC 8GB GDDR6 — **7.990.000 đ**\n` +
        `* **Ổ cứng SSD:** Ổ cứng SSD Kingston NV2 500GB M.2 PCIe Gen 4.0 — **1.090.000 đ**\n` +
        `* **Nguồn PSU:** Nguồn máy tính MSI MAG A550BN 550W 80 Plus Bronze — **1.090.000 đ**\n` +
        `* **Vỏ Case:** Vỏ case Xigmatek NYX 3F Micro-ATX — **690.000 đ**\n\n` +
        `⚡ **Tổng chi phí ước tính:** ~ **18.640.000 đ** — Cân tốt mọi game eSports LOL, FO4, CS2 ở mức khung hình 150 - 200+ FPS!\n\n` +
        `\`\`\`json\n{\n  "recommended_product_ids": [\n    "${ids.join('",\n    "')}"\n  ]\n}\n\`\`\``,
      suggestions: [
        'Thêm cấu hình này vào PC Builder',
        'Nguồn 550W có kéo tốt RTX 4060 không?',
        'Nâng cấp lên SSD 1TB thêm bao nhiêu?',
      ],
      recommended_product_ids: ids,
      is_fallback: true,
    };
  }

  // 9. Phân loại theo CPU / Chip chung
  if (lower.includes('cpu') || lower.includes('chip') || lower.includes('vi xử lý')) {
    const ids = [
      'e0000001-0000-0000-0000-000000000029', // i5-13400F
      'e0000001-0000-0000-0000-000000000001', // i5-13600K
      'e0000001-0000-0000-0000-000000000003', // Ryzen 7 7800X3D
      'e0000001-0000-0000-0000-000000000002', // i7-14700K
    ];
    return {
      reply: `Dưới đây là các mã **Bộ vi xử lý (CPU) chính hãng đang có sẵn hàng trong kho SmartPC**:\n\n` +
        `* 🔹 **Bộ vi xử lý Intel Core i5-13400F** (10 nhân 16 luồng, Socket LGA1700) — **4.890.000 đ** (P/P quốc dân cho gaming tầm trung)\n` +
        `* 🔹 **Bộ vi xử lý Intel Core i5-13600K** (14 nhân 20 luồng, Turbo 5.1GHz) — **7.490.000 đ** (Cực mạnh cho render và đồ họa nặng)\n` +
        `* 🔹 **Bộ vi xử lý AMD Ryzen 7 7800X3D** (8 nhân 16 luồng, 3D V-Cache đỉnh cao) — **10.490.000 đ** (Vua CPU Gaming thế giới)\n` +
        `* 🔹 **Bộ vi xử lý Intel Core i7-14700K** (20 nhân 28 luồng, Turbo 5.6GHz) — **10.890.000 đ** (Đỉnh cao đa nhiệm)\n\n` +
        `\`\`\`json\n{\n  "recommended_product_ids": [\n    "${ids.join('",\n    "')}"\n  ]\n}\n\`\`\``,
      suggestions: [
        'Mainboard nào đi cùng i5-13600K tốt nhất?',
        'So sánh i5-13400F vs Ryzen 7 7800X3D',
        'Ryzen 7 7800X3D nên chọn tản nhiệt nước nào?',
      ],
      recommended_product_ids: ids,
      is_fallback: true,
    };
  }

  // 10. Phân loại theo Card màn hình (VGA / GPU) chung
  if (lower.includes('vga') || lower.includes('card') || lower.includes('gpu') || lower.includes('đồ họa')) {
    const ids = [
      'e0000001-0000-0000-0000-000000000013', // ASUS Dual RTX 4060 V2 OC 8GB
      'e0000001-0000-0000-0000-000000000071', // ASUS Dual RTX 4070 White OC 12GB
      'e0000001-0000-0000-0000-000000000014', // MSI RTX 4070 Ti SUPER 16G
      'e0000001-0000-0000-0000-000000000092', // GIGABYTE AORUS RTX 4080 SUPER MASTER 16G
      'e0000001-0000-0000-0000-000000000016', // ASUS ROG Strix RTX 4090 OC 24GB
      'e0000001-0000-0000-0000-000000000091', // MSI RTX 4090 SUPRIM X 24G
    ];
    return {
      reply: `Kho hàng **SmartPC** đang có sẵn các dòng Card màn hình chính hãng mới 100%:\n\n` +
        `* 🟢 **Card màn hình ASUS Dual GeForce RTX 4060 V2 OC 8GB GDDR6** — Giá: **7.990.000 đ**\n` +
        `* 🟢 **Card màn hình ASUS Dual GeForce RTX 4070 White OC Edition 12GB GDDR6X** — Giá: **16.890.000 đ**\n` +
        `* 🟢 **Card màn hình MSI GeForce RTX 4070 Ti SUPER 16G GAMING X SLIM** — Giá: **24.490.000 đ**\n` +
        `* 🟢 **Card màn hình GIGABYTE AORUS GeForce RTX 4080 SUPER MASTER 16G** — Giá: **32.990.000 đ**\n` +
        `* 🟢 **Card màn hình ASUS ROG Strix GeForce RTX 4090 OC Edition 24GB** — Giá: **52.990.000 đ**\n` +
        `* 🟢 **Card màn hình MSI GeForce RTX 4090 SUPRIM X 24G** — Giá: **56.990.000 đ**\n\n` +
        `\`\`\`json\n{\n  "recommended_product_ids": [\n    "${ids.join('",\n    "')}"\n  ]\n}\n\`\`\``,
      suggestions: [
        'Nguồn Corsair 650W có đủ kéo RTX 4060 không?',
        'So sánh RTX 4070 White vs RTX 4070 Ti Super',
        'Thêm RTX 4060 vào PC Builder',
      ],
      recommended_product_ids: ids,
      is_fallback: true,
    };
  }

  // 11. Phân loại theo RAM chung
  if (lower.includes('ram') || lower.includes('bộ nhớ trong')) {
    const ids = [
      'e0000001-0000-0000-0000-000000000010', // Kingston Fury Beast Black 16GB DDR4
      'e0000001-0000-0000-0000-000000000009', // Kingston Fury Beast RGB 16GB DDR4
      'e0000001-0000-0000-0000-000000000086', // Kingston Fury Beast Black 16GB DDR5
      'e0000001-0000-0000-0000-000000000087', // Corsair Vengeance Black 16GB DDR5
      'e0000001-0000-0000-0000-000000000088', // ADATA XPG Lancer Blade RGB 16GB DDR5
      'e0000001-0000-0000-0000-000000000011', // Corsair Vengeance RGB 32GB DDR5
    ];
    return {
      reply: `Các dòng **RAM chính hãng có sẵn kho tại SmartPC**:\n\n` +
        `* 🔸 **Bộ nhớ RAM Kingston FURY Beast Black 16GB (2x8GB) DDR4 3200MHz** — **1.100.000 đ**\n` +
        `* 🔸 **Bộ nhớ RAM Kingston FURY Beast RGB 16GB (2x8GB) DDR4 3200MHz** — **1.190.000 đ**\n` +
        `* 🔸 **Bộ nhớ RAM Kingston FURY Beast Black 16GB (2x8GB) DDR5 5600MHz** — **1.490.000 đ**\n` +
        `* 🔸 **RAM Corsair Vengeance Black 16GB (1x16GB) DDR5 5200MHz** — **1.390.000 đ**\n` +
        `* 🔸 **RAM ADATA XPG Lancer Blade RGB 16GB (2x8GB) DDR5 6000MHz Black** — **1.690.000 đ**\n` +
        `* 🔸 **RAM Corsair Vengeance RGB 32GB (2x16GB) DDR5 6000MHz Black** — **3.290.000 đ**\n\n` +
        `\`\`\`json\n{\n  "recommended_product_ids": [\n    "${ids.join('",\n    "')}"\n  ]\n}\n\`\`\``,
      suggestions: [
        'Mainboard B760 nên dùng RAM DDR4 hay DDR5?',
        'Nâng cấp từ 16GB lên 32GB RAM thêm bao nhiêu tiền?',
        'Xem chi tiết kit RAM Corsair Vengeance RGB',
      ],
      recommended_product_ids: ids,
      is_fallback: true,
    };
  }

  // 12. Phân loại theo Ổ cứng SSD
  if (lower.includes('ssd') || lower.includes('ổ cứng') || lower.includes('dung lượng')) {
    const ids = [
      'e0000001-0000-0000-0000-000000000025', // Kingston NV2 500GB
      'e0000001-0000-0000-0000-000000000024', // Kingston NV2 1TB
      'e0000001-0000-0000-0000-000000000023', // Kingston KC3000 1TB
      'e0000001-0000-0000-0000-000000000041', // Samsung 990 PRO 1TB
    ];
    return {
      reply: `SmartPC đang có sẵn các dòng **Ổ cứng SSD M.2 NVMe PCIe Gen 4.0** tốc độ cao:\n\n` +
        `* 💾 **Ổ cứng SSD Kingston NV2 500GB M.2 PCIe Gen 4.0** — **1.090.000 đ** (Tốc độ đọc 3500MB/s)\n` +
        `* 💾 **Ổ cứng SSD Kingston NV2 1TB M.2 PCIe Gen 4.0** — **1.690.000 đ** (Dung lượng lớn, giá cực êm)\n` +
        `* 💾 **Ổ cứng SSD Kingston KC3000 1TB PCIe Gen 4.0** — **2.390.000 đ** (Đọc 7000MB/s, có DRAM Cache xịn)\n` +
        `* 💾 **Ổ cứng SSD Samsung 990 PRO 1TB PCIe Gen 4.0** — **2.890.000 đ** (Đỉnh cao tốc độ 7450MB/s, siêu bền)\n\n` +
        `\`\`\`json\n{\n  "recommended_product_ids": [\n    "${ids.join('",\n    "')}"\n  ]\n}\n\`\`\``,
      suggestions: [
        'Nên chọn Kingston NV2 1TB hay KC3000 1TB?',
        'Mainboard H610 có lắp được SSD Gen 4 không?',
        'Thêm SSD Samsung 990 PRO vào giỏ',
      ],
      recommended_product_ids: ids,
      is_fallback: true,
    };
  }

  // 13. Phân loại theo Nguồn (PSU)
  if (lower.includes('nguồn') || lower.includes('psu') || lower.includes('công suất') || lower.includes('watt')) {
    const ids = [
      'e0000001-0000-0000-0000-000000000018', // MSI MAG A550BN 550W
      'e0000001-0000-0000-0000-000000000017', // Corsair CV650 650W
      'e0000001-0000-0000-0000-000000000019', // Corsair RM750e 750W
      'e0000001-0000-0000-0000-000000000042', // Corsair RM850e 850W
    ];
    return {
      reply: `Các mẫu **Nguồn máy tính (PSU) chính hãng sẵn kho SmartPC**:\n\n` +
        `* ⚡ **Nguồn máy tính MSI MAG A550BN 550W 80 Plus Bronze** — **1.090.000 đ** (Phù hợp i5-13400F + RTX 4060)\n` +
        `* ⚡ **Nguồn máy tính Corsair CV650 650W 80 Plus Bronze** — **1.490.000 đ** (Kéo mượt RTX 4060, i5-13600)\n` +
        `* ⚡ **Nguồn máy tính Corsair RM750e 750W 80 Plus Gold ATX 3.0 Full Modular** — **2.890.000 đ** (Chuẩn PCIe 5.0, kéo tốt RTX 4070)\n` +
        `* ⚡ **Nguồn máy tính Corsair RM850e 850W 80 Plus Gold ATX 3.0 Full Modular** — **3.390.000 đ** (Công suất dồi dào cho RTX 4080/4090)\n\n` +
        `\`\`\`json\n{\n  "recommended_product_ids": [\n    "${ids.join('",\n    "')}"\n  ]\n}\n\`\`\``,
      suggestions: [
        'Nguồn Corsair 650W có đủ cho RTX 4060?',
        'Full Modular khác nguồn thường chỗ nào?',
        'Thêm nguồn RM750e vào cấu hình PC',
      ],
      recommended_product_ids: ids,
      is_fallback: true,
    };
  }

  // 14. Phân loại theo Vỏ Case / Tản nhiệt
  if (lower.includes('case') || lower.includes('vỏ') || lower.includes('tản nhiệt') || lower.includes('fan')) {
    const ids = [
      'e0000001-0000-0000-0000-000000000021', // Xigmatek NYX 3F
      'e0000001-0000-0000-0000-000000000020', // Montech AIR 100 ARGB Black
      'e0000001-0000-0000-0000-000000000045', // NZXT H5 Flow RGB Black
      'e0000001-0000-0000-0000-000000000046', // Lian Li O11 Dynamic EVO Black
      'e0000001-0000-0000-0000-000000000022', // Thermalright Assassin X 120
      'e0000001-0000-0000-0000-000000000049', // DeepCool AK620 Digital
      'e0000001-0000-0000-0000-000000000050', // DeepCool LT720 360mm
    ];
    return {
      reply: `SmartPC có sẵn đầy đủ **Vỏ Case & Tản nhiệt CPU**:\n\n` +
        `* 📦 **Vỏ case Xigmatek NYX 3F Micro-ATX** (kèm 3 fan RGB) — **690.000 đ**\n` +
        `* 📦 **Vỏ case Montech AIR 100 ARGB Black** (kèm 4 fan ARGB) — **1.190.000 đ**\n` +
        `* 📦 **Vỏ case NZXT H5 Flow RGB Black** (Kính cường lực cao cấp) — **2.590.000 đ**\n` +
        `* 📦 **Vỏ case Lian Li O11 Dynamic EVO Black** (Showroom bể cá 2 mặt kính) — **3.990.000 đ**\n` +
        `* ❄️ **Tản nhiệt khí Thermalright Assassin X 120 Refined SE ARGB** — **390.000 đ**\n` +
        `* ❄️ **Tản nhiệt khí DeepCool AK620 Digital Black** (Tháp đôi màn hình số) — **1.690.000 đ**\n` +
        `* ❄️ **Tản nhiệt nước AIO DeepCool LT720 360mm** (Bơm Gen 4 vô cực) — **3.490.000 đ**\n\n` +
        `\`\`\`json\n{\n  "recommended_product_ids": [\n    "${ids.join('",\n    "')}"\n  ]\n}\n\`\`\``,
      suggestions: [
        'Case Montech AIR 100 có lắp vừa tản DeepCool AK620 không?',
        'Tản khí Assassin X 120 có cân nổi i5-13400F?',
        'Xem kích thước VGA tối đa của Lian Li O11',
      ],
      recommended_product_ids: ids,
      is_fallback: true,
    };
  }

  // 15. Trả lời mặc định hữu ích cho các câu hỏi tổng quát khác
  const defaultIds = [
    'e0000001-0000-0000-0000-000000000001', // i5-13600K
    'e0000001-0000-0000-0000-000000000013', // ASUS RTX 4060
    'e0000001-0000-0000-0000-000000000007', // MSI B760M-A
    'e0000001-0000-0000-0000-000000000086', // Kingston 16GB DDR5
    'e0000001-0000-0000-0000-000000000019', // Corsair RM750e
    'e0000001-0000-0000-0000-000000000024', // Kingston NV2 1TB
  ];
  return {
    reply: `Chào bạn! Mình là **Chuyên gia AI SmartPC** — trợ lý tư vấn phần cứng máy tính.\n\n` +
      `SmartPC hiện có sẵn kho đầy đủ linh kiện chính hãng được kiểm định tương thích 100%:\n` +
      `* 🖥️ **CPU:** Intel Core i5-13400F, i5-13600K, AMD Ryzen 7 7800X3D, Core i7-14700K.\n` +
      `* 🎮 **GPU:** ASUS Dual RTX 4060 8GB, RTX 4070 White OC 12GB, RTX 4070 Ti Super 16G, RTX 4080 Super, RTX 4090.\n` +
      `* ⚡ **Mainboard & RAM:** H610, B760, B650; RAM Kingston / Corsair DDR4 & DDR5 từ 16GB đến 32GB.\n` +
      `* 🔌 **Nguồn & Tản nhiệt:** Corsair RM750e Gold, DeepCool AK620 Digital, AIO DeepCool LT720 360mm.\n\n` +
      `Bạn đang tìm linh kiện cụ thể nào hay cần lên cấu hình trọn gói theo mức ngân sách bao nhiêu? Hãy cho mình biết nhu cầu để mình tư vấn chuẩn xác nhất nhé!\n\n` +
      `\`\`\`json\n{\n  "recommended_product_ids": [\n    "${defaultIds.join('",\n    "')}"\n  ]\n}\n\`\`\``,
    suggestions: [
      'Tư vấn PC Gaming tầm giá 15 - 20 triệu',
      'Card đồ họa nào chiến mượt LOL và FC Online?',
      'Kiểm tra độ tương thích giữa CPU và Mainboard',
    ],
    recommended_product_ids: defaultIds,
    is_fallback: true,
  };
}
