import { Navigate, Outlet } from 'react-router-dom';
import { useAccess } from '../hooks/useAccess';

/**
 * Org admin pages for an optional staff role (mess manager, caretaker): only while the super admin
 * has enabled that role for the organisation. The API enforces the same rule.
 */
export default function RoleEnabledRoute({ role }) {
  const { enabledRoles } = useAccess();
  if (!enabledRoles.includes(role)) return <Navigate to="/admin/dashboard" replace />;
  return <Outlet />;
}
