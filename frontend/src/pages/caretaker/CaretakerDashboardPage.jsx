import { BedDouble, ClipboardList, DoorOpen, MessageSquareWarning, UserCheck, Users, Wrench } from 'lucide-react';
import { useSupportDashboard } from '../../hooks/useDashboard';
import Card, { CardHeader, PageHeader } from '../../components/ui/Card';
import UpcomingMeetingsCard from '../meetings/UpcomingMeetingsCard';
import StatCard from '../../components/ui/StatCard';
import Table from '../../components/ui/Table';
import { StatusBadge } from '../../components/ui/Badge';
import { formatDate, labelize } from '../../lib/format';
import { useAuth } from '../../context/AuthContext';

/** Caretaker home: rooms, residents and the complaints waiting to be handled. */
export default function CaretakerDashboardPage() {
  const { data, isLoading } = useSupportDashboard();
  const { user } = useAuth();
  const rooms = data?.rooms;
  const complaints = data?.complaints;

  const columns = [
    {
      key: 'title',
      header: 'Complaint',
      render: (c) => (
        <div className="max-w-xs">
          <p className="truncate font-medium text-gray-900">{c.title}</p>
          <p className="text-xs text-gray-500">{labelize(c.category)}</p>
        </div>
      ),
    },
    { key: 'hostelName', header: 'Hostel' },
    { key: 'priority', header: 'Priority', render: (c) => <StatusBadge status={c.priority} /> },
    { key: 'status', header: 'Status', render: (c) => <StatusBadge status={c.status} /> },
    { key: 'createdAt', header: 'Raised', render: (c) => formatDate(c.createdAt) },
  ];

  return (
    <div>
      <PageHeader
        title="Caretaker dashboard"
        description={
          user?.assignmentSummary
            ? `You look after: ${user.assignmentSummary}`
            : 'No hostels, floors or rooms are assigned to you yet. Ask your organisation admin.'
        }
      />
      <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Rooms"
          value={rooms?.total ?? 0}
          hint={rooms ? `${rooms.maintenance} under maintenance` : undefined}
          icon={DoorOpen}
          loading={isLoading}
          to="/caretaker/rooms"
        />
        <StatCard
          label="Beds available"
          value={rooms ? `${rooms.available} / ${rooms.beds}` : 0}
          icon={BedDouble}
          tone="green"
          loading={isLoading}
        />
        <StatCard
          label="Residents"
          value={data?.residents ?? 0}
          icon={Users}
          tone="blue"
          loading={isLoading}
          to="/caretaker/students"
        />
        <StatCard
          label="Open complaints"
          value={complaints ? complaints.open + complaints.in_progress : 0}
          hint={complaints ? `${complaints.open} new · ${complaints.in_progress} in progress` : undefined}
          icon={MessageSquareWarning}
          tone="red"
          loading={isLoading}
          to="/caretaker/complaints?status=open"
        />
      </div>
      <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StatCard
          label="Assigned to me"
          value={data?.assignedToMe ?? 0}
          icon={UserCheck}
          tone="indigo"
          loading={isLoading}
        />
        <StatCard label="Resolved" value={complaints?.resolved ?? 0} icon={Wrench} tone="green" loading={isLoading} />
        <StatCard label="Closed" value={complaints?.closed ?? 0} icon={ClipboardList} tone="gray" loading={isLoading} />
      </div>
      <Card padded={false}>
        <div className="p-4 sm:p-6 sm:pb-0">
          <CardHeader
            title="Complaints to handle"
            description="Open and in-progress complaints, highest priority first."
          />
        </div>
        <Table
          columns={columns}
          rows={data?.recentComplaints}
          loading={isLoading}
          emptyIcon={MessageSquareWarning}
          emptyTitle="No open complaints"
        />
      </Card>
      <UpcomingMeetingsCard className="mt-6" />
    </div>
  );
}
