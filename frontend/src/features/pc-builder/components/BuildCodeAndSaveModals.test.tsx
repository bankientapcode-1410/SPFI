import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { ImportBuildCodeModal } from './ImportBuildCodeModal';
import { SaveBuildModal } from './SaveBuildModal';

describe('TC-UI-09: hộp thoại lưu cấu hình và nhập mã', () => {
  it('dán mã hỏng: báo lỗi ngay, bấm mở không nhập cấu hình', () => {
    const onImport = vi.fn();
    render(<ImportBuildCodeModal onImport={onImport} onClose={vi.fn()} />);
    const code = screen.getByRole('textbox');

    fireEvent.paste(code);
    fireEvent.change(code, { target: { value: 'khong-phai-ma' } });
    expect(screen.getByRole('alert')).toHaveTextContent('Đây không phải mã cấu hình SmartPC');

    fireEvent.submit(code.closest('form')!);
    expect(onImport).not.toHaveBeenCalled();
    expect(code).toHaveFocus();
  });

  it('tên cấu hình trống: báo khi rời ô, không lưu', () => {
    const onSave = vi.fn();
    render(
      <SaveBuildModal
        builds={[]}
        isReady
        loadError={null}
        activeSlotNo={null}
        reservedSlotNo={null}
        onRetryLoad={vi.fn()}
        onSave={onSave}
        onClose={vi.fn()}
      />
    );
    const name = screen.getByRole('textbox');
    fireEvent.change(name, { target: { value: '   ' } });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    fireEvent.blur(name);
    expect(screen.getByRole('alert')).toHaveTextContent('Vui lòng nhập tên cấu hình');

    fireEvent.submit(name.closest('form')!);
    expect(onSave).not.toHaveBeenCalled();
  });
});
