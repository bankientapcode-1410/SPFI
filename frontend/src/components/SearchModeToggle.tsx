import type { SearchMode } from '@/stores/useSearchModeStore';

const MODES: { value: SearchMode; label: string; title: string }[] = [
  { value: 'ai', label: 'AI', title: 'Tìm kiếm với AI' },
  { value: 'keyword', label: 'Thường', title: 'Tìm kiếm thường' },
];

interface SearchModeToggleProps {
  mode: SearchMode;
  onChange: (mode: SearchMode) => void;
  className?: string;
}

export function SearchModeToggle({ mode, onChange, className = 'inline-flex' }: SearchModeToggleProps) {
  return (
    <div
      role="group"
      aria-label="Chế độ tìm kiếm"
      className={`${className} items-center flex-shrink-0 rounded-full bg-ink-raised border border-slate-900/[0.08] p-0.5`}
    >
      {MODES.map(({ value, label, title }) => (
        <button
          key={value}
          type="button"
          title={title}
          aria-pressed={mode === value}
          onClick={() => onChange(value)}
          className={`px-2.5 py-1 rounded-full text-xs font-medium transition-colors duration-150 ease-smooth ${
            mode === value ? 'bg-smart-blue text-white' : 'text-ink-secondary hover:text-ink-primary'
          }`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}
