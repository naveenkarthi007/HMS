import { useState } from 'react';
import { Eye, History } from 'lucide-react';
import { useAuditLogs } from '../../hooks/useAuditLogs';
import { useOrganisations } from '../../hooks/useOrganisations';
import { useUrlFilters } from '../../hooks/useUrlFilters';
import FilterBar, { FilterSelect } from '../../components/filters/FilterBar';
import { ListCard, ListPage, PageHeader } from '../../components/ui/Card';
import Table from '../../components/ui/Table';
import Pagination from '../../components/ui/Pagination';
import Button from '../../components/ui/Button';
import Modal from '../../components/ui/Modal';
import Badge from '../../components/ui/Badge';
import { ROLE_LABELS, formatDateTime, labelize } from '../../lib/format';

const DEFAULTS = { page: 1, limit: 20, search: '', organisationId: '', entity: '', action: '' };

const ENTITY_OPTIONS = [
  { value: 'organisations', label: 'Organisations' },
  { value: 'hostels', label: 'Hostels' },
  { value: 'rooms', label: 'Rooms' },
  { value: 'students', label: 'Students' },
  { value: 'allocations', label: 'Allocations' },
  { value: 'wardens', label: 'Wardens' },
  { value: 'hostel_managers', label: 'Hostel managers' },
  { value: 'complaints', label: 'Complaints' },
  { value: 'disciplinary_issues', label: 'Discipline' },
  { value: 'leave_requests', label: 'Leaves' },
  { value: 'outing_requests', label: 'Outings' },
  { value: 'attendance', label: 'Attendance' },
  { value: 'notices', label: 'Notices' },
  { value: 'mess_menus', label: 'Mess menus' },
  { value: 'hostel_applications', label: 'Applications' },
  { value: 'users', label: 'Users / Auth' },
];

const ACTION_OPTIONS = [
  { value: 'create', label: 'Create' },
  { value: 'update', label: 'Update' },
  { value: 'delete', label: 'Delete' },
  { value: 'import', label: 'Import' },
  { value: 'allocate', label: 'Allocate' },
  { value: 'vacate', label: 'Vacate' },
  { value: 'assign_hostels', label: 'Assign hostels / rooms' },
  { value: 'mark_attendance', label: 'Mark attendance' },
  { value: 'login', label: 'Login' },
];

function actionTone(action = '') {
  if (/create|allocate|approve|open/.test(action)) return 'green';
  if (/delete|remove|vacate|reject|close/.test(action)) return 'red';
  if (/import/.test(action)) return 'blue';
  if (/login|logout/.test(action)) return 'gray';
  return 'indigo';
}

function formatMetaValue(val) {
  if (val === null || val === undefined) return '—';
  if (Array.isArray(val)) {
    if (!val.length) return 'None';
    if (typeof val[0] === 'object') return `${val.length} rule${val.length === 1 ? '' : 's'}`;
    return val.join(', ');
  }
  if (typeof val === 'object') return JSON.stringify(val);
  return String(val);
}

