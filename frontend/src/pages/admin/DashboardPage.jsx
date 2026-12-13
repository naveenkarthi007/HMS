import { Link } from 'react-router-dom';
import {
  BedDouble,
  BedSingle,
  Building,
  Building2,
  Cake,
  CalendarDays,
  ChevronRight,
  ClipboardCheck,
  DoorOpen,
  Footprints,
  MessageSquareWarning,
  UserCheck,
  Users,
} from 'lucide-react';
import { useDashboardSummary } from '../../hooks/useDashboard';
import { useUrlFilters } from '../../hooks/useUrlFilters';
import { useAccess } from '../../hooks/useAccess';
import GenderFilter from '../../components/filters/GenderFilter';
import Card, { CardHeader } from '../../components/ui/Card';
import StatCard from '../../components/ui/StatCard';
import EmptyState from '../../components/ui/EmptyState';
import { Spinner } from '../../components/ui/Spinner';
import { GlowAreaChart, GlowLineChart, LegendChips, PALETTE } from '../../components/charts/GlowCharts';
import { formatDate, labelize } from '../../lib/format';
import UpcomingMeetingsCard from '../meetings/UpcomingMeetingsCard';

const DEFAULTS = { gender: '' };

const SECTIONS = {
  male: {
    title: 'Boys hostels',
    short: 'Boys',
    color: PALETTE.boys,
    tone: 'indigo',
    dot: 'bg-purple-600',
    ring: 'ring-purple-200/80',
  },
  female: {
    title: 'Girls hostels',
    short: 'Girls',
    color: PALETTE.girls,
    tone: 'pink',
    dot: 'bg-fuchsia-600',
    ring: 'ring-fuchsia-200/80',
  },
};

const STATUS_COLORS = { open: '#f43f5e', in_progress: '#f59e0b', resolved: '#10b981', closed: '#94a3b8' };
const ROOM_TYPE_LABEL = { single: 'Single', double: 'Double', quad: 'Quad' };

function birthdayWhen(daysAway) {
  if (daysAway === 0) return 'Today!';
  if (daysAway === 1) return 'Tomorrow';
  return `in ${daysAway} days`;
}

