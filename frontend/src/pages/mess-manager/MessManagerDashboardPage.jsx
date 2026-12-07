import { Link } from 'react-router-dom';
import { Building, CalendarCheck, CalendarX, UtensilsCrossed } from 'lucide-react';
import { useSupportDashboard } from '../../hooks/useDashboard';
import Card, { CardHeader, PageHeader } from '../../components/ui/Card';
import StatCard from '../../components/ui/StatCard';
import Table from '../../components/ui/Table';
import Badge, { GenderBadge } from '../../components/ui/Badge';

/** Mess manager home: how much of the menu is planned for each hostel. */
export default function MessManagerDashboardPage() {
  const { data, isLoading } = useSupportDashboard();
  const totals = data?.totals;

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
      key: 'hasToday',
      header: "Today's menu",
      render: (h) => (h.hasToday ? <Badge tone="green">Set</Badge> : <Badge tone="red">Missing</Badge>),
    },
    { key: 'daysNextWeek', header: 'Next 7 days', render: (h) => `${h.daysNextWeek} / 7 days` },
    { key: 'daysThisMonth', header: 'This month', render: (h) => `${h.daysThisMonth} days` },
    {
      key: 'actions',
      header: <span className="sr-only">Actions</span>,
      className: 'text-right',
      render: (h) => (
        <Link className="text-sm font-medium text-primary-600 hover:underline" to={`/mess-manager/mess?hostelId=${h.id}`}>
          Edit menu
        </Link>
      ),
    },
  ];

  return (
    <div>
      <PageHeader title="Mess manager dashboard" description="Menu planning across all hostels of your organisation." />
      <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StatCard label="Hostels" value={totals?.hostels ?? 0} icon={Building} loading={isLoading} />
        <StatCard
          label="Menu set for today"
          value={totals ? `${totals.withTodayMenu} / ${totals.hostels}` : 0}
          icon={CalendarCheck}
          tone="green"
          loading={isLoading}
        />
        <StatCard
          label="Missing days, next week"
          value={totals?.missingNextWeek ?? 0}
          icon={CalendarX}
          tone={totals?.missingNextWeek ? 'red' : 'gray'}
          hint="Across all hostels"
          loading={isLoading}
          to="/mess-manager/mess"
        />
      </div>
      <Card padded={false}>
        <div className="p-4 sm:p-6 sm:pb-0">
          <CardHeader title="Hostels" description="Plan the daily breakfast, lunch, snacks and dinner." />
        </div>
        <Table
          columns={columns}
          rows={data?.hostels}
          loading={isLoading}
          emptyIcon={UtensilsCrossed}
          emptyTitle="No active hostels"
        />
      </Card>
    </div>
  );
}
