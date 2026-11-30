import { Link } from 'react-router-dom';

const TONES = {
  indigo: 'bg-primary-50 text-primary-600',
  blue: 'bg-blue-50 text-blue-600',
  pink: 'bg-pink-50 text-pink-600',
  green: 'bg-emerald-50 text-emerald-600',
  yellow: 'bg-amber-50 text-amber-600',
  red: 'bg-red-50 text-red-600',
  gray: 'bg-gray-100 text-gray-600',
};

export default function StatCard({ label, value, icon: Icon, tone = 'indigo', hint, loading = false, to, onClick }) {
  const interactive = Boolean(to || onClick);
  const className = `card flex items-center gap-3.5 p-4 sm:gap-4 sm:p-5 ${
    interactive
      ? 'cursor-pointer transition hover:shadow-md hover:ring-1 hover:ring-primary-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500'
      : ''
  }`;

  const content = (
    <>
      {Icon && (
        <div className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${TONES[tone]}`}>
          <Icon className="h-5 w-5" aria-hidden="true" />
        </div>
      )}
      <div className="min-w-0 flex-1">
        <p className="truncate text-xs font-medium text-gray-500 sm:text-sm">{label}</p>
        {loading ? (
          <>
            <div className="skeleton mt-1 h-7 w-16" />
            {hint && <div className="skeleton mt-1 h-3.5 w-24" />}
          </>
        ) : (
          <>
            <p className="text-xl font-semibold tabular-nums text-gray-900 sm:text-2xl">{value}</p>
            {hint && <p className="truncate text-xs text-gray-500">{hint}</p>}
          </>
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
