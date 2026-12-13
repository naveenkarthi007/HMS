import { useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import { Check, LogIn, LogOut, Plus, UserRoundCheck, X } from 'lucide-react';
import { useCheckOutVisit, useVisitors } from '../../hooks/useVisitors';
import { useUrlFilters } from '../../hooks/useUrlFilters';
import { useAccess } from '../../hooks/useAccess';
import { useAuth } from '../../context/AuthContext';
import FilterBar, { FilterSelect } from '../../components/filters/FilterBar';
import { ListCard, ListPage, PageHeader } from '../../components/ui/Card';
import Table from '../../components/ui/Table';
import Pagination from '../../components/ui/Pagination';
import Button from '../../components/ui/Button';
import ImportExportActions from '../../components/ui/ImportExportActions';
import { GenderBadge } from '../../components/ui/Badge';
import { STATUS_OPTIONS, VisitStatus, VisitTimes, VisitorCell } from './shared';
import VisitorRequestModal from './VisitorRequestModal';
import { CheckInModal, ReviewVisitModal } from './VisitActionModals';

const DEFAULTS = { page: 1, limit: 10, search: '', gender: '', status: '' };

/** Start and end of the local day, for the gate's "today" list. */
function todayRange() {
  const from = new Date();
  from.setHours(0, 0, 0, 0);
  const to = new Date(from);
  to.setDate(to.getDate() + 1);
  return { from: from.toISOString(), to: to.toISOString(), includeInside: true };
}

/**
 * Visitor requests and the visitor log. Wardens approve here, Security checks visitors in and out;
 * `today` limits the list to today's visits plus anyone still inside (the gate view);
 * `requests` limits it to the requests waiting for approval.
 */
export default function VisitorsPage({ today = false, requests = false }) {
  const { user } = useAuth();
  const access = useAccess();
  const isSecurity = user.role === 'security';
  const { filters, setFilters, resetFilters } = useUrlFilters(DEFAULTS);
  const gender = access.managedGender || filters.gender;
  const range = useMemo(() => (today ? todayRange() : {}), [today]);
  const query = { ...filters, gender, ...range, ...(requests ? { status: 'pending' } : {}) };
  const { data, isLoading, isFetching } = useVisitors(query);
  const checkOutMutation = useCheckOutVisit();
  const [requestOpen, setRequestOpen] = useState(false);
  const [review, setReview] = useState(null);
  const [checkingIn, setCheckingIn] = useState(null);

  const actions = (v) => {
    if (v.canReview && !v.isExpired) {
      return (
        <div className="flex flex-col items-end gap-1">
          <Button
            variant="success"
            size="sm"
            icon={Check}
            onClick={() => setReview({ visit: v, decision: 'approved' })}
          >
            Approve
          </Button>
          <Button variant="secondary" size="sm" icon={X} onClick={() => setReview({ visit: v, decision: 'rejected' })}>
            Reject
          </Button>
        </div>
      );
    }
    if (isSecurity && v.status === 'approved' && !v.isExpired) {
      return (
        <Button size="sm" className="whitespace-nowrap" icon={LogIn} onClick={() => setCheckingIn(v)}>
          Check in
        </Button>
      );
    }
    if (isSecurity && v.status === 'inside') {
      return (
        <Button
          variant="secondary"
          size="sm"
          icon={LogOut}
          className="whitespace-nowrap"
          loading={checkOutMutation.isPending && checkOutMutation.variables === v.id}
          onClick={() =>
            checkOutMutation.mutate(v.id, { onSuccess: () => toast.success(`${v.visitorName} checked out`) })
          }
        >
          Check out
        </Button>
      );
    }
    return null;
  };

  const columns = [
    {
      key: 'student',
      header: 'Student',
      render: (v) => (
        <div>
          <p className="font-medium text-gray-900">{v.studentName}</p>
          <p className="text-xs text-gray-500">
            {v.registerNo} · {v.hostelName}
            {v.roomNumber ? ` · ${v.roomNumber}` : ''}
          </p>
          {/* Staff of one side only ever see that side. */}
          {!access.managedGender && <GenderBadge gender={v.gender} />}
        </div>
      ),
    },
    { key: 'visitor', header: 'Visitor', render: (v) => <VisitorCell visit={v} /> },
    { key: 'times', header: 'Times', render: (v) => <VisitTimes visit={v} /> },
    {
      key: 'status',
      header: 'Status',
      render: (v) => (
        <div>
          <VisitStatus visit={v} />
          <p className="mt-1 max-w-[14rem] text-xs text-gray-500">
            {[
              v.reviewedByName && `${v.status === 'rejected' ? 'Rejected' : 'Approved'} by ${v.reviewedByName}`,
              v.checkedInByName && `In: ${v.checkedInByName}`,
              v.checkedOutByName && `Out: ${v.checkedOutByName}`,
              v.idLast4 && `ID ••••${v.idLast4}`,
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
        </div>
      ),
    },
    { key: 'actions', header: <span className="sr-only">Actions</span>, className: 'text-right', render: actions },
  ];

  return (
    <ListPage>
      <PageHeader
        title={today ? 'Today’s visitors' : requests ? 'Visitor requests' : 'Visitor log'}
        description={
          today
            ? 'Approved visitors still to come, today’s visits, and anyone still inside.'
            : requests
              ? 'Visits waiting for your approval.'
              : 'Every visit, from request to check-out.'
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {!today && !requests && (
              <ImportExportActions exportPath="/visitors/export" exportParams={{ ...filters, gender }} />
            )}
            {isSecurity && (
              <Button variant="primary" icon={Plus} onClick={() => setRequestOpen(true)}>
                New request
              </Button>
            )}
          </div>
        }
      />
      <ListCard>
        <FilterBar
          filters={filters}
          setFilters={setFilters}
          resetFilters={resetFilters}
          showGender={!access.managedGender}
          searchPlaceholder="Student, register no, visitor"
        >
          {!requests && (
            <FilterSelect
              value={filters.status}
              onChange={(status) => setFilters({ status })}
              allLabel="All statuses"
              options={STATUS_OPTIONS}
            />
          )}
        </FilterBar>
        <Table
          columns={columns}
          rows={data?.data}
          loading={isLoading || isFetching}
          emptyIcon={UserRoundCheck}
          emptyTitle={today ? 'No visitors today' : requests ? 'Nothing waiting for you' : 'No visits found'}
        />
        <Pagination
          meta={data?.meta}
          onPageChange={(page) => setFilters({ page })}
          onLimitChange={(limit) => setFilters({ limit })}
        />
      </ListCard>
      <VisitorRequestModal open={requestOpen} onClose={() => setRequestOpen(false)} bySecurity />
      <ReviewVisitModal review={review} onClose={() => setReview(null)} />
      <CheckInModal visit={checkingIn} onClose={() => setCheckingIn(null)} />
    </ListPage>
  );
}
