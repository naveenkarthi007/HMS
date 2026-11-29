import { Navigate, Outlet } from 'react-router-dom';
import { ROLE_HOME, useAuth } from '../context/AuthContext';
import { usePlatformView } from '../context/PlatformViewContext';

/**
 * Only renders children for the allowed roles; others are sent to their own home page.
 *
 * super_admin (the API enforces the same rules):
 *  - platform pages (roles include super_admin): always;
 *  - organisation pages (admin and warden screens): only while an organisation is open in
 *    platform view, otherwise they are sent to pick one;
 *  - student pages: never (they show "my own" records, which a super admin does not have).
 */
export default function RoleRoute({ roles }) {
  const { user } = useAuth();
  const { org } = usePlatformView();
  if (!user) return <Navigate to="/login" replace />;

  if (user.role === 'super_admin') {
    if (roles.includes('super_admin')) return <Outlet />;
    if (roles.includes('student')) return <Navigate to={ROLE_HOME.super_admin} replace />;
    return org ? <Outlet /> : <Navigate to="/super/organisations" replace state={{ needOrganisation: true }} />;
  }

  if (!roles.includes(user.role)) return <Navigate to={ROLE_HOME[user.role] || '/login'} replace />;
  return <Outlet />;
}
