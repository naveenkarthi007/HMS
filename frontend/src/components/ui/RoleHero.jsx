/**
 * Clean, executive header card used at the top of every role's home/dashboard.
 */
export default function RoleHero({
  badge,
  icon: Icon,
  title,
  description,
  actions,
  children,
  className = '',
}) {
  return (
    <section
      className={`mb-6 rounded-xl border border-slate-200/80 bg-white p-5 text-slate-900 shadow-[0_1px_2px_rgba(15,23,42,0.03),0_4px_12px_-2px_rgba(15,23,42,0.04)] sm:p-6 ${className}`}
    >
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-start gap-3.5">
          {Icon && (
            <div className="hidden h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-purple-50 text-purple-600 ring-1 ring-purple-200/70 sm:flex">
              <Icon className="h-5 w-5" aria-hidden="true" />
            </div>
          )}
          <div className="min-w-0">
            {badge && (
              <span className="mb-1 inline-flex items-center gap-1.5 rounded-md bg-purple-50 px-2 py-0.5 text-[11px] font-semibold tracking-wide text-purple-700 ring-1 ring-inset ring-purple-200/70">
                {badge}
              </span>
            )}
            <h1 className="text-xl font-semibold tracking-[-0.02em] text-slate-900 sm:text-2xl">{title}</h1>
            {description && <p className="mt-1 max-w-2xl text-sm text-slate-500">{description}</p>}
          </div>
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>

      {children && <div className="mt-5 border-t border-slate-100 pt-4">{children}</div>}
    </section>
  );
}
