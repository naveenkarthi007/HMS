import { useEffect, useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { Eye, X } from 'lucide-react';
import { useAccess } from '../../hooks/useAccess';
import { usePlatformView } from '../../context/PlatformViewContext';
import Sidebar from './Sidebar';
import Topbar from './Topbar';
import { FilterBarSlotProvider } from '../../context/FilterBarSlotContext';

function PlatformViewBanner() {
  const { platformView, viewingOrg } = useAccess();
  const { exit } = usePlatformView();
  const { pathname } = useLocation();
  if (!platformView || pathname.startsWith('/super')) return null;
  return (
    <div className="flex flex-wrap items-center gap-3 border-b border-amber-200/80 bg-gradient-to-r from-amber-50 via-amber-50/90 to-orange-50/60 px-4 py-2 text-xs sm:text-sm text-amber-950 sm:px-7">
      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-amber-200/70 text-amber-800">
        <Eye className="h-3.5 w-3.5" aria-hidden="true" />
      </span>
      <p className="flex-1">
        Managing <span className="font-semibold">{viewingOrg.name}</span> as platform admin. Changes you make here apply
        to this organisation.
      </p>
      <button
        type="button"
        onClick={() => exit()}
        className="inline-flex items-center gap-1 rounded-lg border border-amber-300/70 bg-white/80 px-2.5 py-1 text-xs font-medium text-amber-900 shadow-sm transition hover:bg-white"
      >
        <X className="h-3.5 w-3.5" /> Exit view
      </button>
    </div>
  );
}

export default function AppLayout() {
  // Kept in memory only: the app stores nothing in the browser.
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const location = useLocation();

  // Close the drawer whenever the route changes.
  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  return (
    <div className="h-screen max-h-screen w-full overflow-hidden bg-white flex">
      <Sidebar collapsed={collapsed} mobileOpen={mobileOpen} onCloseMobile={() => setMobileOpen(false)} />
      <div
        className={`flex h-screen max-h-screen min-w-0 w-full flex-col overflow-hidden transition-[padding] duration-200 ${collapsed ? 'lg:pl-20' : 'lg:pl-64'}`}
      >
        <Topbar
          collapsed={collapsed}
          onToggleCollapse={() => setCollapsed((c) => !c)}
          onOpenMobile={() => setMobileOpen(true)}
        />
        <PlatformViewBanner />
        <main className="w-full min-w-0 flex-1 flex flex-col min-h-0 overflow-y-auto no-scrollbar bg-white">
          <FilterBarSlotProvider>
            <Outlet />
          </FilterBarSlotProvider>
        </main>
      </div>
    </div>
  );
}

export function AppLayoutSkeleton() {
  return (
    <div className="h-screen max-h-screen w-full overflow-hidden bg-[#f8fafc] flex" role="status" aria-label="Loading">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r border-slate-200/80 bg-white lg:flex">
        <div className="flex h-16 items-center gap-2.5 border-b border-slate-100 px-5">
          <div className="h-9 w-9 rounded-xl skeleton" />
          <div className="space-y-1.5">
            <div className="h-4 w-24 skeleton" />
            <div className="h-3 w-16 skeleton" />
          </div>
        </div>
        <div className="flex-1 space-y-2 p-4">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div key={i} className="h-10 w-full rounded-xl skeleton" />
          ))}
        </div>
      </aside>
      <div className="flex h-screen max-h-screen min-w-0 w-full flex-col overflow-hidden lg:pl-64">
        <header className="sticky top-0 z-20 flex h-16 shrink-0 items-center justify-between border-b border-slate-200/75 bg-white/80 px-4 sm:px-7">
          <div className="h-5 w-36 skeleton" />
          <div className="h-9 w-9 rounded-full skeleton" />
        </header>
        <main className="w-full min-w-0 flex-1 flex flex-col min-h-0 overflow-hidden px-4 py-4 sm:px-7 sm:py-6">
          <div className="mb-6 space-y-2">
            <div className="h-7 w-48 skeleton" />
            <div className="h-4 w-72 skeleton" />
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-5">
            {[1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="h-24 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-soft">
                <div className="h-4 w-20 skeleton" />
                <div className="mt-2.5 h-7 w-12 skeleton" />
              </div>
            ))}
          </div>
        </main>
      </div>
    </div>
  );
}
