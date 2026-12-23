import React from 'react';
import { ShieldCheck, Zap, Package } from 'lucide-react';
import type { ShippingMethod } from '../types/checkout.types';

export interface ShippingMethodSelectorProps {
  selected: ShippingMethod;
  onSelect: (method: ShippingMethod) => void;
}

export const ShippingMethodSelector: React.FC<ShippingMethodSelectorProps> = ({
  selected,
  onSelect,
}) => {
  return (
    <section className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-4 shadow-sm">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className="w-7 h-7 rounded-lg bg-smart-navy text-white text-xs font-black flex items-center justify-center">
            2
          </span>
          <h2 className="text-base sm:text-lg font-black text-smart-navy">
            Phương thức vận chuyển SmartPC
          </h2>
        </div>
        <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700">
          <ShieldCheck className="w-3.5 h-3.5" />
          <span>CÓ BẢO HIỂM 100%</span>
        </span>
      </div>

      <div className="space-y-3">
        <label
          className={`block rounded-2xl border p-4 cursor-pointer transition ${
            selected === 'SMARTSPEED_2H'
              ? 'border-smart-blue bg-blue-50/40 ring-1 ring-smart-blue/20'
              : 'border-slate-200 hover:border-slate-300'
          }`}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <input
                type="radio"
                name="shipping_method"
                checked={selected === 'SMARTSPEED_2H'}
                onChange={() => onSelect('SMARTSPEED_2H')}
                className="mt-1 text-smart-blue focus:ring-smart-blue"
              />
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-extrabold text-sm text-slate-900">
                    SmartSpeed 2H - Giao siêu tốc 2 giờ nội thành HN & TP.HCM
                  </span>
                  <span className="px-2 py-0.5 rounded-md bg-red-100 text-smart-red text-[10px] font-black uppercase">
                    HỎA TỐC
                  </span>
                </div>
                <p className="text-xs text-slate-600 mt-1">
                  Kỹ thuật viên bàn giao, hỗ trợ test stress-test tại chỗ và kích hoạt bảo hành trực tiếp.
                </p>
              </div>
            </div>
            <span className="text-xs font-black text-emerald-600 flex items-center gap-1 whitespace-nowrap">
              <Zap className="w-3.5 h-3.5" />
              MIỄN PHÍ
            </span>
          </div>
        </label>

        <label
          className={`block rounded-2xl border p-4 cursor-pointer transition ${
            selected === 'STANDARD_ESD'
              ? 'border-smart-blue bg-blue-50/40 ring-1 ring-smart-blue/20'
              : 'border-slate-200 hover:border-slate-300'
          }`}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <input
                type="radio"
                name="shipping_method"
                checked={selected === 'STANDARD_ESD'}
                onChange={() => onSelect('STANDARD_ESD')}
                className="mt-1 text-smart-blue focus:ring-smart-blue"
              />
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-extrabold text-sm text-slate-900">
                    Bọc Chống Sốc 8 Lớp Chuẩn ESD Toàn Quốc
                  </span>
                  <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[10px] font-bold uppercase">
                    TIÊU CHUẨN
                  </span>
                </div>
                <p className="text-xs text-slate-600 mt-1">
                  Chuyên dụng gửi máy trạm và linh kiện giá trị cao toàn quốc 1–2 ngày qua đối tác vận chuyển chuyên biệt.
                </p>
              </div>
            </div>
            <span className="text-xs font-black text-emerald-600 flex items-center gap-1 whitespace-nowrap">
              <Package className="w-3.5 h-3.5" />
              MIỄN PHÍ
            </span>
          </div>
        </label>
      </div>
    </section>
  );
};
