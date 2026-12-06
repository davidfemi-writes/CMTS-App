import React, { useEffect } from 'react';
import { X } from 'lucide-react';

interface SlideOverDrawerProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  widthClass?: string;
  children: React.ReactNode;
}

export const SlideOverDrawer: React.FC<SlideOverDrawerProps> = ({
  open,
  onClose,
  title,
  subtitle,
  widthClass = 'max-w-xl',
  children,
}) => {
  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label={title}>
      <div
        className="fixed inset-0 bg-slate-900/30 transition-opacity duration-150"
        onClick={onClose}
      />
      <div
        className={`relative z-10 w-full ${widthClass} bg-white border-l border-slate-200 h-full flex flex-col shadow-xl transition-transform duration-200 ease-[cubic-bezier(0.16,1,0.3,1)]`}
      >
        <div className="flex items-start justify-between gap-4 px-6 py-5 border-b border-slate-200 bg-white">
          <div className="min-w-0">
            {subtitle && (
              <p className="text-xs font-mono-tabular text-slate-500 mb-1 truncate">{subtitle}</p>
            )}
            <h2 className="text-lg font-semibold text-slate-900 leading-snug">{title}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close panel"
            className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-6 py-5">{children}</div>
      </div>
    </div>
  );
};
