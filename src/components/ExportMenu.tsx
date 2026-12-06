import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  Download,
  FileJson,
  FileSpreadsheet,
  FolderArchive,
  Printer,
  Shield,
} from 'lucide-react';
import { usePrivacy } from '../lib/privacyContext';

interface ExportMenuProps {
  moduleName?: string;
  onExportCsv: () => void;
  onExportJson: () => void;
  onExportFullBundle?: () => void;
  fullBundleLabel?: string;
  disabled?: boolean;
}

export const ExportMenu: React.FC<ExportMenuProps> = ({
  moduleName = 'Clinical Module',
  onExportCsv,
  onExportJson,
  onExportFullBundle,
  fullBundleLabel = 'Full Dossier (CSV)',
  disabled = false,
}) => {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const { safeHarborExport, setSafeHarborExport, executeAuditedExport } = usePrivacy();

  useEffect(() => {
    if (!open) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleKey);
    };
  }, [open]);

  const handlePrint = () => {
    setOpen(false);
    window.print();
  };

  return (
    <div ref={containerRef} className="relative no-print">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        disabled={disabled}
        aria-expanded={open}
        aria-haspopup="menu"
        className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
      >
        <Download className="w-3.5 h-3.5" />
        <span>Export</span>
        {safeHarborExport && (
          <Shield className="w-3 h-3 text-emerald-700" aria-label="Safe Harbor masking active" />
        )}
        <ChevronDown className="w-3 h-3 text-slate-400" />
      </button>

      {open && (
        <div
          role="menu"
          className="absolute right-0 mt-1.5 w-64 bg-white border border-slate-200 rounded-md shadow-lg py-1.5 z-30"
        >
          <div className="px-3 py-2 border-b border-slate-100">
            <label className="flex items-start gap-2.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={safeHarborExport}
                onChange={(e) => setSafeHarborExport(e.target.checked)}
                className="mt-0.5 rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
              />
              <span className="min-w-0">
                <span className="block text-xs font-medium text-slate-900">
                  HIPAA Safe Harbor Masking
                </span>
                <span className="block text-[11px] text-slate-500 mt-0.5">
                  Redacts initials, dates &amp; narrative notes in exports
                </span>
              </span>
            </label>
          </div>

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setOpen(false);
              executeAuditedExport(moduleName, 'CSV', onExportCsv);
            }}
            className="w-full px-3 py-2 text-left text-xs text-slate-700 hover:bg-slate-50 flex items-center gap-2.5"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-slate-400" />
            <span>Export Table (CSV)</span>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setOpen(false);
              executeAuditedExport(moduleName, 'JSON', onExportJson);
            }}
            className="w-full px-3 py-2 text-left text-xs text-slate-700 hover:bg-slate-50 flex items-center gap-2.5"
          >
            <FileJson className="w-3.5 h-3.5 text-slate-400" />
            <span>Export Data (JSON)</span>
          </button>

          {onExportFullBundle && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                executeAuditedExport(moduleName, fullBundleLabel, onExportFullBundle);
              }}
              className="w-full px-3 py-2 text-left text-xs text-slate-700 hover:bg-slate-50 flex items-center gap-2.5"
            >
              <FolderArchive className="w-3.5 h-3.5 text-slate-400" />
              <span>{fullBundleLabel}</span>
            </button>
          )}

          <div className="my-1 border-t border-slate-100" />

          <button
            type="button"
            role="menuitem"
            onClick={handlePrint}
            className="w-full px-3 py-2 text-left text-xs text-slate-700 hover:bg-slate-50 flex items-center gap-2.5"
          >
            <Printer className="w-3.5 h-3.5 text-slate-400" />
            <span>Print / Save as PDF</span>
          </button>
        </div>
      )}
    </div>
  );
};
