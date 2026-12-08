import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  ArrowRight,
  BedDouble,
  Building2,
  Download,
  Eye,
  History,
  ShieldCheck,
  UserCog,
  Users,
  UserRound,
} from 'lucide-react';
import { useDashboardSummary, usePlatformOverview } from '../../hooks/useDashboard';
import { usePlatformView } from '../../context/PlatformViewContext';
import Card, { CardHeader, PageHeader } from '../../components/ui/Card';
import StatCard from '../../components/ui/StatCard';
import Button from '../../components/ui/Button';
import Badge, { StatusBadge } from '../../components/ui/Badge';
import OccupancyBar from '../../components/ui/OccupancyBar';
import EmptyState from '../../components/ui/EmptyState';
import GenderFilter from '../../components/filters/GenderFilter';
import { GlowAreaChart, GlowLineChart, LegendChips, PALETTE, ProgressRing } from '../../components/charts/GlowCharts';
import { ROLE_LABELS, formatDateTime, labelize } from '../../lib/format';
import OrganisationExportModal from './OrganisationExportModal';

const ROLE_ICONS = {
  super_admin: ShieldCheck,
  org_admin: UserCog,
  boys_hostel_manager: UserCog,
  girls_hostel_manager: UserCog,
  warden: Users,
  student: UserRound,
};

const ACTION_TONE = (action = '') => {
  if (/create|allocate|approve|open/.test(action)) return 'green';
  if (/delete|remove|vacate|reject|close/.test(action)) return 'red';
  if (/import/.test(action)) return 'blue';
  if (/login|logout/.test(action)) return 'gray';
  return 'indigo';
};

const ROOM_TYPE_LABEL = { single: 'Single', double: 'Double', quad: 'Quad' };

const SECTIONS = {
  male: { title: 'Boys Hostels', color: PALETTE.boys, dot: 'bg-blue-500', ring: 'ring-blue-100' },
  female: { title: 'Girls Hostels', color: PALETTE.girls, dot: 'bg-pink-500', ring: 'ring-pink-100' },
};

const STATUS_COLORS = { open: '#f43f5e', in_progress: '#f59e0b', resolved: '#10b981', closed: '#94a3b8' };

function Pending({ value, tone }) {
  return value ? <Badge tone={tone}>{value}</Badge> : <span className="text-gray-300">0</span>;
}

function GenderOverviewCard({ gender }) {
  const section = SECTIONS[gender];
  const { data, isLoading } = useDashboardSummary({ gender });
  const stats = data?.stats;
  const hostelData = (data?.occupancyByHostel || []).map((h) => ({
    name: h.code || h.name,
    fullName: h.name,
    occupied: h.occupied,
    vacant: h.available,
  }));
  const complaintData = (data?.complaintsByStatus || []).map((c) => ({ ...c, label: labelize(c.status) }));
  const complaintsTotal = complaintData.reduce((sum, c) => sum + c.count, 0);
  const bedTypes = data?.bedTypes || [];

  return (
    <Card className={`ring-1 ${section.ring}`}>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 pb-4">
        <div className="flex items-center gap-2.5">
          <span
            className={`h-3 w-3 rounded-full ${section.dot}`}
            style={{ boxShadow: `0 0 8px ${section.color.main}` }}
          />
          <h2 className="text-base font-semibold text-gray-900">{section.title}</h2>
        </div>
        {!isLoading && stats && (
          <div className="flex flex-wrap items-center gap-3 text-xs text-gray-500">
            <span>{stats.hostels} hostels</span>
            <span>·</span>
            <span>{stats.rooms} rooms</span>
            <span>·</span>
            <span>
              <strong className="text-gray-900">{stats.occupied}</strong>/{stats.beds} beds ({stats.occupancyRate}%)
            </span>
            <span>·</span>
            <span>
              <strong className="text-gray-900">{stats.students}</strong> students
            </span>
          </div>
        )}
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl bg-gray-50 p-3">
          <p className="text-xs text-gray-500">Occupied beds</p>
          <p className="mt-1 text-lg font-semibold tabular-nums text-gray-900">{stats?.occupied ?? 0}</p>
        </div>
        <div className="rounded-xl bg-gray-50 p-3">
          <p className="text-xs text-gray-500">Vacant beds</p>
          <p className="mt-1 text-lg font-semibold tabular-nums text-emerald-600">{stats?.available ?? 0}</p>
        </div>
        <div className="rounded-xl bg-gray-50 p-3">
          <p className="text-xs text-gray-500">Open complaints</p>
          <p className="mt-1 text-lg font-semibold tabular-nums text-rose-600">{stats?.openComplaints ?? 0}</p>
        </div>
        <div className="rounded-xl bg-gray-50 p-3">
          <p className="text-xs text-gray-500">Pending leaves</p>
          <p className="mt-1 text-lg font-semibold tabular-nums text-amber-600">{stats?.pendingLeaves ?? 0}</p>
        </div>
      </div>

      {bedTypes.length > 0 && (
        <div className="mt-5 grid grid-cols-3 gap-3">
          {bedTypes.map((t) => (
            <div key={t.roomType} className="rounded-xl border border-gray-100 p-3 text-center">
              <ProgressRing
                value={t.occupied}
                total={t.beds}
                color={section.color}
                label={ROOM_TYPE_LABEL[t.roomType]}
                sublabel={`${t.rooms} rms`}
              />
              <p className="mt-2 text-xs text-gray-500">
                {t.occupied}/{t.beds} beds · <span className="text-emerald-600">{t.vacant} free</span>
              </p>
            </div>
          ))}
        </div>
      )}

      <div className="mt-6 grid grid-cols-1 gap-5 lg:grid-cols-2">
        <div>
          <div className="mb-2 flex items-center justify-between">
            <p className="text-xs font-medium uppercase tracking-wide text-gray-500">Occupancy by hostel</p>
            <LegendChips
              items={[
                { label: 'Occupied', color: section.color.main },
                { label: 'Vacant', color: PALETTE.emerald.main },
              ]}
            />
          </div>
          {hostelData.length === 0 ? (
            <EmptyState title="No hostels yet" />
          ) : (
            <GlowAreaChart
              data={hostelData}
              xKey="name"
              labelFor={(row) => row.fullName}
              series={[
                { key: 'occupied', label: 'Occupied', color: section.color.main },
                { key: 'vacant', label: 'Vacant', color: PALETTE.emerald.main },
              ]}
            />
          )}
        </div>
        <div>
          <div className="mb-2 flex items-center justify-between">
            <p className="text-xs font-medium uppercase tracking-wide text-gray-500">Complaints ({complaintsTotal})</p>
          </div>
          {complaintsTotal === 0 ? (
            <EmptyState title="No complaints" />
          ) : (
            <GlowLineChart
              data={complaintData}
              xKey="label"
              dataKey="count"
              label="Complaints"
              color={section.color.main}
              pointColor={(row) => STATUS_COLORS[row.status]}
            />
          )}
        </div>
      </div>
    </Card>
  );
}

