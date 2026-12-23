import React from 'react';

/** Ô chỉ đọc để khách tự chép mã khi trình duyệt chặn bộ nhớ tạm. */
export const BuildCodeField: React.FC<{ code: string }> = ({ code }) => (
  <textarea
    readOnly
    data-testid="build-code-field"
    aria-label="Mã cấu hình"
    rows={3}
    value={code}
    onFocus={(event) => event.target.select()}
    className="w-full rounded-lg border border-amber-300 bg-white px-3 py-2 font-mono text-[11px] font-normal text-slate-800 break-all"
  />
);
