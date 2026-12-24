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
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        background: 'rgba(0,0,0,.5)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
        zIndex: 50,
      }}
    >
      <div
        className={align === 'left' ? 'ml' : 'mc'}
        style={{
          background: 'var(--card)',
          color: 'var(--fg)',
          border: '1px solid var(--line)',
          borderRadius: 12,
          padding: 18,
          maxWidth: 420,
          width: '100%',
          maxHeight: '90vh',
          overflow: 'auto',
        }}
      >
        {children}
      </div>
    </div>
  );
}
