import { Navigate, Route, Routes } from 'react-router-dom';
import ProtectedRoute from './ProtectedRoute';
import RoleRoute from './RoleRoute';
import RoleEnabledRoute from './RoleEnabledRoute';
import AppLayout from '../components/layout/AppLayout';
import { ROLE_HOME, useAuth } from '../context/AuthContext';

import LoginPage from '../pages/auth/LoginPage';
import NotFoundPage from '../pages/NotFoundPage';

import SuperAdminDashboardPage from '../pages/super-admin/SuperAdminDashboardPage';
import OrganisationsPage from '../pages/super-admin/OrganisationsPage';
import OrgAdminsPage from '../pages/super-admin/OrgAdminsPage';
import AuditLogsPage from '../pages/super-admin/AuditLogsPage';

import AdminDashboardPage from '../pages/admin/DashboardPage';
import DashboardDetailPage from '../pages/admin/DashboardDetailPage';
import HostelsPage from '../pages/admin/HostelsPage';
import RoomsPage from '../pages/admin/RoomsPage';
import StudentsPage from '../pages/admin/StudentsPage';
import AllocationsPage from '../pages/admin/AllocationsPage';
import WardensPage from '../pages/admin/WardensPage';
import HostelManagersPage from '../pages/admin/HostelManagersPage';
import ComplaintsPage from '../pages/admin/ComplaintsPage';
import LeavesPage from '../pages/admin/LeavesPage';
import AttendancePage from '../pages/admin/AttendancePage';
import NoticesPage from '../pages/admin/NoticesPage';
import MessPage from '../pages/admin/MessPage';
import ApplicationsPage from '../pages/admin/ApplicationsPage';
import OutingsPage from '../pages/admin/OutingsPage';
import SupportStaffPage from '../pages/admin/SupportStaffPage';

import MessManagerDashboardPage from '../pages/mess-manager/MessManagerDashboardPage';
import CaretakerDashboardPage from '../pages/caretaker/CaretakerDashboardPage';

import WardenDashboardPage from '../pages/warden/WardenDashboardPage';
import WardenStudentsPage from '../pages/warden/WardenStudentsPage';
import WardenAttendancePage from '../pages/warden/WardenAttendancePage';
import WardenLeavesPage from '../pages/warden/WardenLeavesPage';
import WardenComplaintsPage from '../pages/warden/WardenComplaintsPage';
import WardenNoticesPage from '../pages/warden/WardenNoticesPage';
import WardenMessPage from '../pages/warden/WardenMessPage';
import WardenOutingsPage from '../pages/warden/WardenOutingsPage';

import StudentHomePage from '../pages/student/StudentHomePage';
import MyComplaintsPage from '../pages/student/MyComplaintsPage';
import MyLeavesPage from '../pages/student/MyLeavesPage';
import MyAttendancePage from '../pages/student/MyAttendancePage';
import StudentNoticesPage from '../pages/student/StudentNoticesPage';
import MeetingsPage from '../pages/meetings/MeetingsPage';
import MeetingDetailsPage from '../pages/meetings/MeetingDetailsPage';
import DisciplinePage from '../pages/discipline/DisciplinePage';
import ReportsPage from '../pages/reports/ReportsPage';
import PersonReportPage from '../pages/reports/PersonReportPage';
import ProfilePage from '../pages/student/ProfilePage';
import StudentMessPage from '../pages/student/StudentMessPage';
import HostelBookingPage from '../pages/student/HostelBookingPage';
import MyOutingsPage from '../pages/student/MyOutingsPage';

import VisitorsLayout from '../pages/visitors/VisitorsLayout';
import VisitorsPage from '../pages/visitors/VisitorsPage';
import MyVisitorsPage from '../pages/visitors/MyVisitorsPage';
import SmartCardPage from '../pages/visitors/SmartCardPage';
import SmartCardApprovalsPage from '../pages/visitors/SmartCardApprovalsPage';

function HomeRedirect() {
  const { user } = useAuth();
  return <Navigate to={ROLE_HOME[user?.role] || '/login'} replace />;
}

