import { useEffect, useRef } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Building2, X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { usePlatformView } from '../../context/PlatformViewContext';
import { useBookingStatus } from '../../hooks/useApplications';
import { useDisciplineSummary } from '../../hooks/useDiscipline';
import { getNavigation } from '../../routes/navigation';
import OrgSwitcher from './OrgSwitcher';
import OrgLogo from '../ui/OrgLogo';

const DISCIPLINE_ROLES = ['org_admin', 'boys_hostel_manager', 'girls_hostel_manager', 'warden', 'caretaker'];

/**
 * How many disciplinary issues wait for action, and a message when somebody else adds one. The live connection
 * refreshes the number (live/LiveUpdates.jsx).
 */
function useDisciplineCount(user, org) {
  const { pathname } = useLocation();
  // A super admin has issues only inside an organisation, and not on the platform pages.
  const insideOrg = user?.role === 'super_admin' && Boolean(org) && !pathname.startsWith('/super/');
  const organisationId = org?.id ?? null;
  const { data } = useDisciplineSummary({
    enabled: DISCIPLINE_ROLES.includes(user?.role) || insideOrg,
    organisationId,
  });
  const key = `${user?.id}|${organisationId}`;
  const seen = useRef({ key: null, latestId: 0 });

  useEffect(() => {
    if (!data) return;
    const known = seen.current.key === key ? seen.current.latestId : null;
    if (known !== null && data.latestId > known) {
      toast('A new disciplinary issue was added', { id: 'discipline', duration: 8000 });
    }
    seen.current = { key, latestId: Math.max(known ?? 0, data.latestId) };
  }, [data, key]);

  return data?.open ?? 0;
}

function CountBadge({ count, collapsed }) {
  if (!count) return null;
  return (
    <span
      className={`flex h-5 min-w-[1.25rem] shrink-0 items-center justify-center rounded-full bg-red-600 px-1.5 text-[11px] font-semibold text-white ${
        collapsed ? 'absolute right-1 top-0' : 'ml-auto'
      }`}
    >
      {count > 99 ? '99+' : count}
      <span className="sr-only"> open</span>
    </span>
  );
}

function NavItems({ sections, counts, collapsed, onNavigate }) {
  const navRef = useRef(null);
  const { pathname } = useLocation();
  useEffect(() => {
    navRef.current?.querySelector('[aria-current=page]')?.scrollIntoView({ block: 'nearest' });
  }, [pathname]);

  return (
    <nav ref={navRef} className="flex-1 space-y-1 overflow-y-auto no-scrollbar px-3 py-4" aria-label="Main navigation">
      {sections.map((section, index) => (
        <div key={section.title || index} className={index > 0 ? 'mt-4 border-t border-slate-100 pt-4' : ''}>
          {section.title &&
            (collapsed ? (
              <div className="mx-auto mb-2.5 h-px w-6 bg-slate-200" />
            ) : (
              <p className="mb-2 px-3 text-[11px] font-semibold uppercase tracking-wider text-slate-600">
                {section.title}
              </p>
            ))}
          <div className="space-y-1 lg:space-y-0.5">
            {section.items.map(({ to, label, icon: Icon, count }) => (
              <NavLink
                key={to}
                to={to}
                onClick={onNavigate}
                title={collapsed ? label : undefined}
                className={({ isActive }) =>
                  `group relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-[13.5px] lg:py-2 font-medium transition-all duration-150 ${
                    isActive
                      ? 'text-purple-700 font-semibold'
                      : 'text-slate-900 hover:bg-slate-100/80 hover:text-slate-950'
                  } ${collapsed ? 'justify-center px-0' : ''}`
                }
              >
                {({ isActive }) => (
                  <>
                    <Icon
                      className={`h-[18px] w-[18px] shrink-0 transition-colors ${
                        isActive ? 'text-purple-700' : 'text-slate-700 group-hover:text-slate-900'
                      }`}
                      aria-hidden="true"
                    />
                    {!collapsed && <span className="truncate">{label}</span>}
                    {count && <CountBadge count={counts[count]} collapsed={collapsed} />}
                  </>
                )}
              </NavLink>
            ))}
          </div>
        </div>
      ))}
    </nav>
  );
}

