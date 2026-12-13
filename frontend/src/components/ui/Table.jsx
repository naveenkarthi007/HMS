import { useCallback, useEffect, useMemo, useState } from 'react';
import EmptyState from './EmptyState';

/**
 * Ticked table rows, kept across pages and cleared when the filters (other than page / limit) change.
 * Pass the result to `<Table selection>` and the ids to the Export button.
 */
export function useRowSelection(filters) {
  const [ids, setIds] = useState(() => new Set());
  const resetKey = JSON.stringify(Object.entries(filters || {}).filter(([k]) => !['page', 'limit'].includes(k)));
  useEffect(() => setIds(new Set()), [resetKey]);
  const setMany = useCallback((keys, on) => {
    setIds((prev) => {
      const next = new Set(prev);
      for (const k of keys) {
        if (on) next.add(k);
        else next.delete(k);
      }
      return next;
    });
  }, []);
  const clear = useCallback(() => setIds(new Set()), []);
  return useMemo(() => ({ ids, setMany, clear, list: [...ids] }), [ids, setMany, clear]);
}

/**
 * Inside <ListPage><ListCard> the table scrolls on desktop so the pagination stays on screen; elsewhere, and on
 * phones, it takes its full height and the page scrolls.
 *
 * columns: [{ key, header, render?: (row) => node, className?, headerClassName? }]
 * selection (optional): `useRowSelection()` result; adds a tick-box column (used to export only ticked rows).
 */
export default function Table({
  columns,
  rows = [],
  loading = false,
  rowKey = 'id',
  emptyTitle = 'No records found',
  emptyDescription = 'Try changing the filters or search term.',
  emptyIcon,
  emptyAction,
  skeletonRows = 6,
  onRowClick,
  className = '',
  selection,
}) {
  const showSkeleton = loading && rows.length === 0;
  const pageKeys = rows.map((r) => r[rowKey]);
  const ticked = selection ? pageKeys.filter((k) => selection.ids.has(k)).length : 0;
  const allTicked = ticked > 0 && ticked === pageKeys.length;
  const tickBox = 'h-4 w-4 rounded border-gray-300 text-primary-600 focus:ring-primary-500';

  return (
    <div
      className={`w-full min-w-0 max-w-full min-h-0 overflow-auto no-scrollbar overscroll-x-contain [-webkit-overflow-scrolling:touch] ${className}`}
    >
      <table className="min-w-full divide-y divide-slate-200/80 text-[13px]">
        <thead className="sticky top-0 z-10 bg-slate-50/95 backdrop-blur-sm shadow-[0_1px_0_0_rgba(15,23,42,0.06)]">
          <tr>
            {selection && (
              <th scope="col" className="w-10 bg-slate-50/95 px-3.5 py-2.5">
                <input
                  type="checkbox"
                  className={tickBox}
                  aria-label="Tick every row on this page"
                  checked={allTicked}
                  ref={(el) => {
                    if (el) el.indeterminate = ticked > 0 && !allTicked;
                  }}
                  disabled={!pageKeys.length}
                  onChange={() => selection.setMany(pageKeys, !allTicked)}
                />
              </th>
            )}
            {columns.map((col) => (
              <th
                key={col.key}
                scope="col"
                className={`whitespace-nowrap px-3.5 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-500 bg-slate-50/95 ${col.headerClassName || ''}`}
              >
                {col.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody
          className={`divide-y divide-slate-100 bg-white transition-opacity ${loading && rows.length ? 'opacity-60' : ''}`}
        >
          {showSkeleton &&
            Array.from({ length: skeletonRows }).map((_, i) => (
              <tr key={`skeleton-${i}`}>
                {selection && <td className="px-4 py-3.5" />}
                {columns.map((col) => (
                  <td key={col.key} className="px-4 py-3.5">
                    <div className="skeleton h-4 w-full max-w-[10rem]" />
                  </td>
                ))}
              </tr>
            ))}
          {rows.map((row) => (
            <tr
              key={row[rowKey]}
              onClick={onRowClick ? () => onRowClick(row) : undefined}
              className={`transition-colors hover:bg-slate-50/80 ${onRowClick ? 'cursor-pointer' : ''} ${
                selection?.ids.has(row[rowKey]) ? 'bg-purple-50/70' : ''
              }`}
            >
              {selection && (
                <td className="w-10 px-3.5 py-2.5 align-middle" onClick={(e) => e.stopPropagation()}>
                  <input
                    type="checkbox"
                    className={tickBox}
                    aria-label="Tick this row"
                    checked={selection.ids.has(row[rowKey])}
                    onChange={() => selection.setMany([row[rowKey]], !selection.ids.has(row[rowKey]))}
                  />
                </td>
              )}
              {columns.map((col, i) => (
                <td
                  key={col.key}
                  className={`px-3.5 py-2.5 align-middle text-slate-700 ${i === 0 ? 'min-w-[8.5rem]' : ''} ${col.className || ''}`}
                >
                  {col.render ? col.render(row) : (row[col.key] ?? '—')}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {/* Outside the table, so it stays centred on screen when the columns are wider than a phone. */}
      {!loading && rows.length === 0 && (
        <div className="sticky left-0 border-t border-slate-100">
          <EmptyState icon={emptyIcon} title={emptyTitle} description={emptyDescription} action={emptyAction} />
        </div>
      )}
    </div>
  );
}