function UpcomingBirthdays({ birthdays = [], color }) {
  const displayBirthdays = birthdays.slice(0, 5);
  return (
    <Card>
      <CardHeader title="Upcoming birthdays" description="Next 5 students with birthdays this week" />
      {displayBirthdays.length === 0 ? (
        <EmptyState
          icon={Cake}
          title="No birthdays this week"
          description="Nobody has a birthday in the next 7 days."
        />
      ) : (
        <ul className="divide-y divide-gray-100">
          {displayBirthdays.map((b) => (
            <li key={b.id} className="flex items-center gap-3 py-3">
              <span
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl"
                style={{ background: `${color.main}14`, color: color.main }}
              >
                <Cake className="h-5 w-5" aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-gray-900">{b.name}</p>
                <p className="truncate text-xs text-gray-500">
                  {b.registerNo} · {b.department} · Year {b.year}
                  {b.hostelName ? ` · ${b.hostelName}${b.roomNumber ? `, room ${b.roomNumber}` : ''}` : ''}
                </p>
              </div>
              <div className="shrink-0 text-right">
                <p className="text-sm font-semibold" style={{ color: b.daysAway === 0 ? color.deep : '#111827' }}>
                  {birthdayWhen(b.daysAway)}
                </p>
                <p className="text-xs text-gray-500">
                  {formatDate(b.nextBirthday)} · turns {b.turning}
                </p>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

/** Beds per room type with a ring for each: how full it is and how many beds are vacant. */
function BedTypes({ bedTypes, color }) {
  const totalBeds = bedTypes.reduce((sum, t) => sum + t.beds, 0);
  const totalVacant = bedTypes.reduce((sum, t) => sum + t.vacant, 0);
  const chartData = bedTypes.map((t) => ({
    name: ROOM_TYPE_LABEL[t.roomType] || t.roomType,
    rooms: t.rooms,
    beds: t.beds,
    occupied: t.occupied,
    vacant: t.vacant,
  }));
  return (
    <Card>
      <CardHeader
        title="Beds by room type"
        description={`${totalBeds} beds in total · ${totalVacant} vacant`}
        action={
          <LegendChips
            items={[
              { label: 'Occupied', color: color.main },
              { label: 'Vacant', color: PALETTE.emerald.main },
            ]}
          />
        }
      />
      <GlowAreaChart
        data={chartData}
        xKey="name"
        height={240}
        labelFor={(row) => `${row.name} rooms (${row.rooms} rooms · ${row.beds} beds)`}
        series={[
          { key: 'occupied', label: 'Occupied', color: color.main },
          { key: 'vacant', label: 'Vacant', color: PALETTE.emerald.main },
        ]}
      />
    </Card>
  );
}

function BedTypesSkeleton({ color }) {
  return (
    <Card>
      <CardHeader
        title="Beds by room type"
        description="Loading bed occupancy..."
        action={
          <LegendChips
            items={[
              { label: 'Occupied', color: color.main },
              { label: 'Vacant', color: PALETTE.emerald.main },
            ]}
          />
        }
      />
      <div className="flex h-[240px] w-full items-center justify-center">
        <Spinner size="md" />
      </div>
    </Card>
  );
}

function ChartCard({ title, description, legend, empty, loading, children }) {
  return (
    <Card>
      <CardHeader title={title} description={description} action={legend} />
      {loading ? (
        <div className="flex h-[260px] w-full items-center justify-center">
          <Spinner size="md" />
        </div>
      ) : empty ? (
        <EmptyState title="No data yet" description="Data will appear here once records exist." />
      ) : (
        children
      )}
    </Card>
  );
}

/** Everything for one gender: boys and girls are never mixed in the same card or graph. */
function GenderSection({ gender, hideApplications, showBirthdays, dashboardPath }) {
  const section = SECTIONS[gender];
  const { data, isLoading } = useDashboardSummary({ gender });
  const stats = data?.stats;
  const loading = isLoading || !stats;

  const hostelData = (data?.occupancyByHostel || []).map((h) => ({
    name: h.code || h.name,
    fullName: h.name,
    occupied: h.occupied,
    vacant: h.available,
  }));
  const complaintData = (data?.complaintsByStatus || []).map((c) => ({ ...c, label: labelize(c.status) }));
  const complaintsTotal = complaintData.reduce((sum, c) => sum + c.count, 0);

  const capacityCards = [
    {
      label: 'Hostels',
      value: stats?.hostels,
      icon: Building,
      tone: section.tone,
      hint: `${stats?.rooms ?? 0} total rooms`,
      to: `${dashboardPath}/details?type=hostels&gender=${gender}`,
    },
    {
      label: 'Total beds',
      value: stats?.beds,
      icon: BedDouble,
      tone: section.tone,
      hint: `${stats?.maintenanceRooms ?? 0} rooms in maintenance`,
      to: `${dashboardPath}/details?type=beds&gender=${gender}`,
    },
    {
      label: 'Occupied beds',
      value: stats?.occupied,
      icon: UserCheck,
      tone: 'green',
      hint: `${stats?.occupancyRate ?? 0}% occupancy rate`,
      to: `${dashboardPath}/details?type=occupied&gender=${gender}`,
    },
    {
      label: 'Vacant beds',
      value: stats?.available,
      icon: BedSingle,
      tone: 'yellow',
      hint: `${stats?.students ?? 0} students total`,
      to: `${dashboardPath}/details?type=vacant&gender=${gender}`,
    },
  ];

  const opsCards = [
    {
      label: 'Students',
      value: stats?.students,
      icon: Users,
      tone: 'gray',
      hint: `${stats?.allocatedStudents ?? 0} allocated`,
      to: `${dashboardPath}/details?type=students&gender=${gender}`,
    },
    {
      label: 'Open complaints',
      value: stats?.openComplaints,
      icon: MessageSquareWarning,
      tone: 'red',
      hint: 'Needs attention',
      to: `${dashboardPath}/details?type=complaints&gender=${gender}`,
    },
    {
      label: 'Pending leaves',
      value: stats?.pendingLeaves,
      icon: CalendarDays,
      tone: 'indigo',
      hint: 'Awaiting review',
      to: `${dashboardPath}/details?type=leaves&gender=${gender}`,
    },
    {
      label: 'Students out',
      value: stats?.studentsOut,
      icon: Footprints,
      tone: 'gray',
      hint: `${stats?.pendingOutings ?? 0} requests pending`,
      to: `${dashboardPath}/details?type=outings&gender=${gender}`,
    },
    !hideApplications && {
      label: 'Booking requests',
      value: stats?.pendingApplications,
      icon: ClipboardCheck,
      tone: 'indigo',
      hint: 'First-year queue',
      to: `${dashboardPath}/details?type=applications&gender=${gender}`,
    },
    hideApplications && {
      label: 'Rooms',
      value: stats?.rooms,
      icon: DoorOpen,
      tone: 'gray',
      hint: `${stats?.maintenanceRooms ?? 0} maintenance`,
      to: `${dashboardPath}/details?type=rooms&gender=${gender}`,
    },
  ].filter(Boolean);

  return (
    <section aria-labelledby={`section-${gender}`} className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 pb-3">
        <div className="flex items-center gap-2.5 sm:gap-3">
          <span
            className={`h-2.5 w-2.5 shrink-0 rounded-full ${section.dot}`}
            style={{ boxShadow: `0 0 8px ${section.color.main}` }}
          />
          <h2 id={`section-${gender}`} className="text-base font-semibold tracking-tight text-slate-900 sm:text-lg">
            {section.title}
          </h2>
          {loading && <Spinner size="sm" />}
        </div>
        {!loading && (
          <div className="flex items-center gap-2.5 rounded-full border border-slate-200/80 bg-white px-3 py-1 text-xs font-medium text-slate-600 shadow-sm">
            <span className="font-semibold tabular-nums text-purple-700">{stats.occupancyRate ?? 0}%</span>
            <span>
              {stats.occupied}/{stats.beds} beds filled · {stats.available} vacant
            </span>
          </div>
        )}
      </div>

      {/* Tier 1: Primary Capacity Metric Strip */}
      <div className="grid grid-cols-1 divide-y divide-slate-200/70 overflow-hidden rounded-lg border border-slate-200/80 bg-white sm:grid-cols-2 sm:divide-x lg:grid-cols-4 lg:divide-y-0">
        {capacityCards.map((card) => (
          <StatCard key={card.label} {...card} value={card.value ?? 0} loading={loading} flat />
        ))}
      </div>

      {/* Tier 2: Main Analytics (8 cols) + Operations Queue (4 cols) */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <div className="xl:col-span-8">
          <ChartCard
            title="Occupancy by hostel"
            description="Occupied and vacant beds in each hostel"
            legend={
              <LegendChips
                items={[
                  { label: 'Occupied', color: section.color.main },
                  { label: 'Vacant', color: PALETTE.emerald.main },
                ]}
              />
            }
            loading={loading}
            empty={!loading && hostelData.length === 0}
          >
            <GlowAreaChart
              data={hostelData}
              xKey="name"
              labelFor={(row) => row.fullName}
              series={[
                { key: 'occupied', label: 'Occupied', color: section.color.main },
                { key: 'vacant', label: 'Vacant', color: PALETTE.emerald.main },
              ]}
            />
          </ChartCard>
        </div>

        <Card className="flex flex-col xl:col-span-4" padded={false}>
          <div className="border-b border-slate-100 px-5 py-4">
            <h3 className="text-[15px] font-semibold tracking-tight text-slate-900">Operations queue</h3>
            <p className="mt-0.5 text-xs text-slate-500">Live counts &amp; pending items</p>
          </div>
          <div className="flex-1 divide-y divide-slate-100">
            {opsCards.map(({ label, value, icon: QIcon, hint, to }) => (
              <Link
                key={label}
                to={to}
                className="group flex items-center gap-3.5 px-5 py-3.5 transition-colors hover:bg-slate-50/80"
              >
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-600 transition-colors group-hover:bg-purple-50 group-hover:text-purple-600">
                  <QIcon className="h-4 w-4" aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-slate-800 group-hover:text-slate-900">{label}</p>
                  {hint && <p className="truncate text-xs text-slate-500">{hint}</p>}
                </div>
                {loading ? (
                  <div className="skeleton h-5 w-8" />
                ) : (
                  <span className="text-base font-semibold tabular-nums text-slate-900">{value ?? 0}</span>
                )}
                <ChevronRight className="h-4 w-4 shrink-0 text-slate-300 transition-transform group-hover:translate-x-0.5 group-hover:text-purple-500" />
              </Link>
            ))}
          </div>
        </Card>
      </div>

      {/* Tier 3: Complaints (5 cols) + Beds by Room Type (7 cols) */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <div className="xl:col-span-5">
          <ChartCard
            title="Complaints by status"
            description={`${complaintsTotal} complaint${complaintsTotal === 1 ? '' : 's'} in total`}
            loading={loading}
            empty={!loading && complaintsTotal === 0}
          >
            <GlowLineChart
              data={complaintData}
              xKey="label"
              dataKey="count"
              label="Complaints"
              color={section.color.main}
              pointColor={(row) => STATUS_COLORS[row.status]}
            />
          </ChartCard>
        </div>
        <div className="xl:col-span-7">
          {loading ? (
            <BedTypesSkeleton color={section.color} />
          ) : (
            data && <BedTypes bedTypes={data.bedTypes || []} color={section.color} />
          )}
        </div>
      </div>

      {showBirthdays && data?.upcomingBirthdays && (
        <UpcomingBirthdays birthdays={data.upcomingBirthdays} color={section.color} />
      )}
    </section>
  );
}

function OrganisationsCard() {
  const { data } = useDashboardSummary({});
  const orgs = data?.organisations;
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <StatCard
        label="Organisations"
        value={orgs ? `${orgs.active}/${orgs.total}` : 0}
        icon={Building2}
        tone="indigo"
        hint="active / total"
        loading={!orgs}
      />
    </div>
  );
}

/**
 * Shared dashboard for org admins, hostel managers, wardens and the super admin.
 * Boys and girls are shown in separate sections (never mixed); the All / Male / Female toggle
 * picks which sections are shown. Hostel managers only ever see their own gender.
 */
export default function DashboardPage({
  showOrganisations = false,
  hideApplications = false,
  dashboardPath = '/admin/dashboard',
  children,
}) {
  const { filters, setFilters } = useUrlFilters(DEFAULTS);
  const { managedGender } = useAccess();
  const genders = managedGender ? [managedGender] : filters.gender ? [filters.gender] : ['male', 'female'];

  return (
    <div className="p-4 sm:p-6">
      {!managedGender && (
        <div className="mb-4 flex justify-end">
          <GenderFilter value={filters.gender} onChange={(gender) => setFilters({ gender })} />
        </div>
      )}
      {showOrganisations && (
        <div className="mb-6">
          <OrganisationsCard />
        </div>
      )}
      <div className="space-y-10">
        {genders.map((gender) => (
          <GenderSection
            key={gender}
            gender={gender}
            hideApplications={hideApplications}
            dashboardPath={dashboardPath}
            showBirthdays={true}
          />
        ))}
      </div>
      <UpcomingMeetingsCard className="mt-8" />
      {children}
    </div>
  );
}
