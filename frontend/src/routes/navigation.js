import {
  BedDouble,
  Building,
  Building2,
  ChefHat,
  CalendarCheck,
  CalendarDays,
  CalendarClock,
  ClipboardCheck,
  ClipboardList,
  DoorOpen,
  FileBarChart,
  Footprints,
  Gavel,
  History,
  Home,
  LayoutDashboard,
  Megaphone,
  MessageSquareWarning,
  ShieldCheck,
  Shield,
  User,
  UserCheck,
  UserCog,
  Users,
  UtensilsCrossed,
  Wrench,
} from 'lucide-react';

const ORG_ADMIN_NAV = [
  { to: '/admin/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/admin/hostels', label: 'Hostels', icon: Building },
  { to: '/admin/rooms', label: 'Rooms', icon: DoorOpen },
  { to: '/admin/students', label: 'Students', icon: Users },
  { to: '/admin/applications', label: 'Hostel applications', icon: ClipboardCheck },
  { to: '/admin/allocations', label: 'Allocations', icon: BedDouble },
  { to: '/admin/wardens', label: 'Wardens', icon: ShieldCheck, role: 'warden' },
  {
    to: '/admin/hostel-managers',
    label: 'Hostel managers',
    icon: UserCog,
    role: ['boys_hostel_manager', 'girls_hostel_manager'],
  },
  { to: '/admin/mess-managers', label: 'Mess managers', icon: ChefHat, role: 'mess_manager' },
  { to: '/admin/caretakers', label: 'Caretakers', icon: Wrench, role: 'caretaker' },
  { to: '/admin/security-staff', label: 'Security staff', icon: Shield },
  { to: '/admin/mess', label: 'Mess menu', icon: UtensilsCrossed },
  { to: '/admin/outings', label: 'Outing', icon: Footprints },
  { to: '/admin/visitors', label: 'Visitors', icon: UserCheck },
  { to: '/admin/leaves', label: 'Leaves', icon: CalendarDays },
  { to: '/admin/complaints', label: 'Complaints', icon: MessageSquareWarning },
  { to: '/admin/discipline', label: 'Discipline', icon: Gavel, count: 'discipline' },
  { to: '/admin/attendance', label: 'Attendance', icon: CalendarCheck },
  { to: '/admin/notices', label: 'Notices', icon: Megaphone },
  { to: '/admin/meetings', label: 'Meetings', icon: CalendarClock },
  { to: '/admin/reports', label: 'Reports', icon: FileBarChart },
];

/** Staff-management pages only the org admin opens. */
const ORG_ADMIN_ONLY = [
  '/admin/hostel-managers',
  '/admin/mess-managers',
  '/admin/caretakers',
  '/admin/security-staff',
];
const MANAGER_NAV = ORG_ADMIN_NAV.filter((item) => !ORG_ADMIN_ONLY.includes(item.to));

