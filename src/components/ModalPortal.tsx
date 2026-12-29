import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';

interface ModalPortalProps {
  children: React.ReactNode;
}

let openPortalCount = 0;
let previousBodyOverflow = '';

export const ModalPortal: React.FC<ModalPortalProps> = ({ children }) => {
  useEffect(() => {
    if (typeof document === 'undefined') return;
    if (openPortalCount === 0) {
      previousBodyOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
      document.documentElement.dataset.modalOpen = 'true';
    }
    openPortalCount += 1;

    return () => {
      openPortalCount = Math.max(0, openPortalCount - 1);
      if (openPortalCount === 0) {
        document.body.style.overflow = previousBodyOverflow;
        delete document.documentElement.dataset.modalOpen;
      }
    };
  }, []);

  if (typeof document === 'undefined') {
    return null;
  }

  return createPortal(
    <div
      data-modal-portal="true"
      dir="rtl"
      onTouchStart={(e) => e.stopPropagation()}
      onTouchMove={(e) => e.stopPropagation()}
      onTouchEnd={(e) => e.stopPropagation()}
      onTouchCancel={(e) => e.stopPropagation()}
    >
      {children}
    </div>,
    document.body
  );
};
