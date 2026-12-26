import { useRef, useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { FieldError } from '@/components/FieldError';
import { useFieldErrors } from './useFieldErrors';

const FIELDS = ['full_name', 'gallery_urls'] as const;
const NAME_ERROR = 'Tên quá ngắn';
const GALLERY_ERROR = 'Thiếu ảnh';

function DemoForm({ onSubmit, serverErrors }: { onSubmit: () => void; serverErrors: unknown }) {
  const [values, setValues] = useState({ full_name: '', gallery_urls: '' });
  const [needsBanner, setNeedsBanner] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const { errorOf, fieldProps, revealAll, showServerErrors, clearServerError, reset } =
    useFieldErrors({
      full_name: values.full_name.length < 2 ? NAME_ERROR : undefined,
      gallery_urls: values.gallery_urls ? undefined : GALLERY_ERROR,
    });

  return (
    <form
      ref={formRef}
      aria-label="demo"
      onSubmit={(e) => {
        e.preventDefault();
        if (!revealAll(e.currentTarget, FIELDS)) onSubmit();
      }}
    >
      {FIELDS.map((field) => (
        <div key={field}>
          <input
            aria-label={field}
            value={values[field]}
            onChange={(e) => {
              setValues((prev) => ({ ...prev, [field]: e.target.value }));
              clearServerError(field);
            }}
            {...fieldProps(field)}
          />
          <FieldError field={field} message={errorOf(field)} />
        </div>
      ))}
      <button
        type="button"
        onClick={() =>
          setNeedsBanner(
            !showServerErrors({ response: { data: { errors: serverErrors } } }, formRef.current, FIELDS)
          )
        }
      >
        server
      </button>
      <button type="button" onClick={() => reset('full_name')}>
        reset name
      </button>
      {needsBanner && <p>banner</p>}
    </form>
  );
}

function setup(serverErrors: unknown = []) {
  const onSubmit = vi.fn();
  render(<DemoForm onSubmit={onSubmit} serverErrors={serverErrors} />);
  const name = screen.getByLabelText('full_name');
  const gallery = screen.getByLabelText('gallery_urls');
  const type = (el: HTMLElement, value: string) => fireEvent.change(el, { target: { value } });
  return { onSubmit, name, gallery, type };
}

describe('TC-UI-01: useFieldErrors', () => {
  it('chưa báo khi đang gõ, báo khi rời ô, tự hết khi sửa đúng', () => {
    const { name, type } = setup();
    type(name, 'A');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();

    fireEvent.blur(name);
    expect(screen.getByRole('alert')).toHaveTextContent(NAME_ERROR);
    expect(name).toHaveAttribute('aria-invalid', 'true');
    expect(name).toHaveAccessibleDescription(NAME_ERROR);

    type(name, 'An');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(name).toHaveAttribute('aria-invalid', 'false');
  });

  it('bấm nộp khi còn lỗi: hiện hết, focus ô sai đầu tiên, không gửi', () => {
    const { onSubmit, name, gallery, type } = setup();
    fireEvent.submit(screen.getByRole('form'));
    expect(screen.getAllByRole('alert')).toHaveLength(2);
    expect(name).toHaveFocus();
    expect(onSubmit).not.toHaveBeenCalled();

    type(name, 'An');
    fireEvent.submit(screen.getByRole('form'));
    expect(gallery).toHaveFocus();

    type(gallery, '/a.png');
    fireEvent.submit(screen.getByRole('form'));
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it('đưa lỗi server (tên trường kiểu Java) về đúng ô và xóa khi ô đó được sửa', () => {
    const { name, gallery, type } = setup([
      { field: 'fullName', message: 'Tên đã bị cấm' },
      { field: 'galleryUrls[0]', message: 'Ảnh hỏng' },
    ]);
    type(name, 'Admin');
    type(gallery, '/a.png');
    fireEvent.click(screen.getByText('server'));

    expect(name).toHaveAccessibleDescription('Tên đã bị cấm');
    expect(gallery).toHaveAccessibleDescription('Ảnh hỏng');
    expect(name).toHaveFocus();
    expect(screen.queryByText('banner')).not.toBeInTheDocument();

    type(name, 'An');
    expect(screen.queryByText('Tên đã bị cấm')).not.toBeInTheDocument();
    expect(screen.getByText('Ảnh hỏng')).toBeInTheDocument();
  });

  it.each([
    ['không kèm chi tiết', []],
    ['có trường lạ', [{ field: 'specs', message: 'Quá 50 thuộc tính' }]],
  ])('server báo lỗi %s thì form phải tự hiện khung lỗi chung', (_case, errors) => {
    setup(errors);
    fireEvent.click(screen.getByText('server'));
    expect(screen.getByText('banner')).toBeInTheDocument();
  });

  it('reset một ô không ảnh hưởng ô khác', () => {
    setup();
    fireEvent.submit(screen.getByRole('form'));
    fireEvent.click(screen.getByText('reset name'));
    expect(screen.getAllByRole('alert').map((el) => el.textContent)).toEqual([GALLERY_ERROR]);
  });
});
