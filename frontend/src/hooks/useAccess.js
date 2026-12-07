import { useAuth } from '../context/AuthContext';
import { usePlatformView } from '../context/PlatformViewContext';

const MANAGER_GENDER = {
  boys_hostel_manager: 'male',
  girls_hostel_manager: 'female',
};

/**
 * What the signed-in user may do on the shared staff pages.
 * A super admin working inside an organisation (platform view) has the same rights as that
 * organisation's admin.
 */
export function useAccess() {
  const { user } = useAuth();
  const { org } = usePlatformView();
  const role = user?.role;
  const managedGender = MANAGER_GENDER[role] || (role === 'warden' ? user?.gender : null);
  const isManager = Boolean(MANAGER_GENDER[role]);
  const isSuper = role === 'super_admin';
  const platformView = isSuper && Boolean(org);
  const orgAdminRights = role === 'org_admin' || isSuper;
  const isMessManager = role === 'mess_manager';
  const isCaretaker = role === 'caretaker';
  // Optional staff roles the super admin has enabled for this organisation.
  const enabledRoles = (platformView ? org?.enabledRoles : user?.organisation?.enabledRoles) ?? [];
  return {
    role,
    user,
    managedGender,
    isManager,
    platformView,
    viewingOrg: platformView ? org : null,
    isOrgAdmin: role === 'org_admin',
    isSuperAdmin: isSuper && !platformView,
    isWarden: role === 'warden',
    isMessManager,
    isCaretaker,
    enabledRoles,
    /** org admin, hostel manager, or super admin (full platform access) */
    adminView: orgAdminRights || isManager,
    readOnly: false,
    canManage: orgAdminRights || isManager,
    canManageManagers: orgAdminRights,
    /** Works the day-to-day queues; the routes decide which pages each role reaches (mess / complaints). */
    canHandle: orgAdminRights || isManager || role === 'warden' || isMessManager || isCaretaker,
  };
}
