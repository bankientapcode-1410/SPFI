import React, { useState } from 'react';
import { ChevronDown, ChevronUp, FlaskConical, Info } from 'lucide-react';

export const VNPaySandboxGuideCard: React.FC = () => {
  const [expanded, setExpanded] = useState(false);

  if (!import.meta.env.DEV) {
    return null;
  }

  return (
    <div
      data-testid="vnpay-sandbox-guide-card"
      className="bg-amber-50/80 border border-amber-200 rounded-xl p-3 text-xs space-y-2"
    >
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        className="w-full flex items-center justify-between gap-2 text-left font-bold text-amber-900"
      >
        <span className="flex items-center gap-1.5">
          <FlaskConical className="w-3.5 h-3.5 text-amber-600" />
          <span>Hướng dẫn test VNPAY Sandbox (Thẻ ATM NCB / Visa / QR)</span>
        </span>
        {expanded ? (
          <ChevronUp className="w-4 h-4 text-amber-700" />
        ) : (
          <ChevronDown className="w-4 h-4 text-amber-700" />
        )}
      </button>

      {expanded && (
        <div className="pt-1 border-t border-amber-200/80 space-y-2 text-[11px] text-amber-900 leading-relaxed">
          <div>
            <strong>1. Thẻ ATM Nội địa (Ngân hàng NCB — hoàn tất PAID):</strong>
            <div className="font-mono bg-white/80 rounded-lg p-2 mt-1 border border-amber-200">
              Số thẻ: 9704198526191432198 • Chủ thẻ: NGUYEN VAN A • Ngày phát hành: 07/15 • OTP: 123456
            </div>
            <div className="font-mono bg-white/80 rounded-lg p-2 mt-1 border border-amber-200">
              Thẻ không đủ số dư (test thất bại): 9704195798459170488 • NGUYEN VAN A • 07/15
            </div>
          </div>
          <div>
            <strong>2. Thẻ Quốc tế (Visa Sandbox):</strong>
            <div className="font-mono bg-white/80 rounded-lg p-2 mt-1 border border-amber-200">
              Số thẻ: 4456530000001096 • Tên: NGUYEN VAN A • Hết hạn: 12/28 • CVV: 123
            </div>
          </div>
          <div className="flex items-start gap-1.5 text-amber-800">
            <Info className="w-3.5 h-3.5 flex-shrink-0 mt-0.5" />
            <span>
              App ngân hàng thật trên điện thoại không quét được mã VNPAY-QR Sandbox. Bạn có thể mở màn hình VNPAY-QR để kiểm tra hiển thị QR rồi chuyển sang thẻ NCB/Visa ngay trên cổng để hoàn tất thanh toán.
            </span>
          </div>
        </div>
      )}
    </div>
  );
};