function OrganisationCardSkeleton() {
  return (
    <Card className="flex flex-col justify-between">
      <div className="flex items-start justify-between gap-3 border-b border-gray-100 pb-4">
        <div className="flex items-center gap-3">
          <div className="skeleton h-10 w-10 rounded-xl" />
          <div>
            <div className="skeleton h-4 w-32" />
            <div className="skeleton mt-1.5 h-3.5 w-20" />
          </div>
        </div>
        <div className="skeleton h-8 w-20 rounded-lg" />
      </div>
      <div className="mt-4 space-y-2">
        <div className="skeleton h-3 w-full" />
        <div className="skeleton h-2 w-full rounded-full" />
      </div>
      <div className="mt-4 grid grid-cols-2 gap-2.5">
        <div className="skeleton h-16 rounded-xl" />
        <div className="skeleton h-16 rounded-xl" />
      </div>
      <div className="mt-3 grid grid-cols-3 gap-2">
        <div className="skeleton h-12 rounded-xl" />
        <div className="skeleton h-12 rounded-xl" />
        <div className="skeleton h-12 rounded-xl" />
      </div>
    </Card>
  );
}

function OrganisationsSection({ organisations = [], loading }) {
  const { enter } = usePlatformView();

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-gray-900">Organisations</h2>
          <p className="text-sm text-gray-500">
            Live metrics per organisation. Click Manage to work inside an organisation.
          </p>
        </div>
        <Link
          to="/super/organisations"
          className="inline-flex items-center gap-1 text-xs font-medium text-primary-600 hover:text-primary-700"
        >
          All organisations
          <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          <OrganisationCardSkeleton />
          <OrganisationCardSkeleton />
          <OrganisationCardSkeleton />
        </div>
      ) : organisations.length === 0 ? (
        <Card>
          <EmptyState icon={Building2} title="No organisations yet" />
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {organisations.map((o) => (
            <Card key={o.id} className="flex flex-col justify-between">
              <div>
                <div className="flex items-start justify-between gap-3 border-b border-gray-100 pb-4">
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary-50 text-primary-600">
                      <Building2 className="h-5 w-5" />
                    </div>
                    <div className="min-w-0">
                      <h3 className="truncate text-sm font-semibold text-gray-900">{o.name}</h3>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5">
                        <Badge tone="gray">{o.code}</Badge>
                        <StatusBadge status={o.isActive ? 'active' : 'inactive'} />
                      </div>
                    </div>
                  </div>
                  <Button variant="secondary" size="sm" icon={Eye} onClick={() => enter(o)}>
                    Manage
                  </Button>
                </div>

                <div className="mt-4">
                  <div className="mb-1.5 flex items-center justify-between text-xs">
                    <span className="font-medium text-gray-500">Occupancy</span>
                    <span className="tabular-nums text-gray-500">
                      <strong className="text-gray-900">{o.occupancyRate}%</strong> · {o.available} free · {o.rooms}{' '}
                      rooms
                    </span>
                  </div>
                  <OccupancyBar occupied={o.occupied} capacity={o.beds} />
                </div>

                <div className="mt-4 grid grid-cols-2 gap-2.5">
                  <div className="rounded-xl bg-gray-50 p-3">
                    <p className="text-xs text-gray-500">Hostels</p>
                    <p className="mt-0.5 text-lg font-semibold tabular-nums text-gray-900">{o.hostels}</p>
                    <p className="mt-0.5 text-xs text-gray-500">
                      <span className="text-blue-600">{o.maleHostels} Boys</span> ·{' '}
                      <span className="text-pink-600">{o.femaleHostels} Girls</span>
                    </p>
                  </div>
                  <div className="rounded-xl bg-gray-50 p-3">
                    <p className="text-xs text-gray-500">Students</p>
                    <p className="mt-0.5 text-lg font-semibold tabular-nums text-gray-900">{o.students}</p>
                    <p className="mt-0.5 text-xs text-gray-500">
                      <span className="text-blue-600">{o.maleStudents} Boys</span> ·{' '}
                      <span className="text-pink-600">{o.femaleStudents} Girls</span>
                    </p>
                  </div>
                </div>

                <div className="mt-2.5 grid grid-cols-3 gap-2">
                  <div className="rounded-xl bg-gray-50 px-2.5 py-2 text-center">
                    <p className="text-[11px] text-gray-500">Complaints</p>
                    <div className="mt-1 flex justify-center">
                      <Pending value={o.openComplaints} tone="red" />
                    </div>
                  </div>
                  <div className="rounded-xl bg-gray-50 px-2.5 py-2 text-center">
                    <p className="text-[11px] text-gray-500">Leaves</p>
                    <div className="mt-1 flex justify-center">
                      <Pending value={o.pendingLeaves} tone="yellow" />
                    </div>
                  </div>
                  <div className="rounded-xl bg-gray-50 px-2.5 py-2 text-center">
                    <p className="text-[11px] text-gray-500">Out now</p>
                    <div className="mt-1 flex justify-center">
                      <Pending value={o.studentsOut} tone="blue" />
                    </div>
                  </div>
                </div>
              </div>

              <div className="mt-3.5 flex items-center justify-between border-t border-gray-100 pt-3 text-xs text-gray-500">
                <span>
                  {o.admins} admin{o.admins === 1 ? '' : 's'} · {o.wardens} warden{o.wardens === 1 ? '' : 's'}
                </span>
                <span className="tabular-nums">
                  {o.occupied}/{o.beds} beds
                </span>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

function UsersByRole({ rows, loading }) {
  const totalUsers = rows.reduce((sum, r) => sum + Number(r.total || 0), 0);
  const activeUsers = rows.reduce((sum, r) => sum + Number(r.active || 0), 0);

  return (
    <Card className="flex h-full flex-col justify-between">
      <div>
        <CardHeader
          title="Platform users"
          description="Active and total accounts by role"
          action={
            !loading && totalUsers > 0 ? (
              <Badge tone="indigo">
                {activeUsers}/{totalUsers} active
              </Badge>
            ) : null
          }
        />
        {loading ? (
          <ul className="space-y-3">
            {[0, 1, 2, 3].map((i) => (
              <li key={i} className="flex items-center gap-3">
                <div className="skeleton h-9 w-9 rounded-lg" />
                <div className="skeleton h-4 flex-1" />
                <div className="skeleton h-4 w-8" />
              </li>
            ))}
          </ul>
        ) : rows.length === 0 ? (
          <EmptyState icon={Users} title="No users yet" />
        ) : (
          <ul className="space-y-2.5">
            {rows.map((r) => {
              const Icon = ROLE_ICONS[r.role] || Users;
              return (
                <li key={r.role} className="flex items-center gap-3 rounded-xl bg-gray-50 px-3 py-2">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white text-gray-600 shadow-sm">
                    <Icon className="h-4 w-4" />
                  </span>
                  <span className="min-w-0 flex-1 truncate text-sm font-medium text-gray-700">
                    {ROLE_LABELS[r.role] || labelize(r.role)}
                  </span>
                  <span className="text-sm font-semibold tabular-nums text-gray-900">{r.total}</span>
                  {r.active !== r.total && <Badge tone="gray">{r.total - r.active} inactive</Badge>}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </Card>
  );
}

function RecentActivity({ rows, loading }) {
  const recentRows = rows.slice(0, 5);

  return (
    <Card className="flex h-full flex-col">
      <CardHeader
        title="Recent audit logs"
        description="Latest 5 edits and actions across the platform"
        action={
          <Link
            to="/super/audit-logs"
            className="inline-flex items-center gap-1 text-xs font-medium text-primary-600 hover:text-primary-700"
          >
            Full audit log
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        }
      />
      {loading ? (
        <ul className="space-y-2.5">
          {[0, 1, 2, 3, 4].map((i) => (
            <li key={i} className="flex items-center justify-between gap-4 rounded-xl bg-gray-50 px-3.5 py-2.5">
              <div className="space-y-1.5">
                <div className="skeleton h-4 w-48" />
                <div className="skeleton h-3 w-32" />
              </div>
              <div className="skeleton h-3 w-24" />
            </li>
          ))}
        </ul>
      ) : recentRows.length === 0 ? (
        <EmptyState icon={Activity} title="No activity yet" />
      ) : (
        <ul className="space-y-2">
          {recentRows.map((a) => (
            <li
              key={a.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-gray-50 px-3.5 py-2.5 text-sm"
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium text-gray-900">{a.userName || 'System'}</span>
                  <Badge tone={ACTION_TONE(a.action)}>{labelize(a.action)}</Badge>
                  <span className="text-gray-600">
                    {labelize(a.entity)}
                    {a.entityId ? ` #${a.entityId}` : ''}
                  </span>
                </div>
                <p className="mt-0.5 text-xs text-gray-500">
                  {a.organisationCode || 'Platform'} · {ROLE_LABELS[a.userRole] || '—'}
                </p>
              </div>
              <span className="shrink-0 text-xs tabular-nums text-gray-400">{formatDateTime(a.createdAt)}</span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

export default function SuperAdminDashboardPage() {
  const { data, isLoading } = usePlatformOverview();
  const { data: summary } = useDashboardSummary({});
  const [genderFilter, setGenderFilter] = useState('');
  const [exportOpen, setExportOpen] = useState(false);

  const orgs = data?.organisations ?? [];
  const activeOrgs = orgs.filter((o) => o.isActive).length;
  const totalStudents = orgs.reduce((s, o) => s + Number(o.students || 0), 0);
  const maleStudents = orgs.reduce((s, o) => s + Number(o.maleStudents || 0), 0);
  const femaleStudents = orgs.reduce((s, o) => s + Number(o.femaleStudents || 0), 0);
  const stats = summary?.stats;

  const gendersToShow = genderFilter ? [genderFilter] : ['male', 'female'];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Platform administration"
        description="Full platform visibility across organisations, boys & girls hostels, students, and audit logs."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="secondary" icon={Download} onClick={() => setExportOpen(true)}>
              Export
            </Button>
            <Link to="/super/audit-logs">
              <Button variant="secondary" icon={History}>
                Audit logs
              </Button>
            </Link>
          </div>
        }
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Organisations"
          value={`${activeOrgs} / ${orgs.length}`}
          icon={Building2}
          tone="indigo"
          hint="active / total"
          loading={isLoading}
        />
        <StatCard
          label="Hostels & Rooms"
          value={stats?.hostels ?? 0}
          icon={Building2}
          tone="blue"
          hint={`${stats?.rooms ?? 0} rooms total`}
          loading={!stats}
        />
        <StatCard
          label="Students"
          value={totalStudents}
          icon={Users}
          tone="green"
          hint={`${maleStudents} boys · ${femaleStudents} girls`}
          loading={isLoading}
        />
        <StatCard
          label="Bed Occupancy"
          value={`${stats?.occupancyRate ?? 0}%`}
          icon={BedDouble}
          tone="yellow"
          hint={`${stats?.occupied ?? 0} of ${stats?.beds ?? 0} beds filled`}
          loading={!stats}
        />
      </div>

      <OrganisationsSection organisations={orgs} loading={isLoading} />

      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-gray-900">Boys &amp; Girls Breakdown</h2>
            <p className="text-sm text-gray-500">Separate occupancy, bed types, and complaint metrics by gender.</p>
          </div>
          <GenderFilter value={genderFilter} onChange={setGenderFilter} />
        </div>
        <div className={`grid grid-cols-1 gap-6 ${gendersToShow.length === 2 ? 'xl:grid-cols-2' : ''}`}>
          {gendersToShow.map((g) => (
            <GenderOverviewCard key={g} gender={g} />
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <UsersByRole rows={data?.usersByRole ?? []} loading={isLoading} />
        <div className="lg:col-span-2">
          <RecentActivity rows={data?.recentActivity ?? []} loading={isLoading} />
        </div>
      </div>

      <OrganisationExportModal open={exportOpen} onClose={() => setExportOpen(false)} organisations={orgs} />
    </div>
  );
}
