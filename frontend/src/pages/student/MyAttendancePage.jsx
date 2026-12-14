import { CalendarCheck, CalendarX, ClipboardList, Plane } from 'lucide-react';
import { useAttendance } from '../../hooks/useAttendance';
import { useUrlFilters } from '../../hooks/useUrlFilters';
import { FilterSelect } from '../../components/filters/FilterBar';
import { ListCard, ListPage, PageHeader } from '../../components/ui/Card';
import StatCard from '../../components/ui/StatCard';
import Table from '../../components/ui/Table';
import Pagination from '../../components/ui/Pagination';
import Button from '../../components/ui/Button';
import { StatusBadge } from '../../components/ui/Badge';
import { formatDate, formatDateTime, todayIso, toOptions } from '../../lib/format';
import { ATTENDANCE_STATUSES } from '../../lib/constants';

const DEFAULTS = { page: 1, limit: 10, status: '', fromDate: '', toDate: '' };

export default function MyAttendancePage() {
  const { filters, setFilters, resetFilters } = useUrlFilters(DEFAULTS);
  const { data, isLoading, isFetching } = useAttendance(filters);
  const summary = data?.meta?.summary;
  const total = summary ? summary.present + summary.absent + summary.onLeave : 0;
  const rate = total ? Math.round((summary.present / total) * 100) : 0;
  const hasFilters = filters.status || filters.fromDate || filters.toDate;

  const columns = [
    { key: 'date', header: 'Date', className: 'whitespace-nowrap', render: (r) => formatDate(r.date) },
    { key: 'status', header: 'Status', render: (r) => <StatusBadge status={r.status} /> },
    { key: 'hostelName', header: 'Hostel' },
    { key: 'markedByName', header: 'Marked by', render: (r) => r.markedByName || '—' },
    { key: 'markedAt', header: 'Updated', className: 'whitespace-nowrap', render: (r) => formatDateTime(r.markedAt) },
  ];

  return (
    <ListPage>
      <PageHeader title="My attendance" description="Daily hostel roll call records." />
      <div className="grid grid-cols-3 border-b border-slate-100 sm:gap-4">
        <StatCard
          label="Present"
          value={summary?.present ?? 0}
          icon={CalendarCheck}
          tone="green"
          hint={`${rate}% of marked days`}
          loading={!summary}
        />
        <StatCard label="Absent" value={summary?.absent ?? 0} icon={CalendarX} tone="red" loading={!summary} />
        <StatCard label="On leave" value={summary?.onLeave ?? 0} icon={Plane} tone="indigo" loading={!summary} />
      </div>
      <ListCard>
        <div className="grid grid-cols-2 items-end gap-2 border-b border-gray-100 px-4 py-3 sm:flex sm:flex-wrap sm:gap-3 [&>select]:col-span-2 [&>select]:h-9">
          <FilterSelect
            value={filters.status}
            onChange={(status) => setFilters({ status })}
            allLabel="All statuses"
            options={toOptions(ATTENDANCE_STATUSES)}
          />
          <label className="text-xs text-gray-500">
            From
            <input
              type="date"
              value={filters.fromDate}
              max={todayIso()}
              onChange={(e) => setFilters({ fromDate: e.target.value })}
              className="form-control mt-1 h-9"
            />
          </label>
          <label className="text-xs text-gray-500">
            To
            <input
              type="date"
              value={filters.toDate}
              max={todayIso()}
              onChange={(e) => setFilters({ toDate: e.target.value })}
              className="form-control mt-1 h-9"
            />
          </label>
          {hasFilters && (
            <Button variant="ghost" size="sm" onClick={resetFilters}>
              Reset
            </Button>
          )}
        </div>
        <Table
          columns={columns}
          rows={data?.data}
          loading={isLoading || isFetching}
          emptyIcon={ClipboardList}
          emptyTitle="No attendance records"
          emptyDescription="Records appear once your warden marks attendance."
        />
        <Pagination meta={data?.meta} onPageChange={(page) => setFilters({ page })} />
      </ListCard>
    </ListPage>
  );
}
