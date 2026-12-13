import { Info } from 'lucide-react';

/** A one-line explanation above a page's content, e.g. why its button is switched off. */
export default function Notice({ children }) {
  return (
    <p
      role="status"
      className="flex shrink-0 items-start gap-2 border-b border-amber-200/80 bg-amber-50 px-4 py-2.5 text-xs text-amber-900"
    >
      <Info className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{children}</span>
    </p>
  );
}