function AuditDetailModal({ entry, onClose }) {
  const entries = entry?.meta && typeof entry.meta === 'object' ? Object.entries(entry.meta) : [];
  return (
    <Modal open={Boolean(entry)} onClose={onClose} title="Audit log details">
      {entry && (
        <div className="space-y-4 text-sm">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={actionTone(entry.action)}>{labelize(entry.action)}</Badge>
            <span className="font-medium text-gray-900">
              {labelize(entry.entity)}
              {entry.entityId ? ` #${entry.entityId}` : ''}
            </span>
            <span className="ml-auto text-xs text-gray-400">{formatDateTime(entry.createdAt)}</span>
          </div>

          <dl className="grid grid-cols-2 gap-3 rounded-xl bg-gray-50 p-4 text-xs">
            <div>
              <dt className="text-gray-400">Actor</dt>
              <dd className="mt-0.5 font-medium text-gray-900">{entry.userName || 'System / Deleted'}</dd>
            </div>
            <div>
              <dt className="text-gray-400">Role</dt>
              <dd className="mt-0.5 text-gray-800">{ROLE_LABELS[entry.userRole] || '—'}</dd>
            </div>
            <div>
              <dt className="text-gray-400">Email</dt>
              <dd className="mt-0.5 text-gray-800">{entry.userEmail || '—'}</dd>
            </div>
            <div>
              <dt className="text-gray-400">Organisation</dt>
              <dd className="mt-0.5 text-gray-800">
                {entry.organisationName ? `${entry.organisationName} (${entry.organisationCode})` : 'Platform'}
              </dd>
            </div>
          </dl>

          {entries.length > 0 && (
            <div>
              <p className="mb-2 text-xs font-medium uppercase tracking-wide text-gray-500">Change Details</p>
              <dl className="divide-y divide-gray-100 rounded-xl border border-gray-200">
                {entries.map(([k, v]) => (
                  <div key={k} className="flex items-start justify-between gap-4 px-3.5 py-2 text-xs">
                    <dt className="font-medium text-gray-600">{labelize(k)}</dt>
                    <dd className="max-w-xs break-words text-right text-gray-900">{formatMetaValue(v)}</dd>
                  </div>
                ))}
              </dl>
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}

export default function AuditLogsPage() {
  const { filters, setFilters, resetFilters } = useUrlFilters(DEFAULTS);
  const { data, isLoading, isFetching } = useAuditLogs(filters);
  const { data: orgsData } = useOrganisations({ limit: 100 });
  const [selected, setSelected] = useState(null);
  const orgOptions = (orgsData?.data || []).map((o) => ({ value: String(o.id), label: `${o.name} (${o.code})` }));

  const columns = [
    {
      key: 'createdAt',
      header: 'Time',
      render: (a) => <span className="whitespace-nowrap text-xs text-gray-500">{formatDateTime(a.createdAt)}</span>,
    },
    {
      key: 'userName',
      header: 'User',
      render: (a) => (
        <div>
          <p className="font-medium text-gray-900">{a.userName || 'System / Deleted'}</p>
          <p className="text-xs text-gray-500">{ROLE_LABELS[a.userRole] || '—'}</p>
        </div>
      ),
    },
    {
      key: 'action',
      header: 'Action',
      render: (a) => <Badge tone={actionTone(a.action)}>{labelize(a.action)}</Badge>,
    },
    {
      key: 'entity',
      header: 'Module / Record',
      render: (a) => (
        <span className="text-sm text-gray-800">
          {labelize(a.entity)}
          {a.entityId ? <span className="text-gray-400"> #{a.entityId}</span> : ''}
        </span>
      ),
    },
    {
      key: 'organisationCode',
      header: 'Organisation',
      render: (a) =>
        a.organisationCode ? (
          <Badge tone="gray">{a.organisationCode}</Badge>
        ) : (
          <span className="text-xs text-gray-400">Platform</span>
        ),
    },
    {
      key: 'actions',
      header: <span className="sr-only">Inspect</span>,
      className: 'text-right',
      render: (a) => (
        <Button variant="ghost" size="icon" title="Inspect details" onClick={() => setSelected(a)}>
          <Eye className="h-4 w-4" />
        </Button>
      ),
    },
  ];

  return (
    <ListPage>
      <PageHeader
        title="Audit logs"
        description="Clean database edit and activity trail across all organisations. Visible to Platform Administration only."
      />
      <ListCard>
        <FilterBar
          filters={filters}
          setFilters={setFilters}
          resetFilters={resetFilters}
          showGender={false}
          searchPlaceholder="User, action, module"
        >
          <FilterSelect
            value={filters.organisationId}
            onChange={(organisationId) => setFilters({ organisationId })}
            allLabel="All organisations"
            options={orgOptions}
          />
          <FilterSelect
            value={filters.entity}
            onChange={(entity) => setFilters({ entity })}
            allLabel="All modules"
            options={ENTITY_OPTIONS}
          />
          <FilterSelect
            value={filters.action}
            onChange={(action) => setFilters({ action })}
            allLabel="All actions"
            options={ACTION_OPTIONS}
          />
        </FilterBar>
        <Table
          columns={columns}
          rows={data?.data}
          loading={isLoading || isFetching}
          emptyIcon={History}
          emptyTitle="No audit logs found"
        />
        <Pagination
          meta={data?.meta}
          onPageChange={(page) => setFilters({ page })}
          onLimitChange={(limit) => setFilters({ limit })}
        />
      </ListCard>
      <AuditDetailModal entry={selected} onClose={() => setSelected(null)} />
    </ListPage>
  );
}
