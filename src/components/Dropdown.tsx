import { useEffect, useRef, useState } from 'react';

export interface DropdownOption {
  value: string;
  label: string;
  isBase?: boolean;
}

interface DropdownProps {
  label: string;
  value: string;
  options: DropdownOption[];
  onChange: (value: string) => void;
  filterStyle?: boolean;
  optionAction?: string;
  className?: string;
}

export function Dropdown({
  label,
  value,
  options,
  onChange,
  filterStyle = false,
  optionAction,
  className,
}: DropdownProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDocClick = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('click', onDocClick);
    return () => document.removeEventListener('click', onDocClick);
  }, [open]);

  return (
    <div
      ref={rootRef}
      className={`kd${filterStyle ? ' cf' : ''}${className ? ' ' + className : ''}${open ? ' open' : ''}`}
    >
      <button
        type="button"
        className="kb"
        data-a="kopen"
        onClick={() => setOpen((o) => !o)}
      >
        <span>{label}</span>
        <i className="ico ico-chevron-down" />
      </button>
      <div className="kl">
        {options.map((opt) => (
          <div
            key={opt.value}
            className={`ko${opt.isBase ? ' base' : ''}${opt.value === value ? ' cur' : ''}`}
            data-a={optionAction}
            data-v={opt.value}
            onClick={() => {
              onChange(opt.value);
              setOpen(false);
            }}
          >
            {opt.label}
          </div>
        ))}
      </div>
    </div>
  );
}
