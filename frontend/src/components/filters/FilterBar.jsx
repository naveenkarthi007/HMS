import { useLayoutEffect, useRef } from 'react';
import { RotateCcw } from 'lucide-react';
import Button from '../ui/Button';
import GenderFilter from './GenderFilter';
import SearchInput from './SearchInput';
import { useFilterBarSlot } from '../../context/FilterBarSlotContext';

/**
 * Standard filter bar used by every list page:
 * GenderFilter (optional) + search + any extra dropdowns passed as children + reset.
 */
export default function FilterBar({
  filters,
  setFilters,
  resetFilters,
  showGender = true,
  searchPlaceholder = 'Search...',
  children,
}) {
  const hasActive = Object.entries(filters).some(([key, value]) => !['page', 'limit'].includes(key) && value);
  const actionsRef = useRef(null);
  const { setSlot } = useFilterBarSlot();

  useLayoutEffect(() => {
    setSlot(actionsRef.current);
    return () => setSlot(null);
  }, [setSlot]);

  return (
    <div className="flex flex-col gap-2 border-b border-slate-100 bg-white px-4 py-2.5 lg:flex-row lg:flex-wrap lg:items-center">
      {showGender && <GenderFilter value={filters.gender} onChange={(gender) => setFilters({ gender })} />}
      <SearchInput
        value={filters.search || ''}
        onChange={(search) => setFilters({ search })}
        placeholder={searchPlaceholder}
        className="w-full lg:w-52"
      />
      {children && (
        <div className="grid w-full grid-cols-2 items-center gap-1.5 sm:flex sm:w-auto sm:flex-wrap [&>*:last-child:nth-child(odd)]:col-span-2 [&_select]:h-9 [&_select]:px-2.5 [&_select]:pr-7 [&_select]:text-xs sm:[&_select]:h-8">
          {children}
        </div>
      )}
      {hasActive && resetFilters && (
        <Button variant="ghost" size="xs" icon={RotateCcw} onClick={resetFilters} className="self-start lg:self-center">
          Reset
        </Button>
      )}
      <div
        ref={actionsRef}
        className="flex flex-wrap items-center gap-1.5 empty:hidden lg:ml-auto [&_button:not([role=switch])]:h-9 sm:[&_button:not([role=switch])]:h-8 [&_button:not([role=switch])]:px-2.5 [&_button:not([role=switch])]:text-xs"
      />
    </div>
  );
}

/** Compact select for filter bars (no label, `All ...` empty option). */
export function FilterSelect({ value, onChange, options, allLabel, ariaLabel, className = '' }) {
  return (
    <select
      value={value || ''}
      onChange={(e) => onChange(e.target.value)}
      aria-label={ariaLabel || allLabel}
      className={`form-control h-8 w-full py-0 px-2.5 pr-7 text-xs sm:w-auto ${className}`}
    >
      <option value="">{allLabel}</option>
      {options.map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </select>
  );
}
