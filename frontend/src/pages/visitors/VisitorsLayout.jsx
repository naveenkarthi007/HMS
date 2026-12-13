import { NavLink, Outlet } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';

/** The tabs of the one "Visitors" menu entry, per role. Smart cards exist for girls only. */
function tabsFor({ role, gender }) {
  const girls = gender === 'female';
  const cards = (to, label = 'Smart card approvals') => ({ to, label });
  switch (role) {
    case 'student':
      return [
        { to: '/student/visitors', label: 'My visitors' },
        girls && cards('/student/visitors/smart-card', 'My smart card'),
      ];
    case 'warden':
      return [
        { to: '/warden/visitors', label: 'Requests' },
        girls && cards('/warden/visitors/smart-cards'),
        { to: '/warden/visitors/log', label: 'Visitor log' },
      ];
    case 'security':
      return [
        { to: '/security/visitors', label: 'Today' },
        { to: '/security/visitors/log', label: 'Visitor log' },
      ];
    case 'boys_hostel_manager':
      return [{ to: '/admin/visitors', label: 'Visitor log' }];
    default:
      return [{ to: '/admin/visitors', label: 'Visitor log' }, cards('/admin/visitors/smart-cards')];
  }
}

export default function VisitorsLayout() {
  const { user } = useAuth();
  const tabs = tabsFor(user).filter(Boolean);

  return (
    <>
      {tabs.length > 1 && (
        <nav
          aria-label="Visitors"
          className="flex shrink-0 items-center gap-5 overflow-x-auto border-b border-slate-200/80 bg-white px-4"
        >
          {tabs.map((tab) => (
            <NavLink
              key={tab.to}
              to={tab.to}
              end
              className={({ isActive }) =>
                `whitespace-nowrap border-b-2 py-2.5 text-[13px] font-medium transition-colors ${
                  isActive
                    ? 'border-purple-600 font-semibold text-purple-700'
                    : 'border-transparent text-slate-500 hover:text-slate-900'
                }`
              }
            >
              {tab.label}
            </NavLink>
          ))}
        </nav>
      )}
      <Outlet />
    </>
  );
}
