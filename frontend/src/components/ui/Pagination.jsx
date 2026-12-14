import { ChevronLeft, ChevronRight } from 'lucide-react';
import Button from './Button';

const PAGE_SIZES = [10, 20, 50];

export default function Pagination({ meta, onPageChange, onLimitChange }) {
  if (!meta) return null;
  const { page, limit, total } = meta;
  const totalPages = meta.totalPages || Math.max(1, Math.ceil(total / limit));
  const from = (page - 1) * limit + 1;
  const to = Math.min(total, page * limit);

  return (
    <div className="flex flex-wrap items-center justify-between gap-x-2.5 gap-y-2 border-t border-slate-100 bg-slate-50/50 px-4 py-2.5 text-xs">
      {total === 0 ? (
        <p className="text-slate-500">Nothing to show</p>
      ) : (
        <p className="text-slate-500">
          Showing <span className="font-semibold text-slate-900">{from}</span>–
          <span className="font-semibold text-slate-900">{to}</span> of{' '}
          <span className="font-semibold text-slate-900">{total}</span>
        </p>
      )}
      <div className="flex items-center gap-1.5">
        {onLimitChange && (
          <label className="flex items-center gap-1.5 text-slate-500">
            <span className="hidden sm:inline">Rows</span>
            <select
              value={limit}
              onChange={(e) => onLimitChange(Number(e.target.value))}
              className="form-control h-7 w-auto rounded-md py-0 px-2 pr-6 text-xs focus:ring-2"
              aria-label="Rows per page"
            >
              {PAGE_SIZES.map((size) => (
                <option key={size} value={size}>
                  {size}
                </option>
              ))}
            </select>
          </label>
        )}
        <Button
          variant="secondary"
          size="xs"
          onClick={() => onPageChange(page - 1)}
          disabled={page <= 1}
          aria-label="Previous page"
        >
          <ChevronLeft className="h-3.5 w-3.5" />
        </Button>
        <span className="min-w-[2.75rem] text-center sm:min-w-[4rem] font-medium tabular-nums text-slate-600">
          {page} / {totalPages}
        </span>
        <Button
          variant="secondary"
          size="xs"
          onClick={() => onPageChange(page + 1)}
          disabled={page >= totalPages}
          aria-label="Next page"
        >
          <ChevronRight className="h-3.5 w-3.5" />
        </Button>
      </div>
    </div>
  );
}
