import { Link } from 'react-router-dom';
import { Building, CalendarCheck, CalendarX, UtensilsCrossed } from 'lucide-react';
import { useSupportDashboard } from '../../hooks/useDashboard';
import { useAuth } from '../../context/AuthContext';
import Card, { CardHeader } from '../../components/ui/Card';
import UpcomingMeetingsCard from '../meetings/UpcomingMeetingsCard';
import StatCard from '../../components/ui/StatCard';
import Table from '../../components/ui/Table';
import Badge, { GenderBadge } from '../../components/ui/Badge';
import Button from '../../components/ui/Button';

/** Mess manager home: menu coverage for the mess manager's hostel side (boys or girls). */
export default function MessManagerDashboardPage() {
  const { user } = useAuth();
  const { data, isLoading } = useSupportDashboard();
  const totals = data?.totals;
  const sideLabel = user?.hostelGender === 'female' ? 'girls’' : 'boys’';

  const columns = [
    {
      key: 'name',
      header: 'Hostel',
      render: (h) => (
        <div>
          <p className="font-medium text-gray-900">{h.name}</p>
          <p className="text-xs text-gray-500">{h.code}</p>
        </div>
      ),
    },
    { key: 'gender', header: 'Type', render: (h) => <GenderBadge gender={h.gender} /> },
    {
      key: 'status',
      header: 'Menu',
      render: () => <Badge tone="gray">Shared {sideLabel} menu</Badge>,
    },
  ];

  return (
    <div className="p-4 sm:p-6">
      <div className="mb-4 flex justify-end">
        <Link to="/mess-manager/mess">
          <Button icon={UtensilsCrossed} variant="primary">
            Edit mess menu
          </Button>
        </Link>
      </div>
      <div className="mb-6 grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-slate-200/80 bg-slate-200/70 [&>*:last-child]:col-span-2 sm:grid-cols-3 sm:[&>*:last-child]:col-span-1">
        <StatCard label="Hostels covered" value={totals?.hostels ?? 0} icon={Building} loading={isLoading} flat />
        <StatCard
          label="Menu set for today"
          value={totals ? (totals.hasToday ? 'Set' : 'Missing') : '—'}
          icon={CalendarCheck}
          tone={totals?.hasToday ? 'green' : 'red'}
          loading={isLoading}
          to="/mess-manager/mess"
          flat
        />
        <StatCard
          label="Missing days, next week"
          value={totals?.missingNextWeek ?? 0}
          icon={CalendarX}
          tone={totals?.missingNextWeek ? 'red' : 'gray'}
          hint={`${totals?.daysThisMonth ?? 0} days planned this month`}
          loading={isLoading}
          to="/mess-manager/mess"
          flat
        />
      </div>
      <Card padded={false}>
        <div className="p-4 sm:p-6 sm:pb-0">
          <CardHeader
            title="Hostels served"
            description={`All ${sideLabel} hostels share the same daily breakfast, lunch, snacks and dinner menu.`}
          />
        </div>
        <Table
          columns={columns}
          rows={data?.hostels}
          loading={isLoading}
          emptyIcon={UtensilsCrossed}
          emptyTitle="No active hostels"
        />
      </Card>
      <UpcomingMeetingsCard className="mt-6" />
    </div>
  );
}
