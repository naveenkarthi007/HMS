import { useEffect, useRef, useState } from 'react';
import { Search, X } from 'lucide-react';
import { useDebounce } from '../../hooks/useDebounce';

/** Debounced search box. `value` comes from the URL; `onChange` is called after typing pauses. */
export default function SearchInput({ value = '', onChange, placeholder = 'Search...', className = '' }) {
  const [text, setText] = useState(value);
  const debounced = useDebounce(text, 350);
  const lastEmitted = useRef(value);
  // Read through a ref so a re-render of the page cannot re-send text that was just cleared.
  const emit = useRef(onChange);
  useEffect(() => {
    emit.current = onChange;
  });

  useEffect(() => {
    const next = debounced.trim();
    if (next !== lastEmitted.current) {
      lastEmitted.current = next;
      emit.current(next);
    }
  }, [debounced]);

  // Keep in sync when the URL changes from outside (e.g. "Reset filters").
  useEffect(() => {
    if (value !== lastEmitted.current) {
      lastEmitted.current = value;
      setText(value);
    }
  }, [value]);

  return (
    <div className={`relative ${className}`}>
      <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
      <input
        type="search"
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
        className="form-control h-9 pl-8 sm:h-8 pr-7 text-xs [&::-webkit-search-cancel-button]:hidden"
      />
      {text && (
        <button
          type="button"
          onClick={() => setText('')}
          className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-gray-400 hover:text-gray-600"
          aria-label="Clear search"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  );
}
