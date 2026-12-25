import React, { useRef } from 'react';

export const OTP_LENGTH = 6;
export const EMPTY_OTP: string[] = Array(OTP_LENGTH).fill('');

interface OtpCodeInputProps {
  digits: string[];
  onChange: (digits: string[]) => void;
  invalid?: boolean;
  /** Khóa khi đang gửi; không dùng `disabled` để vẫn đưa được focus về ô đầu khi sai mã. */
  readOnly?: boolean;
  describedBy?: string;
  firstInputRef?: React.MutableRefObject<HTMLInputElement | null>;
}

export const OtpCodeInput: React.FC<OtpCodeInputProps> = ({
  digits,
  onChange,
  invalid = false,
  readOnly = false,
  describedBy,
  firstInputRef,
}) => {
  const inputs = useRef<(HTMLInputElement | null)[]>([]);

  const focusBox = (index: number) =>
    inputs.current[Math.min(Math.max(index, 0), OTP_LENGTH - 1)]?.focus();

  const fillFrom = (index: number, incoming: string) => {
    const start = incoming.length >= OTP_LENGTH ? 0 : index;
    const next = [...digits];
    const accepted = incoming.slice(0, OTP_LENGTH - start);
    [...accepted].forEach((digit, offset) => {
      next[start + offset] = digit;
    });
    onChange(next);
    focusBox(start + accepted.length);
  };

  const handleChange = (index: number, raw: string) => {
    if (readOnly) return;
    const incoming = raw.replace(/\D/g, '');
    if (!incoming) {
      // Ký tự không phải số bị bỏ qua; chỉ xóa ô khi người dùng thực sự xóa nội dung.
      if (raw === '') onChange(digits.map((d, i) => (i === index ? '' : d)));
      return;
    }
    // Gõ thêm vào ô đã có số: giữ số vừa gõ.
    const isRetype = incoming.length === 2 && digits[index] !== '';
    fillFrom(index, isRetype ? incoming.replace(digits[index], '') : incoming);
  };

  const handleKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !digits[index] && index > 0 && !readOnly) {
      e.preventDefault();
      onChange(digits.map((d, i) => (i === index - 1 ? '' : d)));
      focusBox(index - 1);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      focusBox(index - 1);
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      focusBox(index + 1);
    }
  };

  const handlePaste = (index: number, e: React.ClipboardEvent<HTMLInputElement>) => {
    e.preventDefault();
    if (readOnly) return;
    const text = e.clipboardData.getData('text');
    const incoming = text.match(/\d{6}/)?.[0] ?? text.replace(/\D/g, '');
    if (incoming) fillFrom(index, incoming);
  };

  return (
    <div role="group" aria-label="Mã OTP gồm 6 chữ số" className="grid grid-cols-6 gap-2 sm:gap-3">
      {digits.map((digit, index) => (
        <input
          key={index}
          ref={(el) => {
            inputs.current[index] = el;
            if (index === 0 && firstInputRef) firstInputRef.current = el;
          }}
          type="text"
          inputMode="numeric"
          autoComplete={index === 0 ? 'one-time-code' : 'off'}
          aria-label={`Chữ số thứ ${index + 1}`}
          aria-invalid={invalid}
          aria-describedby={describedBy}
          readOnly={readOnly}
          value={digit}
          onChange={(e) => handleChange(index, e.target.value)}
          onKeyDown={(e) => handleKeyDown(index, e)}
          onPaste={(e) => handlePaste(index, e)}
          onFocus={(e) => e.target.select()}
          className="w-full h-12 text-center text-lg font-mono font-bold text-ink-primary border border-slate-200 rounded-xl focus:border-smart-blue focus:ring-2 focus:ring-smart-blue/15 focus:outline-none read-only:opacity-60 aria-[invalid=true]:border-smart-red aria-[invalid=true]:bg-red-50/40"
        />
      ))}
    </div>
  );
};