/** Sidebar menu per role. */
export const NAVIGATION = {
  super_admin: [
    { to: '/super/dashboard', label: 'Platform overview', icon: LayoutDashboard },
    { to: '/super/organisations', label: 'Organisations', icon: Building2 },
    { to: '/super/org-admins', label: 'Org admins', icon: UserCog },
    { to: '/super/students', label: 'Students', icon: Users },
    { to: '/super/audit-logs', label: 'Audit logs', icon: History },
  ],
  org_admin: ORG_ADMIN_NAV,
  boys_hostel_manager: MANAGER_NAV,
  girls_hostel_manager: MANAGER_NAV,
  warden: [
    { to: '/warden/dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { to: '/warden/students', label: 'Students', icon: Users },
    { to: '/warden/attendance', label: 'Attendance', icon: CalendarCheck },
    { to: '/warden/outings', label: 'Outing', icon: Footprints },
    { to: '/warden/visitors', label: 'Visitors', icon: UserCheck },
    { to: '/warden/leaves', label: 'Leaves', icon: CalendarDays },
    { to: '/warden/complaints', label: 'Complaints', icon: MessageSquareWarning },
    { to: '/warden/discipline', label: 'Discipline', icon: Gavel, count: 'discipline' },
    { to: '/warden/mess', label: 'Mess menu', icon: UtensilsCrossed },
    { to: '/warden/notices', label: 'Notices', icon: Megaphone },
    { to: '/warden/meetings', label: 'Meetings', icon: CalendarClock },
  ],
  mess_manager: [
    { to: '/mess-manager/dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { to: '/mess-manager/mess', label: 'Mess menu', icon: UtensilsCrossed },
    { to: '/mess-manager/meetings', label: 'Meetings', icon: CalendarClock },
  ],
  caretaker: [
    { to: '/caretaker/dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { to: '/caretaker/rooms', label: 'Rooms', icon: DoorOpen },
    { to: '/caretaker/students', label: 'Students', icon: Users },
    { to: '/caretaker/complaints', label: 'Complaints', icon: MessageSquareWarning },
    { to: '/caretaker/discipline', label: 'Discipline', icon: Gavel, count: 'discipline' },
    { to: '/caretaker/meetings', label: 'Meetings', icon: CalendarClock },
  ],
  security: [{ to: '/security/visitors', label: 'Visitors', icon: UserCheck }],
  student: [
    { to: '/student/home', label: 'My Room', icon: Home },
    { to: '/student/booking', label: 'Hostel booking', icon: ClipboardCheck },
    { to: '/student/mess', label: 'Mess menu', icon: UtensilsCrossed },
    { to: '/student/outings', label: 'Outing', icon: Footprints },
    { to: '/student/visitors', label: 'Visitors', icon: UserCheck },
    { to: '/student/leaves', label: 'Leaves', icon: CalendarDays },
    { to: '/student/complaints', label: 'Complaints', icon: MessageSquareWarning },
    { to: '/student/attendance', label: 'Attendance', icon: ClipboardList },
    { to: '/student/notices', label: 'Notices', icon: Megaphone },
    { to: '/student/meetings', label: 'Meetings', icon: CalendarClock },
    { to: '/student/profile', label: 'Profile', icon: User },
  ],
};

/** Pages reached from inside another page rather than from the menu. */
const SUB_PAGE_TITLES = [
  [/\/dashboard\/details$/, 'Dashboard details'],
  [/\/visitors\/log$/, 'Visitor log'],
  [/\/visitors\/smart-cards$/, 'Smart card approvals'],
  [/\/visitors\/smart-card$/, 'My smart card'],
  [/\/meetings\/[^/]+$/, 'Meeting details'],
  [/\/reports\/[^/]+$/, 'Person report'],
];

const MENU_TITLES = new Map(
  Object.values(NAVIGATION)
    .flat()
    .map((item) => [item.to, item.label]),
);

/** Title shown in the top bar: the same words as the menu entry that opens the page. */
export function pageTitle(pathname) {
  const path = pathname.replace(/\/+$/, '');
  return MENU_TITLES.get(path) ?? SUB_PAGE_TITLES.find(([pattern]) => pattern.test(path))?.[1] ?? '';
}

/** Drops links to role pages whose role the super admin has switched off (on every side) for the organisation. */
const forEnabledRoles = (items, enabledRoles = []) =>
  items.filter((item) => !item.role || [].concat(item.role).some((r) => enabledRoles.includes(r)));

/**
 * Menu sections for the signed-in user; org management links appear when viewing a specific organisation.
 * `enabledRoles`: the roles switched on (for at least one hostel side) in the user's organisation.
 */
export function getNavigation(role, viewingOrg, enabledRoles = []) {
  const sections = [{ items: forEnabledRoles(NAVIGATION[role] || [], enabledRoles) }];
  if (role === 'super_admin' && viewingOrg) {
    sections.push({
      title: `Viewing ${viewingOrg.code}`,
      items: forEnabledRoles(NAVIGATION.org_admin, viewingOrg.enabledRoles),
    });
  }
  return sections;
}
