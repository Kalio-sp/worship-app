import { useEffect, useRef, useState } from 'react';

export interface DropdownOption {
  value: string;
  label: string;
  isBase?: boolean;
}

interface DropdownProps {
  id?: string;
  label: string;
  value: string;
  options: DropdownOption[];
  onChange: (value: string) => void;
  filterStyle?: boolean;
  fullWidth?: boolean;
  disabled?: boolean;
  optionAction?: string;
  className?: string;
}

export function Dropdown({
  id,
  label,
  value,
  options,
  onChange,
  filterStyle = false,
  fullWidth = false,
  disabled = false,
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

  useEffect(() => {
    if (disabled && open) setOpen(false);
  }, [disabled, open]);

  return (
    <div
      ref={rootRef}
      className={`kd${filterStyle ? ' cf' : ''}${fullWidth ? ' full' : ''}${className ? ' ' + className : ''}${open ? ' open' : ''}`}
    >
      <button
        id={id}
        type="button"
        className="kb"
        data-a="kopen"
        disabled={disabled}
        onClick={() => {
          if (!disabled) setOpen((o) => !o);
        }}
      >
        <span>{label}</span>
        {!disabled && <i className="ico ico-chevron-down" />}
      </button>
      {!disabled && (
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
      )}
    </div>
  );
}
