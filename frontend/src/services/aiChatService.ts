import apiClient from './apiClient';
import { ApiResponse, AdminProductDTO } from '../features/product-catalog/types/product.types';
import { ChatRequest, ChatResponse } from '../features/ai-chat/types/chat.types';
import { MOCK_PRODUCTS } from './mockData';

const GEMINI_API_KEY = (import.meta as any).env?.VITE_GEMINI_API_KEY || '';

// Chuỗi mô hình AI ưu tiên các model Gemini hoạt động ổn định và dự phòng Gemma 4
// Có giới hạn probeTimeout hợp lý để tránh việc một model bị treo máy chủ làm đứng trang
const MODEL_PRIORITY_CHAIN = [
  { model: 'gemini-3.5-flash',        name: 'Gemini 3.5 Flash', timeout: 25000 },
  { model: 'gemini-3.6-flash',        name: 'Gemini 3.6 Flash', timeout: 25000 },
  { model: 'gemini-3-flash-preview',  name: 'Gemini 3 Flash', timeout: 15000 },
  { model: 'gemini-flash-lite-latest', name: 'Gemini Flash-Lite Latest', timeout: 15000 },
  { model: 'gemini-3.5-flash-lite',   name: 'Gemini 3.5 Flash-Lite', timeout: 15000 },
  { model: 'gemini-3.1-flash-lite',   name: 'Gemini 3.1 Flash-Lite', timeout: 15000 },
  { model: 'gemini-3.8-flash',        name: 'Gemini 3.8 Flash', timeout: 10000 },
  { model: 'gemma-4-26b-a4b-it',      name: 'Gemma 4 26B', timeout: 20000 },
];

function isModelCoolingDown(model: string): boolean {
  try {
    const raw = sessionStorage.getItem(`smartpc_cooldown_${model}`);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Date.now() < parsed.until) {
        return true;
      }
      sessionStorage.removeItem(`smartpc_cooldown_${model}`);
    }
  } catch {}
  return false;
}

function setModelCooldown(model: string, durationMs: number, kind: 'quota' | 'transient' = 'transient') {
  try {
    sessionStorage.setItem(
      `smartpc_cooldown_${model}`,
      JSON.stringify({ until: Date.now() + durationMs, kind })
    );
  } catch {}
}

function clearTransientCooldowns() {
  try {
    for (const item of MODEL_PRIORITY_CHAIN) {
      const raw = sessionStorage.getItem(`smartpc_cooldown_${item.model}`);
      if (!raw) continue;
      const parsed = JSON.parse(raw);
      if (parsed?.kind !== 'quota') {
        sessionStorage.removeItem(`smartpc_cooldown_${item.model}`);
      }
    }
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
      return `- [${p.product_id}] [${p.category.category_name}] ${p.name} | ${p.brand} | ${p.price.toLocaleString('vi-VN')}đ | Kho: ${p.stock_quantity} | ${specsSummary}`;
    })
    .join('\n');

  return `=== KHO HÀNG SMARTPC ===\n${items}\n========================`;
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
5. BẮT BUỘC GIẢI THÍCH CHO TỪNG SẢN PHẨM: Với MỖI sản phẩm bạn đưa ra (dù tư vấn 1 linh kiện lẻ hay cả dàn PC), BẮT BUỘC phải viết ngay bên dưới tên sản phẩm một gạch đầu dòng con dạng \`  - **Giải thích:** ...\` nêu rõ lý do chọn sản phẩm này cho đúng nhu cầu khách hàng (ví dụ: thông số nổi bật như VRAM/nhân CUDA cho AI, tần số quét/tấm nền cho gaming, hiệu năng/giá thành, hoặc điểm tương thích với linh kiện đi kèm). TUYỆT ĐỐI KHÔNG chỉ liệt kê tên sản phẩm và giá mà thiếu giải thích.
6. Luôn kiểm tra tính tương thích phần cứng: Socket CPU khớp Mainboard, tổng TDP hệ thống không vượt quá công suất nguồn, chuẩn RAM (DDR4/DDR5) và kích thước VGA vừa vỏ case.
7. Trả lời nhiệt tình, thân thiện, súc tích, định dạng Markdown rõ ràng (sử dụng gạch đầu dòng và in đậm tên linh kiện).
8. QUY TẮC CÔ LẬP THƯƠNG HIỆU & PHÂN KHÚC:
   - Khi người dùng hỏi về thương hiệu cụ thể (VD: "ASUS", "MSI", "Gigabyte", "Corsair", "Kingston", "Logitech",...): BẮT BUỘC CHỈ tư vấn và đề xuất sản phẩm thuộc ĐÚNG thương hiệu đó. TUYỆT ĐỐI KHÔNG đề xuất sản phẩm của hãng khác (Hỏi ASUS thì TUYỆT ĐỐI KHÔNG giới thiệu MSI hay Gigabyte, hỏi MSI thì không giới thiệu ASUS).
   - Khi người dùng hỏi về tầm giá cụ thể (VD: "card trên 30 triệu", "card dưới 10 triệu"): BẮT BUỘC CHỈ đề xuất các sản phẩm khớp đúng điều kiện giá đó (Ví dụ: "card trên 30 triệu" thì CHỈ đề xuất các card có giá >= 30 triệu từ kho hàng).
   - Khi người dùng hỏi dòng linh kiện cụ thể (VD: "RTX", "RX", "i5", "Ryzen 5", "RAM 16GB DDR5"): Chỉ tư vấn chính xác dòng đó, KHÔNG lẫn lộn (Hỏi RTX không được đề xuất RX, hỏi i5 không được đề xuất i7, hỏi RAM 16GB DDR5 không được đề xuất 32GB hay DDR4).
9. QUY TẮC BẮT BUỘC VỀ HIỂN THỊ DANH MỤC SẢN PHẨM (RECOMMENDED PRODUCTS JSON):
   - Khi bạn đề xuất bất kỳ linh kiện nào cho khách hàng (dù là 1 linh kiện hay dàn PC), ở CUỐI CÙNG CỦA PHẢN HỒI, bạn BẮT BUỘC phải đính kèm một khối JSON chứa danh sách mã ID của các sản phẩm bạn đã chọn để hệ thống hiển thị trực tiếp danh sách thẻ sản phẩm cho khách hàng:
\`\`\`json
{
  "recommended_product_ids": ["e0000001-0000-0000-0000-000000000016", "e0000001-0000-0000-0000-000000000104"]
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

  const systemText = buildSystemInstruction();
  const basePayload = {
    systemInstruction: {
      parts: [{ text: systemText }],
    },
    contents,
    generationConfig: {
      temperature: 0.7,
      topK: 40,
      topP: 0.95,
      maxOutputTokens: 4096,
    },
  };

  const runAttempt = async (ignoreCooldown: boolean): Promise<ChatResponse | null> => {
    for (const item of MODEL_PRIORITY_CHAIN) {
      const { model, name, timeout } = item;

      if (!ignoreCooldown && isModelCoolingDown(model)) {
        console.info(`[aiChatService] Bỏ qua ${name} (${model}) vì đang trong thời gian giãn cách.`);
        continue;
      }

      try {
        console.log(`[aiChatService] Đang gửi câu hỏi tới ${name} (${model})...`);

        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), timeout);

        const isGemma = model.startsWith('gemma');
        const requestPayload = isGemma
          ? {
              contents: contents.map((turn, idx) =>
                idx === 0 && turn.role === 'user'
                  ? {
                      role: 'user',
                      parts: [{ text: `${systemText}\n\nCâu hỏi khách hàng:\n${turn.parts[0]?.text || ''}` }],
                    }
                  : turn
              ),
              generationConfig: basePayload.generationConfig,
            }
          : basePayload;

        const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${GEMINI_API_KEY}`;
        const res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(requestPayload),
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
            setModelCooldown(model, 30 * 60 * 1000, 'quota');
          } else if (status === 503 || status === 500) {
            setModelCooldown(model, 45 * 1000, 'transient');
          }
        }
      } catch (err: any) {
        if (err?.name === 'AbortError') {
          console.warn(`[aiChatService] ⏱️ ${name} (${model}) không phản hồi sau ${timeout}ms, chuyển sang model tiếp theo...`);
          setModelCooldown(model, 60 * 1000, 'transient');
        } else {
          console.warn(`[aiChatService] ❌ Lỗi kết nối ${name}:`, err);
        }
      }
    }
    return null;
  };

  // Thử lần lượt các model không đang cooldown
  const firstPass = await runAttempt(false);
  if (firstPass) {
    return firstPass;
  }

  // Nếu chỉ bị cooldown tạm thời (503/timeout), xóa cooldown tạm thời và thử lại 1 lượt
  clearTransientCooldowns();
  const hasRetryable = MODEL_PRIORITY_CHAIN.some((m) => !isModelCoolingDown(m.model));
  if (hasRetryable) {
    return await runAttempt(false);
  }

  return null;
}

