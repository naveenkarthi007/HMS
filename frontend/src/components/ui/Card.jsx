import { createPortal } from 'react-dom';
import { useFilterBarSlot } from '../../context/FilterBarSlotContext';

export default function Card({ children, className = '', padded = true }) {
  return <div className={`card w-full min-w-0 ${padded ? 'p-4 sm:p-6' : ''} ${className}`}>{children}</div>;
}

/**
 * A page that is one list: on desktop it fills the window, so only the table inside <ListCard> scrolls and the
 * filters and pagination stay in view. On phones everything scrolls together.
 */
export function ListPage({ children }) {
  return <div className="flex w-full min-w-0 flex-col lg:min-h-0 lg:flex-1">{children}</div>;
}

export function ListCard({ children }) {
  return (
    <Card padded={false} className="flex flex-col lg:min-h-0">
      {children}
    </Card>
  );
}

export function CardHeader({ title, description, action, className = '' }) {
  return (
    <div className={`mb-4 flex flex-wrap items-start justify-between gap-3 ${className}`}>
      <div>
        <h3 className="text-[15px] font-semibold tracking-tight text-slate-900">{title}</h3>
        {description && <p className="mt-0.5 text-xs text-slate-500">{description}</p>}
      </div>
      {action}
    </div>
  );
}

export function PageHeader({ actions }) {
  const { slot } = useFilterBarSlot();
  if (!actions) return null;
  if (slot) return createPortal(actions, slot);
  return (
    <div className="page-actions-bar flex flex-wrap items-center justify-end gap-1.5 border-b border-slate-100 bg-white px-4 py-2.5 [&_button:not([role=switch])]:h-8 [&_button:not([role=switch])]:px-2.5 [&_button:not([role=switch])]:text-xs">
      {actions}
    </div>
  );
}
