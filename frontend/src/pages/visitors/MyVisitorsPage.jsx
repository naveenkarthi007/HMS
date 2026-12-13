import { useState } from 'react';
import toast from 'react-hot-toast';
import { Plus, UserRoundCheck, XCircle } from 'lucide-react';
import { useCancelVisit, useVisitors } from '../../hooks/useVisitors';
import { useMyProfile } from '../../hooks/useStudents';
import { useUrlFilters } from '../../hooks/useUrlFilters';
import { useAuth } from '../../context/AuthContext';
import FilterBar, { FilterSelect } from '../../components/filters/FilterBar';
import { ListCard, ListPage, PageHeader } from '../../components/ui/Card';
import Table from '../../components/ui/Table';
import Notice from '../../components/ui/Notice';
import Pagination from '../../components/ui/Pagination';
import Button from '../../components/ui/Button';
import { ConfirmDialog } from '../../components/ui/Modal';
import { STATUS_OPTIONS, VisitStatus, VisitTimes, VisitorCell } from './shared';
import VisitorRequestModal from './VisitorRequestModal';

const DEFAULTS = { page: 1, limit: 10, search: '', status: '' };

export default function MyVisitorsPage() {
  const { user } = useAuth();
  const { filters, setFilters, resetFilters } = useUrlFilters(DEFAULTS);
  const { data, isLoading, isFetching } = useVisitors(filters);
  const { data: profile } = useMyProfile();
  const cancelMutation = useCancelVisit();
  const [open, setOpen] = useState(false);
  const [cancelling, setCancelling] = useState(null);
  const hasRoom = Boolean(profile?.room);
  // Visits need no approval any more; the column is only for requests from before that.
  const showReview = data?.data?.some((v) => v.reviewedByName || v.status === 'pending');

  const columns = [
    { key: 'visitor', header: 'Visitor', render: (v) => <VisitorCell visit={v} /> },
    { key: 'times', header: 'Times', render: (v) => <VisitTimes visit={v} /> },
    { key: 'status', header: 'Status', render: (v) => <VisitStatus visit={v} /> },
    showReview && {
      key: 'review',
      header: 'Warden',
      render: (v) =>
        v.reviewedByName ? (
          <div className="max-w-xs">
            <p className="text-sm">{v.reviewedByName}</p>
            {v.reviewNote && <p className="truncate text-xs text-gray-500">{v.reviewNote}</p>}
          </div>
        ) : (
          <span className="text-gray-400">{v.status === 'pending' ? 'Awaiting review' : '—'}</span>
        ),
    },
    {
      key: 'actions',
      header: <span className="sr-only">Actions</span>,
      className: 'text-right',
      render: (v) =>
        ['pending', 'approved'].includes(v.status) && !v.isExpired ? (
          <Button variant="ghost" size="sm" icon={XCircle} onClick={() => setCancelling(v)}>
            Cancel
          </Button>
        ) : null,
    },
  ].filter(Boolean);

  return (
    <ListPage>
      <PageHeader
        title="My visitors"
        description={
          hasRoom || !profile
            ? 'Add who is coming. No approval is needed; Security checks them in at the gate.'
            : 'You need a hostel room to receive visitors.'
        }
        actions={
          <Button icon={Plus} onClick={() => setOpen(true)} disabled={!hasRoom}>
            New visitor request
          </Button>
        }
      />
      {profile && !hasRoom && <Notice>You need a hostel room before you can receive visitors.</Notice>}
      <ListCard>
        <FilterBar
          filters={filters}
          setFilters={setFilters}
          resetFilters={resetFilters}
          showGender={false}
          searchPlaceholder="Search visitor"
        >
          <FilterSelect
            value={filters.status}
            onChange={(status) => setFilters({ status })}
            allLabel="All statuses"
            options={STATUS_OPTIONS}
          />
        </FilterBar>
        <Table
          columns={columns}
          rows={data?.data}
          loading={isLoading || isFetching}
          emptyIcon={UserRoundCheck}
          emptyTitle="No visitor requests yet"
          emptyDescription="Your requests will appear here."
        />
        <Pagination meta={data?.meta} onPageChange={(page) => setFilters({ page })} />
      </ListCard>
      <VisitorRequestModal open={open} onClose={() => setOpen(false)} gender={user.gender} />
      <ConfirmDialog
        open={Boolean(cancelling)}
        onClose={() => setCancelling(null)}
        title="Cancel visit"
        message={cancelling ? `Cancel the visit of ${cancelling.visitorName}?` : ''}
        confirmLabel="Cancel visit"
        loading={cancelMutation.isPending}
        onConfirm={() =>
          cancelMutation.mutate(cancelling.id, {
            onSuccess: () => {
              toast.success('Visit cancelled');
              setCancelling(null);
            },
          })
        }
      />
    </ListPage>
  );
}
