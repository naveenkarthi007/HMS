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
        <nav aria-label="Visitors" className="mb-4 flex w-fit max-w-full shrink-0 overflow-x-auto rounded-lg bg-gray-100 p-1">
          {tabs.map((tab) => (
            <NavLink
              key={tab.to}
              to={tab.to}
              end
              className={({ isActive }) =>
                `whitespace-nowrap rounded-md px-3 py-1.5 text-sm font-medium ${
                  isActive ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500 hover:text-gray-700'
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
