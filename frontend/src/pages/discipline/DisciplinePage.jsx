import { useState } from 'react';
import { Eye, Gavel, Plus } from 'lucide-react';
import { useDisciplinaryIssues } from '../../hooks/useDiscipline';
import { useHostelOptions } from '../../hooks/useHostels';
import { useUrlFilters } from '../../hooks/useUrlFilters';
import { useAccess } from '../../hooks/useAccess';
import FilterBar, { FilterSelect } from '../../components/filters/FilterBar';
import { ListCard, ListPage, PageHeader } from '../../components/ui/Card';
import Table, { useRowSelection } from '../../components/ui/Table';
import Pagination from '../../components/ui/Pagination';
import Button from '../../components/ui/Button';
import { StatusBadge } from '../../components/ui/Badge';
import ImportExportActions from '../../components/ui/ImportExportActions';
import PlaceCell from '../../components/ui/PlaceCell';
import NewIssueModal from '../../components/discipline/NewIssueModal';
import IssueDetailsModal from '../../components/discipline/IssueDetailsModal';
import { DISCIPLINE_CATEGORIES, DISCIPLINE_STATUSES } from '../../lib/constants';
import { formatDate, ROLE_LABELS, toOptions } from '../../lib/format';

const DEFAULTS = { page: 1, limit: 10, search: '', gender: '', hostelId: '', status: '', category: '' };
const categoryLabel = (value) => DISCIPLINE_CATEGORIES.find((c) => c.value === value)?.label ?? value;

/** Shared by caretakers, wardens, managers and admins; the API limits each to the students they look after and to
 * the issues they added. */
export default function DisciplinePage() {
  const { managedGender } = useAccess();
  const { filters, setFilters, resetFilters } = useUrlFilters(DEFAULTS);
  const selection = useRowSelection(filters);
  const effectiveGender = managedGender || filters.gender;
  const { data, isLoading, isFetching } = useDisciplinaryIssues(filters);
  const { options: hostelOptions } = useHostelOptions(effectiveGender);
  const [createOpen, setCreateOpen] = useState(false);
  const [openId, setOpenId] = useState(null);

  const columns = [
    {
      key: 'issue',
      header: 'Issue',
      render: (d) => (
        <div className="md:max-w-[14rem] 2xl:max-w-xs">
          <p className="truncate font-medium text-gray-900">{categoryLabel(d.category)}</p>
          <p className="truncate text-xs text-gray-500">{d.description}</p>
        </div>
      ),
    },
    {
      key: 'student',
      header: 'Student',
      render: (d) => (
        <div>
          <p className="md:whitespace-nowrap">{d.studentName}</p>
          <p className="text-xs text-gray-500">{d.registerNo}</p>
        </div>
      ),
    },
    {
      key: 'hostel',
      header: 'Hostel / Room',
      render: (d) => (
        <PlaceCell hostelName={d.hostelName} roomNumber={d.roomNumber} />
      ),
    },
    { key: 'status', header: 'Status', render: (d) => <StatusBadge status={d.status} /> },
    {
      key: 'reportedBy',
      header: 'Reported by',
      render: (d) => (
        <div>
          <p className="md:whitespace-nowrap">{d.reportedByName}</p>
          <p className="text-xs text-gray-500">{ROLE_LABELS[d.reportedByRole]}</p>
        </div>
      ),
    },
    {
      key: 'incidentDate',
      header: 'Happened on',
      className: 'whitespace-nowrap',
      render: (d) => formatDate(d.incidentDate),
    },
    {
      key: 'actions',
      header: <span className="sr-only">Actions</span>,
      className: 'text-right',
      render: (d) => (
        <Button
          variant="ghost"
          size="icon"
          title="Open"
          aria-label={`Open issue for ${d.studentName}`}
          onClick={(e) => {
            e.stopPropagation();
            setOpenId(d.id);
          }}
        >
          <Eye className="h-4 w-4" />
        </Button>
      ),
    },
  ];

  return (
    <ListPage>
      <PageHeader
        title="Discipline"
        actions={
          <>
            <ImportExportActions
              exportSelectedIds={selection.list}
              exportPath="/discipline/export"
              exportParams={filters}
            />
            <Button icon={Plus} onClick={() => setCreateOpen(true)}>
              New issue
            </Button>
          </>
        }
      />
      <ListCard>
        <FilterBar
          filters={filters}
          setFilters={(patch) => setFilters('gender' in patch ? { ...patch, hostelId: '' } : patch)}
          resetFilters={resetFilters}
          searchPlaceholder="Student, register no, details"
        >
          <FilterSelect
            value={filters.hostelId}
            onChange={(hostelId) => setFilters({ hostelId })}
            allLabel="All hostels"
            options={hostelOptions}
          />
          <FilterSelect
            value={filters.status}
            onChange={(status) => setFilters({ status })}
            allLabel="All statuses"
            options={toOptions(DISCIPLINE_STATUSES)}
          />
          <FilterSelect
            value={filters.category}
            onChange={(category) => setFilters({ category })}
            allLabel="All types"
            options={DISCIPLINE_CATEGORIES}
          />
        </FilterBar>
        <Table
          selection={selection}
          columns={columns}
          rows={data?.data}
          loading={isLoading || isFetching}
          onRowClick={(d) => setOpenId(d.id)}
          emptyIcon={Gavel}
          emptyTitle="No disciplinary issues"
        />
        <Pagination
          meta={data?.meta}
          onPageChange={(page) => setFilters({ page })}
          onLimitChange={(limit) => setFilters({ limit })}
        />
      </ListCard>
      <NewIssueModal open={createOpen} onClose={() => setCreateOpen(false)} />
      <IssueDetailsModal issueId={openId} onClose={() => setOpenId(null)} />
    </ListPage>
  );
}