function generateDynamicSuggestions(userMessage: string): string[] {
  const lower = userMessage.toLowerCase();
  if (lower.includes('màn hình') || lower.includes('man hinh') || lower.includes('monitor')) {
    return [
      'So sánh màn hình 24 inch FHD vs 27 inch 2K',
      'Màn hình gaming 144Hz - 180Hz nào p/p tốt nhất?',
      'Card đồ họa nào kéo mượt màn hình 2K 165Hz?',
    ];
  }
  if (lower.includes('bàn phím') || lower.includes('ban phim') || lower.includes('keyboard')) {
    return [
      'Nên chọn switch Linear hay Tactile để chơi game?',
      'Bàn phím cơ không dây pin trâu dưới 2 triệu',
      'Gợi ý chuột gaming đồng bộ với bàn phím này',
    ];
  }
  if (lower.includes('chuột') || lower.includes('chuot') || lower.includes('mouse')) {
    return [
      'Chuột gaming siêu nhẹ dưới 60g có sẵn mẫu nào?',
      'So sánh chuột không dây Logitech vs Razer',
      'Gợi ý bàn phím cơ không dây đi kèm',
    ];
  }
  if (lower.includes('main') || lower.includes('bo mạch')) {
    return [
      'Mainboard B760 hay B650 tương thích CPU nào?',
      'Nên chọn mainboard dùng RAM DDR4 hay DDR5?',
      'Thêm mainboard này vào PC Builder',
    ];
  }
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
      'e0000001-0000-0000-0000-000000000105', // GIGABYTE AORUS RTX 4080 SUPER MASTER 16G (32.990.000)
      'e0000001-0000-0000-0000-000000000016', // ASUS ROG Strix RTX 4090 OC (52.990.000)
      'e0000001-0000-0000-0000-000000000104', // MSI RTX 4090 SUPRIM X (56.990.000)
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
      'e0000001-0000-0000-0000-000000000101', // Kingston FURY Beast Black 16GB (2x8GB) DDR5 5600MHz (1.490.000)
      'e0000001-0000-0000-0000-000000000102', // Corsair Vengeance Black 16GB (1x16GB) DDR5 5200MHz (1.390.000)
      'e0000001-0000-0000-0000-000000000103', // ADATA XPG Lancer Blade RGB 16GB (2x8GB) DDR5 6000MHz Black (1.690.000)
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
        `  - **Giải thích:** Bộ nhớ đệm 3D V-Cache dung lượng lớn giúp tối đa hóa FPS trong các game nặng CPU như PUBG, Valorant, CS2.\n` +
        `* **Bo mạch chủ:** Bo mạch chủ MSI MAG B650 TOMAHAWK WIFI — **5.890.000 đ**\n` +
        `  - **Giải thích:** Sử dụng socket AM5 tương thích chuẩn với Ryzen 7 7800X3D, VRM khỏe, tích hợp sẵn Wi-Fi 6E và 3 khe M.2.\n` +
        `* **Bộ nhớ RAM:** RAM Corsair Vengeance RGB 32GB (2x16GB) DDR5 6000MHz Black — **3.290.000 đ**\n` +
        `  - **Giải thích:** Chuẩn DDR5 bus 6000MHz Dual Channel là mức tối ưu cho nền tảng AM5, 32GB thoải mái vừa chơi game vừa livestream/render.\n` +
        `* **Card màn hình (GPU):** Card màn hình MSI GeForce RTX 4070 Ti SUPER 16G GAMING X SLIM — **24.490.000 đ**\n` +
        `  - **Giải thích:** Trang bị 16GB VRAM GDDR6X mạnh mẽ, kéo mượt game 2K/4K Ultra Settings và tăng tốc tốt các tác vụ đồ họa, AI.\n` +
        `* **Ổ cứng SSD:** Ổ cứng SSD Kingston KC3000 1TB M.2 PCIe Gen 4.0 (Đọc 7000MB/s) — **2.390.000 đ**\n` +
        `  - **Giải thích:** Tốc độ đọc 7000MB/s kèm DRAM Cache giúp tải màn chơi, khởi động Windows và mở file dự án nặng cực nhanh.\n` +
        `* **Nguồn PSU:** Nguồn Corsair RM850e 850W 80 Plus Gold ATX 3.0 PCIe 5.0 — **3.390.000 đ**\n` +
        `  - **Giải thích:** Công suất thực 850W chuẩn 80 Plus Gold và cáp ATX 3.0 cấp nguồn ổn định, dư dả cho RTX 4070 Ti SUPER.\n` +
        `* **Vỏ Case:** Vỏ case Lian Li O11 Dynamic EVO Black — **3.990.000 đ**\n` +
        `  - **Giải thích:** Không gian rộng rãi hỗ trợ VGA dài tới 422mm và radiator 360mm, luồng gió thoáng mát cho dàn máy cao cấp.\n` +
        `* **Tản nhiệt CPU:** Tản nhiệt nước AIO DeepCool LT720 360mm — **3.490.000 đ**\n` +
        `  - **Giải thích:** Két nước 360mm giúp giữ nhiệt độ Ryzen 7 7800X3D luôn mát mẻ và êm ái khi tải nặng liên tục.\n\n` +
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
        `  - **Giải thích:** 14 nhân 20 luồng cân tốt cả gaming lẫn render video/3D, có iGPU hỗ trợ QuickSync khi dựng phim.\n` +
        `* **Bo mạch chủ:** Bo mạch chủ ASUS ROG STRIX B760-A GAMING WIFI — **5.490.000 đ**\n` +
        `  - **Giải thích:** Socket LGA1700 hỗ trợ RAM DDR5 và dàn VRM chất lượng cao, khai thác ổn định hiệu năng i5-13600K.\n` +
        `* **Bộ nhớ RAM:** RAM Corsair Vengeance RGB 32GB (2x16GB) DDR5 6000MHz — **3.290.000 đ**\n` +
        `  - **Giải thích:** 32GB DDR5 bus 6000MHz đảm bảo đa nhiệm mượt mà khi mở game, trình duyệt và phần mềm đồ họa cùng lúc.\n` +
        `* **Card màn hình (GPU):** Card màn hình ASUS Dual GeForce RTX 4070 White OC Edition 12GB — **16.890.000 đ**\n` +
        `  - **Giải thích:** 12GB VRAM GDDR6X kết hợp DLSS 3 giúp chiến game 2K Max Setting mượt mà và xử lý tốt tác vụ AI/3D.\n` +
        `* **Ổ cứng SSD:** Ổ cứng SSD Kingston KC3000 1TB PCIe Gen 4.0 — **2.390.000 đ**\n` +
        `  - **Giải thích:** Tốc độ đọc ghi lên đến 7000MB/s, giảm tối đa thời gian load game và xuất file dung lượng lớn.\n` +
        `* **Nguồn PSU:** Nguồn máy tính Corsair RM750e 750W 80 Plus Gold ATX 3.0 — **2.890.000 đ**\n` +
        `  - **Giải thích:** Công suất 750W chuẩn Gold dư sức gánh i5-13600K + RTX 4070 và dễ dàng nâng cấp về sau.\n` +
        `* **Vỏ Case:** Vỏ case NZXT H5 Flow RGB Black — **2.590.000 đ**\n` +
        `  - **Giải thích:** Mặt trước lưới thoáng khí giúp tối ưu luồng gió làm mát cho cả VGA và tản nhiệt tháp đôi.\n` +
        `* **Tản nhiệt CPU:** Tản nhiệt khí DeepCool AK620 Digital Black — **1.690.000 đ**\n` +
        `  - **Giải thích:** Tản tháp đôi 6 ống đồng đủ sức giữ mát i5-13600K, đi kèm màn hình hiển thị nhiệt độ CPU trực quan.\n\n` +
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
        `  - **Giải thích:** Hiệu năng/giá thành rất tốt ở phân khúc tầm trung, 10 nhân 16 luồng đủ khỏe để kéo RTX 4060 không nghẽn cổ chai.\n` +
        `* **Bo mạch chủ:** Bo mạch chủ MSI PRO B760M-A WIFI DDR4 — **3.390.000 đ**\n` +
        `  - **Giải thích:** Socket LGA1700 tương thích chuẩn i5-13400F, có sẵn Wi-Fi và tản nhiệt VRM tốt để chạy ổn định lâu dài.\n` +
        `* **Bộ nhớ RAM:** Bộ nhớ RAM Kingston FURY Beast RGB 16GB (2x8GB) DDR4 3200MHz — **1.190.000 đ**\n` +
        `  - **Giải thích:** Chạy Dual Channel 16GB DDR4 3200MHz tối ưu chi phí mà vẫn đảm bảo khung hình ổn định khi chơi game.\n` +
        `* **Card màn hình (GPU):** Card màn hình ASUS Dual GeForce RTX 4060 V2 OC 8GB GDDR6 — **7.990.000 đ**\n` +
        `  - **Giải thích:** Hỗ trợ DLSS 3 và Frame Generation, ăn điện thấp (115W) nhưng chiến mượt Full HD/2K mọi game phổ biến.\n` +
        `* **Ổ cứng SSD:** Ổ cứng SSD Kingston NV2 1TB M.2 PCIe Gen 4.0 — **1.690.000 đ**\n` +
        `  - **Giải thích:** Dung lượng 1TB rộng rãi để cài hệ điều hành, ứng dụng và nhiều tựa game lớn cùng lúc.\n` +
        `* **Nguồn PSU:** Nguồn máy tính Corsair CV650 650W 80 Plus Bronze — **1.490.000 đ**\n` +
        `  - **Giải thích:** Công suất 650W vượt mức khuyến nghị 550W của RTX 4060, giúp hệ thống vận hành êm và an toàn.\n` +
        `* **Vỏ Case:** Vỏ case Montech AIR 100 ARGB Black — **1.190.000 đ**\n` +
        `  - **Giải thích:** Tặng kèm sẵn 4 quạt ARGB lưu thông khí tốt, chuẩn Micro-ATX khớp hoàn toàn với mainboard B760M-A.\n` +
        `* **Tản nhiệt CPU:** Tản nhiệt khí Thermalright Assassin X 120 Refined SE ARGB — **390.000 đ**\n` +
        `  - **Giải thích:** Mát hơn và êm hơn nhiều so với tản stock đi kèm CPU trong tầm giá cực kỳ tiết kiệm.\n\n` +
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
        `  - **Giải thích:** 10 nhân 16 luồng cân tốt cả game eSports lẫn đa nhiệm, mức tiêu thụ điện thấp (TDP 65W) không đòi hỏi main quá đắt.\n` +
        `* **Bo mạch chủ:** Bo mạch chủ ASUS PRIME H610M-K D4 — **1.790.000 đ**\n` +
        `  - **Giải thích:** Lựa chọn tiết kiệm nhất hỗ trợ socket LGA1700 và RAM DDR4, dồn tối đa ngân sách vào CPU và GPU.\n` +
        `* **Bộ nhớ RAM:** Bộ nhớ RAM Kingston FURY Beast Black 16GB (2x8GB) DDR4 3200MHz — **1.100.000 đ**\n` +
        `  - **Giải thích:** Dual Channel 16GB là mức RAM tiêu chuẩn giúp các tựa game hiện nay chạy mượt, tránh giật lag.\n` +
        `* **Card màn hình (GPU):** Card màn hình ASUS Dual GeForce RTX 4060 V2 OC 8GB GDDR6 — **7.990.000 đ**\n` +
        `  - **Giải thích:** Mang lại sức mạnh đồ họa vượt trội tầm trung kèm DLSS 3, đảm bảo 150–200+ FPS ở các game eSports.\n` +
        `* **Ổ cứng SSD:** Ổ cứng SSD Kingston NV2 500GB M.2 PCIe Gen 4.0 — **1.090.000 đ**\n` +
        `  - **Giải thích:** Chuẩn NVMe PCIe 4.0 đọc 3500MB/s đủ nhanh và tiết kiệm chi phí để cài Windows và các game chính.\n` +
        `* **Nguồn PSU:** Nguồn máy tính MSI MAG A550BN 550W 80 Plus Bronze — **1.090.000 đ**\n` +
        `  - **Giải thích:** Đáp ứng đúng mức nguồn khuyến nghị 550W của RTX 4060 với chứng nhận 80 Plus Bronze ổn định.\n` +
        `* **Vỏ Case:** Vỏ case Xigmatek NYX 3F Micro-ATX — **690.000 đ**\n` +
        `  - **Giải thích:** Gọn nhẹ, tương thích chuẩn mainboard Micro-ATX H610 và đi kèm sẵn 3 quạt làm mát.\n\n` +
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
        `* 🔹 **Bộ vi xử lý Intel Core i5-13400F** (10 nhân 16 luồng, Socket LGA1700) — **4.890.000 đ**\n` +
        `  - **Giải thích:** Lựa chọn P/P quốc dân cho gaming tầm trung và văn phòng nặng, ăn ít điện (TDP 65W) nên không cần tản nhiệt hay mainboard đắt tiền.\n` +
        `* 🔹 **Bộ vi xử lý Intel Core i5-13600K** (14 nhân 20 luồng, Turbo 5.1GHz) — **7.490.000 đ**\n` +
        `  - **Giải thích:** Mạnh vượt trội ở tác vụ đa nhân, render video, đồ họa 3D và có sẵn iGPU hỗ trợ QuickSync.\n` +
        `* 🔹 **Bộ vi xử lý AMD Ryzen 7 7800X3D** (8 nhân 16 luồng, 3D V-Cache đỉnh cao) — **10.490.000 đ**\n` +
        `  - **Giải thích:** Sở hữu bộ nhớ đệm 3D V-Cache cực lớn giúp tối đa hóa FPS trong các tựa game nặng, tiêu thụ điện hiệu quả trên nền tảng AM5.\n` +
        `* 🔹 **Bộ vi xử lý Intel Core i7-14700K** (20 nhân 28 luồng, Turbo 5.6GHz) — **10.890.000 đ**\n` +
        `  - **Giải thích:** 20 nhân 28 luồng lý tưởng cho đa nhiệm nặng, lập trình, biên tập video 4K và vừa stream vừa chơi game.\n\n` +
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

  // 9b. Phân loại GPU chuyên dụng cho Train AI / Deep Learning / Machine Learning / LLM
  const isAiWorkload =
    lower.includes('train') ||
    lower.includes('deep learning') ||
    lower.includes('machine learning') ||
    lower.includes('stable diffusion') ||
    lower.includes('llm') ||
    lower.includes('cuda') ||
    /\b(ai|ml|dl|fine-?tune|pytorch|tensorflow)\b/i.test(lower);

  if ((lower.includes('vga') || lower.includes('card') || lower.includes('gpu') || lower.includes('đồ họa')) && isAiWorkload) {
    const ids = [
      'e0000001-0000-0000-0000-000000000014', // MSI RTX 4070 Ti SUPER 16G
      'e0000001-0000-0000-0000-000000000105', // GIGABYTE AORUS RTX 4080 SUPER MASTER 16G
      'e0000001-0000-0000-0000-000000000016', // ASUS ROG Strix RTX 4090 OC 24GB
      'e0000001-0000-0000-0000-000000000104', // MSI RTX 4090 SUPRIM X 24G
    ];
    return {
      reply: `Chào bạn! Để **train AI / Deep Learning thoải mái** (PyTorch, TensorFlow, Stable Diffusion, fine-tune LLM cục bộ), yếu tố quan trọng nhất là **dung lượng VRAM (từ 16GB trở lên)** để tránh tràn bộ nhớ (OOM) cùng **hệ sinh thái NVIDIA CUDA & nhân Tensor**. Dưới đây là các GPU phù hợp nhất đang sẵn kho **SmartPC**:\n\n` +
        `* 🚀 **Card màn hình MSI GeForce RTX 4070 Ti SUPER 16G GAMING X SLIM** — **24.490.000 đ**\n` +
        `  - **Giải thích:** Lựa chọn P/P tốt nhất để bắt đầu train AI nghiêm túc nhờ **16GB VRAM GDDR6X** và nhân Tensor thế hệ 4, thoải mái chạy mô hình 7B–13B quantized hoặc train/fine-tune ảnh độ phân giải cao. Yêu cầu nguồn từ 750W.\n` +
        `* 🔥 **Card màn hình GIGABYTE AORUS GeForce RTX 4080 SUPER MASTER 16G** — **32.990.000 đ**\n` +
        `  - **Giải thích:** Cùng mức **16GB VRAM GDDR6X** nhưng sở hữu số nhân CUDA và băng thông cao hơn RTX 4070 Ti SUPER, giúp rút ngắn thời gian mỗi epoch và hỗ trợ tản nhiệt 3 quạt Windforce rất mát khi chạy tải nặng 24/7. Yêu cầu nguồn từ 850W.\n` +
        `* 🏆 **Card màn hình ASUS ROG Strix GeForce RTX 4090 OC Edition 24GB** — **52.990.000 đ**\n` +
        `  - **Giải thích:** Sở hữu **24GB VRAM GDDR6X** và 16.384 nhân CUDA — tiêu chuẩn vàng cho train/fine-tune AI cá nhân thoải mái với batch size lớn, tản nhiệt buồng hơi Vapor Chamber giữ xung ổn định khi train dài giờ. Yêu cầu nguồn từ 850W–1000W và case dài trên 358mm.\n` +
        `* 🏆 **Card màn hình MSI GeForce RTX 4090 SUPRIM X 24G** — **56.990.000 đ**\n` +
        `  - **Giải thích:** Phiên bản flagship **24GB VRAM** với tản nhiệt kim loại Tri Frozr 3S cực kỳ bền bỉ và êm ái, phù hợp cho workstation train AI liên tục cường độ cao.\n\n` +
        `\`\`\`json\n{\n  "recommended_product_ids": [\n    "${ids.join('",\n    "')}"\n  ]\n}\n\`\`\``,
      suggestions: [
        'Nguồn Corsair RM850e có đủ cho RTX 4090 không?',
        'Build trọn bộ PC train AI với RTX 4070 Ti SUPER 16GB',
        'Vỏ case nào lắp vừa RTX 4090 dài 358mm?',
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
      'e0000001-0000-0000-0000-000000000105', // GIGABYTE AORUS RTX 4080 SUPER MASTER 16G
      'e0000001-0000-0000-0000-000000000016', // ASUS ROG Strix RTX 4090 OC 24GB
      'e0000001-0000-0000-0000-000000000104', // MSI RTX 4090 SUPRIM X 24G
    ];
    return {
      reply: `Kho hàng **SmartPC** đang có sẵn các dòng Card màn hình chính hãng mới 100%, phân chia rõ theo từng nhu cầu sử dụng:\n\n` +
        `* 🟢 **Card màn hình ASUS Dual GeForce RTX 4060 V2 OC 8GB GDDR6** — Giá: **7.990.000 đ**\n` +
        `  - **Giải thích:** Phù hợp cho gaming Full HD/eSports và dựng video cơ bản nhờ DLSS 3, tiêu thụ điện rất thấp (TDP 115W, chỉ cần nguồn 550W).\n` +
        `* 🟢 **Card màn hình ASUS Dual GeForce RTX 4070 White OC Edition 12GB GDDR6X** — Giá: **16.890.000 đ**\n` +
        `  - **Giải thích:** Nâng lên **12GB VRAM** cho gaming 2K Max Setting mượt mà, thiết kế 2 quạt nhỏ gọn tông trắng dễ phối dàn máy.\n` +
        `* 🟢 **Card màn hình MSI GeForce RTX 4070 Ti SUPER 16G GAMING X SLIM** — Giá: **24.490.000 đ**\n` +
        `  - **Giải thích:** **16GB VRAM GDDR6X** rất lý tưởng cho cả game 2K/4K, render 3D nặng lẫn chạy AI/Stable Diffusion.\n` +
        `* 🟢 **Card màn hình GIGABYTE AORUS GeForce RTX 4080 SUPER MASTER 16G** — Giá: **32.990.000 đ**\n` +
        `  - **Giải thích:** Hiệu năng 4K vượt trội với tản nhiệt AORUS Windforce lớn, đảm bảo xung nhịp ổn định khi tải nặng kéo dài.\n` +
        `* 🟢 **Card màn hình ASUS ROG Strix GeForce RTX 4090 OC Edition 24GB** — Giá: **52.990.000 đ**\n` +
        `  - **Giải thích:** **24GB VRAM GDDR6X** và hiệu năng đầu bảng cho AI training, 3D workstation và gaming 4K cao cấp nhất.\n` +
        `* 🟢 **Card màn hình MSI GeForce RTX 4090 SUPRIM X 24G** — Giá: **56.990.000 đ**\n` +
        `  - **Giải thích:** Phiên bản flagship **24GB VRAM** cao cấp của MSI với tản Tri Frozr 3S vận hành êm và mát cho tác vụ nặng liên tục.\n\n` +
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
      'e0000001-0000-0000-0000-000000000101', // Kingston Fury Beast Black 16GB DDR5
      'e0000001-0000-0000-0000-000000000102', // Corsair Vengeance Black 16GB DDR5
      'e0000001-0000-0000-0000-000000000103', // ADATA XPG Lancer Blade RGB 16GB DDR5
      'e0000001-0000-0000-0000-000000000011', // Corsair Vengeance RGB 32GB DDR5
    ];
    return {
      reply: `Các dòng **RAM chính hãng có sẵn kho tại SmartPC**:\n\n` +
        `* 🔸 **Bộ nhớ RAM Kingston FURY Beast Black 16GB (2x8GB) DDR4 3200MHz** — **1.100.000 đ**\n` +
        `  - **Giải thích:** Kit Dual Channel 2x8GB chuẩn DDR4 tối ưu cho mainboard H610/B760 D4, giá hợp lý cho PC gaming/văn phòng phổ thông.\n` +
        `* 🔸 **Bộ nhớ RAM Kingston FURY Beast RGB 16GB (2x8GB) DDR4 3200MHz** — **1.190.000 đ**\n` +
        `  - **Giải thích:** Hiệu năng tương đương bản Black nhưng thêm dải LED RGB đồng bộ đẹp mắt cho dàn máy kính cường lực.\n` +
        `* 🔸 **Bộ nhớ RAM Kingston FURY Beast Black 16GB (2x8GB) DDR5 5600MHz** — **1.490.000 đ**\n` +
        `  - **Giải thích:** Chuẩn DDR5 Dual Channel băng thông cao, tương thích tốt với các mainboard DDR5 LGA1700 và AM5.\n` +
        `* 🔸 **RAM Corsair Vengeance Black 16GB (1x16GB) DDR5 5200MHz** — **1.390.000 đ**\n` +
        `  - **Giải thích:** Thanh đơn 16GB giúp dễ dàng cắm thêm 1 thanh nữa lên 32GB về sau mà không tốn khe cắm.\n` +
        `* 🔸 **RAM ADATA XPG Lancer Blade RGB 16GB (2x8GB) DDR5 6000MHz Black** — **1.690.000 đ**\n` +
        `  - **Giải thích:** Bus cao 6000MHz cho độ trễ thấp, tản nhiệt thấp gọn gàng không cấn tản khí tháp đôi.\n` +
        `* 🔸 **RAM Corsair Vengeance RGB 32GB (2x16GB) DDR5 6000MHz Black** — **3.290.000 đ**\n` +
        `  - **Giải thích:** Dung lượng 32GB bus 6000MHz tối ưu cho dàn máy cao cấp làm đồ họa, AI và đa nhiệm nặng.\n\n` +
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

  // 12. Phân loại theo Ổ cứng SSD (M.2 NVMe & SATA 2.5")
  if (lower.includes('ssd') || lower.includes('ổ cứng') || lower.includes('sata') || lower.includes('dung lượng')) {
    const ids = [
      'e0000001-0000-0000-0000-000000000025', // Kingston NV2 500GB M.2
      'e0000001-0000-0000-0000-000000000041', // Samsung 990 PRO 1TB M.2
      'e0000001-0000-0000-0000-000000000088', // Kingston A400 480GB SATA 2.5"
      'e0000001-0000-0000-0000-000000000094', // Crucial MX500 1TB SATA 2.5"
      'e0000001-0000-0000-0000-000000000095', // Samsung 870 EVO 1TB SATA 2.5"
    ];
    return {
      reply: `SmartPC đang có sẵn đầy đủ cả **SSD M.2 NVMe** siêu tốc và **SSD SATA 2.5"** tối ưu chi phí cho máy tính cá nhân:\n\n` +
        `* 💾 **Ổ cứng SSD Kingston NV2 500GB M.2 PCIe Gen 4.0** — **1.090.000 đ**\n` +
        `  - **Giải thích:** Tốc độ đọc 3500MB/s, lựa chọn tiết kiệm nhất cho nhu cầu cài Windows, phần mềm văn phòng và vài game phổ biến.\n` +
        `* 💾 **Ổ cứng SSD Samsung 990 PRO 1TB PCIe Gen 4.0** — **2.890.000 đ**\n` +
        `  - **Giải thích:** Tốc độ đầu bảng 7450MB/s cùng độ bền TBW cao, phù hợp cho workstation đồ họa, AI và xử lý dữ liệu cường độ cao.\n` +
        `* 💿 **Ổ cứng SSD Kingston A400 480GB 2.5" SATA III** — **890.000 đ**\n` +
        `  - **Giải thích:** Chuẩn SATA III 6Gb/s dễ lắp đặt trên mọi bo mạch chủ, tối ưu chi phí nâng cấp cho PC văn phòng.\n` +
        `* 💿 **Ổ cứng SSD Crucial MX500 1TB 2.5" SATA III** — **2.190.000 đ**\n` +
        `  - **Giải thích:** Tích hợp DRAM Cache giúp giữ tốc độ ổn định và độ bền cao cho lưu trữ game và dữ liệu cá nhân.\n` +
        `* 💿 **Ổ cứng SSD Samsung 870 EVO 1TB 2.5" SATA III** — **2.590.000 đ**\n` +
        `  - **Giải thích:** Đầu bảng phân khúc SATA 2.5" với độ bền 600 TBW, giải pháp mở rộng dung lượng êm ái thay cho HDD.\n\n` +
        `Khuyên dùng **SSD M.2 NVMe** làm ổ chính và **SSD SATA 2.5"** để mở rộng dung lượng êm ái thay cho HDD.\n\n` +
        `\`\`\`json\n{\n  "recommended_product_ids": [\n    "${ids.join('",\n    "')}"\n  ]\n}\n\`\`\``,
      suggestions: [
        'Nên chọn SSD M.2 NVMe hay SSD SATA 2.5"?',
        'Mainboard H610 có lắp được thêm SSD SATA 2.5" không?',
        'Xem các mẫu SSD SATA 1TB giá tốt',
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
        `* ⚡ **Nguồn máy tính MSI MAG A550BN 550W 80 Plus Bronze** — **1.090.000 đ**\n` +
        `  - **Giải thích:** Công suất 550W chuẩn 80 Plus Bronze, lựa chọn kinh tế và an toàn cho cấu hình tầm trung dùng i5-13400F + RTX 4060.\n` +
        `* ⚡ **Nguồn máy tính Corsair CV650 650W 80 Plus Bronze** — **1.490.000 đ**\n` +
        `  - **Giải thích:** Dư dả công suất 650W cho cấu hình gaming tầm trung có RTX 4060 / RTX 4070 và nhiều quạt/ổ cứng đi kèm.\n` +
        `* ⚡ **Nguồn máy tính Corsair RM750e 750W 80 Plus Gold ATX 3.0 Full Modular** — **2.890.000 đ**\n` +
        `  - **Giải thích:** Chuẩn 80 Plus Gold hiệu suất cao, Full Modular đi dây gọn và có sẵn đầu PCIe 5.0 12VHPWR cho RTX 4070 / 4070 Ti SUPER.\n` +
        `* ⚡ **Nguồn máy tính Corsair RM850e 850W 80 Plus Gold ATX 3.0 Full Modular** — **3.390.000 đ**\n` +
        `  - **Giải thích:** Công suất lớn 850W ATX 3.0 đảm bảo cấp điện ổn định cho GPU đầu bảng như RTX 4080 SUPER và RTX 4090.\n\n` +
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
        `* 📦 **Vỏ case Xigmatek NYX 3F Micro-ATX** — **690.000 đ**\n` +
        `  - **Giải thích:** Giá siêu tiết kiệm nhưng vẫn tặng sẵn 3 fan RGB, hợp với dàn máy Micro-ATX nhỏ gọn.\n` +
        `* 📦 **Vỏ case Montech AIR 100 ARGB Black** — **1.190.000 đ**\n` +
        `  - **Giải thích:** Mặt lưới thoáng khí kèm 4 quạt ARGB và hỗ trợ VGA dài 330mm, tối ưu hiệu năng làm mát ở phân khúc 1 triệu.\n` +
        `* 📦 **Vỏ case NZXT H5 Flow RGB Black** — **2.590.000 đ**\n` +
        `  - **Giải thích:** Hỗ trợ mainboard ATX, VGA dài tới 365mm và thiết kế luồng gió đáy thổi trực tiếp lên card đồ họa.\n` +
        `* 📦 **Vỏ case Lian Li O11 Dynamic EVO Black** — **3.990.000 đ**\n` +
        `  - **Giải thích:** Thiết kế 2 mặt kính rộng rãi, lắp vừa VGA dài tới 422mm (như RTX 4090) và nhiều radiator 360mm.\n` +
        `* ❄️ **Tản nhiệt khí Thermalright Assassin X 120 Refined SE ARGB** — **390.000 đ**\n` +
        `  - **Giải thích:** Tháp đơn 4 ống đồng nhỏ gọn cao 148mm, làm mát tốt các CPU phổ thông như i3/i5 với chi phí cực thấp.\n` +
        `* ❄️ **Tản nhiệt khí DeepCool AK620 Digital Black** — **1.690.000 đ**\n` +
        `  - **Giải thích:** Tháp đôi 6 ống đồng kèm màn hình hiển thị nhiệt độ, đủ sức kiểm soát nhiệt lượng của i5-13600K hoặc Ryzen 7.\n` +
        `* ❄️ **Tản nhiệt nước AIO DeepCool LT720 360mm** — **3.490.000 đ**\n` +
        `  - **Giải thích:** Radiator 360mm hiệu năng giải nhiệt hàng đầu, thích hợp cho CPU cao cấp i7/i9 chạy render hoặc tải nặng liên tục.\n\n` +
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

  // 15. Truy vấn linh động theo danh mục & từ khóa thực tế trong kho (Màn hình, Bàn phím, Chuột, Mainboard, v.v.)
  const dynamicMatches = findDynamicFallbackProducts(lower);
  if (dynamicMatches.length > 0) {
    const ids = dynamicMatches.map((p) => p.product_id);
    const listLines = dynamicMatches
      .map((p) => {
        const specsText = Object.entries(p.specs || {})
          .slice(0, 4)
          .map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(', ') : v}`)
          .join(', ');
        const reason = p.description?.trim()
          ? p.description.trim()
          : `Sản phẩm chính hãng ${p.brand} thuộc nhóm ${p.category.category_name}${specsText ? ` (${specsText})` : ''}.`;
        return `* 🔹 **${p.name}** (${p.brand}) — **${p.price.toLocaleString('vi-VN')} đ**\n  - **Giải thích:** ${reason}${specsText && p.description ? ` Thông số nổi bật: ${specsText}.` : ''}`;
      })
      .join('\n');

    return {
      reply: `Chào bạn! Dưới đây là các sản phẩm phù hợp nhất với nhu cầu **"${userMessage.trim()}"** đang có sẵn hàng tại **SmartPC** kèm lý do lựa chọn cho từng mẫu:\n\n${listLines}\n\n` +
        `Tất cả sản phẩm đều là hàng chính hãng 100%, sẵn sàng giao ngay hoặc thêm vào PC Builder. Bạn cần tư vấn chi tiết hơn về mẫu nào hoặc theo tầm giá cụ thể không?\n\n` +
        `\`\`\`json\n{\n  "recommended_product_ids": [\n    "${ids.join('",\n    "')}"\n  ]\n}\n\`\`\``,
      suggestions: generateDynamicSuggestions(userMessage),
      recommended_product_ids: ids,
      is_fallback: true,
    };
  }

  // 16. Trả lời mặc định hữu ích cho các câu hỏi tổng quát khác
  const defaultIds = [
    'e0000001-0000-0000-0000-000000000001', // i5-13600K
    'e0000001-0000-0000-0000-000000000013', // ASUS RTX 4060
    'e0000001-0000-0000-0000-000000000007', // MSI B760M-A
    'e0000001-0000-0000-0000-000000000101', // Kingston 16GB DDR5
    'e0000001-0000-0000-0000-000000000019', // Corsair RM750e
    'e0000001-0000-0000-0000-000000000024', // Kingston NV2 1TB
  ];
  return {
    reply: `Chào bạn! Mình là **Chuyên gia AI SmartPC** — trợ lý tư vấn phần cứng máy tính.\n\n` +
      `Dưới đây là một số linh kiện chủ lực tương thích tốt đang có sẵn trong kho SmartPC để bạn tham khảo:\n` +
      `* 🖥️ **Bộ vi xử lý Intel Core i5-13600K** — **7.490.000 đ**\n` +
      `  - **Giải thích:** 14 nhân 20 luồng cân bằng cực tốt giữa chơi game FPS cao và làm đồ họa/render đa nhiệm.\n` +
      `* 🎮 **Card màn hình ASUS Dual GeForce RTX 4060 V2 OC 8GB GDDR6** — **7.990.000 đ**\n` +
      `  - **Giải thích:** Dòng GPU quốc dân hỗ trợ DLSS 3, hiệu năng mượt ở Full HD và tiêu thụ điện thấp (115W).\n` +
      `* ⚡ **Bo mạch chủ MSI PRO B760M-A WIFI DDR4** — **3.390.000 đ**\n` +
      `  - **Giải thích:** Hỗ trợ socket LGA1700 kèm Wi-Fi 6E tích hợp, tương thích ổn định với các CPU Intel Gen 12–14.\n` +
      `* 🔸 **Bộ nhớ RAM Kingston FURY Beast Black 16GB (2x8GB) DDR5 5600MHz** — **1.490.000 đ**\n` +
      `  - **Giải thích:** Chuẩn DDR5 Dual Channel tốc độ 5600MHz cho băng thông cao trên các bo mạch chủ đời mới hỗ trợ DDR5.\n` +
      `* 🔌 **Nguồn máy tính Corsair RM750e 750W 80 Plus Gold ATX 3.0 Full Modular** — **2.890.000 đ**\n` +
      `  - **Giải thích:** Nguồn chuẩn Gold 750W dây rời toàn phần, dư công suất để nâng cấp lên tới RTX 4070 / 4070 Ti SUPER.\n` +
      `* 💾 **Ổ cứng SSD Kingston NV2 1TB M.2 2280 NVMe PCIe Gen 4.0 x4** — **1.690.000 đ**\n` +
      `  - **Giải thích:** Dung lượng 1TB chuẩn PCIe 4.0 tốc độ cao, giá hợp lý để lưu hệ điều hành và game.\n\n` +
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

function findDynamicFallbackProducts(lowerQuery: string): AdminProductDTO[] {
  const active = MOCK_PRODUCTS.filter((p) => p.is_active && p.stock_quantity > 0);
  const categoryMatchers: Array<{ code: string; regex: RegExp }> = [
    { code: 'MONITOR', regex: /\b(màn|màn hình|man hinh|monitor|display)\b/i },
    { code: 'KEYBOARD', regex: /\b(phím|bàn phím|ban phim|keyboard)\b/i },
    { code: 'MOUSE', regex: /\b(chuột|chuot|mouse)\b/i },
    { code: 'MOTHERBOARD', regex: /\b(main|mainboard|bo mạch|motherboard|h610|b760|b650|z790|x670)\b/i },
    { code: 'CPU', regex: /\b(cpu|chip|vi xử lý|ryzen|intel|core\s*i[3579])\b/i },
    { code: 'GPU', regex: /\b(vga|gpu|card|rtx|rx|gtx|radeon|geforce)\b/i },
    { code: 'RAM', regex: /\b(ram|ddr4|ddr5)\b/i },
    { code: 'SSD_M2', regex: /\b(ssd|ổ cứng|nvme|m\.?2)\b/i },
    { code: 'PSU', regex: /\b(nguồn|psu|watt)\b/i },
    { code: 'CASE', regex: /\b(case|vỏ|thùng máy)\b/i },
    { code: 'CPU_COOLER', regex: /\b(tản|tản nhiệt|aio|cooler)\b/i },
  ];

  const matchedCodes = categoryMatchers.filter((m) => m.regex.test(lowerQuery)).map((m) => m.code);
  let pool = matchedCodes.length > 0
    ? active.filter((p) => matchedCodes.includes(p.category.category_code))
    : active;

  const words = lowerQuery
    .split(/\s+/)
    .map((w) => w.replace(/[^\p{L}\p{N}]/gu, ''))
    .filter((w) => w.length >= 2 && !['cho', 'với', 'của', 'các', 'tìm', 'mua', 'cần', 'máy', 'tính', 'nào', 'tốt', 'nhất'].includes(w));

  const scored = pool.map((p) => {
    let score = matchedCodes.includes(p.category.category_code) ? 20 : 0;
    const text = `${p.name} ${p.brand} ${p.description || ''} ${p.category.category_name}`.toLowerCase();
    for (const w of words) {
      if (p.name.toLowerCase().includes(w)) score += 15;
      else if (text.includes(w)) score += 5;
    }
    if (lowerQuery.includes('gaming') && /gaming|hz|ips|rgb|pro|superlight|viper|ultragear|rog|tuf/i.test(text)) {
      score += 10;
    }
    return { p, score };
  });

  const hits = scored.filter((s) => s.score > 0).sort((a, b) => b.score - a.score || (b.p.benchmark_score || 0) - (a.p.benchmark_score || 0));
  if (hits.length > 0) {
    return hits.slice(0, 6).map((h) => h.p);
  }
  return [];
}
