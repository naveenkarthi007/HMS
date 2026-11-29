import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { FullPageSpinner } from '../components/ui/Spinner';
import SetPasswordPage from '../pages/auth/SetPasswordPage';

/**
 * Requires a signed-in user; otherwise redirects to /login and remembers where to return.
 * Accounts with an admin-set password must choose their own before anything else is shown.
 */
export default function ProtectedRoute() {
  const { status, user } = useAuth();
  const location = useLocation();

  if (status === 'loading') return <FullPageSpinner label="Restoring your session..." />;
  if (status !== 'authenticated') {
    return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  }
  if (user?.mustChangePassword) return <SetPasswordPage />;
  return <Outlet />;
}
