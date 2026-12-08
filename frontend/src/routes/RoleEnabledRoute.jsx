import { Navigate, Outlet } from 'react-router-dom';
import { useAccess } from '../hooks/useAccess';

/**
 * Pages for managing one role (or any of several): only while the super admin has switched it on for at least
 * one hostel side of the organisation. The API enforces the same rule.
 */
export default function RoleEnabledRoute({ role }) {
  const { enabledRoles } = useAccess();
  if (![].concat(role).some((r) => enabledRoles.includes(r))) return <Navigate to="/admin/dashboard" replace />;
  return <Outlet />;
}
