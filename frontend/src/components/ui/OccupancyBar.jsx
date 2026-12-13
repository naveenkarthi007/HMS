/** Small horizontal bar: occupied / capacity. */
export default function OccupancyBar({ occupied = 0, capacity = 0, gender }) {
  const pct = capacity ? Math.min(100, Math.round((occupied / capacity) * 100)) : 0;
  const color =
    pct >= 100
      ? 'bg-red-500'
      : gender === 'female'
        ? 'bg-pink-500'
        : gender === 'male'
          ? 'bg-blue-500'
          : 'bg-primary-600';
  return (
    <div className="flex min-w-[7.5rem] items-center gap-2.5">
      <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100">
        <div className={`h-full rounded-full transition-all duration-300 ${color}`} style={{ width: `${pct}%` }} />
      </div>
      <span className="w-12 text-right text-xs font-medium tabular-nums text-slate-600">
        {occupied}/{capacity}
      </span>
    </div>
  );
}
