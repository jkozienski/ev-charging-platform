import { usePreferences } from '../../app/Preferences';
import { ChevronDown, Search, SlidersHorizontal } from 'lucide-react';
import type { ComponentProps, ReactNode } from 'react';

type SelectProps = Omit<ComponentProps<'select'>, 'onChange'> & {
  label: string;
  onChange: (value: string) => void;
};

export function Select({ label, onChange, children, className = '', ...props }: SelectProps) {
  return (
    <span className={`select-control ${className}`.trim()}>
      <select
        {...props}
        aria-label={label}
        onChange={(event) => onChange(event.currentTarget.value)}
      >
        {children}
      </select>
      <ChevronDown size={14} aria-hidden="true" />
    </span>
  );
}

export function SearchInput({
  label,
  placeholder,
  value,
  onChange,
}: {
  label: string;
  placeholder: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="search-control">
      <Search size={16} aria-hidden="true" />
      <input
        type="search"
        aria-label={label}
        placeholder={placeholder}
        value={value}
        onChange={(event) => onChange(event.currentTarget.value)}
      />
    </label>
  );
}

export function SegmentedControl<T extends string | number>({
  label,
  options,
  value,
  onChange,
  className = '',
}: {
  label: string;
  options: readonly { value: T; label: ReactNode }[];
  value: T;
  onChange: (value: T) => void;
  className?: string;
}) {
  return (
    <div role="group" aria-label={label} className={`segments ${className}`.trim()}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={option.value === value}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

export function ViewSettings({ children }: { children: ReactNode }) {
  const { t } = usePreferences();
  return (
    <details className="view-settings">
      <summary className="button">
        <SlidersHorizontal size={14} aria-hidden="true" /> {t('View settings')}
      </summary>
      <div className="view-settings__panel">{children}</div>
    </details>
  );
}
