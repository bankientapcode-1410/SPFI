import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { EMPTY_OTP, OtpCodeInput } from './OtpCodeInput';

function Harness({ initial = EMPTY_OTP }: { initial?: string[] }) {
  const [digits, setDigits] = useState(initial);
  return (
    <>
      <OtpCodeInput digits={digits} onChange={setDigits} />
      <output data-testid="code">{digits.map((d) => d || '_').join('')}</output>
    </>
  );
}

const box = (n: number) => screen.getByLabelText(`Chữ số thứ ${n}`);
const code = () => screen.getByTestId('code').textContent;
const type = (n: number, value: string) => fireEvent.change(box(n), { target: { value } });
const paste = (n: number, text: string) =>
  fireEvent.paste(box(n), { clipboardData: { getData: () => text } });

describe('TC-AUTH-24: OtpCodeInput', () => {
  it('nhảy sang ô kế khi gõ số và bỏ qua ký tự khác', () => {
    render(<Harness />);
    type(1, '4');
    expect(box(2)).toHaveFocus();
    type(2, 'a');
    expect(code()).toBe('4_____');
    expect(box(2)).toHaveFocus();
  });

  it('gõ đè lên ô đã có số thì lấy số mới', () => {
    render(<Harness initial={['4', '8', '', '', '', '']} />);
    type(1, '47');
    expect(code()).toBe('78____');
    type(2, '88');
    expect(code()).toBe('78____');
  });

  it('Backspace ở ô trống xóa và lùi về ô trước', () => {
    render(<Harness initial={['4', '8', '', '', '', '']} />);
    box(3).focus();
    fireEvent.keyDown(box(3), { key: 'Backspace' });
    expect(code()).toBe('4_____');
    expect(box(2)).toHaveFocus();
  });

  it('phím mũi tên di chuyển giữa các ô', () => {
    render(<Harness />);
    box(2).focus();
    fireEvent.keyDown(box(2), { key: 'ArrowRight' });
    expect(box(3)).toHaveFocus();
    fireEvent.keyDown(box(3), { key: 'ArrowLeft' });
    expect(box(2)).toHaveFocus();
  });

  it.each([
    ['482917', '482917'],
    ['482 917', '482917'],
    ['Mã của bạn là: 482917 (5 phút)', '482917'],
  ])('dán "%s" vào ô bất kỳ thì điền đủ 6 ô', (text, expected) => {
    render(<Harness />);
    paste(3, text);
    expect(code()).toBe(expected);
    expect(box(6)).toHaveFocus();
  });

  it('nhận mã tự điền của trình duyệt ở ô đầu', () => {
    render(<Harness />);
    type(1, '482917');
    expect(code()).toBe('482917');
  });
});
