import React, { useEffect } from 'react';

interface ModalProps {
  onClose: () => void;
  align?: 'center' | 'left';
  children: React.ReactNode;
}

export function Modal({ onClose, align = 'center', children }: ModalProps) {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return (
    <div
      id="mdl"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className={`mdl-box ${align === 'left' ? 'ml' : 'mc'}`}>
        <button
          type="button"
          className="mdl-close"
          aria-label="Закрыть"
          title="Закрыть"
          onClick={onClose}
        >
          <i className="ico ico-x" />
        </button>
        {children}
      </div>
    </div>
  );
}
