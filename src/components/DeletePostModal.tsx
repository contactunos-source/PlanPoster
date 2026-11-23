'use client';

import React, { useEffect } from 'react';

interface DeletePostModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void;
  isDeleting?: boolean;
}

export const DeletePostModal: React.FC<DeletePostModalProps> = ({
  isOpen,
  onClose,
  onConfirm,
  isDeleting = false,
}) => {
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[100] bg-black/75 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-150"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isDeleting) {
          onClose();
        }
      }}
    >
      <div
        className="bg-[#18181b] border border-white/10 text-white rounded-3xl w-full max-w-[320px] overflow-hidden shadow-2xl text-center animate-in zoom-in-95 duration-150"
        role="dialog"
        aria-modal="true"
        aria-labelledby="delete-post-title"
      >
        <div className="p-6 pb-5 space-y-2">
          <h3
            id="delete-post-title"
            className="text-base sm:text-lg font-bold text-white tracking-tight"
          >
            Delete post?
          </h3>
          <p className="text-xs text-gray-400 leading-relaxed">
            If you delete this post, you won&apos;t be able to restore it. Note: deleting does not restore monthly quota allowance.
          </p>
        </div>

        {/* Action Row: Cancel / Delete split buttons */}
        <div className="grid grid-cols-2 divide-x divide-white/10 border-t border-white/10">
          <button
            type="button"
            onClick={onClose}
            disabled={isDeleting}
            className="py-3.5 text-sm font-semibold text-white/90 hover:text-white hover:bg-white/5 active:bg-white/10 transition-colors cursor-pointer disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={isDeleting}
            className="py-3.5 text-sm font-bold text-rose-500 hover:text-rose-400 hover:bg-rose-500/10 active:bg-rose-500/20 transition-colors cursor-pointer disabled:opacity-50"
          >
            {isDeleting ? 'Deleting...' : 'Delete'}
          </button>
        </div>
      </div>
    </div>
  );
};
