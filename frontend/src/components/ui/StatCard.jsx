import { Link } from 'react-router-dom';
import { ArrowUpRight } from 'lucide-react';

const TONES = {
  indigo: 'bg-purple-50 text-purple-600',
  blue: 'bg-blue-50 text-blue-600',
  pink: 'bg-pink-50 text-pink-600',
  green: 'bg-emerald-50 text-emerald-600',
  yellow: 'bg-amber-50 text-amber-600',
  red: 'bg-red-50 text-red-600',
  gray: 'bg-slate-100 text-slate-600',
};

export default function StatCard({
  label,
  value,
  icon: Icon,
  tone = 'indigo',
  hint,
  loading = false,
  to,
  onClick,
  flat = false,
}) {
  const interactive = Boolean(to || onClick);
  const iconTone = TONES[tone] || TONES.indigo;
  const base = flat ? 'group flex flex-col gap-1.5 bg-white p-3.5 sm:gap-2.5 sm:p-5' : 'card group flex flex-col gap-1.5 p-3.5 sm:gap-2.5 sm:p-5';
  const className = `${base} ${
    interactive
      ? 'cursor-pointer transition-colors duration-150 hover:bg-slate-50/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-purple-500'
      : ''
  }`;

  const content = (
    <>
      <div className="flex items-center justify-between gap-2">
        <p className="truncate text-xs font-medium text-slate-500 sm:text-[13px]">{label}</p>
        {Icon && (
          <div className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-md ${iconTone}`}>
            <Icon className="h-4 w-4" aria-hidden="true" />
          </div>
        )}
      </div>
      <div>
        {loading ? (
          <>
            <div className="skeleton h-7 w-16" />
            {hint && <div className="skeleton mt-1.5 h-3.5 w-24" />}
          </>
        ) : (
          <div className="flex items-baseline justify-between gap-2">
            <div className="min-w-0">
              <p className="text-2xl font-bold tracking-tight tabular-nums text-slate-900">{value}</p>
              {hint && <p className="mt-0.5 text-xs text-slate-500 sm:truncate">{hint}</p>}
            </div>
            {interactive && (
              <ArrowUpRight
                className="h-4 w-4 shrink-0 text-purple-500 opacity-0 transition-opacity group-hover:opacity-100"
                aria-hidden="true"
              />
            )}
          </div>
        )}
      </div>
    </>
  );

  if (to) {
    return (
      <Link to={to} className={className}>
        {content}
      </Link>
    );
  }

  if (onClick) {
    return (
      <button type="button" onClick={onClick} className={`${className} w-full text-left`}>
        {content}
      </button>
    );
  }

  return <div className={className}>{content}</div>;
}