function Brand({ collapsed }) {
  const { user } = useAuth();
  const { org: viewing } = usePlatformView();
  const organisation = user?.organisation || viewing;
  if (organisation) {
    return (
      <div
        className={`flex h-14 shrink-0 items-center gap-3 border-b border-slate-200/80 px-4 ${collapsed ? 'justify-center px-0' : ''}`}
      >
        <OrgLogo org={organisation} size="md" className={collapsed ? 'max-w-[3.25rem]' : ''} />
        {!collapsed && (
          <div className="min-w-0 leading-tight">
            <p className="line-clamp-2 text-sm font-semibold tracking-tight text-slate-900" title={organisation.name}>
              {organisation.name}
            </p>
          </div>
        )}
      </div>
    );
  }
  return (
    <div
      className={`flex h-14 shrink-0 items-center gap-3 border-b border-slate-200/80 px-5 ${collapsed ? 'justify-center px-0' : ''}`}
    >
      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-purple-600 to-violet-600 text-white shadow-glow-primary">
        <Building2 className="h-[18px] w-[18px]" />
      </div>
      {!collapsed && (
        <div className="min-w-0 leading-tight">
          <p className="truncate text-[13px] font-bold tracking-tight text-slate-900">Hostel Management System</p>
        </div>
      )}
    </div>
  );
}

export default function Sidebar({ collapsed, mobileOpen, onCloseMobile }) {
  const { user } = useAuth();
  const { org } = usePlatformView();
  const counts = { discipline: useDisciplineCount(user, org) };
  const isStudent = user?.role === 'student';
  const { data: bookingStatus } = useBookingStatus({ enabled: isStudent });
  // Students see Hostel booking only while booking is open for their side and year, and they have no room yet.
  const bookingClosed =
    isStudent &&
    bookingStatus &&
    (bookingStatus.open === false || bookingStatus.eligible === false || bookingStatus.hasRoom);

  let sections = getNavigation(user?.role, org, user?.organisation?.enabledRoles);
  if (bookingClosed) {
    sections = sections.map((sec) => ({
      ...sec,
      items: sec.items.filter((item) => item.to !== '/student/booking'),
    }));
  }

  return (
    <>
      {/* Desktop */}
      <aside
        className={`fixed inset-y-0 left-0 z-30 hidden flex-col border-r border-slate-200/80 bg-white transition-[width] duration-200 lg:flex ${
          collapsed ? 'w-20' : 'w-64'
        }`}
      >
        <Brand collapsed={collapsed} />
        <NavItems sections={sections} counts={counts} collapsed={collapsed} />
      </aside>

      {/* Mobile drawer */}
      <div
        className={`fixed inset-0 z-40 overflow-hidden lg:hidden transition-all duration-200 ${
          mobileOpen ? 'visible' : 'invisible pointer-events-none'
        }`}
      >
        <div
          className={`absolute inset-0 bg-slate-900/40 backdrop-blur-sm transition-opacity duration-200 ${
            mobileOpen ? 'opacity-100' : 'opacity-0'
          }`}
          onClick={onCloseMobile}
          aria-hidden="true"
        />
        <aside
          className={`absolute inset-y-0 left-0 flex w-72 max-w-[85vw] flex-col bg-white shadow-soft-lg transition-transform duration-200 ease-in-out ${
            mobileOpen ? 'translate-x-0' : '-translate-x-full'
          }`}
        >
          <div className="flex items-center justify-between border-b border-slate-100 pr-3">
            <Brand collapsed={false} />
            <button
              type="button"
              onClick={onCloseMobile}
              className="rounded-xl p-2 text-slate-500 transition hover:bg-slate-100 hover:text-slate-800"
              aria-label="Close menu"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
          {user?.role === 'super_admin' && (
            <div className="border-b border-slate-100 px-3 py-2.5">
              <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Switch Organisation
              </p>
              <OrgSwitcher className="flex w-full" />
            </div>
          )}
          <NavItems sections={sections} counts={counts} collapsed={false} onNavigate={onCloseMobile} />
        </aside>
      </div>
    </>
  );
}
