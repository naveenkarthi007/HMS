import { Link } from 'react-router-dom';
import { BedDouble, ClipboardList, DoorOpen, MessageSquareWarning, UserCheck, Users, Wrench } from 'lucide-react';
import { useSupportDashboard } from '../../hooks/useDashboard';
import Card, { CardHeader } from '../../components/ui/Card';
import Button from '../../components/ui/Button';
import UpcomingMeetingsCard from '../meetings/UpcomingMeetingsCard';
import StatCard from '../../components/ui/StatCard';
import Table from '../../components/ui/Table';
import { StatusBadge } from '../../components/ui/Badge';
import { formatDate, labelize } from '../../lib/format';

/** Caretaker home: rooms, residents and the complaints waiting to be handled. */
export default function CaretakerDashboardPage() {
  const { data, isLoading } = useSupportDashboard();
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
    { key: 'status', header: 'Status', render: (c) => <StatusBadge status={c.status} /> },
    { key: 'createdAt', header: 'Raised', className: 'whitespace-nowrap', render: (c) => formatDate(c.createdAt) },
  ];

  return (
    <div className="p-4 sm:p-6">
      <div className="mb-4 flex flex-wrap justify-end gap-2">
        <Link to="/caretaker/rooms">
          <Button variant="secondary" icon={DoorOpen}>
            View rooms
          </Button>
        </Link>
        <Link to="/caretaker/complaints">
          <Button variant="primary" icon={MessageSquareWarning}>
            Complaints
          </Button>
        </Link>
      </div>
      <div className="mb-6 grid grid-cols-1 divide-y divide-slate-200/70 overflow-hidden rounded-lg border border-slate-200/80 bg-white sm:grid-cols-2 sm:divide-x xl:grid-cols-4 xl:divide-y-0">
        <StatCard
          label="Rooms"
          value={rooms?.total ?? 0}
          hint={rooms ? `${rooms.maintenance} under maintenance` : undefined}
          icon={DoorOpen}
          loading={isLoading}
          to="/caretaker/rooms"
          flat
        />
        <StatCard
          label="Beds available"
          value={rooms ? `${rooms.available} / ${rooms.beds}` : 0}
          icon={BedDouble}
          tone="green"
          loading={isLoading}
          flat
        />
        <StatCard
          label="Residents"
          value={data?.residents ?? 0}
          icon={Users}
          tone="blue"
          loading={isLoading}
          to="/caretaker/students"
          flat
        />
        <StatCard
          label="Open complaints"
          value={complaints ? complaints.open + complaints.in_progress : 0}
          hint={complaints ? `${complaints.open} new · ${complaints.in_progress} in progress` : undefined}
          icon={MessageSquareWarning}
          tone="red"
          loading={isLoading}
          to="/caretaker/complaints?status=open"
          flat
        />
      </div>
      <div className="mb-6 grid grid-cols-1 divide-y divide-slate-200/70 overflow-hidden rounded-lg border border-slate-200/80 bg-white sm:grid-cols-3 sm:divide-x sm:divide-y-0">
        <StatCard
          label="Assigned to me"
          value={data?.assignedToMe ?? 0}
          icon={UserCheck}
          tone="indigo"
          loading={isLoading}
          flat
        />
        <StatCard label="Resolved" value={complaints?.resolved ?? 0} icon={Wrench} tone="green" loading={isLoading} flat />
        <StatCard
          label="Closed"
          value={complaints?.closed ?? 0}
          icon={ClipboardList}
          tone="gray"
          loading={isLoading}
          flat
        />
      </div>
      <Card padded={false}>
        <div className="p-4 sm:p-6 sm:pb-0">
          <CardHeader
            title="Complaints to handle"
            description="Open and in-progress complaints, oldest first."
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
