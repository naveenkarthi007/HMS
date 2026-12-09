import {
  BedDouble,
  BedSingle,
  Building,
  Building2,
  Cake,
  CalendarDays,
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
import Card, { CardHeader, PageHeader } from '../../components/ui/Card';
import StatCard from '../../components/ui/StatCard';
import EmptyState from '../../components/ui/EmptyState';
import { Spinner } from '../../components/ui/Spinner';
import { GlowAreaChart, GlowLineChart, LegendChips, PALETTE, ProgressRing } from '../../components/charts/GlowCharts';
import { formatDate, labelize } from '../../lib/format';
import UpcomingMeetingsCard from '../meetings/UpcomingMeetingsCard';

const DEFAULTS = { gender: '' };

const SECTIONS = {
  male: {
    title: 'Boys hostels',
    short: 'Boys',
    color: PALETTE.boys,
    tone: 'blue',
    dot: 'bg-blue-500',
    ring: 'ring-blue-100',
  },
  female: {
    title: 'Girls hostels',
    short: 'Girls',
    color: PALETTE.girls,
    tone: 'pink',
    dot: 'bg-pink-500',
    ring: 'ring-pink-100',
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
  return (
    <Card>
      <CardHeader
        title="Beds by room type"
        description={`${totalBeds} beds in total · ${totalVacant} vacant`}
        action={<LegendChips items={[{ label: 'Occupied share', color: color.main }]} />}
      />
      <div className="grid grid-cols-1 gap-6 sm:grid-cols-3">
        {bedTypes.map((t) => (
          <div
            key={t.roomType}
            className="rounded-2xl border border-gray-100 bg-gradient-to-b from-white to-gray-50/60 p-4"
          >
            <ProgressRing
              value={t.occupied}
              total={t.beds}
              color={color}
              label={`${ROOM_TYPE_LABEL[t.roomType]} rooms`}
              sublabel={`${t.rooms} room${t.rooms === 1 ? '' : 's'}`}
            />
            <dl className="mt-4 grid grid-cols-3 gap-2 text-center text-xs">
              <div>
                <dt className="text-gray-400">Beds</dt>
                <dd className="text-base font-semibold tabular-nums text-gray-900">{t.beds}</dd>
              </div>
              <div>
                <dt className="text-gray-400">Occupied</dt>
                <dd className="text-base font-semibold tabular-nums text-gray-900">{t.occupied}</dd>
              </div>
              <div>
                <dt className="text-gray-400">Vacant</dt>
                <dd className="text-base font-semibold tabular-nums text-emerald-600">{t.vacant}</dd>
              </div>
            </dl>
          </div>
        ))}
      </div>
    </Card>
  );
}

function BedTypesSkeleton({ color }) {
  return (
    <Card>
      <CardHeader
        title="Beds by room type"
        description="Loading bed occupancy..."
        action={<LegendChips items={[{ label: 'Occupied share', color: color.main }]} />}
      />
      <div className="grid grid-cols-1 gap-6 sm:grid-cols-3">
        {[1, 2, 3].map((i) => (
          <div
            key={i}
            className="rounded-2xl border border-gray-100 bg-gradient-to-b from-white to-gray-50/60 p-4"
          >
            <div className="flex flex-col items-center text-center">
              <div className="skeleton h-24 w-24 rounded-full sm:h-28 sm:w-28" />
              <div className="skeleton mt-3 h-4 w-20" />
              <div className="skeleton mt-1 h-3 w-14" />
            </div>
            <div className="mt-4 grid grid-cols-3 gap-2">
              <div className="skeleton h-8 w-full" />
              <div className="skeleton h-8 w-full" />
              <div className="skeleton h-8 w-full" />
            </div>
          </div>
        ))}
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

  const cards = [
    {
      label: 'Hostels',
      value: stats?.hostels,
      icon: Building,
      tone: section.tone,
      to: `${dashboardPath}/details?type=hostels&gender=${gender}`,
    },
    {
      label: 'Rooms',
      value: stats?.rooms,
      icon: DoorOpen,
      tone: 'gray',
      hint: `${stats?.maintenanceRooms ?? 0} under maintenance`,
      to: `${dashboardPath}/details?type=rooms&gender=${gender}`,
    },
    {
      label: 'Beds',
      value: stats?.beds,
      icon: BedDouble,
      tone: section.tone,
      to: `${dashboardPath}/details?type=beds&gender=${gender}`,
    },
    {
      label: 'Occupied',
      value: stats?.occupied,
      icon: UserCheck,
      tone: 'green',
      hint: `${stats?.occupancyRate ?? 0}% occupancy`,
      to: `${dashboardPath}/details?type=occupied&gender=${gender}`,
    },
    {
      label: 'Vacant beds',
      value: stats?.available,
      icon: BedSingle,
      tone: 'yellow',
      to: `${dashboardPath}/details?type=vacant&gender=${gender}`,
    },
    {
      label: 'Open complaints',
      value: stats?.openComplaints,
      icon: MessageSquareWarning,
      tone: 'red',
      to: `${dashboardPath}/details?type=complaints&gender=${gender}`,
    },
    {
      label: 'Pending leaves',
      value: stats?.pendingLeaves,
      icon: CalendarDays,
      tone: 'indigo',
      to: `${dashboardPath}/details?type=leaves&gender=${gender}`,
    },
    {
      label: 'Students out',
      value: stats?.studentsOut,
      icon: Footprints,
      tone: 'gray',
      hint: `${stats?.pendingOutings ?? 0} outing requests pending`,
      to: `${dashboardPath}/details?type=outings&gender=${gender}`,
    },
    !hideApplications && {
      label: 'Booking requests',
      value: stats?.pendingApplications,
      icon: ClipboardCheck,
      tone: 'indigo',
      hint: 'first-year applications pending',
      to: `${dashboardPath}/details?type=applications&gender=${gender}`,
    },
    {
      label: 'Students',
      value: stats?.students,
      icon: Users,
      tone: 'gray',
      hint: `${stats?.allocatedStudents ?? 0} with a room`,
      to: `${dashboardPath}/details?type=students&gender=${gender}`,
    },
  ].filter(Boolean);

  return (
    <section aria-labelledby={`section-${gender}`} className="space-y-6">
      <div
        className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-white px-4 py-3 shadow-soft ring-1 sm:px-5 ${section.ring}`}
      >
        <div className="flex items-center gap-2.5 sm:gap-3">
          <span
            className={`h-3 w-3 shrink-0 rounded-full ${section.dot}`}
            style={{ boxShadow: `0 0 10px ${section.color.main}` }}
          />
          <h2 id={`section-${gender}`} className="text-base font-semibold text-gray-900 sm:text-lg">
            {section.title}
          </h2>
          {loading && <Spinner size="sm" />}
        </div>
        {!loading && (
          <span className="text-xs text-gray-500 sm:text-sm">
            {stats.occupied} of {stats.beds} beds filled · {stats.available} vacant
          </span>
        )}
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-5">
        {cards.map((card) => (
          <StatCard key={card.label} {...card} value={card.value ?? 0} loading={loading} />
        ))}
      </div>

      {loading ? (
        <BedTypesSkeleton color={section.color} />
      ) : (
        data && <BedTypes bedTypes={data.bedTypes || []} color={section.color} />
      )}

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-5">
        <div className="xl:col-span-3">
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
        <div className="xl:col-span-2">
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
  title = 'Dashboard',
  description = 'Occupancy, beds, complaints and requests — boys and girls shown separately.',
  showOrganisations = false,
  hideApplications = false,
  dashboardPath = '/admin/dashboard',
  children,
}) {
  const { filters, setFilters } = useUrlFilters(DEFAULTS);
  const { managedGender } = useAccess();
  const genders = managedGender ? [managedGender] : filters.gender ? [filters.gender] : ['male', 'female'];

  return (
    <div>
      <PageHeader
        title={title}
        description={description}
        actions={
          !managedGender && <GenderFilter value={filters.gender} onChange={(gender) => setFilters({ gender })} />
        }
      />
      <UpcomingMeetingsCard className="mb-6" />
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
      {children}
    </div>
  );
}
