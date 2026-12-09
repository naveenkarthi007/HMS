import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { Download, FileSpreadsheet, FileText } from 'lucide-react';
import Button from './Button';
import Modal from './Modal';
import { Spinner } from './Spinner';
import api, { EXPORT_FORMATS, cleanParams, downloadExport, getErrorMessage, unwrapData } from '../../api/client';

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

/** Toast after an export: how many rows went into the file. */
export function exportedToast(count, noun = 'row') {
  toast.success(count ? `Exported ${count} ${noun}${count === 1 ? '' : 's'}` : 'Nothing to export for these filters');
}

/** The page's filters, without paging. */
const filtersOf = (params) =>
  Object.fromEntries(Object.entries(params || {}).filter(([key]) => !['page', 'limit', 'tab'].includes(key)));

function Section({ title, aside, children }) {
  return (
    <fieldset className="space-y-2">
      <div className="flex items-center justify-between">
        <legend className="text-xs font-semibold uppercase tracking-wide text-gray-500">{title}</legend>
        {aside}
      </div>
      {children}
    </fieldset>
  );
}

function Choice({ name, checked, onChange, disabled, label, hint, icon: Icon }) {
  return (
    <label
      className={`flex items-start gap-2.5 rounded-lg border px-3 py-2 ${
        checked ? 'border-primary-500 bg-primary-50/60' : 'border-gray-200'
      } ${disabled ? 'cursor-not-allowed opacity-50' : 'cursor-pointer hover:bg-gray-50'}`}
    >
      <input type="radio" name={name} className="mt-0.5" checked={checked} onChange={onChange} disabled={disabled} />
      {Icon && <Icon className="mt-0.5 h-4 w-4 shrink-0 text-gray-500" />}
      <span className="flex flex-col">
        <span className="text-sm font-medium text-gray-800">{label}</span>
        {hint && <span className="text-xs text-gray-500">{hint}</span>}
      </span>
    </label>
  );
}

/**
 * Asks what to export: which rows (everything matching the filters, or the ticked rows), which columns,
 * the order (when `orders` are given) and Excel or PDF. The server applies the same choices.
 */
export function ExportDialog({ path, params, selectedIds = [], orders, noun = 'row', title = 'Export', onClose }) {
  const filters = filtersOf(params);
  const { data, isLoading, error } = useQuery({
    queryKey: ['export-describe', path, filters],
    queryFn: () => unwrapData(api.get(path, { params: cleanParams({ ...filters, describe: 1 }) })),
    staleTime: 0,
  });
  const [scope, setScope] = useState(selectedIds.length ? 'selected' : 'all');
  const [order, setOrder] = useState(0);
  const [format, setFormat] = useState('xlsx');
  const [picked, setPicked] = useState(null); // null = every column
  const [busy, setBusy] = useState(false);
  const columns = data?.columns ?? [];
  const chosen = picked ?? new Set(columns.map((c) => c.key));
  const rowCount = scope === 'selected' ? selectedIds.length : (data?.rowCount ?? 0);

  const toggle = (key) => {
    const next = new Set(chosen);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    setPicked(next);
  };

  const run = async () => {
    setBusy(true);
    try {
      const extra = {
        ...(orders?.[order]?.params || {}),
        ...(chosen.size < columns.length
          ? {
              columns: columns
                .filter((c) => chosen.has(c.key))
                .map((c) => c.key)
                .join(','),
            }
          : {}),
        ...(scope === 'selected' ? { ids: selectedIds.join(',') } : {}),
      };
      exportedToast(await downloadExport(path, { ...filters, ...extra }, format), noun);
      onClose();
    } catch (err) {
      toast.error(getErrorMessage(err, 'Export failed'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      size="lg"
      title={title}
      description="Choose the data to put in the file."
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button
            icon={Download}
            onClick={run}
            loading={busy}
            disabled={isLoading || Boolean(error) || chosen.size === 0 || rowCount === 0}
          >
            Export{rowCount ? ` ${rowCount} ${noun}${rowCount === 1 ? '' : 's'}` : ''}
          </Button>
        </>
      }
    >
      {isLoading ? (
        <div className="flex justify-center py-8">
          <Spinner />
        </div>
      ) : error ? (
        <p className="text-sm text-red-600">{getErrorMessage(error)}</p>
      ) : (
        <div className="space-y-5">
          <Section title="Rows">
            <div className="grid gap-2 sm:grid-cols-2">
              <Choice
                name="export-rows"
                checked={scope === 'all'}
                onChange={() => setScope('all')}
                label={`All ${data.rowCount} matching the filters`}
                hint="Every page, not just the one on screen"
              />
              <Choice
                name="export-rows"
                checked={scope === 'selected'}
                onChange={() => setScope('selected')}
                disabled={!selectedIds.length}
                label={`Only the ${selectedIds.length} ticked`}
                hint={selectedIds.length ? 'Rows you ticked in the table' : 'Tick rows in the table to use this'}
              />
            </div>
          </Section>

          {orders?.length > 0 && (
            <Section title="Order">
              <div className="grid gap-2 sm:grid-cols-2">
                {orders.map((o, i) => (
                  <Choice
                    key={o.label}
                    name="export-order"
                    checked={order === i}
                    onChange={() => setOrder(i)}
                    label={o.label}
                    hint={o.hint}
                  />
                ))}
              </div>
            </Section>
          )}

          <Section
            title={`Columns (${chosen.size} of ${columns.length})`}
            aside={
              <span className="flex gap-3 text-xs font-medium">
                <button type="button" className="text-primary-700 hover:underline" onClick={() => setPicked(null)}>
                  Select all
                </button>
                <button type="button" className="text-gray-600 hover:underline" onClick={() => setPicked(new Set())}>
                  Clear
                </button>
              </span>
            }
          >
            <div className="grid grid-cols-1 gap-x-4 gap-y-1.5 sm:grid-cols-2 md:grid-cols-3">
              {columns.map((c) => (
                <label key={c.key} className="flex cursor-pointer items-center gap-2 text-sm text-gray-700">
                  <input
                    type="checkbox"
                    className="h-4 w-4 rounded border-gray-300 text-primary-600 focus:ring-primary-500"
                    checked={chosen.has(c.key)}
                    onChange={() => toggle(c.key)}
                  />
                  {c.label}
                </label>
              ))}
            </div>
            {chosen.size === 0 && <p className="text-xs text-red-600">Choose at least one column.</p>}
          </Section>

          <Section title="Format">
            <div className="grid gap-2 sm:grid-cols-2">
              {EXPORT_FORMATS.map((f) => (
                <Choice
                  key={f.value}
                  name="export-format"
                  checked={format === f.value}
                  onChange={() => setFormat(f.value)}
                  label={f.label}
                  hint={f.hint}
                  icon={FORMAT_ICONS[f.value]}
                />
              ))}
            </div>
          </Section>
        </div>
      )}
    </Modal>
  );
}

/** Export button: opens the export pop-up for `GET <path>` with the page's current filters. */
export default function ExportButton({ path, params = {}, selectedIds, orders, noun, label = 'Export', size = 'md' }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="secondary" size={size} icon={Download} onClick={() => setOpen(true)}>
        {label}
        {selectedIds?.length ? <span className="ml-1 text-xs text-gray-500">({selectedIds.length} ticked)</span> : null}
      </Button>
      {open && (
        <ExportDialog
          path={path}
          params={params}
          selectedIds={selectedIds}
          orders={orders}
          noun={noun}
          title={label}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}