export default function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />

      <Route element={<ProtectedRoute />}>
        <Route element={<AppLayout />}>
          <Route index element={<HomeRedirect />} />

          <Route element={<RoleRoute roles={['super_admin']} />}>
            <Route path="/super/dashboard" element={<SuperAdminDashboardPage />} />
            <Route path="/super/organisations" element={<OrganisationsPage />} />
            <Route path="/super/org-admins" element={<OrgAdminsPage />} />
            <Route path="/super/students" element={<StudentsPage />} />
            <Route path="/super/audit-logs" element={<AuditLogsPage />} />
          </Route>

          <Route element={<RoleRoute roles={['org_admin']} />}>
            <Route element={<RoleEnabledRoute role={['boys_hostel_manager', 'girls_hostel_manager']} />}>
              <Route path="/admin/hostel-managers" element={<HostelManagersPage />} />
            </Route>
            <Route element={<RoleEnabledRoute role="mess_manager" />}>
              <Route
                path="/admin/mess-managers"
                element={<SupportStaffPage key="mess_manager" role="mess_manager" />}
              />
            </Route>
            <Route path="/admin/security-staff" element={<SupportStaffPage key="security" role="security" />} />
            <Route element={<RoleEnabledRoute role="caretaker" />}>
              <Route path="/admin/caretakers" element={<SupportStaffPage key="caretaker" role="caretaker" />} />
            </Route>
          </Route>

          <Route element={<RoleRoute roles={['org_admin', 'boys_hostel_manager', 'girls_hostel_manager']} />}>
            <Route path="/admin/dashboard" element={<AdminDashboardPage />} />
            <Route path="/admin/visitors" element={<VisitorsLayout />}>
              <Route index element={<VisitorsPage />} />
              <Route path="smart-cards" element={<SmartCardApprovalsPage />} />
            </Route>
            <Route path="/admin/dashboard/details" element={<DashboardDetailPage />} />
            <Route path="/admin/hostels" element={<HostelsPage />} />
            <Route path="/admin/rooms" element={<RoomsPage />} />
            <Route path="/admin/students" element={<StudentsPage />} />
            <Route path="/admin/allocations" element={<AllocationsPage />} />
            <Route element={<RoleEnabledRoute role="warden" />}>
              <Route path="/admin/wardens" element={<WardensPage />} />
            </Route>
            <Route path="/admin/complaints" element={<ComplaintsPage />} />
            <Route path="/admin/discipline" element={<DisciplinePage />} />
            <Route path="/admin/leaves" element={<LeavesPage />} />
            <Route path="/admin/attendance" element={<AttendancePage />} />
            <Route path="/admin/notices" element={<NoticesPage />} />
            <Route path="/admin/meetings" element={<MeetingsPage />} />
            <Route path="/admin/meetings/:id" element={<MeetingDetailsPage />} />
            <Route path="/admin/reports" element={<ReportsPage />} />
            <Route path="/admin/reports/:id" element={<PersonReportPage />} />
            <Route path="/admin/mess" element={<MessPage />} />
            <Route path="/admin/applications" element={<ApplicationsPage />} />
            <Route path="/admin/outings" element={<OutingsPage />} />
          </Route>

          <Route element={<RoleRoute roles={['warden']} />}>
            <Route path="/warden/dashboard" element={<WardenDashboardPage />} />
            <Route path="/warden/visitors" element={<VisitorsLayout />}>
              <Route index element={<VisitorsPage />} />
              <Route path="log" element={<Navigate to="/warden/visitors" replace />} />
              <Route path="smart-cards" element={<SmartCardApprovalsPage />} />
            </Route>
            <Route path="/warden/dashboard/details" element={<DashboardDetailPage />} />
            <Route path="/warden/students" element={<WardenStudentsPage />} />
            <Route path="/warden/attendance" element={<WardenAttendancePage />} />
            <Route path="/warden/leaves" element={<WardenLeavesPage />} />
            <Route path="/warden/complaints" element={<WardenComplaintsPage />} />
            <Route path="/warden/discipline" element={<DisciplinePage />} />
            <Route path="/warden/notices" element={<WardenNoticesPage />} />
            <Route path="/warden/meetings" element={<MeetingsPage />} />
            <Route path="/warden/meetings/:id" element={<MeetingDetailsPage />} />
            <Route path="/warden/mess" element={<WardenMessPage />} />
            <Route path="/warden/outings" element={<WardenOutingsPage />} />
          </Route>

          {/* Mess manager: the mess menu of every hostel in the organisation. */}
          <Route element={<RoleRoute roles={['mess_manager']} />}>
            <Route path="/mess-manager/dashboard" element={<MessManagerDashboardPage />} />
            <Route path="/mess-manager/mess" element={<MessPage />} />
            <Route path="/mess-manager/meetings" element={<MeetingsPage />} />
            <Route path="/mess-manager/meetings/:id" element={<MeetingDetailsPage />} />
          </Route>

          {/* Caretaker: read-only rooms and students, complaints handling. */}
          <Route element={<RoleRoute roles={['caretaker']} />}>
            <Route path="/caretaker/dashboard" element={<CaretakerDashboardPage />} />
            <Route path="/caretaker/rooms" element={<RoomsPage />} />
            <Route path="/caretaker/students" element={<StudentsPage />} />
            <Route path="/caretaker/complaints" element={<ComplaintsPage />} />
            <Route path="/caretaker/discipline" element={<DisciplinePage />} />
            <Route path="/caretaker/meetings" element={<MeetingsPage />} />
            <Route path="/caretaker/meetings/:id" element={<MeetingDetailsPage />} />
          </Route>

          <Route element={<RoleRoute roles={['security']} />}>
            <Route path="/security/visitors" element={<VisitorsLayout />}>
              <Route index element={<VisitorsPage key="today" today />} />
              <Route path="log" element={<VisitorsPage key="log" />} />
            </Route>
          </Route>

          <Route element={<RoleRoute roles={['student']} />}>
            <Route path="/student/visitors" element={<VisitorsLayout />}>
              <Route index element={<MyVisitorsPage />} />
              <Route path="smart-card" element={<SmartCardPage />} />
            </Route>
            <Route path="/student/home" element={<StudentHomePage />} />
            <Route path="/student/complaints" element={<MyComplaintsPage />} />
            <Route path="/student/leaves" element={<MyLeavesPage />} />
            <Route path="/student/attendance" element={<MyAttendancePage />} />
            <Route path="/student/notices" element={<StudentNoticesPage />} />
            <Route path="/student/meetings" element={<MeetingsPage />} />
            <Route path="/student/meetings/:id" element={<MeetingDetailsPage />} />
            <Route path="/student/profile" element={<ProfilePage />} />
            <Route path="/student/mess" element={<StudentMessPage />} />
            <Route path="/student/booking" element={<HostelBookingPage />} />
            <Route path="/student/outings" element={<MyOutingsPage />} />
          </Route>

          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Route>
    </Routes>
  );
}
