import { useNavigate } from 'react-router-dom';
import { FileBarChart } from 'lucide-react';
import { useUrlFilters } from '../../hooks/useUrlFilters';
import { useReportPeople } from '../../hooks/useReports';
import { useAuth } from '../../context/AuthContext';
import FilterBar, { FilterSelect } from '../../components/filters/FilterBar';
import { ListCard, ListPage, PageHeader } from '../../components/ui/Card';
import Table from '../../components/ui/Table';
import Pagination from '../../components/ui/Pagination';
import Badge from '../../components/ui/Badge';

const DEFAULTS = { page: 1, limit: 10, search: '', role: '', gender: '' };
const ROLE_OPTIONS = [
  { value: 'student', label: 'Students' },
  { value: 'warden', label: 'Wardens' },
  { value: 'caretaker', label: 'Caretakers' },
  { value: 'mess_manager', label: 'Mess managers' },
  { value: 'boys_hostel_manager', label: "Boys' hostel managers", adminOnly: true },
  { value: 'girls_hostel_manager', label: "Girls' hostel managers", adminOnly: true },
];

/** Pick a person to see (and export) their full record. */
export default function ReportsPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { filters, setFilters, resetFilters } = useUrlFilters(DEFAULTS);
  const { data, isLoading, isFetching } = useReportPeople(filters);
  const isManager = ['boys_hostel_manager', 'girls_hostel_manager'].includes(user?.role);

  const columns = [
    {
      key: 'name',
      header: 'Name',
      render: (p) => (
        <div>
          <p className="font-medium text-gray-900">{p.name}</p>
          <p className="text-xs text-gray-500">{p.email}</p>
        </div>
      ),
    },
    { key: 'role', header: 'Role', render: (p) => <Badge tone="indigo">{p.roleLabel}</Badge> },
    {
      key: 'details',
      header: 'Details',
      render: (p) =>
        p.role === 'student' ? (
          <span className="block min-w-[13rem] text-xs text-gray-600">
            {p.registerNo}
            {p.year ? ` · Year ${p.year}` : ''}
            {p.department ? ` · ${p.department}` : ''}
            <span className="block">{p.hostelName ? `${p.hostelName} · Room ${p.roomNumber}` : 'Not allocated'}</span>
          </span>
        ) : (
          '—'
        ),
    },
    {
      key: 'status',
      header: 'Account',
      render: (p) => (p.isActive ? <Badge tone="green">Active</Badge> : <Badge>Inactive</Badge>),
    },
  ];

  return (
    <ListPage>
      <PageHeader
        title="Reports"
        description={
          isManager
            ? 'Full records of the students and staff on your side. Open a person to view or export their report.'
            : 'Full records of every student and staff member. Open a person to view or export their report.'
        }
      />
      <ListCard>
        <FilterBar
          filters={filters}
          setFilters={setFilters}
          resetFilters={resetFilters}
          searchPlaceholder="Name, email, roll number"
          showGender={!isManager}
        >
          <FilterSelect
            value={filters.role}
            onChange={(role) => setFilters({ role })}
            allLabel="Everyone"
            options={ROLE_OPTIONS.filter((o) => !(isManager && o.adminOnly))}
          />
        </FilterBar>
        <Table
          columns={columns}
          rows={data?.data}
          loading={isLoading || isFetching}
          onRowClick={(p) => navigate(`/admin/reports/${p.id}`)}
          emptyIcon={FileBarChart}
          emptyTitle="Nobody found"
        />
        <Pagination
          meta={data?.meta}
          onPageChange={(page) => setFilters({ page })}
          onLimitChange={(limit) => setFilters({ limit })}
        />
      </ListCard>
    </ListPage>
  );
}
