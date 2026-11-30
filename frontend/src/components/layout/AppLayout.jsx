import { useEffect, useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { Eye, X } from 'lucide-react';
import { useAccess } from '../../hooks/useAccess';
import { usePlatformView } from '../../context/PlatformViewContext';
import Sidebar from './Sidebar';
import Topbar from './Topbar';

function PlatformViewBanner() {
  const { platformView, viewingOrg } = useAccess();
  const { exit } = usePlatformView();
  const { pathname } = useLocation();
  if (!platformView || pathname.startsWith('/super')) return null;
  return (
    <div className="flex flex-wrap items-center gap-3 border-b border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-900 sm:px-6">
      <Eye className="h-4 w-4 shrink-0" aria-hidden="true" />
      <p className="flex-1">
        Managing <span className="font-semibold">{viewingOrg.name}</span> as platform admin. Changes you make here apply
        to this organisation.
      </p>
      <button
        type="button"
        onClick={() => exit()}
        className="inline-flex items-center gap-1 rounded-lg px-2 py-1 font-medium hover:bg-amber-100"
      >
        <X className="h-4 w-4" /> Exit view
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
    <div className="h-screen max-h-screen w-full overflow-hidden bg-gray-100 flex">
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
        <main className="mx-auto w-full max-w-7xl min-w-0 flex-1 flex flex-col min-h-0 overflow-y-auto no-scrollbar px-3 py-3 sm:px-6 sm:py-4 lg:px-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}

export function AppLayoutSkeleton() {
  return (
    <div className="h-screen max-h-screen w-full overflow-hidden bg-gray-100 flex" role="status" aria-label="Loading">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r border-gray-200 bg-white lg:flex">
        <div className="flex h-16 items-center gap-2.5 px-5">
          <div className="h-9 w-9 rounded-xl bg-gray-200 skeleton" />
          <div className="space-y-1">
            <div className="h-4 w-24 rounded bg-gray-200 skeleton" />
            <div className="h-3 w-16 rounded bg-gray-100 skeleton" />
          </div>
        </div>
        <div className="flex-1 space-y-2 p-4">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div key={i} className="h-9 w-full rounded-lg bg-gray-100 skeleton" />
          ))}
        </div>
      </aside>
      <div className="flex h-screen max-h-screen min-w-0 w-full flex-col overflow-hidden lg:pl-64">
        <header className="sticky top-0 z-20 flex h-16 shrink-0 items-center justify-between border-b border-gray-200 bg-white/90 px-4 sm:px-6">
          <div className="h-5 w-36 rounded bg-gray-200 skeleton" />
          <div className="h-8 w-8 rounded-full bg-gray-200 skeleton" />
        </header>
        <main className="mx-auto w-full max-w-7xl min-w-0 flex-1 flex flex-col min-h-0 overflow-hidden px-3 py-4 sm:px-6 sm:py-6 lg:px-8">
          <div className="mb-6 space-y-2">
            <div className="h-7 w-48 rounded bg-gray-200 skeleton" />
            <div className="h-4 w-72 rounded bg-gray-100 skeleton" />
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-5">
            {[1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="h-24 rounded-xl bg-white p-5 shadow-soft">
                <div className="h-4 w-20 rounded bg-gray-200 skeleton" />
                <div className="mt-2 h-7 w-12 rounded bg-gray-100 skeleton" />
              </div>
            ))}
          </div>
        </main>
      </div>
    </div>
  );
}
