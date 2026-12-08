import { useEffect, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { ChevronDown, Download, FileSpreadsheet, FileText } from 'lucide-react';
import Button from './Button';
import { EXPORT_FORMATS, downloadExport, getErrorMessage } from '../../api/client';

const FORMAT_ICONS = { xlsx: FileSpreadsheet, pdf: FileText };

/** Closes a popup menu on an outside click or Escape. */
export function useDismiss(open, setOpen) {
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const onMouseDown = (e) => {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false);
    };
    const onKey = (e) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onMouseDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onMouseDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, setOpen]);
  return ref;
}

/** The "Excel / PDF" items of an export menu. */
export function ExportFormatItems({ onPick }) {
  return EXPORT_FORMATS.map((f) => {
    const Icon = FORMAT_ICONS[f.value];
    return (
      <button
        key={f.value}
        type="button"
        role="menuitem"
        onClick={() => onPick(f.value)}
        className="flex w-full items-start gap-2.5 px-3.5 py-2 text-left hover:bg-gray-50"
      >
        <Icon className="mt-0.5 h-4 w-4 shrink-0 text-gray-500" />
        <span className="flex flex-col">
          <span className="text-sm font-medium text-gray-800">{f.label}</span>
          <span className="text-xs text-gray-500">{f.hint}</span>
        </span>
      </button>
    );
  });
}

/** Toast after an export: how many rows went into the file. */
export function exportedToast(count, noun = 'row') {
  toast.success(count ? `Exported ${count} ${noun}${count === 1 ? '' : 's'}` : 'Nothing to export for these filters');
}

/**
 * Export menu: asks Excel or PDF, then downloads `GET <path>` with the page's current filters
 * (all matching rows, not just this page).
 */
export default function ExportButton({ path, params = {}, label = 'Export', size = 'md' }) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const ref = useDismiss(open, setOpen);

  const runExport = async (format) => {
    setOpen(false);
    setLoading(true);
    try {
      const filters = Object.fromEntries(
        Object.entries(params).filter(([key]) => !['page', 'limit', 'tab'].includes(key)),
      );
      exportedToast(await downloadExport(path, filters, format));
    } catch (err) {
      toast.error(getErrorMessage(err, 'Export failed'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div ref={ref} className="relative">
      <Button
        variant="secondary"
        size={size}
        icon={Download}
        loading={loading}
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="menu"
      >
        {label}
        <ChevronDown className="ml-1 h-4 w-4 text-gray-500" />
      </Button>
      {open && (
        <div
          role="menu"
          aria-label="Export as"
          className="absolute left-0 z-30 mt-1.5 w-60 rounded-xl sm:left-auto sm:right-0 border border-gray-200 bg-white py-1.5 shadow-lg"
        >
          <p className="px-3.5 pb-1 pt-0.5 text-xs font-medium uppercase tracking-wide text-gray-400">Export as</p>
          <ExportFormatItems onPick={runExport} />
        </div>
      )}
    </div>
  );
}
