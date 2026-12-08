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
  const isMessManager = role === 'mess_manager';
  const isCaretaker = role === 'caretaker';
  // The hostel side a user is limited to: hostel managers by role, wardens by gender, mess managers and
  // caretakers by the side the org admin gave them.
  const managedGender =
    MANAGER_GENDER[role] || (role === 'warden' ? user?.gender : null) || ((isMessManager || isCaretaker) && user?.hostelGender) || null;
  const isManager = Boolean(MANAGER_GENDER[role]);
  const isSuper = role === 'super_admin';
  const platformView = isSuper && Boolean(org);
  const orgAdminRights = role === 'org_admin' || isSuper;
  // Roles the super admin has switched on for this organisation (any side), and the sides of each.
  const orgInfo = platformView ? org : user?.organisation;
  const enabledRoles = orgInfo?.enabledRoles ?? [];
  const roleSides = orgInfo?.roleSides ?? {};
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
    roleSides,
    /** org admin, hostel manager, or super admin (full platform access) */
    adminView: orgAdminRights || isManager,
    readOnly: false,
    canManage: orgAdminRights || isManager,
    canManageManagers: orgAdminRights,
    /** Works the day-to-day queues; the routes decide which pages each role reaches (mess / complaints). */
    canHandle: orgAdminRights || isManager || role === 'warden' || isMessManager || isCaretaker,
  };
}
