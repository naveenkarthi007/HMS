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
 * On phones (below 768px) every row becomes a card: the first column is its heading, the others are "label  value"
 * lines and the actions come last, so nothing is hidden off the right edge.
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
  // On tablets and small laptops a wide list scrolls sideways; its buttons stay pinned to the right edge.
  const pinned = 'md:sticky md:right-0 md:max-[1365px]:shadow-[-8px_0_8px_-8px_rgba(15,23,42,0.18)]';
  const isButtons = (col, i) => i > 0 && i === columns.length - 1 && typeof col.header !== 'string';
  const phoneCell = 'max-md:grid max-md:text-left max-md:grid-cols-[6.5rem_minmax(0,1fr)] max-md:gap-x-3 max-md:px-4 max-md:py-1';
  const tickBox = 'h-4 w-4 rounded border-gray-300 text-primary-600 focus:ring-primary-500';

  return (
    <div
      className={`w-full min-w-0 max-w-full min-h-0 overflow-auto no-scrollbar overscroll-x-contain [-webkit-overflow-scrolling:touch] ${className}`}
    >
      {ticked > 0 && (
        <label className="flex items-center gap-2 border-b border-slate-100 bg-purple-50/70 px-4 py-2 text-xs text-slate-700 md:hidden">
          <input
            type="checkbox"
            className={tickBox}
            checked={allTicked}
            onChange={() => selection.setMany(pageKeys, !allTicked)}
          />
          {ticked} ticked · tick every row on this page
        </label>
      )}
      <table className="min-w-full divide-y divide-slate-200/80 text-[13px] max-md:block">
        <thead className="max-md:hidden sticky top-0 z-10 bg-slate-50/95 backdrop-blur-sm shadow-[0_1px_0_0_rgba(15,23,42,0.06)]">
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
            {columns.map((col, i) => (
              <th
                key={col.key}
                scope="col"
                className={`whitespace-nowrap px-3.5 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-500 ${isButtons(col, i) ? `${pinned} bg-slate-50` : 'bg-slate-50/95'} ${col.headerClassName || ''}`}
              >
                {col.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody
          className={`divide-y divide-slate-100 bg-white max-md:block transition-opacity ${loading && rows.length ? 'opacity-60' : ''}`}
        >
          {showSkeleton &&
            Array.from({ length: skeletonRows }).map((_, i) => (
              <tr key={`skeleton-${i}`} className="max-md:block max-md:py-2">
                {selection && <td className="px-4 py-3.5 max-md:hidden" />}
                {columns.map((col) => (
                  <td key={col.key} className="px-4 py-3.5 max-md:block max-md:py-1.5">
                    <div className="skeleton h-4 w-full max-w-[10rem]" />
                  </td>
                ))}
              </tr>
            ))}
          {rows.map((row) => (
            <tr
              key={row[rowKey]}
              onClick={onRowClick ? () => onRowClick(row) : undefined}
              className={`transition-colors hover:bg-slate-50 max-md:relative max-md:block max-md:py-2.5 ${onRowClick ? 'cursor-pointer' : ''} ${
                selection?.ids.has(row[rowKey]) ? 'bg-purple-50' : 'bg-white'
              }`}
            >
              {selection && (
                <td
                  className="w-10 px-3.5 py-2.5 align-middle max-md:absolute max-md:right-0 max-md:top-0 max-md:z-[1] max-md:w-auto max-md:p-4"
                  onClick={(e) => e.stopPropagation()}
                >
                  <input
                    type="checkbox"
                    className={tickBox}
                    aria-label="Tick this row"
                    checked={selection.ids.has(row[rowKey])}
                    onChange={() => selection.setMany([row[rowKey]], !selection.ids.has(row[rowKey]))}
                  />
                </td>
              )}
              {columns.map((col, i) => {
                const content = col.render ? col.render(row) : (row[col.key] ?? '—');
                // Column headers that are only for screen readers (the buttons) are elements, not text.
                const label = i > 0 && typeof col.header === 'string' ? col.header : null;
                let phone = phoneCell;
                if (content === null || content === undefined || content === false) phone = 'max-md:hidden';
                else if (i === 0) phone = `max-md:block max-md:px-4 max-md:pb-1 max-md:pt-0 ${selection ? 'max-md:pr-12' : ''}`;
                else if (!label) phone = 'max-md:block max-md:px-4 max-md:pb-0.5 max-md:pt-2';
                return (
                  <td
                    key={col.key}
                    className={`px-3.5 py-2.5 align-middle text-slate-700 ${i === 0 ? 'min-w-[8.5rem]' : ''} ${isButtons(col, i) ? `${pinned} bg-inherit` : ''} ${col.className || ''} ${phone}`}
                  >
                    {label && (
                      <span className="whitespace-normal pt-px text-xs font-normal text-slate-500 md:hidden">
                        {label}
                      </span>
                    )}
                    <div className="min-w-0 break-words md:contents">{content}</div>
                  </td>
                );
              })}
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
